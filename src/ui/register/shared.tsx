'use client';

import { sortDayEntries } from '@/domain/entries';
import { formatDuration, formatTime, plural } from '@/domain/format';
import { categoryColor, entryLabel } from '@/domain/hierarchy';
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
      {sortDayEntries(entries).map((e) => {
        const subs = subsByEntry.get(e.id) ?? [];
        const color = categoryColor(lookup, e.categoryId);
        return (
          <li key={e.id}>
            <button
              type="button"
              onClick={() => openDetail(e.id)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-left hover:bg-surface2"
            >
              <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{e.method === 'sleep' ? 'Sleep' : entryLabel(e, subs, lookup)}</span>
                {(() => {
                  const range = e.startAt && e.endAt ? `${formatTime(e.startAt, use24)}–${formatTime(e.endAt, use24)}` : '';
                  const extra = subs.length > 1 ? subs.map((x) => lookup.subactivity.get(x.subactivityId)?.name).join(' · ') : '';
                  const goalName = e.goalId ? snapshot.goals.find((g) => g.id === e.goalId)?.name : '';
                  // Sin repetir: si el objetivo se llama igual que la actividad, no se muestra dos veces.
                  const goal = goalName && !sameName(goalName, entryLabel(e, subs, lookup)) ? goalName : '';
                  const line = [goal, extra, range].filter(Boolean).join(' · ');
                  return line ? <span className="block truncate text-xs tabular-nums text-muted">{line}</span> : null;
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
