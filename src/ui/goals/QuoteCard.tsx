'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { quoteOfDay } from '@/domain/quotes';
import { useToday } from '../hooks';
import { Icon } from '../icons';
import { IconButton } from '../primitives';

/** Frase motivadora del día, con opción de ver otra. */
export function QuoteCard({ compact }: { compact?: boolean }) {
  const today = useToday();
  const [offset, setOffset] = useState(0);
  // Hueco fijo (2 líneas a 1.9rem): la letra se encoge para que quepa; el hueco nunca cambia.
  const ref = useRef<HTMLQuoteElement>(null);
  const [size, setSize] = useState(1.9);
  const text = quoteOfDay(today, offset);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      let s = 1.9;
      el.style.fontSize = `${s}rem`;
      const box = el.parentElement!.clientHeight;
      while (s > 0.8 && el.getBoundingClientRect().height > box + 1) {
        s = Math.round((s - 0.05) * 100) / 100;
        el.style.fontSize = `${s}rem`;
      }
      setSize(s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement!);
    return () => ro.disconnect();
  }, [text]);
  if (compact)
    return (
      <figure className="relative rounded-3xl border border-line bg-surface/80 px-4 pb-7 pt-4 backdrop-blur md:px-8">
        <div className="flex h-[4.75rem] items-center overflow-hidden">
          <blockquote ref={ref} className="font-display font-semibold leading-tight tracking-tight text-fg" style={{ fontSize: `${size}rem` }}>
            “{quoteOfDay(today, offset)}”
          </blockquote>
        </div>
        <button
          type="button"
          aria-label="Show another line"
          onClick={() => setOffset(offset + 1)}
          className="absolute bottom-1 right-2 grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-surface2"
        >
          <Icon name="restore" size={14} />
        </button>
      </figure>
    );
  return (
    <figure className="flex min-h-48 flex-col justify-center gap-4 rounded-3xl border border-line bg-surface/80 px-6 py-8 backdrop-blur md:px-10">
      <span className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Today’s line</span>
      <blockquote className="font-display text-2xl font-semibold leading-snug tracking-tight text-fg md:text-3xl" style={{ textWrap: 'balance' }}>
        “{quoteOfDay(today, offset)}”
      </blockquote>
      <div className="flex justify-end">
        <IconButton icon="restore" label="Show another line" variant="secondary" onClick={() => setOffset(offset + 1)} />
      </div>
    </figure>
  );
}
