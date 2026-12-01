import type { Cinema, Movie } from './types';
import type { OfferRule, Settings, ShowEdit } from './admin-types';

/**
 * One listed show, as captured from District:
 * [movie id, cinema id, date, time, auditorium, format, language, tag, [[class, price, seats, seats free], …]]
 */
export type RawSession = [number, number, string, string, string, string, string, string, [string, number, number, number][]];

/** Everything the browser needs for one city */
export type CityPayload = {
  city: string;
  fetchedAt: string;
  movies: Movie[];
  cinemas: Cinema[];
  sessions: RawSession[];
  settings: Settings;
  offers: OfferRule[];
  /** Admin edits to single shows (hidden, new prices), keyed by show id */
  showEdits: Record<string, ShowEdit>;
  /** Seats already booked on TicketX, keyed by show id */
  taken: Record<string, string[]>;
};
