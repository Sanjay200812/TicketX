import { NextResponse, type NextRequest } from 'next/server';
import { getBookings, saveBookings } from '@/lib/store';

/** Current status of a booking (the admin may have cancelled it) */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = getBookings().find((x) => x.id === id);
  if (!b) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ status: b.status, refund: b.refund ?? null });
}

/** The customer cancels their own booking; the mobile number on the booking must match */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { phone, refund } = (await req.json().catch(() => ({}))) as { phone?: string; refund?: number };
  const all = getBookings();
  const b = all.find((x) => x.id === id);
  if (!b) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!phone || phone !== b.contact.phone) return NextResponse.json({ error: 'Not your booking' }, { status: 403 });
  b.status = 'cancelled';
  b.refund = Math.max(0, Math.min(b.total, Number(refund ?? 0)));
  saveBookings(all);
  return NextResponse.json({ ok: true });
}
