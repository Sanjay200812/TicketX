import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { adminSecret } from './store';

export const ADMIN_COOKIE = 'tx_admin';
const SESSION_HOURS = 12;

/** The admin code; set ADMIN_CODE in .env.local to change it */
function adminCode() {
  return process.env.ADMIN_CODE?.trim() || '2718';
}

function sign(expires: number) {
  return crypto.createHmac('sha256', adminSecret()).update(`admin:${expires}`).digest('hex');
}

export function codeMatches(code: string) {
  const a = Buffer.from(String(code ?? ''));
  const b = Buffer.from(adminCode());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function sessionToken() {
  const expires = Date.now() + SESSION_HOURS * 3600 * 1000;
  return { value: `${expires}.${sign(expires)}`, maxAge: SESSION_HOURS * 3600 };
}

export async function isAdmin(): Promise<boolean> {
  const raw = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!raw) return false;
  const [exp, sig] = raw.split('.');
  const expires = Number(exp);
  if (!expires || expires < Date.now() || !sig) return false;
  const good = sign(expires);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}

/* Simple brute-force guard: 5 wrong codes from one address locks it out for 10 minutes */
const attempts = new Map<string, { n: number; until: number }>();

export function loginBlocked(ip: string) {
  const a = attempts.get(ip);
  return !!a && a.until > Date.now();
}

export function recordFailure(ip: string) {
  const a = attempts.get(ip) ?? { n: 0, until: 0 };
  a.n += 1;
  if (a.n >= 5) {
    a.until = Date.now() + 10 * 60 * 1000;
    a.n = 0;
  }
  attempts.set(ip, a);
}

export function clearFailures(ip: string) {
  attempts.delete(ip);
}
