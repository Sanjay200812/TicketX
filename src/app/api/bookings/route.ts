import { NextResponse, type NextRequest } from 'next/server';
import { getBookings, getOverrides, takenSeats, upsertBooking } from '@/lib/store';
import type { Booking } from '@/lib/types';

/** Saves a confirmed booking so the seats show as sold for everyone and the admin can see it */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Booking | null;
  if (!b || !/^TX[A-Z0-9]{8}$/.test(b.id ?? '') || !b.showId || !Array.isArray(b.seats) || b.seats.length === 0) {
    return NextResponse.json({ error: 'Invalid booking' }, { status: 400 });
  }
  const { settings } = getOverrides();
  if (!settings.bookingsOpen) return NextResponse.json({ error: 'Bookings are paused right now' }, { status: 503 });
  if (b.seats.length > settings.maxSeats) return NextResponse.json({ error: `At most ${settings.maxSeats} seats per booking` }, { status: 400 });
  if (getBookings().some((x) => x.id === b.id)) return NextResponse.json({ error: 'Booking already exists' }, { status: 409 });
  const city = b.showId.split('.')[0];
  const taken = new Set(takenSeats(city)[b.showId] ?? []);
  const clash = b.seats.filter((s) => taken.has(s.id)).map((s) => s.id);
  if (clash.length) return NextResponse.json({ error: `Seat ${clash.join(', ')} was just booked by someone else`, seats: clash }, { status: 409 });
  upsertBooking({ ...b, status: 'confirmed', city, createdAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
