/** Things an admin can change. Saved on the server in store/overrides.json and applied to every page. */

export type Settings = {
  /** Convenience fee per ticket, before GST */
  convenienceFee: number;
  /** GST on the convenience fee, in percent */
  gstPercent: number;
  /** Most seats one booking can hold */
  maxSeats: number;
  /** How long seats are held during checkout */
  holdMinutes: number;
  /** Banner shown at the top of every page; empty hides it */
  announcement: string;
  announcementTone: 'info' | 'offer' | 'alert';
  /** When off, seat selection shows a "bookings paused" notice */
  bookingsOpen: boolean;
};

export type OfferRule = {
  code: string;
  title: string;
  description: string;
  terms: string;
  type: 'percent' | 'flat';
  value: number;
  /** Cap for percent discounts */
  maxDiscount?: number;
  minTickets?: number;
  /** Days of week the show must fall on (0 = Sunday) */
  weekdays?: number[];
  /** Show must start before this hour (24h) */
  beforeHour?: number;
  firstBookingOnly?: boolean;
  /** Not valid on IMAX / 4DX / MX4D shows */
  excludePremium?: boolean;
  active: boolean;
};

export type MovieEdit = {
  title?: string;
  synopsis?: string;
  posterUrl?: string;
  backdropUrl?: string;
  trailerKey?: string;
  certificate?: string;
  /** Shown first in the home carousel */
  featured?: boolean;
  /** Hidden from the whole site */
  hidden?: boolean;
  /** Added to the film's popularity, to move it up or down the lists */
  boost?: number;
};

export type CinemaEdit = {
  name?: string;
  highlight?: string;
  cancellable?: boolean;
  hidden?: boolean;
};

export type ShowEdit = {
  hidden?: boolean;
  /** New price per seat class, keyed by the class label as shown on the site */
  prices?: Record<string, number>;
};

/** A show added by hand, on top of the listings */
export type AddedShow = {
  id: string;
  city: string;
  did: number;
  cinemaId: number;
  date: string;
  time: string;
  screen: string;
  format: string;
  language: string;
  /** [class label, price, seats] */
  classes: [string, number, number][];
};

export type Overrides = {
  settings: Settings;
  offers: OfferRule[];
  movies: Record<string, MovieEdit>;
  cinemas: Record<string, CinemaEdit>;
  shows: Record<string, ShowEdit>;
  added: AddedShow[];
};

export const DEFAULT_SETTINGS: Settings = {
  convenienceFee: 28,
  gstPercent: 18,
  maxSeats: 10,
  holdMinutes: 8,
  announcement: '',
  announcementTone: 'offer',
  bookingsOpen: true,
};

export const DEFAULT_OFFERS: OfferRule[] = [
  {
    code: 'FIRSTSHOW',
    title: '20% off your first booking',
    description: 'Up to ₹150 off on tickets for new TicketX users.',
    terms: 'Valid on ticket value only. One use per account.',
    type: 'percent',
    value: 20,
    maxDiscount: 150,
    firstBookingOnly: true,
    active: true,
  },
  {
    code: 'WEEKDAY100',
    title: '₹100 off Mon–Thu shows',
    description: 'Book 2 or more tickets for any weekday show.',
    terms: 'Show date must be Monday to Thursday. Minimum 2 tickets.',
    type: 'flat',
    value: 100,
    minTickets: 2,
    weekdays: [1, 2, 3, 4],
    active: true,
  },
  {
    code: 'MORNING',
    title: 'Flat ₹60 off morning shows',
    description: 'For any show starting before 12:00 noon.',
    terms: 'Minimum 2 tickets. Not valid on IMAX or 4DX.',
    type: 'flat',
    value: 60,
    minTickets: 2,
    beforeHour: 12,
    excludePremium: true,
    active: true,
  },
];

export const EMPTY_OVERRIDES: Overrides = {
  settings: DEFAULT_SETTINGS,
  offers: DEFAULT_OFFERS,
  movies: {},
  cinemas: {},
  shows: {},
  added: [],
};
