'use client';

import { useState } from 'react';
import { sortDayEntries } from '@/domain/entries';
import { formatDuration, formatTime, plural } from '@/domain/format';
import { categoryColor, entryActivityIds, entryLabel } from '@/domain/hierarchy';
import { formatAmount, measuresText } from '@/domain/goals';
import { rateSleep, SLEEP_TONE } from '@/domain/sleep';
import type { Goal, TimeEntry } from '@/domain/types';
import { useStore } from '@/state/store';
import { todayKey } from '@/domain/time';
import { Icon } from '../icons';
import { Dot, Empty, cx } from '../primitives';
import { useUI } from '../ui-context';


/** Dos nombres iguales (sin mayúsculas ni espacios). */
export const sameName = (a?: string, b?: string) => !!a && !!b && a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** Ficha compacta: 75 % nombre, 25 % duración. */
/** Duración del registro, o sus cantidades si no tiene tiempo (p. ej. "25 pages"). */
export const entryAmount = (e: TimeEntry, goals: Goal[]) =>
  [e.durationSeconds ? formatDuration(e.durationSeconds) : '', (e.measures && measuresText(e, goals)) || ''].filter(Boolean).join(' · ') ||
  (e.goalId ? 'Done' : formatDuration(0));

export function EntryChip({ entry }: { entry: TimeEntry }) {
  const { lookup, subsByEntry, snapshot } = useStore();
  const { openDetail } = useUI();
  const amount = entryAmount(entry, snapshot.goals);
  const color = categoryColor(lookup, entry.categoryId);
  const label = entryLabel(entry, subsByEntry.get(entry.id) ?? [], lookup);
  return (
    <button
      type="button"
      onClick={() => openDetail(entry.id)}
      title={`${label} · ${amount}`}
      className="flex h-11 w-full min-w-0 items-center gap-1 rounded-lg px-2 text-left text-[13px] font-medium transition-[filter] hover:brightness-95"
      style={{
        background: `color-mix(in srgb, ${color} 20%, rgb(var(--surface)))`,
        boxShadow: `inset 3px 0 0 ${color}`,
      }}
    >
      {entry.method === 'sleep' ? (
        <>
          <span className="min-w-0 flex-1 truncate pl-1">
            Sleep {formatDuration(entry.durationSeconds)}
          </span>
          <span className={cx('shrink-0 text-right text-xs font-semibold', SLEEP_TONE[rateSleep(entry.durationSeconds, entry.sleepQuality).label])}>
            {rateSleep(entry.durationSeconds, entry.sleepQuality).label}
          </span>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate pl-1">{label}</span>
          <span className="max-w-[45%] shrink-0 truncate whitespace-nowrap text-right text-xs tabular-nums text-muted">{amount}</span>
        </>
      )}
    </button>
  );
}

