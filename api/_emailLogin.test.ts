// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { SESSION_COOKIE, verifySessionToken } from './_auth';
import {
  CODE_TTL_SECONDS,
  createChallenge,
  generateCode,
  normalizeCode,
  verifyChallenge,
} from './_emailLogin';

const SECRET = 'test-secret-value-0123456789-abcdef';
const OWNER = 'owner@example.com';

const fetchMock = vi.fn();
let handler: (req: VercelRequest, res: VercelResponse) => Promise<unknown>;
let nextIp = 0;

const post = async (body: unknown, { cookie, ip }: { cookie?: string; ip?: string } = {}) => {
  const out = { status: 0, headers: {} as Record<string, string> };
  const res = {
    status(code: number) {
      out.status = code;
      return this;
    },
    json() {
      return this;
    },
    setHeader(name: string, value: string) {
      out.headers[name] = value;
      return this;
    },
  };
  const req = {
    method: 'POST',
    headers: { 'x-forwarded-for': ip ?? `10.1.0.${++nextIp}`, ...(cookie ? { cookie } : {}) },
    body,
    query: {},
  };
  await handler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  return out;
};

const cookieOf = (out: { headers: Record<string, string> }) => out.headers['Set-Cookie'].split(';')[0];
const sentCode = () => {
  const { text } = JSON.parse(fetchMock.mock.calls.at(-1)![1].body) as { text: string };
  return text.match(/[0-9A-Z]{4}-[0-9A-Z]{4}/)![0];
};

beforeEach(async () => {
  vi.stubEnv('API_SECRET', SECRET);
  vi.stubEnv('LOGIN_EMAIL', OWNER);
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // Fresh module: the throttle is module state.
  vi.resetModules();
  handler = (await import('./_sessionAuth')).default;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('challenge', () => {
  it('accepts its own code, however it is typed', () => {
    const challenge = createChallenge('AB01CD23', SECRET);
    for (const typed of ['AB01CD23', 'ab01-cd23', ' abo1 cd23 ', 'ABOLCD23']) {
      expect(verifyChallenge(challenge, typed, SECRET)).toBe(true);
    }
  });

  it('rejects another code, another secret, an expired or a tampered challenge', () => {
    const now = Date.now();
    const challenge = createChallenge('AB01CD23', SECRET, now);
    const [exp, nonce, mac] = challenge.split('.');
    expect(verifyChallenge(challenge, 'AB01CD24', SECRET)).toBe(false);
    expect(verifyChallenge(challenge, 'AB01CD23', `${SECRET}x`)).toBe(false);
    expect(verifyChallenge(challenge, 'AB01CD23', SECRET, now + CODE_TTL_SECONDS * 1000)).toBe(false);
    expect(verifyChallenge(`${Number(exp) + 999}.${nonce}.${mac}`, 'AB01CD23', SECRET)).toBe(false);
    for (const bad of [undefined, '', 'a.b', `${challenge}.x`]) {
      expect(verifyChallenge(bad, 'AB01CD23', SECRET)).toBe(false);
    }
  });

  it('is never a valid session token', () => {
    vi.stubEnv('API_SECRET', SECRET);
    const [exp, , mac] = createChallenge('AB01CD23', SECRET).split('.');
    expect(verifySessionToken(`${exp}.${mac}`)).toBe(false);
  });

  it('generates codes that survive normalization', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode();
      expect(code).toHaveLength(8);
      expect(normalizeCode(code)).toBe(code);
    }
  });
});

describe('/api/auth by email', () => {
  it('sends a code to the owner and logs in with it', async () => {
    const asked = await post({ email: ` ${OWNER.toUpperCase()} ` });
    expect(asked.status).toBe(200);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).to).toEqual([OWNER]);
    // Asking for a code is not a login.
    expect(cookieOf(asked)).not.toContain(SESSION_COOKIE);

    const entered = await post({ code: sentCode() }, { cookie: cookieOf(asked) });
    expect(entered.status).toBe(200);
    const token = cookieOf(entered).slice(SESSION_COOKIE.length + 1);
    expect(verifySessionToken(token)).toBe(true);
  });

  it('needs the cookie of the browser that asked, and the right code', async () => {
    const asked = await post({ email: OWNER });
    expect((await post({ code: sentCode() })).status).toBe(401);
    const wrong = await post({ code: '0000-0000' }, { cookie: cookieOf(asked) });
    expect(wrong.status).toBe(401);
    expect(wrong.headers['Set-Cookie']).toBeUndefined();
  });

  it('answers any other address the same way and sends nothing', async () => {
    const out = await post({ email: 'other@example.com' });
    expect(out.status).toBe(200);
    expect(out.headers['Set-Cookie']).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is 502 when the email cannot be sent', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403 });
    expect((await post({ email: OWNER })).status).toBe(502);
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect((await post({ email: OWNER })).status).toBe(502);
  });

  it.each(['LOGIN_EMAIL', 'RESEND_API_KEY'])('is off without %s, and the password still works', async name => {
    const asked = await post({ email: OWNER });
    const code = sentCode();
    vi.stubEnv(name, '');
    expect((await post({ email: OWNER })).status).toBe(503);
    expect((await post({ email: '' })).status).toBe(503);
    expect((await post({ code }, { cookie: cookieOf(asked) })).status).toBe(401);
    expect((await post({ password: SECRET })).status).toBe(200);
  });

  it('limits code requests per IP without using up the login attempts', async () => {
    const ip = '203.0.113.7';
    let asked = await post({ email: OWNER }, { ip });
    for (let i = 0; i < 4; i++) asked = await post({ email: OWNER }, { ip });
    const limited = await post({ email: OWNER }, { ip });
    expect(limited.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect((await post({ code: sentCode() }, { ip, cookie: cookieOf(asked) })).status).toBe(200);
  });

  it('limits wrong codes per IP', async () => {
    const ip = '203.0.113.8';
    const asked = await post({ email: OWNER }, { ip });
    for (let i = 0; i < 5; i++) await post({ code: 'nope' }, { ip, cookie: cookieOf(asked) });
    expect((await post({ code: sentCode() }, { ip, cookie: cookieOf(asked) })).status).toBe(429);
  });
});
