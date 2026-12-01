'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader2, ShieldCheck } from 'lucide-react';

const LEN = 4;

export function AdminLogin() {
  const router = useRouter();
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const submit = async (code: string) => {
    setBusy(true);
    setError('');
    const res = await fetch('/api/admin/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    if (res.ok) {
      router.refresh();
      return;
    }
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    setError(j.error ?? 'Could not sign in');
    setDigits(Array(LEN).fill(''));
    refs.current[0]?.focus();
  };

  const set = (i: number, v: string) => {
    const clean = v.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[i] = '';
      setDigits(next);
      return;
    }
    // Typing or pasting several digits fills the following boxes
    const next = [...digits];
    clean.split('').forEach((d, k) => {
      if (i + k < LEN) next[i + k] = d;
    });
    setDigits(next);
    const filled = next.join('');
    if (filled.length === LEN) submit(filled);
    else refs.current[Math.min(LEN - 1, i + clean.length)]?.focus();
  };

  return (
    <div className="grid min-h-[75vh] place-items-center px-4">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm rounded-2xl border border-line bg-panel p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-marquee/15 text-marquee">
          <ShieldCheck size={22} />
        </span>
        <h1 className="mt-4 text-xl font-semibold">TicketX admin</h1>
        <p className="mt-1 text-sm text-muted">Enter the admin code to continue</p>
        <motion.div className="mt-6 flex justify-center gap-3" animate={error ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }} transition={{ duration: 0.35 }}>
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              value={d}
              onChange={(e) => set(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus();
              }}
              inputMode="numeric"
              type="password"
              autoFocus={i === 0}
              autoComplete="off"
              aria-label={`Digit ${i + 1}`}
              disabled={busy}
              className="h-14 w-12 rounded-xl border border-line-strong bg-canvas text-center text-2xl font-semibold outline-none transition-colors focus:border-marquee"
            />
          ))}
        </motion.div>
        <div className="mt-4 h-5 text-sm">
          {busy ? (
            <span className="inline-flex items-center gap-2 text-muted">
              <Loader2 size={14} className="animate-spin" /> Checking…
            </span>
          ) : (
            error && <span className="text-low">{error}</span>
          )}
        </div>
      </motion.div>
    </div>
  );
}
