import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { cache } from 'react';
import type { Movie, PosterArt, Screen, ScreenKind } from './types';
import { getCity } from './cities';
import { toCinema, type RawCinema } from './catalog';
import { formatName, slugify } from './normalize';
import type { CityPayload, RawSession } from './payload';
import type { MovieEdit } from './admin-types';
import { getOverrides, takenSeats } from './store';
import { refreshIfStale } from './autorefresh';

/**
 * Films, cinemas and showtimes per city, from the District snapshot in src/data.
 * Refresh it with `node scripts/snapshot.cjs`.
 */

type RawMovie = {
  id: number;
  name: string;
  desc: string;
  rel: string;
  cert: string;
  lang: string;
  langs: string[];
  genre: string[];
  dur: number;
  poster: string;
  hori: string;
  yt: string | null;
  trailers?: Record<string, string>;
  cast: { name: string; photo?: string }[];
  ratings: { by: string; value: number; base: number }[];
};

type RawCity = {
  city: string;
  fetchedAt: string;
  movies: number[];
  cinemas: RawCinema[];
  sessions: RawSession[];
};

const DATA = path.join(process.cwd(), 'src', 'data');

const readJson = <T,>(file: string): T => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')) as T;

const loadMovies = cache((): Map<number, RawMovie> => new Map(readJson<RawMovie[]>('movies.json').map((m) => [m.id, m])));
const loadUpcoming = cache((): number[] => {
  try {
    return readJson<number[]>('upcoming.json');
  } catch {
    return [];
  }
});

/** "Interested" counts from BookMyShow's upcoming list */
const INTERESTED: Record<number, number> = {
  201788: 93100, 196977: 8300, 187693: 5300, 201023: 6000, 213955: 4400, 239276: 210, 239280: 290,
};

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function artFor(title: string): PosterArt {
  const palettes: [string, string, string, string][] = [
    ['#101820', '#24384a', '#f1ece2', '#e8a33b'],
    ['#2a0f08', '#5a1e0c', '#f6dcb4', '#e8542a'],
    ['#0c2430', '#1d4b4a', '#eef4f2', '#5fb3b3'],
    ['#1b1530', '#2e2350', '#fff2d6', '#ffb347'],
  ];
  const [bg, bg2, ink, accent] = palettes[hashStr(title) % palettes.length];
  return { layout: 'frame', bg, bg2, ink, accent, font: 'anton' };
}

const cert = (c: string) => (c ? c.replace(/^UA(\d+)\+$/, 'UA $1+') : '');

/** Today's date in India */
export function istToday() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function countBy<T extends string>(xs: T[]) {
  const m = new Map<T, number>();
  xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

function toMovie(d: RawMovie, status: Movie['status'], citySessions: RawSession[]): Movie {
  const mine = citySessions.filter((s) => s[0] === d.id);
  const critics = d.ratings.filter((r) => r.value > 0 && r.base > 0);
  const avg = critics.length ? critics.reduce((s, r) => s + (r.value / r.base) * 10, 0) / critics.length : undefined;
  const tba = !d.rel || d.rel.startsWith('2090');
  const languages = mine.length ? countBy(mine.map((s) => s[6]).filter(Boolean)) : d.langs;
  const formats = mine.length ? countBy(mine.map((s) => formatName(s[5]))) : ['2D'];
  const dates = mine.map((s) => s[2]).sort();
  const today = istToday();
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);

  return {
    id: `${d.id}-${slugify(d.name)}`,
    did: d.id,
    title: d.name,
    tagline: '',
    synopsis: d.desc || 'Synopsis not available yet.',
    status,
    releaseDate: tba ? '' : d.rel,
    runtime: d.dur > 30 ? d.dur : 0,
    certificate: cert(d.cert) || (status === 'coming_soon' ? 'Not rated yet' : 'UA'),
    genres: d.genre.slice(0, 3),
    languages: languages.length ? languages : [d.lang],
    formats,
    rating: avg ? Math.round(avg * 10) / 10 : undefined,
    critics: critics.map((r) => ({ outlet: r.by, score: r.value, base: r.base })),
    interested: INTERESTED[d.id],
    director: '',
    writers: [],
    music: '',
    cinematography: '',
    cast: d.cast.map((c) => ({ name: c.name, role: '', photo: c.photo })),
    reviews: [],
    poster: artFor(d.name),
    posterUrl: d.poster || undefined,
    backdropUrl: d.hori || undefined,
    trailerKey: d.yt || undefined,
    popularity: mine.length,
    firstShow: dates[0],
    advance: status === 'now_showing' && !!dates[0] && dates[0] > tomorrow,
  };
}

function screenKind(total: number, reclinerOnly: boolean): ScreenKind {
  if (reclinerOnly && total < 120) return 'premium';
  if (total >= 380) return 'large';
  return 'standard';
}

