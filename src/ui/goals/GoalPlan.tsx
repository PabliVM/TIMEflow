'use client';

import { useState } from 'react';
import { requestPlan } from '@/data/planner';
import { formatDate, formatDuration, plural } from '@/domain/format';
import { goalProgress } from '@/domain/goals';
import { formatPaceValue, goalPace, planWeeklyMinutes } from '@/domain/plan';
import type { PlanResponse } from '@/domain/plan';
import { uuid } from '@/domain/ids';
import { nowIso } from '@/domain/time';
import type { Goal, GoalPlan as Plan } from '@/domain/types';
import { useStore } from '@/state/store';
import { useToday } from '../hooks';
import { Icon } from '../icons';
import { Button, Card, Field, Textarea, cx } from '../primitives';
import { useUI } from '../ui-context';
import { WeekSection } from './WeekPlan';

export function PacePill({ onTrack }: { onTrack: boolean }) {
  return (
    <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', onTrack ? 'bg-accent/15 text-accent' : 'bg-warn/15 text-warn')}>
      {onTrack ? 'On track' : 'Behind'}
    </span>
  );
}


/** Frecuencia de un Just track: "Done" o "2 to go" en el periodo actual. */
export function CadencePill({ count, times }: { count: number; times: number }) {
  const met = count >= times;
  return (
    <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', met ? 'bg-accent/15 text-accent' : 'bg-surface2 text-muted')}>
      {met ? 'Done' : `${times - count} to go`}
    </span>
  );
}

/** Ritmo necesario vs. hecho esta semana (objetivos de tiempo o frecuencia con fecha). */
export function PaceSummary({ goal }: { goal: Goal }) {
  const { snapshot, subsByEntry } = useStore();
  const today = useToday();
  const pace = goalPace(goal, snapshot.goalLinks.filter((l) => l.goalId === goal.id), snapshot.entries, subsByEntry, today, snapshot.settings.weekStartsOn);
  if (!pace) return null;
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-surface2 p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-semibold">This week</span>
        <PacePill onTrack={pace.onTrack} />
      </div>
      <p className="tabular-nums">
        {formatPaceValue(pace.doneThisWeek, pace)} done of <strong>{formatPaceValue(pace.perWeekNeeded, pace)}</strong> needed per week
        {pace.unit === 'amount' && <span className="text-muted"> · ≈ {formatPaceValue(pace.perDayNeeded, pace)} a day</span>}
      </p>
      <p className="text-xs text-muted">
        {formatPaceValue(pace.remaining, pace)} left · {plural(Math.max(1, Math.round(pace.weeksLeft)), 'week')} to go
      </p>
    </div>
  );
}

function toPlan(r: PlanResponse, validActivity: (id: string) => boolean): Plan {
  return {
    createdAt: nowIso(),
    summary: r.summary,
    routine: r.routine.map((x) => ({
      id: uuid(),
      title: x.title,
      timesPerWeek: Math.min(7, Math.max(1, Math.round(x.times_per_week))),
      minutes: Math.max(5, Math.round(x.minutes)),
      activityId: x.activity_id && validActivity(x.activity_id) ? x.activity_id : undefined,
      notes: x.notes,
    })),
    firstWeek: r.first_week,
  };
}

function PlanView({ plan, onLog }: { plan: Plan; onLog?: (activityId?: string) => void }) {
  const { lookup } = useStore();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">{plan.summary}</p>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Weekly routine · {formatDuration(planWeeklyMinutes(plan) * 60)}</span>
        <ul className="flex flex-col gap-2">
          {plan.routine.map((r) => (
            <li key={r.id} className="flex items-start gap-3 rounded-xl border border-line p-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{r.title}</span>
                <span className="block text-xs tabular-nums text-muted">
                  {r.timesPerWeek}× / week · {formatDuration(r.minutes * 60)}
                  {r.activityId && ` · ${lookup.activity.get(r.activityId)?.name ?? ''}`}
                </span>
                {r.notes && <span className="mt-1 block text-xs text-muted">{r.notes}</span>}
              </span>
              {onLog && <Button icon="plus" className="min-h-9 px-3" onClick={() => onLog(r.activityId)}>Log</Button>}
            </li>
          ))}
        </ul>
      </div>
      {plan.firstWeek.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">First week</span>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {plan.firstWeek.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Ask({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Pick({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cx('min-h-10 min-w-10 rounded-full border px-3 text-sm font-semibold', on ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface')}>
      {children}
    </button>
  );
}

