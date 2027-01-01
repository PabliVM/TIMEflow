'use client';

import { formatDate, formatDuration, plural } from '@/domain/format';
import { cadenceStatus, formatAmount, goalDays, goalProgress, metricTotals, milestoneCount, primaryMetric, timesSince } from '@/domain/goals';
import { categoryColor } from '@/domain/hierarchy';
import { formatPaceValue, goalPace } from '@/domain/plan';
import type { Goal } from '@/domain/types';
import { startOfWeek } from '@/domain/time';
import { useStore } from '@/state/store';
import { CadencePill, PacePill } from '../goals/GoalPlan';
import { currentWeek } from '../goals/WeekPlan';
import { useToday } from '../hooks';
import { Icon } from '../icons';
import { Button, ProgressBar } from '../primitives';
import { useUI } from '../ui-context';

const goTargets = () => {
  location.hash = 'objetivos';
};

const byDeadline = (a: Goal, b: Goal) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999') || a.createdAt.localeCompare(b.createdAt);

/** Seguimiento de objetivos en la pantalla principal. */
export function TargetsStrip() {
  const { snapshot, subsByEntry, lookup } = useStore();
  const ui = useUI();
  const today = useToday();
  const goals = snapshot.goals.filter((g) => !g.archived && g.status !== 'achieved').sort(byDeadline);

  if (!goals.length)
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pl-4 text-sm">
        <Icon name="target" size={18} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1">Set a target and get a plan to reach it.</span>
        <Button onClick={goTargets}>Set a goal</Button>
      </div>
    );

  return (
    <section className="rounded-2xl border border-line bg-surface p-3">
      <header className="flex items-center gap-2 px-1 pb-2">
        <Icon name="target" size={18} className="text-accent" />
        <h2 className="flex-1 font-display text-base font-semibold">Targets</h2>
        <button type="button" onClick={goTargets} className="min-h-9 rounded-lg px-2 text-sm font-semibold text-accent">
          All targets
        </button>
      </header>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {goals.slice(0, 3).map((g) => {
          const links = snapshot.goalLinks.filter((l) => l.goalId === g.id);
          const p = goalProgress(g, links, snapshot.entries, subsByEntry);
          const pace = goalPace(g, links, snapshot.entries, subsByEntry, today, snapshot.settings.weekStartsOn);
          const m = milestoneCount(g);
          const next = (g.milestones ?? []).filter((x) => !x.achievedAt).sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'))[0];
          const ratio = g.type === 'result' ? (m.total ? m.done / m.total : 0) : (p.ratio ?? 0);
          const week = currentWeek(g, today, snapshot.settings.weekStartsOn);
          const ws0 = startOfWeek(today, snapshot.settings.weekStartsOn);
          const weekEntries = [...p.byDate].filter(([d]) => d >= ws0);
          const gDays = g.type === 'log' ? goalDays(g, links, snapshot.entries, subsByEntry) : new Map();
          const cadence = g.type === 'log' ? cadenceStatus(g, gDays, today, snapshot.settings.weekStartsOn) : null;
          const weekSecs = weekEntries.reduce((a, [, v]) => a + v.seconds, 0);
          const nextTask = week?.tasks.find((t) => !t.done);
          return (
            <li key={g.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-line p-3">
              <div className="flex items-center gap-2">
                {g.categoryId && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(lookup, g.categoryId) }} />}
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{g.name}</span>
                {pace && <PacePill onTrack={pace.onTrack} />}
                {cadence && <CadencePill count={cadence.count} times={cadence.times} />}
              </div>
              {g.type !== 'log' && <ProgressBar ratio={ratio} />}
              {week && (
                <p className="truncate text-xs">
                  <span className="font-semibold tabular-nums">{week.tasks.filter((t) => t.done).length}/{week.tasks.length} tasks</span>
                  {nextTask && <span className="text-muted"> · Next: {nextTask.title}</span>}
                </p>
              )}
              <p className="truncate text-xs text-muted">
                {pace
                  ? `This week ${formatPaceValue(pace.doneThisWeek, pace)} of ${formatPaceValue(pace.perWeekNeeded, pace)}`
                  : next
                    ? `Next: ${next.name}${next.targetDate ? ` · ${formatDate(next.targetDate, { day: 'numeric', month: 'short' })}` : ''}`
                    : m.total
                      ? `${m.done} / ${plural(m.total, 'milestone')}`
                      : g.type === 'amount'
                        ? `${formatAmount(p.amount)} / ${formatAmount(g.targetValue ?? 0)} ${primaryMetric(g)?.unit ?? ''} · ${formatAmount(Math.max(0, (g.targetValue ?? 0) - p.amount))} left`
                        : g.type === 'log'
                        ? [cadence ? `${cadence.label} ${cadence.count}/${plural(cadence.times, 'time')}` : `This week ${plural(timesSince(gDays, ws0), 'time')}`, weekSecs ? formatDuration(weekSecs) : '', ...metricTotals(g, snapshot.entries, ws0).filter((t) => t.thisWeek).map((t) => `${formatAmount(t.thisWeek)} ${t.metric.unit}`)].filter(Boolean).join(' · ')
                        : `${formatDuration(p.seconds)} · ${plural(p.count, 'session')}`}
              </p>
              <div className="flex gap-2">
                <Button icon="plus" className="min-h-9 flex-1 px-3" onClick={() => ui.openQuickLog({ goalId: g.id, activityId: nextTask?.activityId })}>
                  Log
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
