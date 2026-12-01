import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Booking } from './types';
import { DEFAULT_SETTINGS, EMPTY_OVERRIDES, type Overrides } from './admin-types';

/**
 * A small JSON store on the server's disk (store/ at the project root, not committed).
 * Holds every booking made on TicketX and the admin's changes.
 */

const DIR = path.join(process.cwd(), 'store');

function ensureDir() {
  fs.mkdirSync(DIR, { recursive: true });
}

function read<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** Writes via a temp file so a crash mid-write never leaves half a file */
function write(file: string, data: unknown) {
  ensureDir();
  const target = path.join(DIR, file);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, target);
}

export function getOverrides(): Overrides {
  const o = read<Partial<Overrides>>('overrides.json', {});
  return {
    ...EMPTY_OVERRIDES,
    ...o,
    settings: { ...DEFAULT_SETTINGS, ...(o.settings ?? {}) },
    offers: o.offers ?? EMPTY_OVERRIDES.offers,
  };
}

export function saveOverrides(o: Overrides) {
  write('overrides.json', o);
}

export function getBookings(): Booking[] {
  return read<Booking[]>('bookings.json', []);
}

export function saveBookings(all: Booking[]) {
  write('bookings.json', all);
}

export function upsertBooking(b: Booking) {
  const all = getBookings();
  const i = all.findIndex((x) => x.id === b.id);
  if (i >= 0) all[i] = b;
  else all.unshift(b);
  saveBookings(all);
}

/** Seats already booked on TicketX for each show in a city */
export function takenSeats(city: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const b of getBookings()) {
    if (b.status !== 'confirmed' || !b.showId.startsWith(`${city}.`)) continue;
    (out[b.showId] ??= []).push(...b.seats.map((s) => s.id));
  }
  return out;
}

/** Secret used to sign the admin session cookie; created on first use */
export function adminSecret(): string {
  if (process.env.ADMIN_SECRET) return process.env.ADMIN_SECRET;
  const file = path.join(DIR, 'secret');
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    ensureDir();
    const s = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, s);
    return s;
  }
}
