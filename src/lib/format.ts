import type { OfferRule, Settings } from './admin-types';
import { parseDateKey } from './shows';
import type { Show } from './types';

export const inr = (n: number, decimals = 0) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const runtime = (min: number) => (min > 0 ? `${Math.floor(min / 60)}h ${min % 60}m` : 'Runtime TBA');

export const compact = (n: number) =>
  n >= 100000 ? `${(n / 100000).toFixed(n >= 1000000 ? 0 : 1)}L` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : `${n}`;

export function time12(t: string) {
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ap}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayParts(key: string) {
  const d = parseDateKey(key);
  return { dow: DAYS[d.getDay()], day: d.getDate(), month: MONTHS[d.getMonth()], year: d.getFullYear() };
}

export function longDate(key: string) {
  const p = dayParts(key);
  return `${p.dow}, ${p.day} ${p.month} ${p.year}`;
}

export function shortDate(key: string) {
  const p = dayParts(key);
  return `${p.dow}, ${p.day} ${p.month}`;
}

export function releaseLabel(iso: string) {
  if (!iso) return 'date TBA';
  const p = dayParts(iso);
  return `${p.day} ${p.month} ${p.year}`;
}

export function timeBand(t: string): 'Morning' | 'Afternoon' | 'Evening' | 'Night' {
  const h = Number(t.slice(0, 2));
  if (h < 12) return 'Morning';
  if (h < 16) return 'Afternoon';
  if (h < 20) return 'Evening';
  return 'Night';
}

export type PriceInput = {
  show: Show;
  seats: { id: string; price: number }[];
  promo?: string | null;
  firstBooking: boolean;
  offers: OfferRule[];
  settings: Pick<Settings, 'convenienceFee' | 'gstPercent'>;
};

export type PriceResult = {
  ticketTotal: number;
  convenienceFee: number;
  gstOnFee: number;
  discount: number;
  total: number;
  promoError?: string;
  promoApplied?: string;
};

const isPremium = (format: string) => /imax|4dx|mx4d/i.test(format);
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Checks a promo code against its rules; returns the discount or why it can't be used */
export function applyOffer(rule: OfferRule | undefined, ctx: { show: Show; tickets: number; ticketTotal: number; firstBooking: boolean }): { discount: number; error?: string } {
  if (!rule || !rule.active) return { discount: 0, error: 'That code is not valid.' };
  const dow = parseDateKey(ctx.show.date).getDay();
  const hour = Number(ctx.show.time.slice(0, 2));
  if (rule.firstBookingOnly && !ctx.firstBooking) return { discount: 0, error: 'This code is only for your first booking.' };
  if (rule.weekdays?.length && !rule.weekdays.includes(dow))
    return { discount: 0, error: `Valid only for ${rule.weekdays.map((d) => DAY_NAMES[d]).join(', ')} shows.` };
  if (rule.beforeHour !== undefined && hour >= rule.beforeHour)
    return { discount: 0, error: `Valid only for shows starting before ${time12(`${String(rule.beforeHour).padStart(2, '0')}:00`)}.` };
  if (rule.excludePremium && isPremium(ctx.show.format)) return { discount: 0, error: 'Not valid on IMAX or 4DX shows.' };
  if (rule.minTickets && ctx.tickets < rule.minTickets) return { discount: 0, error: `Book at least ${rule.minTickets} tickets to use this code.` };
  const raw = rule.type === 'percent' ? Math.round((ctx.ticketTotal * rule.value) / 100) : rule.value;
  const capped = rule.type === 'percent' && rule.maxDiscount ? Math.min(raw, rule.maxDiscount) : raw;
  return { discount: Math.max(0, Math.min(capped, ctx.ticketTotal)) };
}

export function priceBooking({ show, seats, promo, firstBooking, offers, settings }: PriceInput): PriceResult {
  const ticketTotal = seats.reduce((a, s) => a + s.price, 0);
  const convenienceFee = seats.length * settings.convenienceFee;
  const gstOnFee = Math.round(convenienceFee * (settings.gstPercent / 100) * 100) / 100;
  let discount = 0;
  let promoError: string | undefined;
  let promoApplied: string | undefined;

  if (promo) {
    const code = promo.trim().toUpperCase();
    const res = applyOffer(
      offers.find((o) => o.code.toUpperCase() === code),
      { show, tickets: seats.length, ticketTotal, firstBooking },
    );
    if (res.error) promoError = res.error;
    else {
      discount = res.discount;
      promoApplied = code;
    }
  }

  const total = Math.round((ticketTotal + convenienceFee + gstOnFee - discount) * 100) / 100;
  return { ticketTotal, convenienceFee, gstOnFee, discount, total, promoError, promoApplied };
}
