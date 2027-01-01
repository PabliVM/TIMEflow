'use client';

import { useState } from 'react';
import { quoteOfDay } from '@/domain/quotes';
import { useToday } from '../hooks';
import { IconButton } from '../primitives';

/** Frase motivadora del día, con opción de ver otra. */
export function QuoteCard({ compact }: { compact?: boolean }) {
  const today = useToday();
  const [offset, setOffset] = useState(0);
  if (compact)
    return (
      <figure className="flex items-center gap-3 rounded-2xl border border-line bg-surface/80 py-3 pl-4 pr-2 backdrop-blur">
        <blockquote className="min-w-0 flex-1 font-display text-base font-semibold leading-snug tracking-tight text-fg" style={{ textWrap: 'balance' }}>
          “{quoteOfDay(today, offset)}”
        </blockquote>
        <IconButton icon="restore" label="Show another line" onClick={() => setOffset(offset + 1)} />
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
