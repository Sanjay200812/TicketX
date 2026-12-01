import { NextResponse, type NextRequest } from 'next/server';
import { isAdmin } from '@/lib/admin-auth';
import { getBookings, saveBookings } from '@/lib/store';

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  return NextResponse.json(getBookings());
}

/** Cancel (with a refund) or restore a booking */
export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const { id, status, refund } = (await req.json().catch(() => ({}))) as { id?: string; status?: string; refund?: number };
  const all = getBookings();
  const b = all.find((x) => x.id === id);
  if (!b) return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
  if (status === 'cancelled') {
    b.status = 'cancelled';
    b.refund = Math.max(0, Math.min(b.total, Number(refund ?? b.ticketTotal - b.discount)));
  } else if (status === 'confirmed') {
    b.status = 'confirmed';
    delete b.refund;
  } else {
    return NextResponse.json({ error: 'Unknown status' }, { status: 400 });
  }
  saveBookings(all);
  return NextResponse.json(b);
}
