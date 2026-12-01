import { NextResponse, type NextRequest } from 'next/server';
import { isAdmin } from '@/lib/admin-auth';
import { allMovies, getCityPayload } from '@/lib/data';
import { CITIES } from '@/lib/cities';

/** One city's listings for the dashboard, including anything the admin has hidden */
export async function GET(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const city = req.nextUrl.searchParams.get('city');
  if (!city) {
    // Summary of every city, plus every film in the snapshot
    const cities = CITIES.map((c) => {
      const p = getCityPayload(c.id, true);
      return { id: c.id, name: c.name, fetchedAt: p.fetchedAt, films: p.movies.filter((m) => m.status === 'now_showing').length, cinemas: p.cinemas.length, shows: p.sessions.length };
    });
    return NextResponse.json({ cities, movies: allMovies() });
  }
  return NextResponse.json(getCityPayload(city, true));
}
