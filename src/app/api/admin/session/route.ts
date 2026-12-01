import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_COOKIE, clearFailures, codeMatches, isAdmin, loginBlocked, recordFailure, sessionToken } from '@/lib/admin-auth';

const ipOf = (req: NextRequest) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';

export async function GET() {
  return NextResponse.json({ admin: await isAdmin() });
}

/** Sign in with the admin code */
export async function POST(req: NextRequest) {
  const ip = ipOf(req);
  if (loginBlocked(ip)) return NextResponse.json({ error: 'Too many wrong codes. Try again in 10 minutes.' }, { status: 429 });
  const { code } = (await req.json().catch(() => ({}))) as { code?: string };
  if (!code || !codeMatches(code)) {
    recordFailure(ip);
    return NextResponse.json({ error: 'That code is not right.' }, { status: 401 });
  }
  clearFailures(ip);
  const token = sessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, token.value, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: token.maxAge, secure: process.env.NODE_ENV === 'production' });
  return res;
}

/** Sign out */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