/** Plan del objetivo: ritmo, plan guardado y generación con IA desde el punto de partida. */
export function GoalPlanCard({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const store = useStore();
  const { snapshot, lookup, subsByEntry } = store;
  const ui = useUI();
  const today = useToday();
  const [baseline, setBaseline] = useState(goal.baseline ?? '');
  const [prefs, setPrefs] = useState(goal.planPrefs ?? {});
  const pace = goalPace(goal, snapshot.goalLinks.filter((l) => l.goalId === goal.id), snapshot.entries, subsByEntry, today, snapshot.settings.weekStartsOn);
  /** Lo que se manda a la IA: tus respuestas + punto de partida. */
  const brief = () =>
    [
      prefs.daysPerWeek ? `I can do it ${prefs.daysPerWeek} days a week${prefs.days?.length ? ` (${prefs.days.map((d) => DAYS[d]).join(', ')})` : ''}.` : '',
      prefs.minutes ? `About ${prefs.minutes} minutes per session.` : '',
      baseline.trim() ? `Starting point: ${baseline.trim()}` : '',
      prefs.notes?.trim() ? `Also: ${prefs.notes.trim()}` : '',
    ].filter(Boolean).join(' ');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<{ plan: Plan; milestones: PlanResponse['milestones'] } | null>(null);

  const generate = async () => {
    if (!prefs.daysPerWeek && !baseline.trim()) return setError('Answer at least how many days a week you can do it.');
    setBusy(true);
    setError('');
    try {
      const p = goalProgress(goal, snapshot.goalLinks.filter((l) => l.goalId === goal.id), snapshot.entries, subsByEntry);
      const activities = snapshot.activities
        .filter((a) => !a.archived)
        .map((a) => ({ id: a.id, path: `${lookup.category.get(a.categoryId)?.name ?? ''} › ${a.name}` }));
      const res = await requestPlan({
        today,
        goal: {
          name: goal.name,
          description: goal.description,
          type: goal.type,
          targetValue: goal.type === 'time' && goal.targetValue ? Math.round(goal.targetValue / 3600) : goal.targetValue,
          startDate: goal.startDate,
          targetDate: goal.targetDate,
          baseline: brief(),
          milestones: (goal.milestones ?? []).map((m) => ({ name: m.name, achieved: !!m.achievedAt })),
        },
        progress: { hours: Math.round((p.seconds / 3600) * 10) / 10, sessions: p.count },
        activities,
      });
      setDraft({ plan: toPlan(res, (id) => lookup.activity.has(id)), milestones: res.milestones });
      await store.updateGoal(goal.id, { baseline: baseline.trim(), planPrefs: prefs });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t create a plan.');
    } finally {
      setBusy(false);
    }
  };

  const savePlan = async () => {
    if (!draft) return;
    const existing = goal.milestones ?? [];
    const names = new Set(existing.map((m) => m.name.trim().toLowerCase()));
    const added = draft.milestones
      .filter((m) => m.name.trim() && !names.has(m.name.trim().toLowerCase()))
      .map((m) => ({ id: uuid(), name: m.name.trim(), targetDate: /^\d{4}-\d{2}-\d{2}$/.test(m.target_date) ? m.target_date : undefined }));
    await store.updateGoal(goal.id, { plan: draft.plan, baseline: baseline.trim(), milestones: [...existing, ...added] });
    setDraft(null);
    ui.toast(added.length ? `Plan saved · ${plural(added.length, 'milestone')} added` : 'Plan saved');
  };

  const log = (activityId?: string) => {
    onClose();
    ui.openQuickLog({ goalId: goal.id, activityId });
  };

  return (
    <Card title="Plan" action={goal.plan && !draft ? <span className="text-xs text-muted">Updated {formatDate(goal.plan.createdAt.slice(0, 10), { day: 'numeric', month: 'short' })}</span> : undefined}>
      <div className="flex flex-col gap-4">
        <PaceSummary goal={goal} />
        <WeekSection goal={goal} onLog={log} />

        {draft ? (
          <div className="flex flex-col gap-3 rounded-xl border border-accent/40 p-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-accent">Proposed plan</span>
            <PlanView plan={draft.plan} />
            {draft.milestones.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">Milestones to add</span>
                <ul className="flex flex-col gap-1 text-sm">
                  {draft.milestones.map((m, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <Icon name="target" size={14} className="shrink-0 text-muted" />
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                      <span className="shrink-0 text-xs text-muted">{/^\d{4}-\d{2}-\d{2}$/.test(m.target_date) ? formatDate(m.target_date, { day: 'numeric', month: 'short' }) : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setDraft(null)}>Discard</Button>
              <Button className="flex-[2]" variant="primary" onClick={savePlan}>Save plan</Button>
            </div>
          </div>
        ) : goal.plan ? (
          <PlanView plan={goal.plan} onLog={log} />
        ) : null}

        {!draft && (
          <div className="flex flex-col gap-2">
            <details open={!!goal.planPrefs?.daysPerWeek || undefined} className="group rounded-xl border border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold">
              <span className="flex-1">{goal.plan ? 'Rebuild my plan' : 'Build a plan for this goal'}</span>
              <Icon name="down" size={16} className="text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-3 border-t border-line p-3">
            <Ask label="How many days a week can you do it?">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <Pick key={n} on={prefs.daysPerWeek === n} onClick={() => setPrefs({ ...prefs, daysPerWeek: n })}>{n}</Pick>
              ))}
            </Ask>
            <Ask label="Which days? · optional">
              {DAYS.map((d, i) => (
                <Pick key={d} on={!!prefs.days?.includes(i)} onClick={() => {
                  const days = prefs.days?.includes(i) ? prefs.days.filter((x) => x !== i) : [...(prefs.days ?? []), i].sort();
                  setPrefs({ ...prefs, days, daysPerWeek: days.length || prefs.daysPerWeek });
                }}>{d}</Pick>
              ))}
            </Ask>
            <Ask label="How long each time?">
              {[15, 30, 45, 60, 90].map((m) => (
                <Pick key={m} on={prefs.minutes === m} onClick={() => setPrefs({ ...prefs, minutes: m })}>{m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}` : ''}`}</Pick>
              ))}
            </Ask>
            {pace && prefs.daysPerWeek ? (
              <div className="rounded-xl bg-surface2 p-3 text-sm">
                <span className="font-semibold">Quick math: </span>
                <span className="tabular-nums">
                  {formatPaceValue(pace.remaining / Math.max(1, pace.weeksLeft * prefs.daysPerWeek), pace)} each time, {prefs.daysPerWeek} days a week, for {plural(Math.max(1, Math.round(pace.weeksLeft)), 'week')}.
                </span>
              </div>
            ) : null}
            <Field label="Where are you now? · optional" hint="Level, experience, what you’ve done so far.">
              {(id) => (
                <Textarea id={id} rows={2} value={baseline} onChange={(e) => setBaseline(e.target.value)} placeholder="e.g. On page 165. I read slowly, about 20 pages in 30 min." />
              )}
            </Field>
            <Field label="Anything else? · optional">
              {(id) => <Textarea id={id} rows={2} value={prefs.notes ?? ''} onChange={(e) => setPrefs({ ...prefs, notes: e.target.value })} placeholder="e.g. Weekends I have more time. Travelling in March." />}
            </Field>
            <Button icon="target" variant={goal.plan ? 'secondary' : 'primary'} onClick={generate} disabled={busy}>
              {busy ? 'Planning… (up to a minute)' : goal.plan ? 'Rebuild plan with AI' : 'Build my plan with AI'}
            </Button>
            </div>
            </details>
            {!goal.targetDate && <p className="text-xs text-muted">Tip: set a target date on the goal for a week-by-week pace.</p>}
          </div>
        )}
        {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">{error}</p>}
      </div>
    </Card>
  );
}