function applyMovieEdit(m: Movie, e: MovieEdit | undefined): Movie {
  if (!e) return m;
  return {
    ...m,
    title: e.title?.trim() || m.title,
    synopsis: e.synopsis?.trim() || m.synopsis,
    posterUrl: e.posterUrl?.trim() || m.posterUrl,
    backdropUrl: e.backdropUrl?.trim() || m.backdropUrl,
    trailerKey: e.trailerKey?.trim() || m.trailerKey,
    certificate: e.certificate?.trim() || m.certificate,
    featured: !!e.featured,
    popularity: (m.popularity ?? 0) + (e.boost ?? 0),
  };
}

/**
 * One city's films, cinemas and showtimes with the admin's changes applied.
 * With `admin`, hidden films, cinemas and shows are kept (marked) so they can be shown again.
 */
export const getCityPayload = cache((cityId: string, admin = false): CityPayload => {
  const city = getCity(cityId);
  let raw: RawCity;
  try {
    raw = readJson<RawCity>(`cities/${city.id}.json`);
  } catch {
    // No data yet for this city: fetch it in the background
    raw = { city: city.id, fetchedAt: new Date(0).toISOString(), movies: [], cinemas: [], sessions: [] };
  }
  refreshIfStale(city.id, raw.fetchedAt);
  const movies = loadMovies();
  const o = getOverrides();

  // Shows added by the admin join the listings
  const added: RawSession[] = o.added
    .filter((a) => a.city === city.id)
    .map((a) => [a.did, a.cinemaId, a.date, a.time, a.screen, a.format, a.language, '', a.classes.map(([l, p, t]) => [l, p, t, t] as [string, number, number, number])]);
  const allSessions = [...raw.sessions, ...added];

  // Drop dates already gone. A film whose listed dates are all in the past (an old snapshot) keeps its
  // last listed day, which the browser carries forward until the listings are refreshed.
  const today = istToday();
  const hiddenMovie = (id: number) => !admin && !!o.movies[id]?.hidden;
  const hiddenCinema = (id: number) => !admin && !!o.cinemas[id]?.hidden;
  const latest = new Map<number, string>();
  allSessions.forEach((s) => s[2] > (latest.get(s[0]) ?? '') && latest.set(s[0], s[2]));
  const sessions = allSessions.filter((s) => {
    if (hiddenMovie(s[0]) || hiddenCinema(s[1])) return false;
    const last = latest.get(s[0])!;
    return last >= today ? s[2] >= today : s[2] === last;
  });

  const listed = [...raw.movies, ...added.map((a) => a[0]).filter((id) => !raw.movies.includes(id))];
  const showing = listed.filter((id) => movies.has(id) && !hiddenMovie(id) && sessions.some((s) => s[0] === id));
  const now = showing
    .map((id) => applyMovieEdit(toMovie(movies.get(id)!, 'now_showing', sessions), o.movies[id]))
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  // Advance bookings go after films already running
  now.sort((a, b) => Number(!!a.advance) - Number(!!b.advance));
  const soon = loadUpcoming()
    .filter((id) => !showing.includes(id) && movies.has(id) && !hiddenMovie(id))
    .map((id) => applyMovieEdit(toMovie(movies.get(id)!, 'coming_soon', []), o.movies[id]));

  const cinemas = raw.cinemas
    .filter((c) => !hiddenCinema(c.id))
    .map((c) => {
      const mine = allSessions.filter((s) => s[1] === c.id);
      const byAudi = new Map<string, RawSession[]>();
      mine.forEach((s) => byAudi.set(s[4], [...(byAudi.get(s[4]) ?? []), s]));
      const screens: Screen[] = [...byAudi.entries()].map(([name, ss]) => {
        const total = Math.max(...ss.map((s) => s[8].reduce((a, x) => a + x[2], 0)));
        const reclinerOnly = ss[0][8].every((x) => /reclin|lounge|sofa|bed/i.test(x[0]));
        return { name, formats: countBy(ss.map((s) => formatName(s[5]))), kind: screenKind(total, reclinerOnly) };
      });
      const cinema = toCinema(c, city.id, city.name, screens);
      const e = o.cinemas[c.id];
      if (!e) return cinema;
      return {
        ...cinema,
        name: e.name?.trim() || cinema.name,
        highlight: e.highlight?.trim() || cinema.highlight,
        cancellable: e.cancellable ?? cinema.cancellable,
      };
    });

  const prefix = `${city.id}.`;
  const showEdits = Object.fromEntries(Object.entries(o.shows).filter(([id]) => id.startsWith(prefix)));

  return {
    city: city.id,
    fetchedAt: raw.fetchedAt,
    movies: [...now, ...soon],
    cinemas,
    sessions,
    settings: o.settings,
    offers: admin ? o.offers : o.offers.filter((x) => x.active),
    showEdits,
    taken: takenSeats(city.id),
  };
});

/** Every film in the snapshot, for the admin's film list */
export function allMovies(): Movie[] {
  const o = getOverrides();
  return [...loadMovies().values()].map((d) => applyMovieEdit(toMovie(d, 'now_showing', []), o.movies[d.id]));
}
