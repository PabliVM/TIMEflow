'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import type { IconName } from './icons';
import { cx } from './primitives';
import { useUI } from './ui-context';

/** Botón "New" con menú: registrar tiempo o crear objetivo. */
export function NewMenu({ variant }: { variant: 'sidebar' | 'fab' }) {
  const ui = useUI();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const items: { label: string; hint: string; icon: IconName; run: () => void }[] = [
    { label: 'Log time', hint: 'Duration, time range or timer', icon: 'timer', run: () => ui.openEntryForm({}) },
    { label: 'New goal', hint: 'Target, milestones and plan', icon: 'target', run: () => ui.setGoalFormOpen(true) },
  ];

  return (
    <div ref={ref} className={cx('relative', variant === 'fab' && 'ml-auto')}>
      {variant === 'sidebar' ? (
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accentfg"
        >
          <Icon name="plus" size={18} /> New
        </button>
      ) : (
        <button
          type="button"
          aria-label="New"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accentfg shadow-lg shadow-accent/30"
        >
          <Icon name="plus" size={26} className={cx('transition-transform', open && 'rotate-45')} />
        </button>
      )}
      {open && (
        <div
          role="menu"
          className={cx(
            'absolute z-50 w-64 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-xl animate-fade',
            variant === 'sidebar' ? 'left-0 top-full mt-2' : 'bottom-full right-0 mb-2',
          )}
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.run();
              }}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface2"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Icon name={it.icon} size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{it.label}</span>
                <span className="block truncate text-xs text-muted">{it.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
