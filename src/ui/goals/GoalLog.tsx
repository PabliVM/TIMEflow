'use client';

import { useMemo, useState } from 'react';
import { formatDate, formatDayLong, formatDuration, plural } from '@/domain/format';
import { cadenceStatus, currentStreak, formatAmount, goalDays, measuresText, metricTotals, timesSince } from '@/domain/goals';
import { entryLabel } from '@/domain/hierarchy';
import { addDays, parseDateKey, rangeKeys, startOfWeek } from '@/domain/time';
import type { Goal } from '@/domain/types';
import { useStore } from '@/state/store';
import { useToday } from '../hooks';
import { Card, Empty, ProgressBar, cx } from '../primitives';
import { useUI } from '../ui-context';

const WEEKS = 5;

/** Qué días se trabajó el objetivo y cuánto: calendario, racha, totales de medidas y lista diaria. */
export function GoalLogCard({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { snapshot, subsByEntry, lookup } = useStore();
  const ui = useUI();
  const today = useToday();
  const ws = snapshot.settings.weekStartsOn;
  const [selected, setSelected] = useState<string | null>(null);

  const days = useMemo(
    () => goalDays(goal, snapshot.goalLinks.filter((l) => l.goalId === goal.id), snapshot.entries, subsByEntry),
    [goal, snapshot.goalLinks, snapshot.entries, subsByEntry],
  );
  const weekStart = startOfWeek(today, ws);
  const gridStart = addDays(weekStart, -7 * (WEEKS - 1));
  const grid = rangeKeys(gridStart, addDays(weekStart, 6));
  const max = Math.max(1, ...grid.map((d) => days.get(d)?.seconds ?? 0));
  const streak = currentStreak(new Set(days.keys()), today);
  const weekDays = rangeKeys(weekStart, today).filter((d) => days.has(d));
  const weekSeconds = weekDays.reduce((a, d) => a + (days.get(d)?.seconds ?? 0), 0);
  const totals = metricTotals(goal, snapshot.entries, weekStart);
  const list = [...days.keys()].sort((a, b) => b.localeCompare(a));
  const shown = selected ? list.filter((d) => d === selected) : list.slice(0, 10);

  // Objetivos que cuentan veces: intensidad por número de veces; el resto, por tiempo.
  const counting = goal.type === 'log' || goal.type === 'frequency';
  const cadence = cadenceStatus(goal, days, today, ws);
  const maxCount = Math.max(1, ...grid.map((d) => days.get(d)?.entries.length ?? 0));
  const level = (s: number, n: number) =>
    n === 0 ? 0 : counting ? 0.3 + 0.7 * Math.min(1, n / maxCount) : s <= 0 ? 0.25 : 0.25 + 0.75 * Math.min(1, s / max);

  return (
    <Card title="Daily log">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface2 p-2">
            <div className="text-xs text-muted">Streak</div>
            <div className="font-mono text-lg font-semibold tabular-nums">{plural(streak, 'day')}</div>
          </div>
          {counting ? (
            <>
              <div className={cx('rounded-xl p-2', cadence?.met ? 'bg-accent/15' : 'bg-surface2')}>
                <div className="text-xs text-muted">{cadence ? cadence.label : 'This week'}</div>
                <div className="font-mono text-lg font-semibold tabular-nums">{cadence ? `${cadence.count}/${cadence.times}` : plural(timesSince(days, weekStart), 'time')}</div>
              </div>
              <div className="rounded-xl bg-surface2 p-2">
                <div className="text-xs text-muted">Total</div>
                <div className="font-mono text-lg font-semibold tabular-nums">{plural(timesSince(days), 'time')}</div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-surface2 p-2">
                <div className="text-xs text-muted">This week</div>
                <div className="font-mono text-lg font-semibold tabular-nums">{weekDays.length}/7</div>
              </div>
              <div className="rounded-xl bg-surface2 p-2">
                <div className="text-xs text-muted">Time this week</div>
                <div className="font-mono text-lg font-semibold tabular-nums">{formatDuration(weekSeconds)}</div>
              </div>
            </>
          )}
        </div>

        <div>
          <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] font-semibold uppercase text-muted">
            {grid.slice(0, 7).map((d) => (
              <span key={d}>{formatDate(d, { weekday: 'short' }).slice(0, 2)}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((d) => {
              const info = days.get(d);
              const future = d > today;
              const alpha = level(info?.seconds ?? 0, info?.entries.length ?? 0);
              return (
                <button
                  key={d}
                  type="button"
                  disabled={future}
                  onClick={() => setSelected(selected === d ? null : d)}
                  aria-pressed={selected === d}
                  title={`${formatDayLong(d)}: ${info ? `${plural(info.entries.length, 'time')}${info.seconds ? ` · ${formatDuration(info.seconds)}` : ''}` : 'nothing logged'}`}
                  className={cx(
                    'flex aspect-square min-h-9 flex-col items-center justify-center rounded-lg text-xs tabular-nums transition-colors',
                    future ? 'opacity-30' : 'hover:ring-1 hover:ring-accent',
                    d === today && 'ring-2 ring-accent',
                    selected === d && 'ring-2 ring-fg',
                    alpha > 0.6 ? 'font-semibold text-accentfg' : 'text-fg',
                  )}
                  style={{ background: alpha ? `rgb(var(--accent) / ${alpha})` : 'rgb(var(--surface-2))' }}
                >
                  {parseDateKey(d).getDate()}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted">Darker means {counting ? 'more times' : 'more time'}. Tap a day to see what you did.</p>
        </div>

        {totals.length > 0 && (
          <div className="flex flex-col gap-2">
            {totals.map(({ metric, total, thisWeek }) => (
              <div key={metric.id} className="flex flex-col gap-1 text-sm">
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{metric.name}</span>
                  <span className="tabular-nums text-muted">+{formatAmount(thisWeek)} this week</span>
                  <span className="font-semibold tabular-nums">
                    {formatAmount(total)}
                    {metric.target ? ` / ${formatAmount(metric.target)}` : ''} {metric.unit}
                  </span>
                </div>
                {!!metric.target && <ProgressBar ratio={total / metric.target} />}
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted">{selected ? formatDayLong(selected) : 'Recent days'}</span>
            {selected && (
              <button type="button" className="text-xs font-semibold text-accent" onClick={() => setSelected(null)}>
                Show all
              </button>
            )}
          </div>
          {!shown.length ? (
            <Empty>{selected ? 'Nothing logged this day.' : 'Nothing logged yet. Use Log session to add your first day.'}</Empty>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.map((d) => {
                const info = days.get(d)!;
                return (
                  <li key={d} className="rounded-xl border border-line p-3">
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold first-letter:uppercase">{formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                      <span className="font-mono text-sm font-semibold tabular-nums">{info.seconds ? formatDuration(info.seconds) : plural(info.entries.length, 'time')}</span>
                    </div>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {info.entries.map((e) => (
                        <li key={e.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              ui.openDetail(e.id);
                            }}
                            className="flex w-full items-baseline gap-2 text-left text-xs text-muted hover:text-fg"
                          >
                            <span className="min-w-0 flex-1 truncate">{entryLabel(e, subsByEntry.get(e.id) ?? [], lookup)}</span>
                            <span className="shrink-0 tabular-nums">{[e.durationSeconds ? formatDuration(e.durationSeconds) : '', measuresText(e, snapshot.goals)].filter(Boolean).join(' · ')}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
