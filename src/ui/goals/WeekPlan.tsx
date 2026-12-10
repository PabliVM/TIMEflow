'use client';

import { useState } from 'react';
import { requestWeek } from '@/data/planner';
import { formatDuration } from '@/domain/format';
import { goalContribution } from '@/domain/goals';
import { goalPace } from '@/domain/plan';
import { uuid } from '@/domain/ids';
import { addDays, nowIso, startOfWeek } from '@/domain/time';
import type { Goal, WeekPlan } from '@/domain/types';
import { useStore } from '@/state/store';
import { useToday } from '../hooks';
import { Icon } from '../icons';
import { Button, cx } from '../primitives';

/** Plan de la semana actual del objetivo, si existe. */
export function currentWeek(goal: Goal, today: string, weekStartsOn: 0 | 1): WeekPlan | undefined {
  return goal.week?.weekStart === startOfWeek(today, weekStartsOn) ? goal.week : undefined;
}

/** Tareas concretas de esta semana, generadas con IA a partir de la semana anterior. */
export function WeekSection({ goal, onLog }: { goal: Goal; onLog: (activityId?: string) => void }) {
  const store = useStore();
  const { snapshot, lookup, subsByEntry } = store;
  const today = useToday();
  const ws = snapshot.settings.weekStartsOn;
  const weekStart = startOfWeek(today, ws);
  const week = currentWeek(goal, today, ws);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    setBusy(true);
    setError('');
    try {
      const prevStart = addDays(weekStart, -7);
      const prev = goal.week && goal.week.weekStart < weekStart ? goal.week : goal.lastWeek;
      const prevPlan = prev?.weekStart === prevStart ? prev : undefined;
      const links = snapshot.goalLinks.filter((l) => l.goalId === goal.id);
      const logged = snapshot.entries
        .filter((e) => e.date >= prevStart && e.date < weekStart && goalContribution(goal, links, e, subsByEntry.get(e.id) ?? []).matched)
        .map((e) => ({
          date: e.date,
          activity: [lookup.category.get(e.categoryId)?.name, e.activityId && lookup.activity.get(e.activityId)?.name].filter(Boolean).join(' › '),
          minutes: Math.round(e.durationSeconds / 60),
        }));
      const pace = goalPace(goal, links, snapshot.entries, subsByEntry, today, ws);
      const fmt = (v: number) => (pace?.unit === 'seconds' ? formatDuration(v) : `${Math.ceil(v)} sessions`);
      const res = await requestWeek({
        today,
        weekStart,
        goal: {
          name: goal.name,
          description: goal.description,
          type: goal.type,
          targetValue: goal.type === 'time' && goal.targetValue ? Math.round(goal.targetValue / 3600) : goal.targetValue,
          startDate: goal.startDate,
          targetDate: goal.targetDate,
          baseline: goal.baseline ?? '',
          milestones: (goal.milestones ?? []).map((m) => ({ name: m.name, achieved: !!m.achievedAt })),
          pendingMilestones: (goal.milestones ?? []).filter((m) => !m.achievedAt).map((m) => ({ name: m.name, targetDate: m.targetDate })),
        },
        routine: (goal.plan?.routine ?? []).map((r) => ({ title: r.title, timesPerWeek: r.timesPerWeek, minutes: r.minutes, activityId: r.activityId })),
        pace: pace ? { neededPerWeek: fmt(pace.perWeekNeeded), doneThisWeek: fmt(pace.doneThisWeek) } : null,
        lastWeek: { focus: prevPlan?.focus ?? '', tasks: (prevPlan?.tasks ?? []).map((t) => ({ title: t.title, done: t.done })), logged },
        activities: snapshot.activities
          .filter((a) => !a.archived)
          .map((a) => ({ id: a.id, path: `${lookup.category.get(a.categoryId)?.name ?? ''} › ${a.name}` })),
      });
      const next: WeekPlan = {
        weekStart,
        createdAt: nowIso(),
        feedback: res.feedback,
        focus: res.focus,
        tasks: res.tasks.map((t) => ({
          id: uuid(),
          title: t.title,
          minutes: Math.min(240, Math.max(5, Math.round(t.minutes))),
          day: t.day || 'Any',
          activityId: t.activity_id && lookup.activity.has(t.activity_id) ? t.activity_id : undefined,
          done: false,
        })),
      };
      await store.updateGoal(goal.id, { week: next, lastWeek: goal.week && goal.week.weekStart < weekStart ? goal.week : goal.lastWeek });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t plan this week.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) =>
    week && store.updateGoal(goal.id, { week: { ...week, tasks: week.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) } });

  const done = week?.tasks.filter((t) => t.done).length ?? 0;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted">This week</span>
        {week && <span className="text-xs tabular-nums text-muted">{done} / {week.tasks.length} done</span>}
      </div>
      {week ? (
        <>
          {week.feedback && <p className="text-sm text-muted">{week.feedback}</p>}
          <p className="text-sm font-semibold">{week.focus}</p>
          <ul className="flex flex-col gap-2">
            {week.tasks.map((t) => (
              <li key={t.id} className="flex items-start gap-3">
                <button
                  type="button"
                  aria-pressed={t.done}
                  aria-label={t.done ? `Mark “${t.title}” as not done` : `Mark “${t.title}” as done`}
                  onClick={() => toggle(t.id)}
                  className={cx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', t.done ? 'border-accent bg-accent text-accentfg' : 'border-line')}
                >
                  {t.done && <Icon name="check" size={16} />}
                </button>
                <span className="min-w-0 flex-1">
                  <span className={cx('block text-sm', t.done && 'text-muted line-through')}>{t.title}</span>
                  <span className="block text-xs text-muted">
                    {t.day} · {formatDuration(t.minutes * 60)}
                    {t.activityId && ` · ${lookup.activity.get(t.activityId)?.name ?? ''}`}
                  </span>
                </span>
                {!t.done && <Button icon="plus" className="min-h-9 px-3" onClick={() => onLog(t.activityId)}>Log</Button>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">Get 3–6 concrete tasks for this week, based on what you did last week and your next milestone.</p>
      )}
      <Button icon="target" variant={week ? 'secondary' : 'primary'} onClick={generate} disabled={busy}>
        {busy ? 'Planning… (up to a minute)' : week ? 'Replan this week' : 'Plan this week'}
      </Button>
      {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