export function CategorySummary({ entries, title, compact }: { entries: TimeEntry[]; title?: string; compact?: boolean }) {
  const { lookup, snapshot } = useStore();
  const totals = new Map<string, number>();
  // Además del tiempo: cantidades (páginas, reps…) por unidad y veces sin tiempo ni cantidad.
  const amounts = new Map<string, Map<string, number>>();
  const times = new Map<string, number>();
  const goalsById = new Map(snapshot.goals.map((g) => [g.id, g]));
  for (const e of entries) {
    totals.set(e.categoryId, (totals.get(e.categoryId) ?? 0) + e.durationSeconds);
    const g = e.goalId ? goalsById.get(e.goalId) : undefined;
    const ms = e.measures ? Object.entries(e.measures).filter(([, v]) => v > 0) : [];
    if (g && ms.length) {
      const byUnit = amounts.get(e.categoryId) ?? new Map<string, number>();
      for (const [id, v] of ms) {
        const unit = g.metrics?.find((m) => m.id === id)?.unit;
        if (unit) byUnit.set(unit, (byUnit.get(unit) ?? 0) + v);
      }
      amounts.set(e.categoryId, byUnit);
    } else if (!e.durationSeconds) times.set(e.categoryId, (times.get(e.categoryId) ?? 0) + 1);
  }
  const rowText = (id: string, secs: number) =>
    [
      secs ? formatDuration(secs) : '',
      ...[...(amounts.get(id) ?? [])].map(([u, v]) => `${formatAmount(v)} ${u}`),
      times.get(id) ? plural(times.get(id)!, 'time') : '',
    ]
      .filter(Boolean)
      .join(' · ') || formatDuration(0);
  // La categoría del sueño, primero.
  const sleepCats = new Set(entries.filter((e) => e.method === 'sleep').map((e) => e.categoryId));
  const rows = [...totals].sort((a, b) => Number(sleepCats.has(b[0])) - Number(sleepCats.has(a[0])) || b[1] - a[1]);
  return (
    <div className="flex flex-col gap-2">
      {title && (
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No entries.</p>
      ) : (
        <ul className={cx('flex flex-col', compact ? 'gap-1' : 'gap-2')}>
          {rows.map(([id, s]) => (
            <li key={id} className="flex items-center gap-2 text-sm">
              <Dot color={categoryColor(lookup, id)} />
              <span className="min-w-0 flex-1 truncate">{lookup.category.get(id)?.name ?? '—'}</span>
              <span className="shrink-0 tabular-nums">{rowText(id, s)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Lista cronológica del día en tarjetas. */
export function DayList({ entries, date }: { entries: TimeEntry[]; date?: string }) {
  const { lookup, subsByEntry, snapshot } = useStore();
  const { openDetail } = useUI();
  const use24 = snapshot.settings.use24h;
  const ui = useUI();
  // El sueño siempre arriba: si falta, queda pendiente para meterlo con un toque.
  const sleepPending = !!date && date <= todayKey() && !entries.some((e) => e.method === 'sleep');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const sorted = sortDayEntries(entries);
  const groups: { key: string; entries: TimeEntry[] }[] = [];
  for (const e of sorted) {
    // Registros de un mismo track (p. ej. una sesión con valores por actividad) van juntos.
    const track = e.goalId ? snapshot.goals.find((g) => g.id === e.goalId && g.type === 'log') : undefined;
    const key = e.method === 'sleep' ? e.id : track ? `g:${track.id}` : e.activityId ? `a:${e.activityId}` : `c:${e.categoryId}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.entries.push(e);
    else groups.push({ key, entries: [e] });
  }
  const row = (e: TimeEntry) => {
    const subs = subsByEntry.get(e.id) ?? [];
    const color = categoryColor(lookup, e.categoryId);
    return (
        <button
          type="button"
          onClick={() => openDetail(e.id)}
          className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-left hover:bg-surface2"
        >
          <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: color }} />
          <span className="min-w-0 flex-1">
            {(() => {
              const range = e.startAt && e.endAt ? `${formatTime(e.startAt, use24)}–${formatTime(e.endAt, use24)}` : '';
              const goalName = e.goalId ? snapshot.goals.find((g) => g.id === e.goalId)?.name : '';
              const acts = entryActivityIds(e).map((id) => lookup.activity.get(id)?.name).filter(Boolean);
              const subNames = subs.map((x) => lookup.subactivity.get(x.subactivityId)?.name).filter(Boolean);
              // Varias actividades/subactividades: arriba el nombre general (track o categoría), abajo el detalle.
              const many = acts.length > 1 || subNames.length > 1;
              const title = e.method === 'sleep' ? 'Sleep' : many ? goalName || lookup.category.get(e.categoryId)?.name || entryLabel(e, subs, lookup) : entryLabel(e, subs, lookup);
              const detail = many ? [...acts, ...subNames].filter((n) => !sameName(n, title)).join(' · ') : '';
              // Sin repetir: si el objetivo se llama igual, no se muestra dos veces.
              const goal = !many && goalName && !sameName(goalName, title) ? goalName : '';
              const line = [goal, detail, range].filter(Boolean).join(' · ');
              return (
                <>
                  <span className="block truncate text-sm font-semibold">{title}</span>
                  {line ? <span className="block truncate text-xs tabular-nums text-muted">{line}</span> : null}
                </>
              );
            })()}

          </span>
          {e.method === 'sleep' ? (
            <span className="flex shrink-0 flex-col items-end">
              <span className="font-mono text-sm font-semibold tabular-nums">{formatDuration(e.durationSeconds)}</span>
              <span className={cx('text-xs font-semibold', SLEEP_TONE[rateSleep(e.durationSeconds, e.sleepQuality).label])}>
                {rateSleep(e.durationSeconds, e.sleepQuality).label}
                {e.sleepQuality ? <span className="font-normal text-muted"> · {e.sleepQuality}/5</span> : null}
              </span>
            </span>
          ) : (
            <span className="shrink-0 font-mono text-sm font-semibold tabular-nums">{entryAmount(e, snapshot.goals)}</span>
          )}
        </button>
    );
  };
  if (!entries.length && !sleepPending) return <Empty>No entries on this day.</Empty>;
  return (
    <ul className="flex flex-col gap-2">
      {sleepPending && (
        <li>
          <button
            type="button"
            onClick={() => ui.openSleepForm(undefined, date)}
            className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-dashed border-line bg-surface/70 px-3 py-2 text-left hover:bg-surface2"
          >
            <span className="h-9 w-1 shrink-0 rounded-full bg-line" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Sleep</span>
              <span className="block text-xs text-muted">Pending · tap to log</span>
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
              <Icon name="plus" size={18} />
            </span>
          </button>
        </li>
      )}
      {groups.map((grp) => {
        if (grp.entries.length === 1) return <li key={grp.entries[0].id}>{row(grp.entries[0])}</li>;
        // Varios registros de la misma actividad: una barrita con el total que se despliega.
        const first = grp.entries[0];
        const color = categoryColor(lookup, first.categoryId);
        const groupTrack = grp.key.startsWith('g:') ? snapshot.goals.find((g) => `g:${g.id}` === grp.key) : undefined;
        const title = groupTrack?.name || (first.activityId && lookup.activity.get(first.activityId)?.name) || lookup.category.get(first.categoryId)?.name || '—';
        const secs = grp.entries.reduce((a, e) => a + e.durationSeconds, 0);
        const byUnit = new Map<string, number>();
        for (const e of grp.entries) {
          const g = e.goalId ? snapshot.goals.find((x) => x.id === e.goalId) : undefined;
          for (const [id, v] of Object.entries(e.measures ?? {})) {
            const m = g?.metrics?.find((x) => x.id === id);
            const u = m?.unit;
            if (u && v > 0) byUnit.set(u, m?.agg === 'max' ? Math.max(byUnit.get(u) ?? 0, v) : (byUnit.get(u) ?? 0) + v);
          }
        }
        const total = [secs ? formatDuration(secs) : '', ...[...byUnit].map(([u, v]) => `${formatAmount(v)} ${u}`)].filter(Boolean).join(' · ') || plural(grp.entries.length, 'time');
        const isOpen = open.has(grp.key);
        return (
          <li key={grp.key} className="flex flex-col gap-1.5">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(grp.key)) n.delete(grp.key); else n.add(grp.key); return n; })}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-left hover:bg-surface2"
            >
              <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{title}</span>
                <span className="block truncate text-xs text-muted">
                  {[...new Set(grp.entries.flatMap((e) => (subsByEntry.get(e.id) ?? []).map((x) => lookup.subactivity.get(x.subactivityId)?.name ?? '')).filter(Boolean))].join(' · ') ||
                  [...new Set(grp.entries.map((e) => {
                    const l = entryLabel(e, subsByEntry.get(e.id) ?? [], lookup);
                    return l !== title ? l : (e.goalId && snapshot.goals.find((g) => g.id === e.goalId)?.name) || '';
                  }).filter((n) => n && n !== title))].join(' · ') || plural(grp.entries.length, 'entry', 'entries')}
                </span>
              </span>
              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums">{total}</span>
              <Icon name="down" size={16} className={cx('shrink-0 text-muted transition-transform', isOpen && 'rotate-180')} />
            </button>
            {isOpen && <ul className="ml-4 flex flex-col gap-1.5 border-l border-line pl-2">{grp.entries.map((e) => <li key={e.id}>{row(e)}</li>)}</ul>}
          </li>
        );
      })}
    </ul>
  );
}

export function groupByDate(entries: TimeEntry[]): Map<string, TimeEntry[]> {
  const m = new Map<string, TimeEntry[]>();
  for (const e of entries) {
    const l = m.get(e.date);
    if (l) l.push(e);
    else m.set(e.date, [e]);
  }
  return m;
}
