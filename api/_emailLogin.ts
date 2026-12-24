import { createHmac, randomBytes, randomInt } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import { timingSafeEqualStr } from './_auth.js';

/**
 * Login by a one-time code sent to the owner's inbox. Nothing is stored: the
 * browser that asks for a code gets an HttpOnly cookie with a signed challenge
 * (`<expiry>.<nonce>.<mac>`), and the MAC covers the code. Logging in needs
 * both the cookie and the code, within CODE_TTL_SECONDS.
 *
 * The code is 8 characters (40 bits) rather than 6 digits because the attempt
 * limiter lives in memory per instance: the code itself has to resist guessing.
 */

export const CHALLENGE_COOKIE = 'chess_login';
export const CODE_TTL_SECONDS = 10 * 60;
const CODE_LENGTH = 8;
// Crockford base32: no I, L, O or U, so a code read off a phone is unambiguous.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// Resend's shared sender. It only delivers to the address of the Resend
// account itself, which is exactly the single user of this app.
const FROM = 'Jaque+ <onboarding@resend.dev>';

export type EmailLoginConfig = { email: string; apiKey: string };

const normalizeEmail = (value: string): string => value.trim().toLowerCase();

/** Null unless both variables are set: the caller then falls back to the password. */
export const getEmailLoginConfig = (): EmailLoginConfig | null => {
  const email = normalizeEmail(process.env.LOGIN_EMAIL ?? '');
  const apiKey = (process.env.RESEND_API_KEY ?? '').trim();
  return email && apiKey ? { email, apiKey } : null;
};

export const isOwnerEmail = (value: string, config: EmailLoginConfig): boolean =>
  timingSafeEqualStr(normalizeEmail(value), config.email);

export const generateCode = (): string =>
  Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Accepts what people type: lower case, dashes, spaces, O for 0, I/L for 1. */
export const normalizeCode = (value: string): string =>
  value
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');

// The prefix keeps this MAC from ever being valid as a session token, which
// signs a bare expiry with the same secret.
const mac = (exp: string, nonce: string, code: string, secret: string): string =>
  createHmac('sha256', secret).update(`login-code:${exp}:${nonce}:${code}`).digest('base64url');

export const createChallenge = (code: string, secret: string, now = Date.now()): string => {
  const exp = String(Math.floor(now / 1000) + CODE_TTL_SECONDS);
  const nonce = randomBytes(16).toString('base64url');
  return `${exp}.${nonce}.${mac(exp, nonce, code, secret)}`;
};

export const verifyChallenge = (
  challenge: string | undefined,
  code: string,
  secret: string,
  now = Date.now()
): boolean => {
  const [exp, nonce, signature, ...rest] = (challenge ?? '').split('.');
  if (!exp || !nonce || !signature || rest.length > 0) return false;
  if (!timingSafeEqualStr(signature, mac(exp, nonce, normalizeCode(code), secret))) return false;
  return Number(exp) * 1000 > now;
};

export const challengeCookie = (challenge: string): string =>
  `${CHALLENGE_COOKIE}=${challenge}; HttpOnly; Secure; SameSite=Strict; Path=/api/auth; Max-Age=${CODE_TTL_SECONDS}`;

export const readChallenge = (req: VercelRequest): string | undefined =>
  req.headers.cookie
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(`${CHALLENGE_COOKIE}=`))
    ?.slice(CHALLENGE_COOKIE.length + 1);

/** Sends the code. False on any failure; only the status reaches the logs. */
export const sendCode = async (code: string, { email, apiKey }: EmailLoginConfig): Promise<boolean> => {
  const shown = `${code.slice(0, 4)}-${code.slice(4)}`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: [email],
        subject: `${shown} es tu código para entrar a Jaque+`,
        text: `Tu código para entrar a Jaque+ es ${shown}\n\nVence en 10 minutos y sirve solo en el navegador donde lo pediste. Si no lo pediste vos, ignorá este mail.`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error(`Login code email failed: Resend answered ${res.status}`);
    return res.ok;
  } catch {
    console.error('Login code email failed: Resend unreachable');
    return false;
  }
};
