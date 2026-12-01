import 'server-only';
import { spawn } from 'node:child_process';
import path from 'node:path';

/**
 * Keeps listings close to real time: when a city's data is older than REFRESH_MINUTES, its snapshot is
 * re-run in the background (scripts/snapshot.cjs). Visitors keep seeing the current data until it lands.
 * Only one snapshot runs at a time, so the shared films file is never written twice at once.
 * Set TX_AUTO_REFRESH=off in .env.local to turn this off.
 */
export const REFRESH_MINUTES = Number(process.env.TX_REFRESH_MINUTES) || 20;

type State = { running: boolean; queue: Set<string>; asked: Map<string, number> };
const g = globalThis as unknown as { __txAuto?: State; __txRefresh?: { running: boolean } };
const state: State = (g.__txAuto ??= { running: false, queue: new Set(), asked: new Map() });

export function refreshIfStale(city: string, fetchedAt: string) {
  if (process.env.TX_AUTO_REFRESH === 'off' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const age = Date.now() - new Date(fetchedAt).getTime();
  if (age < REFRESH_MINUTES * 60 * 1000) return;
  // Don't ask again for the same city while a refresh for it is pending or just finished
  const last = state.asked.get(city) ?? 0;
  if (Date.now() - last < REFRESH_MINUTES * 60 * 1000) return;
  state.asked.set(city, Date.now());
  state.queue.add(city);
  pump();
}

function pump() {
  if (state.running || state.queue.size === 0) return;
  // The admin's manual refresh takes priority
  if (g.__txRefresh?.running) {
    setTimeout(pump, 15000);
    return;
  }
  const cities = [...state.queue].slice(0, 3);
  cities.forEach((c) => state.queue.delete(c));
  state.running = true;
  const child = spawn(process.execPath, [path.join(process.cwd(), 'scripts', 'snapshot.cjs'), ...cities], { cwd: process.cwd(), stdio: 'ignore' });
  const done = () => {
    state.running = false;
    pump();
  };
  child.on('close', done);
  child.on('error', done);
}
