'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  Clapperboard,
  Download,
  Eye,
  EyeOff,
  Film,
  Loader2,
  LogOut,
  Pin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings as SettingsIcon,
  Tag,
  Ticket,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { Booking, Cinema, Movie, Show } from '@/lib/types';
import type { AddedShow, Overrides, OfferRule, Settings } from '@/lib/admin-types';
import type { CityPayload } from '@/lib/payload';
import { CITIES, getCity } from '@/lib/cities';
import { buildIndex, datesForMovie, showsForMovie } from '@/lib/shows';
import { inr, longDate, shortDate, time12 } from '@/lib/format';
import { Button } from '@/components/ui';

/* ------------------------------------------------------------------ */
/*  Data loading                                                       */
/* ------------------------------------------------------------------ */

type Summary = { cities: { id: string; name: string; fetchedAt: string; films: number; cinemas: number; shows: number }[]; movies: Movie[] };
type RefreshJob = { running: boolean; startedAt: string; finishedAt?: string; cities: string[]; log: string[]; ok?: boolean } | null;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Request failed (${res.status})`);
  return res.json() as Promise<T>;
}

const TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'films', label: 'Films', icon: Film },
  { id: 'cinemas', label: 'Cinemas', icon: Building2 },
  { id: 'shows', label: 'Shows & prices', icon: Clapperboard },
  { id: 'offers', label: 'Offers', icon: Tag },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function AdminDashboard() {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('overview');
  const [saved, setSaved] = useState<Overrides | null>(null);
  const [draft, setDraft] = useState<Overrides | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  const flash = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setNotice({ msg, tone });
    setTimeout(() => setNotice(null), 3200);
  }, []);

  const load = useCallback(async () => {
    try {
      const [o, s, b] = await Promise.all([api<Overrides>('/api/admin/overrides'), api<Summary>('/api/admin/city'), api<Booking[]>('/api/admin/bookings')]);
      setSaved(o);
      setDraft(structuredClone(o));
      setSummary(s);
      setBookings(b);
    } catch (e) {
      flash((e as Error).message, 'err');
    }
  }, [flash]);
  useEffect(() => {
    load();
  }, [load]);

  const dirty = useMemo(() => !!saved && !!draft && JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const next = await api<Overrides>('/api/admin/overrides', { method: 'PUT', body: JSON.stringify(draft) });
      setSaved(next);
      setDraft(structuredClone(next));
      flash('Saved. The site now shows your changes.');
      router.refresh();
      setSummary(await api<Summary>('/api/admin/city'));
    } catch (e) {
      flash((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const signOut = async () => {
    await fetch('/api/admin/session', { method: 'DELETE' });
    router.refresh();
  };

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  if (!draft || !summary) {
    return (
      <div className="grid min-h-[60vh] place-items-center text-sm text-muted">
        <span className="inline-flex items-center gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading dashboard…
        </span>
      </div>
    );
  }

  const update = (fn: (o: Overrides) => void) =>
    setDraft((d) => {
      const next = structuredClone(d!);
      fn(next);
      return next;
    });

  return (
    <div className="mx-auto max-w-7xl px-4 pb-32 pt-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin dashboard</h1>
          <p className="text-sm text-muted">Every change applies to the whole site once you save.</p>
        </div>
        <button onClick={signOut} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm text-muted hover:text-cream">
          <LogOut size={14} /> Sign out
        </button>
      </div>

      <nav className="no-scrollbar sticky top-16 z-30 -mx-4 mt-5 flex gap-1 overflow-x-auto border-b border-line bg-canvas/90 px-4 backdrop-blur-xl sm:-mx-6 sm:px-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={clsx('relative flex shrink-0 items-center gap-2 px-3 py-3 text-sm font-medium transition-colors', tab === t.id ? 'text-cream' : 'text-muted hover:text-cream')}
          >
            <t.icon size={15} /> {t.label}
            {tab === t.id && <motion.span layoutId="admin-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-marquee" />}
          </button>
        ))}
      </nav>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className="pt-6">
          {tab === 'overview' && <Overview bookings={bookings} summary={summary} onRefreshed={load} flash={flash} />}
          {tab === 'bookings' && <Bookings bookings={bookings} setBookings={setBookings} flash={flash} />}
          {tab === 'films' && <Films movies={summary.movies} draft={draft} update={update} />}
          {tab === 'cinemas' && <Cinemas draft={draft} update={update} />}
          {tab === 'shows' && <Shows draft={draft} update={update} />}
          {tab === 'offers' && <Offers draft={draft} update={update} />}
          {tab === 'settings' && <SettingsTab settings={draft.settings} update={update} />}
        </motion.div>
      </AnimatePresence>

      {/* Save bar */}
      <AnimatePresence>
        {dirty && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:bottom-4 md:left-1/2 md:right-auto md:w-[560px] md:-translate-x-1/2 md:rounded-2xl md:border"
          >
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="h-2 w-2 shrink-0 rounded-full bg-warn" />
              <span className="flex-1 text-sm">You have unsaved changes</span>
              <button onClick={() => setDraft(structuredClone(saved!))} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-cream">
                <Undo2 size={14} /> Discard
              </button>
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save changes
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={clsx('fixed left-1/2 top-20 z-[60] -translate-x-1/2 rounded-lg px-4 py-2 text-sm font-medium shadow-xl', notice.tone === 'ok' ? 'bg-ok text-canvas' : 'bg-low text-white')}
          >
            {notice.msg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Small form pieces                                                  */
/* ------------------------------------------------------------------ */

function Card({ title, sub, action, children, className }: { title?: string; sub?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx('rounded-xl border border-line bg-panel', className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div>
            {title && <h2 className="font-semibold">{title}</h2>}
            {sub && <p className="text-xs text-muted">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-faint">{hint}</span>}
    </label>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="inline-flex items-center gap-2 text-sm">
      <span className={clsx('relative h-5 w-9 rounded-full transition-colors', on ? 'bg-ok' : 'bg-panel-3')}>
        <motion.span layout className={clsx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow', on ? 'right-0.5' : 'left-0.5')} />
      </span>
      {label && <span className={on ? 'text-cream' : 'text-muted'}>{label}</span>}
    </button>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-canvas px-3">
      <Search size={15} className="text-faint" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full bg-transparent text-sm outline-none placeholder:text-faint" />
    </div>
  );
}

function CitySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="field !h-10 !w-auto">
      {CITIES.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

function useCityPayload(city: string) {
  const [data, setData] = useState<CityPayload | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let live = true;
    setLoading(true);
    api<CityPayload>(`/api/admin/city?city=${city}`)
      .then((d) => live && setData(d))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [city]);
  return { data, loading };
}

/* ------------------------------------------------------------------ */
/*  Overview                                                           */
/* ------------------------------------------------------------------ */

function ago(iso: string) {
  const h = (Date.now() - new Date(iso).getTime()) / 3600000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min ago`;
  if (h < 48) return `${Math.round(h)} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function Overview({ bookings, summary, onRefreshed, flash }: { bookings: Booking[]; summary: Summary; onRefreshed: () => void; flash: (m: string, t?: 'ok' | 'err') => void }) {
  const confirmed = bookings.filter((b) => b.status === 'confirmed');
  const revenue = confirmed.reduce((a, b) => a + b.total, 0);
  const tickets = confirmed.reduce((a, b) => a + b.seats.length, 0);
  const refunds = bookings.filter((b) => b.status === 'cancelled').reduce((a, b) => a + (b.refund ?? 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const todays = confirmed.filter((b) => b.createdAt.slice(0, 10) === today);

  const byCity = CITIES.map((c) => ({ name: c.name, value: confirmed.filter((b) => (b.city ?? b.showId.split('.')[0]) === c.id).reduce((a, b) => a + b.total, 0) })).filter((x) => x.value > 0);
  const maxCity = Math.max(1, ...byCity.map((x) => x.value));
  const byFilm = new Map<string, { title: string; tickets: number }>();
  confirmed.forEach((b) => {
    const t = b.movie?.title ?? b.movieId;
    const e = byFilm.get(t) ?? { title: t, tickets: 0 };
    e.tickets += b.seats.length;
    byFilm.set(t, e);
  });
  const topFilms = [...byFilm.values()].sort((a, b) => b.tickets - a.tickets).slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ['Revenue', inr(revenue)],
          ['Tickets sold', String(tickets)],
          ['Bookings', String(confirmed.length)],
          ["Today's bookings", String(todays.length)],
          ['Refunded', inr(refunds)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line bg-panel p-4">
            <div className="text-xs text-muted">{k}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Revenue by city">
          {byCity.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No bookings yet.</p>
          ) : (
            <div className="space-y-3">
              {byCity.map((c) => (
                <div key={c.name}>
                  <div className="flex justify-between text-sm">
                    <span>{c.name}</span>
                    <span className="tabular-nums text-muted">{inr(c.value)}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-panel-3">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${(c.value / maxCity) * 100}%` }} className="h-full rounded-full bg-marquee" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title="Top films by tickets">
          {topFilms.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No bookings yet.</p>
          ) : (
            <ol className="space-y-2.5">
              {topFilms.map((f, i) => (
                <li key={f.title} className="flex items-center gap-3 text-sm">
                  <span className="w-5 text-faint">{i + 1}</span>
                  <span className="flex-1 truncate">{f.title}</span>
                  <span className="tabular-nums text-muted">{f.tickets} tickets</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Listings summary={summary} onRefreshed={onRefreshed} flash={flash} />
    </div>
  );
}

function Listings({ summary, onRefreshed, flash }: { summary: Summary; onRefreshed: () => void; flash: (m: string, t?: 'ok' | 'err') => void }) {
  const router = useRouter();
  const [job, setJob] = useState<RefreshJob>(null);
  useEffect(() => {
    api<RefreshJob>('/api/admin/refresh').then(setJob).catch(() => {});
  }, []);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(async () => {
      const j = await api<RefreshJob>('/api/admin/refresh').catch(() => null);
      setJob(j);
      if (j && !j.running) {
        flash(j.ok ? 'Listings refreshed' : 'The refresh stopped with an error', j.ok ? 'ok' : 'err');
        onRefreshed();
        router.refresh();
      }
    }, 2000);
    return () => clearInterval(t);
  }, [job?.running, flash, onRefreshed, router]);

  const start = async (cities: string[]) => {
    try {
      setJob(await api<RefreshJob>('/api/admin/refresh', { method: 'POST', body: JSON.stringify({ cities }) }));
    } catch (e) {
      flash((e as Error).message, 'err');
    }
  };

  return (
    <Card
      title="Film listings"
      sub="Films, cinemas and showtimes snapshotted from District. Refresh to pick up new releases and today's showtimes."
      action={
        <Button tone="outline" size="sm" disabled={!!job?.running} onClick={() => start([])}>
          {job?.running ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh all cities
        </Button>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-xs text-faint">
            <tr>
              <th className="pb-2 font-medium">City</th>
              <th className="pb-2 font-medium">Films</th>
              <th className="pb-2 font-medium">Cinemas</th>
              <th className="pb-2 font-medium">Shows</th>
              <th className="pb-2 font-medium">Updated</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {summary.cities.map((c) => {
              const stale = Date.now() - new Date(c.fetchedAt).getTime() > 24 * 3600000;
              return (
                <tr key={c.id} className="border-t border-line">
                  <td className="py-2.5 font-medium">{c.name}</td>
                  <td className="tabular-nums">{c.films}</td>
                  <td className="tabular-nums">{c.cinemas}</td>
                  <td className="tabular-nums">{c.shows}</td>
                  <td className={stale ? 'text-warn' : 'text-muted'}>{ago(c.fetchedAt)}</td>
                  <td className="text-right">
                    <button disabled={!!job?.running} onClick={() => start([c.id])} className="inline-flex items-center gap-1 text-xs font-medium text-marquee hover:underline disabled:opacity-40">
                      <RefreshCw size={12} /> Refresh
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {job && (
        <div className="mt-4 rounded-lg bg-canvas p-3 font-mono text-[11.5px] text-muted">
          <div className="mb-1 font-sans text-xs text-faint">
            {job.running ? `Refreshing ${job.cities.length} ${job.cities.length === 1 ? 'city' : 'cities'}…` : `Last refresh ${job.ok ? 'finished' : 'failed'} ${job.finishedAt ? ago(job.finishedAt) : ''}`}
          </div>
          {job.log.slice(-6).map((l, i) => (
            <div key={i} className="truncate">
              {l}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/*  Bookings                                                           */
/* ------------------------------------------------------------------ */

function Bookings({ bookings, setBookings, flash }: { bookings: Booking[]; setBookings: (b: Booking[]) => void; flash: (m: string, t?: 'ok' | 'err') => void }) {
  const [q, setQ] = useState('');
  const [city, setCity] = useState('all');
  const [status, setStatus] = useState<'all' | 'confirmed' | 'cancelled'>('all');
  const [open, setOpen] = useState<Booking | null>(null);

  const list = bookings.filter((b) => {
    const text = `${b.id} ${b.contact.name} ${b.contact.phone} ${b.contact.email} ${b.movie?.title ?? ''} ${b.cinema?.name ?? ''}`.toLowerCase();
    return (!q || text.includes(q.toLowerCase())) && (city === 'all' || (b.city ?? b.showId.split('.')[0]) === city) && (status === 'all' || b.status === status);
  });

  const setStatusOf = async (b: Booking, next: 'confirmed' | 'cancelled') => {
    try {
      const updated = await api<Booking>('/api/admin/bookings', { method: 'PATCH', body: JSON.stringify({ id: b.id, status: next }) });
      setBookings(bookings.map((x) => (x.id === b.id ? updated : x)));
      setOpen(updated);
      flash(next === 'cancelled' ? `Cancelled ${b.id}; ${inr(updated.refund ?? 0)} refunded` : `${b.id} restored`);
    } catch (e) {
      flash((e as Error).message, 'err');
    }
  };

  const exportCsv = () => {
    const head = ['Booking', 'Status', 'Created', 'City', 'Film', 'Cinema', 'Date', 'Time', 'Screen', 'Seats', 'Tickets', 'Discount', 'Total', 'Refund', 'Name', 'Phone', 'Email'];
    const rows = list.map((b) => [
      b.id,
      b.status,
      b.createdAt,
      b.city ?? b.showId.split('.')[0],
      b.movie?.title ?? b.movieId,
      b.cinema?.name ?? b.cinemaId,
      b.date,
      b.time,
      b.screen,
      b.seats.map((s) => s.id).join(' '),
      b.ticketTotal,
      b.discount,
      b.total,
      b.refund ?? '',
      b.contact.name,
      b.contact.phone,
      b.contact.email,
    ]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ticketx-bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[220px] flex-1">
          <SearchBox value={q} onChange={setQ} placeholder="Search booking ID, name, phone, film" />
        </div>
        <select value={city} onChange={(e) => setCity(e.target.value)} className="field !h-10 !w-auto">
          <option value="all">All cities</option>
          {CITIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="field !h-10 !w-auto">
          <option value="all">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <Button tone="outline" onClick={exportCsv} disabled={list.length === 0}>
          <Download size={15} /> Export CSV
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-panel text-left text-xs text-faint">
            <tr>
              {['Booking', 'Film', 'Cinema', 'Show', 'Seats', 'Total', 'Status'].map((h) => (
                <th key={h} className="px-4 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((b) => (
              <tr key={b.id} onClick={() => setOpen(b)} className="cursor-pointer border-t border-line transition-colors hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <div className="font-mono text-xs font-semibold">{b.id}</div>
                  <div className="text-xs text-faint">{b.contact.name}</div>
                </td>
                <td className="max-w-[180px] truncate px-4">{b.movie?.title ?? b.movieId}</td>
                <td className="max-w-[200px] truncate px-4 text-muted">{b.cinema?.name ?? b.cinemaId}</td>
                <td className="whitespace-nowrap px-4 text-muted">
                  {shortDate(b.date)} · {time12(b.time)}
                </td>
                <td className="px-4">{b.seats.map((s) => s.id).join(', ')}</td>
                <td className="px-4 tabular-nums">{inr(b.total)}</td>
                <td className="px-4">
                  <span className={clsx('rounded px-1.5 py-0.5 text-[11px] font-semibold', b.status === 'confirmed' ? 'bg-ok/15 text-ok' : 'bg-low/15 text-low')}>{b.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="py-14 text-center text-sm text-muted">{bookings.length ? 'No bookings match.' : 'No bookings yet. They appear here as soon as anyone books.'}</p>}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-[70]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(null)} />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 38 }}
              className="absolute bottom-0 right-0 top-0 w-full max-w-md overflow-y-auto border-l border-line bg-panel p-6"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono text-sm font-semibold">{open.id}</div>
                  <div className="text-xs text-muted">Booked {new Date(open.createdAt).toLocaleString('en-IN')}</div>
                </div>
                <button onClick={() => setOpen(null)} aria-label="Close" className="text-muted hover:text-cream">
                  <X size={18} />
                </button>
              </div>
              <dl className="mt-6 space-y-3 text-sm">
                {[
                  ['Film', open.movie?.title ?? open.movieId],
                  ['Cinema', open.cinema?.name ?? open.cinemaId],
                  ['Show', `${longDate(open.date)} · ${time12(open.time)} · ${open.screen}`],
                  ['Format', `${open.format} · ${open.language}`],
                  ['Seats', open.seats.map((s) => s.id).join(', ')],
                  ['Customer', `${open.contact.name} · ${open.contact.phone}`],
                  ['Email', open.contact.email],
                  ['Paid', `${inr(open.total, 2)} via ${open.paymentMethod}`],
                  ...(open.promo ? [['Promo', `${open.promo} (−${inr(open.discount)})`]] : []),
                  ...(open.status === 'cancelled' ? [['Refunded', inr(open.refund ?? 0, 2)]] : []),
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-muted">{k}</dt>
                    <dd className="text-right">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-8">
                {open.status === 'confirmed' ? (
                  <Button className="w-full" onClick={() => setStatusOf(open, 'cancelled')}>
                    Cancel and refund {inr(open.ticketTotal - open.discount)}
                  </Button>
                ) : (
                  <Button tone="outline" className="w-full" onClick={() => setStatusOf(open, 'confirmed')}>
                    Restore booking
                  </Button>
                )}
                <p className="mt-2 text-center text-xs text-faint">The customer sees the change the next time they open the ticket.</p>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Films                                                              */
/* ------------------------------------------------------------------ */

type Update = (fn: (o: Overrides) => void) => void;

function Films({ movies, draft, update }: { movies: Movie[]; draft: Overrides; update: Update }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'featured' | 'hidden' | 'edited'>('all');
  const [editing, setEditing] = useState<Movie | null>(null);
  const list = movies
    .filter((m) => !q || m.title.toLowerCase().includes(q.toLowerCase()))
    .filter((m) => {
      const e = draft.movies[m.did];
      if (filter === 'featured') return !!e?.featured;
      if (filter === 'hidden') return !!e?.hidden;
      if (filter === 'edited') return !!e && Object.keys(e).length > 0;
      return true;
    });
  const set = (did: number, patch: Record<string, unknown>) =>
    update((o) => {
      o.movies[did] = { ...(o.movies[did] ?? {}), ...patch };
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[220px] flex-1">
          <SearchBox value={q} onChange={setQ} placeholder="Search films" />
        </div>
        {(['all', 'featured', 'hidden', 'edited'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={clsx('h-10 rounded-lg border px-3 text-sm capitalize', filter === f ? 'border-cream bg-cream text-canvas' : 'border-line text-muted hover:text-cream')}>
            {f}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((m) => {
          const e = draft.movies[m.did] ?? {};
          const poster = e.posterUrl || m.posterUrl;
          return (
            <div key={m.did} className={clsx('flex gap-3 rounded-xl border bg-panel p-3', e.hidden ? 'border-line opacity-60' : 'border-line')}>
              <div className="h-[96px] w-16 shrink-0 overflow-hidden rounded-md bg-panel-3">
                {poster && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={poster} alt="" className="h-full w-full object-cover" loading="lazy" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{e.title || m.title}</div>
                <div className="text-xs text-faint">
                  {e.certificate || m.certificate} · {m.genres.slice(0, 2).join(', ')}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <IconToggle on={!!e.featured} onClick={() => set(m.did, { featured: !e.featured })} icon={<Pin size={12} />} label="Featured" />
                  <IconToggle on={!!e.hidden} onClick={() => set(m.did, { hidden: !e.hidden })} icon={e.hidden ? <EyeOff size={12} /> : <Eye size={12} />} label={e.hidden ? 'Hidden' : 'Visible'} danger />
                  <button onClick={() => setEditing(m)} className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:text-cream">
                    Edit
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <AnimatePresence>
        {editing && (
          <FilmEditor
            movie={editing}
            edit={draft.movies[editing.did] ?? {}}
            onChange={(patch) => set(editing.did, patch)}
            onReset={() =>
              update((o) => {
                delete o.movies[editing.did];
              })
            }
            onClose={() => setEditing(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function IconToggle({ on, onClick, icon, label, danger }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors',
        on ? (danger ? 'border-low/50 bg-low/10 text-low' : 'border-marquee/50 bg-marquee/10 text-marquee') : 'border-line text-muted hover:text-cream',
      )}
    >
      {icon} {label}
    </button>
  );
}

function Drawer({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <motion.div className="fixed inset-0 z-[70]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
        className="absolute bottom-0 right-0 top-0 flex w-full max-w-lg flex-col border-l border-line bg-panel"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-muted hover:text-cream">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t border-line p-4">{footer}</div>}
      </motion.aside>
    </motion.div>
  );
}

function FilmEditor({ movie, edit, onChange, onReset, onClose }: { movie: Movie; edit: Overrides['movies'][string]; onChange: (p: Record<string, unknown>) => void; onReset: () => void; onClose: () => void }) {
  const text = (k: keyof typeof edit, label: string, original: string | undefined, area = false) => (
    <Field label={label} hint={original ? `Listed: ${original.length > 80 ? original.slice(0, 80) + '…' : original}` : undefined}>
      {area ? (
        <textarea className="field min-h-[110px] py-2" value={(edit[k] as string) ?? ''} placeholder={original} onChange={(e) => onChange({ [k]: e.target.value })} />
      ) : (
        <input className="field" value={(edit[k] as string) ?? ''} placeholder={original} onChange={(e) => onChange({ [k]: e.target.value })} />
      )}
    </Field>
  );
  return (
    <Drawer
      title={`Edit ${movie.title}`}
      onClose={onClose}
      footer={
        <div className="flex justify-between">
          <button onClick={onReset} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-cream">
            <Undo2 size={14} /> Reset to listing
          </button>
          <Button onClick={onClose}>Done</Button>
        </div>
      }
    >
      <p className="text-xs text-faint">Leave a field empty to keep the listed value.</p>
      {text('title', 'Title', movie.title)}
      {text('synopsis', 'Synopsis', movie.synopsis, true)}
      {text('certificate', 'Certificate', movie.certificate)}
      {text('posterUrl', 'Poster image URL', movie.posterUrl)}
      {text('backdropUrl', 'Backdrop image URL', movie.backdropUrl)}
      {text('trailerKey', 'YouTube trailer ID', movie.trailerKey)}
      <Field label="Ranking boost" hint="Positive numbers move the film up the lists, negative numbers down.">
        <input type="number" className="field" value={edit.boost ?? ''} onChange={(e) => onChange({ boost: e.target.value === '' ? undefined : Number(e.target.value) })} />
      </Field>
      <div className="flex flex-wrap gap-6 pt-2">
        <Toggle on={!!edit.featured} onChange={(v) => onChange({ featured: v })} label="Pin to home carousel" />
        <Toggle on={!!edit.hidden} onChange={(v) => onChange({ hidden: v })} label="Hide from the site" />
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/*  Cinemas                                                            */
/* ------------------------------------------------------------------ */

function Cinemas({ draft, update }: { draft: Overrides; update: Update }) {
  const [city, setCity] = useState('hyderabad');
  const [q, setQ] = useState('');
  const { data, loading } = useCityPayload(city);
  const list = (data?.cinemas ?? []).filter((c) => !q || `${c.name} ${c.address}`.toLowerCase().includes(q.toLowerCase()));
  const set = (id: string, patch: Record<string, unknown>) =>
    update((o) => {
      o.cinemas[id] = { ...(o.cinemas[id] ?? {}), ...patch };
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <CitySelect value={city} onChange={setCity} />
        <div className="min-w-[220px] flex-1">
          <SearchBox value={q} onChange={setQ} placeholder={`Search ${getCity(city).name} cinemas`} />
        </div>
      </div>
      {loading && !data ? (
        <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : (
        <div className="space-y-2">
          {list.map((c) => {
            const e = draft.cinemas[c.id] ?? {};
            return (
              <div key={c.id} className={clsx('rounded-xl border border-line bg-panel p-4', e.hidden && 'opacity-60')}>
                <div className="flex flex-wrap items-start gap-3">
                  {c.logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.logo} alt="" className="h-9 w-9 shrink-0 rounded-full bg-white object-contain p-0.5" loading="lazy" />
                  )}
                  <div className="min-w-0 flex-1">
                    <input className="field !h-9 font-medium" value={e.name ?? ''} placeholder={c.name} onChange={(ev) => set(c.id, { name: ev.target.value })} />
                    <p className="mt-1 truncate text-xs text-faint">{c.address}</p>
                    <input className="field mt-2 !h-9 text-[13px]" value={e.highlight ?? ''} placeholder="Note shown on the cinema page (optional)" onChange={(ev) => set(c.id, { highlight: ev.target.value })} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Toggle on={e.cancellable ?? c.cancellable} onChange={(v) => set(c.id, { cancellable: v })} label="Cancellable" />
                    <Toggle on={!e.hidden} onChange={(v) => set(c.id, { hidden: !v })} label={e.hidden ? 'Hidden' : 'Visible'} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Shows & prices                                                     */
/* ------------------------------------------------------------------ */

function Shows({ draft, update }: { draft: Overrides; update: Update }) {
  const [city, setCity] = useState('hyderabad');
  const { data } = useCityPayload(city);
  // Apply the unsaved show edits so prices and hidden flags update as you type
  const index = useMemo(() => (data ? buildIndex({ ...data, showEdits: Object.fromEntries(Object.entries(draft.shows).filter(([k]) => k.startsWith(`${city}.`))) }, { includeHidden: true }) : null), [data, draft.shows, city]);
  const films = (data?.movies ?? []).filter((m) => m.status === 'now_showing');
  const [movieId, setMovieId] = useState('');
  const movie = films.find((m) => m.id === movieId) ?? films[0];
  const dates = useMemo(() => (index && movie ? datesForMovie(index, movie) : []), [index, movie]);
  const [picked, setPicked] = useState('');
  const date = dates.includes(picked) ? picked : dates[0];
  const [adding, setAdding] = useState(false);
  const groups = index && movie && date ? showsForMovie(index, movie, data!.cinemas, date) : [];

  const editShow = (id: string, patch: (e: { hidden?: boolean; prices?: Record<string, number> }) => void) =>
    update((o) => {
      const e = { ...(o.shows[id] ?? {}) };
      patch(e);
      o.shows[id] = e;
    });

  const addedHere = draft.added.filter((a) => a.city === city);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <CitySelect
          value={city}
          onChange={(c) => {
            setCity(c);
            setMovieId('');
          }}
        />
        <select value={movie?.id ?? ''} onChange={(e) => setMovieId(e.target.value)} className="field !h-10 !w-auto max-w-[260px]">
          {films.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>
        <select value={date ?? ''} onChange={(e) => setPicked(e.target.value)} className="field !h-10 !w-auto">
          {dates.map((d) => (
            <option key={d} value={d}>
              {shortDate(d)}
            </option>
          ))}
        </select>
        <Button className="ml-auto" onClick={() => setAdding(true)} disabled={!data}>
          <Plus size={15} /> Add a show
        </Button>
      </div>

      {!data ? (
        <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line py-12 text-center text-sm text-muted">No shows for this film on this date.</p>
      ) : (
        <div className="space-y-3">
          {groups.map(({ cinema, shows }) => (
            <Card key={cinema.id} title={cinema.name} sub={`${shows.length} show${shows.length > 1 ? 's' : ''}`}>
              <div className="space-y-3">
                {shows.map((s) => (
                  <ShowRow key={s.id} show={s} onHide={(v) => editShow(s.id, (e) => (e.hidden = v))} onPrice={(label, price) => editShow(s.id, (e) => (e.prices = { ...(e.prices ?? {}), [label]: price }))} onReset={() => update((o) => void delete o.shows[s.id])} edited={!!draft.shows[s.id]} />
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {addedHere.length > 0 && (
        <Card title="Shows you added" sub={getCity(city).name}>
          <div className="space-y-2">
            {addedHere.map((a) => {
              const film = data?.movies.find((m) => m.did === a.did);
              const cin = data?.cinemas.find((c) => c.id === String(a.cinemaId));
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
                  <span className="font-medium">{film?.title ?? a.did}</span>
                  <span className="text-muted">{cin?.name ?? a.cinemaId}</span>
                  <span className="text-muted">
                    {shortDate(a.date)} · {time12(a.time)} · {a.screen} · {a.format} · {a.language}
                  </span>
                  <span className="text-faint">{a.classes.map(([l, p, t]) => `${l} ${inr(p)} (${t})`).join(', ')}</span>
                  <button onClick={() => update((o) => void (o.added = o.added.filter((x) => x.id !== a.id)))} className="ml-auto text-faint hover:text-low" aria-label="Remove show">
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <AnimatePresence>
        {adding && data && (
          <AddShow
            city={city}
            films={films}
            cinemas={data.cinemas}
            defaultMovie={movie}
            defaultDate={date}
            onAdd={(a) => {
              update((o) => void o.added.push(a));
              setAdding(false);
            }}
            onClose={() => setAdding(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ShowRow({ show, onHide, onPrice, onReset, edited }: { show: Show; onHide: (v: boolean) => void; onPrice: (label: string, price: number) => void; onReset: () => void; edited: boolean }) {
  return (
    <div className={clsx('rounded-lg border border-line p-3', show.hidden && 'opacity-55')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold tabular-nums">{time12(show.time)}</span>
        <span className="text-muted">
          {show.screen} · {show.format} · {show.language}
        </span>
        <span className="text-xs text-faint">{show.listed ? 'listed' : 'carried forward'}</span>
        <span className="ml-auto flex items-center gap-3">
          {edited && (
            <button onClick={onReset} className="inline-flex items-center gap-1 text-xs text-muted hover:text-cream">
              <Undo2 size={12} /> Reset
            </button>
          )}
          <Toggle on={!show.hidden} onChange={(v) => onHide(!v)} label={show.hidden ? 'Hidden' : 'On sale'} />
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {show.classes.map((c) => (
          <label key={c.label} className="flex items-center gap-2 rounded-md bg-canvas px-2.5 py-1.5 text-xs">
            <span className="text-muted">{c.label}</span>
            <span className="text-faint">₹</span>
            <input type="number" min={0} value={c.price} onChange={(e) => onPrice(c.label, Math.max(0, Number(e.target.value)))} className="w-16 bg-transparent text-sm font-semibold tabular-nums outline-none" />
            <span className="text-faint">
              {c.avail}/{c.total}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

function AddShow({
  city,
  films,
  cinemas,
  defaultMovie,
  defaultDate,
  onAdd,
  onClose,
}: {
  city: string;
  films: Movie[];
  cinemas: Cinema[];
  defaultMovie?: Movie;
  defaultDate?: string;
  onAdd: (a: AddedShow) => void;
  onClose: () => void;
}) {
  const [did, setDid] = useState(defaultMovie?.did ?? films[0]?.did ?? 0);
  const [cinemaId, setCinemaId] = useState(cinemas[0]?.id ?? '');
  const [date, setDate] = useState(defaultDate ?? new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState('19:00');
  const [screen, setScreen] = useState('Audi 1');
  const [format, setFormat] = useState('2D');
  const film = films.find((m) => m.did === did);
  const [language, setLanguage] = useState(film?.languages[0] ?? 'Telugu');
  const [classes, setClasses] = useState<[string, number, number][]>([
    ['Recliner', 450, 24],
    ['Prime', 250, 120],
    ['Classic', 180, 60],
  ]);
  const cinema = cinemas.find((c) => c.id === cinemaId);
  const valid = did && cinemaId && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) && classes.length > 0 && classes.every(([l, p, t]) => l.trim() && p >= 0 && t > 0);

  return (
    <Drawer
      title="Add a show"
      onClose={onClose}
      footer={
        <Button
          className="w-full"
          disabled={!valid}
          onClick={() =>
            onAdd({
              id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
              city,
              did,
              cinemaId: Number(cinemaId),
              date,
              time,
              screen: screen.trim() || 'Audi 1',
              format: format.trim() || '2D',
              language: language.trim(),
              classes: classes.map(([l, p, t]) => [l.trim().toUpperCase(), Math.round(p), Math.round(t)]),
            })
          }
        >
          Add show
        </Button>
      }
    >
      <Field label="Film">
        <select className="field" value={did} onChange={(e) => setDid(Number(e.target.value))}>
          {films.map((m) => (
            <option key={m.did} value={m.did}>
              {m.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Cinema">
        <select className="field" value={cinemaId} onChange={(e) => setCinemaId(e.target.value)}>
          {cinemas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Time">
          <input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label="Screen">
          <input className="field" value={screen} onChange={(e) => setScreen(e.target.value)} list="screens" />
          <datalist id="screens">
            {cinema?.screens.map((s) => (
              <option key={s.name} value={s.name} />
            ))}
          </datalist>
        </Field>
        <Field label="Format">
          <input className="field" value={format} onChange={(e) => setFormat(e.target.value)} list="formats" />
          <datalist id="formats">
            {['2D', '3D', 'IMAX 2D', 'IMAX 3D', '4DX 3D', 'Dolby Cinema'].map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </Field>
        <Field label="Language" className="col-span-2">
          <input className="field" value={language} onChange={(e) => setLanguage(e.target.value)} list="langs" />
          <datalist id="langs">
            {(film?.languages ?? []).map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Seat classes (dearest first)</span>
          <button onClick={() => setClasses([...classes, ['New class', 200, 40]])} className="inline-flex items-center gap-1 text-xs font-medium text-marquee">
            <Plus size={12} /> Add class
          </button>
        </div>
        <div className="space-y-2">
          {classes.map(([l, p, t], i) => (
            <div key={i} className="grid grid-cols-[1fr_90px_80px_28px] items-center gap-2">
              <input className="field !h-9" value={l} onChange={(e) => setClasses(classes.map((c, k) => (k === i ? [e.target.value, c[1], c[2]] : c)))} placeholder="Class" />
              <input type="number" className="field !h-9" value={p} onChange={(e) => setClasses(classes.map((c, k) => (k === i ? [c[0], Number(e.target.value), c[2]] : c)))} aria-label="Price" />
              <input type="number" className="field !h-9" value={t} onChange={(e) => setClasses(classes.map((c, k) => (k === i ? [c[0], c[1], Number(e.target.value)] : c)))} aria-label="Seats" />
              <button onClick={() => setClasses(classes.filter((_, k) => k !== i))} className="text-faint hover:text-low" aria-label="Remove class">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-[1fr_90px_80px_28px] gap-2 text-[11px] text-faint">
            <span>Name</span>
            <span>Price ₹</span>
            <span>Seats</span>
          </div>
        </div>
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/*  Offers                                                             */
/* ------------------------------------------------------------------ */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BLANK_OFFER: OfferRule = { code: '', title: '', description: '', terms: '', type: 'flat', value: 50, active: true };

function Offers({ draft, update }: { draft: Overrides; update: Update }) {
  const [editing, setEditing] = useState<{ index: number | null; offer: OfferRule } | null>(null);
  const summary = (o: OfferRule) =>
    [
      o.type === 'percent' ? `${o.value}% off${o.maxDiscount ? ` (up to ${inr(o.maxDiscount)})` : ''}` : `${inr(o.value)} off`,
      o.minTickets ? `min ${o.minTickets} tickets` : '',
      o.weekdays?.length ? o.weekdays.map((d) => DAYS[d]).join('/') : '',
      o.beforeHour !== undefined ? `before ${o.beforeHour}:00` : '',
      o.firstBookingOnly ? 'first booking' : '',
      o.excludePremium ? 'not IMAX/4DX' : '',
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing({ index: null, offer: { ...BLANK_OFFER } })}>
          <Plus size={15} /> New offer
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {draft.offers.map((o, i) => (
          <div key={o.code + i} className={clsx('rounded-xl border border-line bg-panel p-4', !o.active && 'opacity-60')}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="font-mono text-sm font-semibold tracking-wider text-marquee">{o.code}</span>
                <div className="mt-0.5 font-medium">{o.title}</div>
                <div className="mt-1 text-xs text-muted">{summary(o)}</div>
              </div>
              <Toggle on={o.active} onChange={(v) => update((d) => void (d.offers[i].active = v))} />
            </div>
            <div className="mt-3 flex gap-3 text-xs">
              <button onClick={() => setEditing({ index: i, offer: structuredClone(o) })} className="font-medium text-muted hover:text-cream">
                Edit
              </button>
              <button onClick={() => update((d) => void d.offers.splice(i, 1))} className="font-medium text-muted hover:text-low">
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      <AnimatePresence>
        {editing && (
          <OfferEditor
            initial={editing.offer}
            onClose={() => setEditing(null)}
            onSave={(o) => {
              update((d) => {
                if (editing.index === null) d.offers.push(o);
                else d.offers[editing.index] = o;
              });
              setEditing(null);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function OfferEditor({ initial, onClose, onSave }: { initial: OfferRule; onClose: () => void; onSave: (o: OfferRule) => void }) {
  const [o, setO] = useState<OfferRule>(initial);
  const set = (patch: Partial<OfferRule>) => setO({ ...o, ...patch });
  const numOrUndef = (v: string) => (v === '' ? undefined : Number(v));
  return (
    <Drawer
      title={initial.code ? `Edit ${initial.code}` : 'New offer'}
      onClose={onClose}
      footer={
        <Button className="w-full" disabled={!o.code.trim() || !o.title.trim() || o.value <= 0} onClick={() => onSave({ ...o, code: o.code.toUpperCase().replace(/[^A-Z0-9]/g, '') })}>
          Save offer
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Code">
          <input className="field font-mono uppercase" value={o.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} placeholder="DIWALI150" />
        </Field>
        <Field label="Discount">
          <div className="flex gap-2">
            <select className="field !w-24" value={o.type} onChange={(e) => set({ type: e.target.value as OfferRule['type'] })}>
              <option value="flat">₹ off</option>
              <option value="percent">% off</option>
            </select>
            <input type="number" className="field" value={o.value} onChange={(e) => set({ value: Number(e.target.value) })} />
          </div>
        </Field>
      </div>
      <Field label="Title">
        <input className="field" value={o.title} onChange={(e) => set({ title: e.target.value })} placeholder="₹150 off this Diwali" />
      </Field>
      <Field label="Description">
        <input className="field" value={o.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      <Field label="Terms">
        <input className="field" value={o.terms} onChange={(e) => set({ terms: e.target.value })} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Max discount ₹" hint="For % offers">
          <input type="number" className="field" value={o.maxDiscount ?? ''} onChange={(e) => set({ maxDiscount: numOrUndef(e.target.value) })} />
        </Field>
        <Field label="Min tickets">
          <input type="number" className="field" value={o.minTickets ?? ''} onChange={(e) => set({ minTickets: numOrUndef(e.target.value) })} />
        </Field>
        <Field label="Show before (hour)">
          <input type="number" className="field" min={1} max={24} value={o.beforeHour ?? ''} onChange={(e) => set({ beforeHour: numOrUndef(e.target.value) })} />
        </Field>
      </div>
      <Field label="Only on these days" hint="Leave all off for every day">
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d, i) => {
            const on = o.weekdays?.includes(i) ?? false;
            return (
              <button
                key={d}
                type="button"
                onClick={() => set({ weekdays: on ? o.weekdays!.filter((x) => x !== i) : [...(o.weekdays ?? []), i].sort() })}
                className={clsx('h-8 w-11 rounded-md border text-xs', on ? 'border-marquee bg-marquee/10 text-marquee' : 'border-line text-muted')}
              >
                {d}
              </button>
            );
          })}
        </div>
      </Field>
      <div className="flex flex-wrap gap-6">
        <Toggle on={!!o.firstBookingOnly} onChange={(v) => set({ firstBookingOnly: v })} label="First booking only" />
        <Toggle on={!!o.excludePremium} onChange={(v) => set({ excludePremium: v })} label="Not on IMAX / 4DX" />
        <Toggle on={o.active} onChange={(v) => set({ active: v })} label="Active" />
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/*  Settings                                                           */
/* ------------------------------------------------------------------ */

function SettingsTab({ settings, update }: { settings: Settings; update: Update }) {
  const set = (patch: Partial<Settings>) => update((o) => void (o.settings = { ...o.settings, ...patch }));
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Booking">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Seats per booking" hint="1 to 20">
            <input type="number" min={1} max={20} className="field" value={settings.maxSeats} onChange={(e) => set({ maxSeats: Number(e.target.value) })} />
          </Field>
          <Field label="Seat hold (minutes)" hint="Time to finish payment">
            <input type="number" min={2} max={30} className="field" value={settings.holdMinutes} onChange={(e) => set({ holdMinutes: Number(e.target.value) })} />
          </Field>
          <Field label="Convenience fee per ticket (₹)">
            <input type="number" min={0} className="field" value={settings.convenienceFee} onChange={(e) => set({ convenienceFee: Number(e.target.value) })} />
          </Field>
          <Field label="GST on fee (%)">
            <input type="number" min={0} max={28} className="field" value={settings.gstPercent} onChange={(e) => set({ gstPercent: Number(e.target.value) })} />
          </Field>
        </div>
        <div className="mt-5">
          <Toggle on={settings.bookingsOpen} onChange={(v) => set({ bookingsOpen: v })} label={settings.bookingsOpen ? 'Bookings are open' : 'Bookings are paused'} />
        </div>
      </Card>
      <Card title="Announcement banner" sub="Shown at the top of every page. Leave empty to hide.">
        <Field label="Message">
          <input className="field" value={settings.announcement} maxLength={200} onChange={(e) => set({ announcement: e.target.value })} placeholder="Avengers: Doomsday advance bookings are open!" />
        </Field>
        <div className="mt-4 flex gap-2">
          {(['offer', 'info', 'alert'] as const).map((t) => (
            <button
              key={t}
              onClick={() => set({ announcementTone: t })}
              className={clsx('h-9 rounded-lg border px-3 text-sm capitalize', settings.announcementTone === t ? 'border-cream bg-cream text-canvas' : 'border-line text-muted')}
            >
              {t}
            </button>
          ))}
        </div>
        {settings.announcement && (
          <div
            className={clsx(
              'mt-4 rounded-lg px-4 py-2 text-center text-[13px] font-medium',
              settings.announcementTone === 'alert' ? 'bg-low/90 text-white' : settings.announcementTone === 'info' ? 'bg-panel-3 text-cream' : 'bg-marquee text-white',
            )}
          >
            {settings.announcement}
          </div>
        )}
      </Card>
    </div>
  );
}
