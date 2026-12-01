import { NextResponse, type NextRequest } from 'next/server';
import { isAdmin } from '@/lib/admin-auth';
import { getOverrides, saveOverrides } from '@/lib/store';
import { DEFAULT_SETTINGS, type OfferRule, type Overrides, type Settings } from '@/lib/admin-types';

const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function cleanSettings(v: unknown): Settings {
  const s = obj(v);
  return {
    convenienceFee: num(s.convenienceFee, 0, 500, DEFAULT_SETTINGS.convenienceFee),
    gstPercent: num(s.gstPercent, 0, 28, DEFAULT_SETTINGS.gstPercent),
    maxSeats: Math.round(num(s.maxSeats, 1, 20, DEFAULT_SETTINGS.maxSeats)),
    holdMinutes: Math.round(num(s.holdMinutes, 2, 30, DEFAULT_SETTINGS.holdMinutes)),
    announcement: str(s.announcement, 200) ?? '',
    announcementTone: s.announcementTone === 'info' || s.announcementTone === 'alert' ? s.announcementTone : 'offer',
    bookingsOpen: s.bookingsOpen !== false,
  };
}

function cleanOffer(v: unknown): OfferRule | null {
  const o = obj(v);
  const code = String(o.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  if (!code) return null;
  const weekdays = Array.isArray(o.weekdays) ? o.weekdays.map(Number).filter((d) => d >= 0 && d <= 6) : undefined;
  return {
    code,
    title: str(o.title, 80) || code,
    description: str(o.description, 200) ?? '',
    terms: str(o.terms, 200) ?? '',
    type: o.type === 'percent' ? 'percent' : 'flat',
    value: num(o.value, 0, 100000, 0),
    maxDiscount: o.maxDiscount ? num(o.maxDiscount, 0, 100000, 0) : undefined,
    minTickets: o.minTickets ? Math.round(num(o.minTickets, 1, 20, 1)) : undefined,
    weekdays: weekdays?.length ? weekdays : undefined,
    beforeHour: o.beforeHour !== undefined && o.beforeHour !== '' && o.beforeHour !== null ? Math.round(num(o.beforeHour, 1, 24, 12)) : undefined,
    firstBookingOnly: !!o.firstBookingOnly,
    excludePremium: !!o.excludePremium,
    active: o.active !== false,
  };
}

/** Drops empty values so the file only holds real changes */
function compact<T extends Record<string, unknown>>(rec: Record<string, T>) {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(rec)) {
    const kept = Object.fromEntries(Object.entries(obj(v)).filter(([, x]) => x !== undefined && x !== '' && x !== null && x !== false && !(typeof x === 'object' && x && Object.keys(x).length === 0)));
    if (Object.keys(kept).length) out[k] = kept as T;
  }
  return out;
}

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  return NextResponse.json(getOverrides());
}

/** Replaces the saved changes with the dashboard's copy */
export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const body = obj(await req.json().catch(() => null));
  const seen = new Set<string>();
  const next: Overrides = {
    settings: cleanSettings(body.settings),
    offers: (Array.isArray(body.offers) ? body.offers : [])
      .map(cleanOffer)
      .filter((o): o is OfferRule => !!o && !seen.has(o.code) && !!seen.add(o.code)),
    movies: compact(obj(body.movies) as Record<string, Record<string, unknown>>) as Overrides['movies'],
    cinemas: compact(obj(body.cinemas) as Record<string, Record<string, unknown>>) as Overrides['cinemas'],
    shows: compact(obj(body.shows) as Record<string, Record<string, unknown>>) as Overrides['shows'],
    added: (Array.isArray(body.added) ? body.added : []).filter((a) => {
      const x = obj(a);
      return typeof x.city === 'string' && Number(x.did) > 0 && Number(x.cinemaId) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date)) && /^\d{2}:\d{2}$/.test(String(x.time)) && Array.isArray(x.classes) && x.classes.length > 0;
    }) as Overrides['added'],
  };
  saveOverrides(next);
  return NextResponse.json(next);
}
