'use client';

import { useState } from 'react';
import { formatDate, formatDuration, plural } from '@/domain/format';
import { cadenceStatus, formatAmount, goalDays, goalMetrics, goalProgress, hasNumericTarget, metricTotals, milestoneCount, primaryMetric, timesSince } from '@/domain/goals';
import { categoryColor } from '@/domain/hierarchy';
import { formatPaceValue, goalPace } from '@/domain/plan';
import type { Goal } from '@/domain/types';
import { startOfWeek } from '@/domain/time';
import { useStore } from '@/state/store';
import { CadencePill, PacePill } from '../goals/GoalPlan';
import { currentWeek } from '../goals/WeekPlan';
import { useToday } from '../hooks';
import { Icon } from '../icons';
import { Button, ProgressBar, cx } from '../primitives';
import { useUI } from '../ui-context';

const goTargets = () => {
  location.hash = 'objetivos';
};

const byDeadline = (a: Goal, b: Goal) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999') || a.createdAt.localeCompare(b.createdAt);

/** Seguimiento de objetivos en la pantalla principal: solo los trabajados en el periodo visible. */
export function TargetsStrip({ from, to, label, logDate, period }: { from: string; to: string; label: string; logDate: string; period: 'day' | 'week' | 'month' }) {
  const { snapshot, subsByEntry, lookup } = useStore();
  const ui = useUI();
  const today = useToday();
  const [picker, setPicker] = useState(false);
  const active = snapshot.goals.filter((g) => !g.archived && g.status !== 'achieved').sort(byDeadline);
  const goals = active.filter((g) => {
    const links = snapshot.goalLinks.filter((l) => l.goalId === g.id);
    return [...goalProgress(g, links, snapshot.entries, subsByEntry).byDate.keys()].some((d) => d >= from && d <= to);
  });


  if (!active.length)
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
        <button
          type="button"
          aria-expanded={picker}
          onClick={() => setPicker(!picker)}
          className="flex min-h-9 items-center gap-1 rounded-lg bg-accent/10 px-3 text-sm font-semibold text-accent"
        >
          <Icon name="plus" size={14} /> Log
          <Icon name="down" size={14} className={cx('transition-transform', picker && 'rotate-180')} />
        </button>
      </header>
      {picker && (
        <ul aria-label="Your targets" className="mb-2 flex flex-col gap-1 rounded-xl bg-surface2 p-1">
          {active.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => {
                  setPicker(false);
                  ui.openQuickLog({ goalId: g.id, date: logDate });
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium hover:bg-surface"
              >
                {(g.logCategoryId ?? g.categoryId) && (
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(lookup, (g.logCategoryId ?? g.categoryId)!) }} />
                )}
                <span className="min-w-0 flex-1 truncate">{g.name}</span>
                <Icon name="plus" size={14} className="shrink-0 text-muted" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={goTargets} className="min-h-10 w-full rounded-lg px-3 text-left text-xs font-semibold text-accent">
              All targets →
            </button>
          </li>
        </ul>
      )}
      {!goals.length && !picker && <p className="px-1 text-xs text-muted">Nothing logged for your targets {label}. Tap Log to add.</p>}
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {goals.map((g) => {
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
          // Lo hecho en el periodo visible (día o mes); en semana se usa el resumen semanal.
          const inPeriod = [...p.byDate].filter(([d]) => d >= from && d <= to);
          const perSecs = inPeriod.reduce((a, [, v]) => a + v.seconds, 0);
          const perCount = inPeriod.reduce((a, [, v]) => a + v.count, 0);
          const perMeasures = new Map<string, number>();
          for (const e of snapshot.entries) {
            if (e.goalId !== g.id || e.date < from || e.date > to || !e.measures) continue;
            for (const [k, v] of Object.entries(e.measures)) perMeasures.set(k, (perMeasures.get(k) ?? 0) + v);
          }
          const periodName = label.charAt(0).toUpperCase() + label.slice(1);
          const periodText = [
            ...goalMetrics(g).filter((x) => perMeasures.get(x.id)).map((x) => `${formatAmount(perMeasures.get(x.id)!)} ${x.unit}`),
            g.type === 'log' || g.type === 'frequency' ? plural(perCount, g.type === 'log' ? 'time' : 'session') : '',
            perSecs ? formatDuration(perSecs) : '',
          ].filter(Boolean).join(' · ');
          const total =
            g.type === 'amount'
              ? `${formatAmount(p.amount)} / ${formatAmount(g.targetValue ?? 0)} ${primaryMetric(g)?.unit ?? ''}`
              : hasNumericTarget(g) && p.ratio !== null
                ? `${Math.round((p.ratio ?? 0) * 100)}% overall`
                : '';
          // Actividad en la que se registra (o categoría), encima del nombre del objetivo.
          const whereCat = g.logCategoryId ?? g.categoryId;
          const whereAct = g.logActivityId ? lookup.activity.get(g.logActivityId)?.name : undefined;
          const where = whereAct ?? (whereCat ? lookup.category.get(whereCat)?.name : undefined);
          const summary = period !== 'week'
            ? [`${periodName}: ${periodText || 'nothing yet'}`, total].filter(Boolean).join(' · ')
            : pace
            ? `This week ${formatPaceValue(pace.doneThisWeek, pace)} of ${formatPaceValue(pace.perWeekNeeded, pace)}`
            : next
              ? `Next: ${next.name}${next.targetDate ? ` · ${formatDate(next.targetDate, { day: 'numeric', month: 'short' })}` : ''}`
              : m.total
                ? `${m.done} / ${plural(m.total, 'milestone')}`
                : g.type === 'amount'
                  ? `${formatAmount(p.amount)} / ${formatAmount(g.targetValue ?? 0)} ${primaryMetric(g)?.unit ?? ''} · ${formatAmount(Math.max(0, (g.targetValue ?? 0) - p.amount))} left`
                  : g.type === 'log'
                    ? [cadence ? `${cadence.label} ${cadence.count}/${plural(cadence.times, 'time')}` : `This week ${plural(timesSince(gDays, ws0), 'time')}`, weekSecs ? formatDuration(weekSecs) : '', ...metricTotals(g, snapshot.entries, ws0).filter((t) => t.thisWeek).map((t) => `${formatAmount(t.thisWeek)} ${t.metric.unit}`)].filter(Boolean).join(' · ')
                    : `${formatDuration(p.seconds)} · ${plural(p.count, 'session')}`;
          return (
            <li key={g.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-line py-2 pl-3 pr-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {where && (
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(lookup, whereCat!) }} />
                    <span className="truncate">{where}</span>
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{g.name}</span>
                  {pace && period === 'week' && <PacePill onTrack={pace.onTrack} />}
                  {cadence && (period === 'week' ? cadence.per === 'week' : cadence.per === period) && <CadencePill count={cadence.count} times={cadence.times} />}
                </div>
                {g.type !== 'log' && <ProgressBar ratio={ratio} />}
                <p className="truncate text-xs text-muted">
                  {period === 'week' && week && nextTask ? `Next: ${nextTask.title}` : summary}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Log ${g.name}`}
                onClick={() => ui.openQuickLog({ goalId: g.id, activityId: nextTask?.activityId, date: logDate })}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/15 text-accent hover:bg-accent/25"
              >
                <Icon name="plus" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
