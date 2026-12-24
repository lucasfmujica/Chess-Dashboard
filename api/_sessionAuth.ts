import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  clearSessionCookie,
  createSessionToken,
  getApiSecret,
  requireSession,
  setSessionCookie,
  timingSafeEqualStr,
} from './_auth.js';
import {
  challengeCookie,
  createChallenge,
  generateCode,
  getEmailLoginConfig,
  isOwnerEmail,
  readChallenge,
  sendCode,
  verifyChallenge,
} from './_emailLogin.js';
import {
  clearIp,
  createStore,
  getClientIp,
  isGlobalLimited,
  isIpLimited,
  registerFailure,
} from './_loginRateLimit.js';

// Code requests are throttled apart from failed logins, so asking for a code
// again never uses up the attempts to type it. Every request counts per IP.
const codeRequests = createStore();
const MAX_CODES_GLOBAL = 20;

/**
 * POST /api/auth takes one of:
 *   { email }     sends a one-time code (503 when email login is not set up)
 *   { code }      logs in with that code
 *   { password }  logs in with API_SECRET: scripts, and the login screen while
 *                 email login is not set up
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    if (!requireSession(req, res)) return;
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST') {
    const ip = getClientIp(req);
    const tooMany = (seconds: number) => {
      res.setHeader('Retry-After', String(seconds));
      return res.status(429).json({ error: 'Too many login attempts' });
    };
    // Per-IP cap blocks before the password check; the global cap only
    // blocks failures, so a correct password still gets in while it is full.
    const ipWait = isIpLimited(ip);
    if (ipWait > 0) return tooMany(ipWait);
    const secret = getApiSecret();
    if (!secret) return res.status(500).json({ error: 'API_SECRET is not configured' });
    const body = (req.body ?? {}) as { email?: unknown; code?: unknown; password?: unknown };

    if (typeof body.email === 'string') {
      const config = getEmailLoginConfig();
      if (!config) return res.status(503).json({ error: 'Email login is not configured' });
      const wait = Math.max(
        isIpLimited(ip, codeRequests),
        isGlobalLimited(codeRequests, { maxGlobal: MAX_CODES_GLOBAL })
      );
      if (wait > 0) return tooMany(wait);
      registerFailure(ip, codeRequests);
      const code = generateCode();
      // Any other address gets the same answer and a challenge whose code was
      // never sent, so the response does not say which email is the right one.
      if (isOwnerEmail(body.email, config) && !(await sendCode(code, config))) {
        return res.status(502).json({ error: 'Could not send the code' });
      }
      res.setHeader('Set-Cookie', challengeCookie(createChallenge(code, secret)));
      return res.status(200).json({ ok: true });
    }

    const valid =
      typeof body.code === 'string'
        ? getEmailLoginConfig() !== null && verifyChallenge(readChallenge(req), body.code, secret)
        : typeof body.password === 'string' && timingSafeEqualStr(body.password, secret);
    if (!valid) {
      registerFailure(ip);
      // Global cap applies only to failures (a correct credential skips this block).
      // Per-IP stays as a pre-check, so this attempt still answers 401.
      const globalWait = isGlobalLimited();
      if (globalWait > 0) return tooMany(globalWait);
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const token = createSessionToken();
    if (!token) return res.status(401).json({ error: 'Unauthorized' });
    clearIp(ip);
    setSessionCookie(res, token);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(res);
    return res.status(204).end();
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
