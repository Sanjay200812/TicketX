import { NextResponse, type NextRequest } from 'next/server';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { isAdmin } from '@/lib/admin-auth';
import { CITIES } from '@/lib/cities';

/** Re-runs the District snapshot in the background (scripts/snapshot.cjs) */
type Job = { running: boolean; startedAt: string; finishedAt?: string; cities: string[]; log: string[]; ok?: boolean };
const g = globalThis as unknown as { __txRefresh?: Job };

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  return NextResponse.json(g.__txRefresh ?? null);
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (g.__txRefresh?.running) return NextResponse.json({ error: 'A refresh is already running' }, { status: 409 });
  const { cities } = (await req.json().catch(() => ({}))) as { cities?: string[] };
  const valid = (cities ?? []).filter((c) => CITIES.some((x) => x.id === c));
  const args = valid.length ? valid : [];
  const job: Job = { running: true, startedAt: new Date().toISOString(), cities: valid.length ? valid : CITIES.map((c) => c.id), log: [] };
  g.__txRefresh = job;
  const child = spawn(process.execPath, [path.join(process.cwd(), 'scripts', 'snapshot.cjs'), ...args], { cwd: process.cwd() });
  const push = (d: Buffer) => {
    job.log.push(...d.toString().split(/\r?\n/).filter(Boolean));
    job.log = job.log.slice(-40);
  };
  child.stdout.on('data', push);
  child.stderr.on('data', push);
  child.on('close', (code) => {
    job.running = false;
    job.ok = code === 0;
    job.finishedAt = new Date().toISOString();
  });
  return NextResponse.json(job);
}
