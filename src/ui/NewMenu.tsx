'use client';

import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/state/store';
import { Icon } from './icons';
import type { IconName } from './icons';
import { cx } from './primitives';
import { useUI } from './ui-context';

/** Botón "New": Target (objetivos activos) y Track (tracks y New track). Los objetivos se crean en la pestaña Targets. */
export function NewMenu({ variant }: { variant: 'sidebar' | 'fab' }) {
  const ui = useUI();
  const { snapshot, lookup } = useStore();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<'targets' | 'tracks' | null>(null);
  const [query, setQuery] = useState('');
  // Objetivos activos, los usados más recientemente primero.
  const lastUse = new Map<string, string>();
  for (const e of snapshot.entries) if (e.goalId && (lastUse.get(e.goalId) ?? '') < e.date) lastUse.set(e.goalId, e.date);
  const active = snapshot.goals
    .filter((g) => !g.archived && g.status !== 'achieved')
    .sort((a, b) => (lastUse.get(b.id) ?? '').localeCompare(lastUse.get(a.id) ?? '') || a.name.localeCompare(b.name));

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

  const groups: { key: 'targets' | 'tracks'; label: string; hint: string; icon: IconName; goals: typeof active }[] = [
    { key: 'targets', label: 'Target', hint: 'Log for one of your active targets', icon: 'target', goals: active.filter((g) => g.type !== 'log') },
    { key: 'tracks', label: 'Track', hint: 'Log something you count', icon: 'flame', goals: active.filter((g) => g.type === 'log') },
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
            'absolute z-50 max-h-[70vh] w-72 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-xl animate-fade',
            variant === 'sidebar' ? 'left-0 top-full mt-2' : 'bottom-full right-0 mb-2',
          )}
        >
          {groups.map((grp) => (
            <div key={grp.key}>
              <button
                type="button"
                role="menuitem"
                aria-expanded={section === grp.key}
                onClick={() => {
                  // Track: abre directamente el formulario (el último track usado, o uno nuevo).
                  if (grp.key === 'tracks') {
                    setOpen(false);
                    if (grp.goals.length) ui.openQuickLog({ goalId: grp.goals[0].id });
                    else ui.setGoalFormOpen('log');
                    return;
                  }
                  setSection(section === grp.key ? null : grp.key);
                  setQuery('');
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface2"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <Icon name={grp.icon} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{grp.label}</span>
                  <span className="block truncate text-xs text-muted">{grp.hint}</span>
                </span>
                {grp.key === 'targets' && <Icon name="down" size={16} className={cx('shrink-0 text-muted transition-transform', section === grp.key && 'rotate-180')} />}
              </button>
              {section === grp.key && (
                <div className="mb-1 ml-6 flex flex-col border-l border-line pl-2">
                  {grp.goals.length > 6 && (
                    <input
                      aria-label={`Search ${grp.label.toLowerCase()}s`}
                      placeholder="Search…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      className="mx-1 my-1 min-h-10 rounded-lg border border-line bg-surface2 px-3 text-sm outline-none focus:border-accent"
                    />
                  )}
                  {grp.goals.filter((g) => !query.trim() || g.name.toLowerCase().includes(query.trim().toLowerCase())).map((g) => {
                    const cat = g.logCategoryId ?? g.categoryId;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpen(false);
                          ui.openQuickLog({ goalId: g.id });
                        }}
                        className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface2"
                      >
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cat ? lookup.category.get(cat)?.color : 'rgb(var(--accent))' }} />
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{g.name}</span>
                        <Icon name="plus" size={16} className="shrink-0 text-muted" />
                      </button>
                    );
                  })}
                  {grp.key === 'tracks' ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        ui.setGoalFormOpen('log');
                      }}
                      className="min-h-11 rounded-xl px-3 text-left text-sm font-semibold text-accent hover:bg-surface2"
                    >
                      + New track
                    </button>
                  ) : (
                    !grp.goals.length && <p className="px-3 py-2 text-xs text-muted">No targets yet. Create one in the Targets tab.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
