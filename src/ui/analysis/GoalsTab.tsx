'use client';

import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDate, formatDayLong, formatDuration, formatPercent, plural } from '@/domain/format';
import { formatAmount, GOAL_STATUS_LABEL, GOAL_TYPE_LABEL, goalContribution, goalProgress, milestoneCount, primaryMetric, TEN_THOUSAND_HOURS, childGoalsOf, parentGoalOf, currentStreak, bestStreak } from '@/domain/goals';
import type { GoalProgress } from '@/domain/goals';
import { categoryColor, entryLabel } from '@/domain/hierarchy';
import type { Lookup } from '@/domain/hierarchy';
import { KpiList } from '../goals/Kpis';
import { uuid } from '@/domain/ids';
import { addDays, diffDays, nowIso, todayKey } from '@/domain/time';
import type { Goal, GoalLink, GoalStatus } from '@/domain/types';
import { useStore } from '@/state/store';
import { useToday } from '../hooks';
import { Button, Card, Empty, ProgressBar, Segmented, Sheet, cx } from '../primitives';
import { useUI } from '../ui-context';
import { GoalForm } from '../goals/GoalForm';
import { GoalLogCard } from '../goals/GoalLog';
import { entryAmount } from '../register/shared';
import { GoalPlanCard } from '../goals/GoalPlan';
import { AddMilestone, MilestoneList } from '../goals/Milestones';
import { Icon } from '../icons';

function progressText(g: Goal, p: GoalProgress) {
  if (g.type === 'time') return `${formatDuration(p.seconds)} / ${formatDuration(g.targetValue ?? 0)}`;
  if (g.type === 'frequency') return `${p.count} / ${plural(g.targetValue ?? 0, 'session')}`;
  if (g.type === 'amount') {
    const unit = primaryMetric(g)?.unit ?? '';
    return `${formatAmount(p.amount)} / ${formatAmount(g.targetValue ?? 0)} ${unit}`.trim();
  }
  if (g.type === 'log') return `${plural(p.byDate.size, 'day')} · ${formatDuration(p.seconds)}`;
  const h = milestoneCount(g);
  return h.total ? `${h.done} / ${plural(h.total, 'milestone')}` : GOAL_STATUS_LABEL[g.status];
}

const STATUS_CLS: Record<GoalStatus, string> = {
  pending: 'bg-surface2 text-muted',
  in_progress: 'bg-accent/10 text-accent',
  achieved: 'bg-accent text-accentfg',
};

/** Con qué está relacionado el objetivo: "Categoría › Actividad" (+ actividades vinculadas). */
function goalWhere(g: Goal, links: GoalLink[], lookup: Lookup): { text: string; categoryId?: string } {
  const catId = g.logCategoryId ?? g.categoryId;
  const main = [catId && lookup.category.get(catId)?.name, g.logActivityId && lookup.activity.get(g.logActivityId)?.name].filter(Boolean).join(' › ');
  const extra = links
    .filter((l) => l.goalId === g.id)
    .map((l) => (l.subactivityId && lookup.subactivity.get(l.subactivityId)?.name) || (l.activityId && lookup.activity.get(l.activityId)?.name) || (l.categoryId && lookup.category.get(l.categoryId)?.name) || '')
    .filter((n) => n && !main.includes(n));
  return { text: [main, ...new Set(extra)].filter(Boolean).join(' · '), categoryId: catId };
}

export function StatusPill({ status }: { status: GoalStatus }) {
  return <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_CLS[status])}>{GOAL_STATUS_LABEL[status]}</span>;
}

function GoalDetail({ goal, onClose, onEdit }: { goal: Goal; onClose: () => void; onEdit: () => void }) {
  const { snapshot, subsByEntry, lookup, saveGoal, setGoalMilestones } = useStore();
  const ui = useUI();
  const today = useToday();
  const links = snapshot.goalLinks.filter((l) => l.goalId === goal.id);
  const parent = parentGoalOf(goal.id, snapshot.goalLinks, snapshot.goals);
  const children = childGoalsOf(goal.id, snapshot.goalLinks, snapshot.goals);
  const p = goalProgress(goal, links, snapshot.entries, subsByEntry);
  const cumulative = useMemo(() => {
    let acc = 0;
    return [...p.byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, v]) => {
        acc += goal.type === 'time' ? v.seconds / 3600 : v.count;
        return { label: formatDate(d, { day: 'numeric', month: 'short' }), v: Math.round(acc * 100) / 100 };
      });
  }, [p.byDate, goal.type]);
  const recent = snapshot.entries
    .filter((e) => e.date >= goal.startDate && goalContribution(goal, links, e, subsByEntry.get(e.id) ?? []).matched)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);
  const daysLeft = goal.targetDate ? diffDays(today, goal.targetDate) : null;

  const setStatus = async (status: GoalStatus) => {
    await saveGoal({ ...goal, status, completedAt: status === 'achieved' ? (goal.completedAt ?? nowIso()) : undefined }, links);
    ui.toast('Status updated');
  };

  return (
    <Sheet open wide onClose={onClose} title={goal.name} footer={
        <>
          <Button icon="edit" className="flex-1" onClick={onEdit}>Edit</Button>
          <Button icon="plus" variant="primary" className="flex-[2]" onClick={() => { onClose(); ui.openQuickLog({ goalId: goal.id }); }}>Log today</Button>
        </>
      }>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <StatusPill status={goal.status} />
          <span>{GOAL_TYPE_LABEL[goal.type]}</span>
          {goalWhere(goal, snapshot.goalLinks, lookup).text && <span className="font-semibold text-fg">· {goalWhere(goal, snapshot.goalLinks, lookup).text}</span>}
          <span>· since {formatDate(goal.startDate, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          {parent && <span className="font-semibold text-accent">· part of {parent.name}</span>}
        </div>
        {goal.description && <p className="text-sm">{goal.description}</p>}
        <KpiList goal={goal} />

        {goal.type === 'log' ? (
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums">{plural(p.byDate.size, 'day')}</span>
            <span className="text-sm text-muted">{formatDuration(p.seconds)} in total</span>
          </div>
        ) : goal.type === 'result' ? (
          <Segmented value={goal.status} onChange={setStatus} options={(Object.keys(GOAL_STATUS_LABEL) as GoalStatus[]).map((s) => ({ value: s, label: GOAL_STATUS_LABEL[s] }))} />
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-2xl font-semibold tabular-nums">{formatPercent(p.ratio ?? 0, 1)}</span>
              <span className="text-sm text-muted">{progressText(goal, p)}</span>
            </div>
            <ProgressBar ratio={p.ratio ?? 0} />
            {goal.type === 'amount' && (
              <p className="text-sm font-semibold">
                {formatAmount(Math.max(0, (goal.targetValue ?? 0) - p.amount))} {primaryMetric(goal)?.unit} left
              </p>
            )}
          </div>
        )}

        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface2 p-2"><dt className="text-xs text-muted">Known time</dt><dd className="font-mono text-sm font-semibold">{formatDuration(p.seconds)}</dd></div>
          <div className="rounded-xl bg-surface2 p-2"><dt className="text-xs text-muted">Sessions</dt><dd className="font-mono text-sm font-semibold">{p.count}</dd></div>
          <div className="rounded-xl bg-surface2 p-2">
            <dt className="text-xs text-muted">Target date</dt>
            <dd className="text-sm font-semibold">{goal.targetDate ? (daysLeft! >= 0 ? plural(daysLeft!, 'day') : 'overdue') : '—'}</dd>
          </div>
        </dl>

        {cumulative.length > 1 && (
          <Card title="Cumulative progress">
            <div className="h-44">
              <ResponsiveContainer>
                <AreaChart data={cumulative} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} width={44} unit={goal.type === 'time' ? ' h' : ''} />
                  <Tooltip formatter={(v) => [goal.type === 'time' ? formatDuration(Number(v) * 3600) : plural(Number(v), 'session'), 'Total']} />
                  <Area type="monotone" dataKey="v" stroke="rgb(var(--accent))" strokeWidth={2} fill="rgb(var(--accent) / 0.15)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        {children.length > 0 && (
          <Card title="Tracked here">
            <ul className="flex flex-col gap-1.5 text-sm">
              {children.map((c) => {
                const n = snapshot.entries.filter((e) => e.goalId === c.id).length;
                return (
                  <li key={c.id} className="flex items-center gap-2">
                    <Icon name="target" size={14} className="shrink-0 text-accent" />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                    <span className="shrink-0 tabular-nums text-muted">{plural(n, 'time')}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-muted">Everything logged in these tracks counts toward this goal.</p>
          </Card>
        )}

        <GoalLogCard goal={goal} onClose={onClose} />

        <GoalPlanCard goal={goal} onClose={onClose} />

        <Card title="Milestones" action={milestoneCount(goal).total > 0 ? <span className="text-sm tabular-nums text-muted">{milestoneCount(goal).done} / {milestoneCount(goal).total}</span> : undefined}>
          <div className="flex flex-col gap-3">
            {(goal.milestones ?? []).length === 0 && <p className="text-sm text-muted">Add intermediate steps and mark them as you achieve them, here or when logging a session.</p>}
            <MilestoneList
              value={goal.milestones ?? []}
              onToggle={(m) =>
                setGoalMilestones(
                  goal.id,
                  (goal.milestones ?? []).map((x) => (x.id === m.id ? (x.achievedAt ? { ...x, achievedAt: undefined, entryId: undefined } : { ...x, achievedAt: today }) : x)),
                )
              }
            />
            <AddMilestone onAdd={(name) => setGoalMilestones(goal.id, [...(goal.milestones ?? []), { id: uuid(), name }])} />
          </div>
        </Card>

        {goal.showTenThousand && (
          <Card title="10,000-hour benchmark">
            <div className="mb-1 flex justify-between text-sm">
              <span>{formatDuration(p.allTimeSeconds)} in total</span>
              <span className="font-semibold tabular-nums">{formatPercent(p.allTimeSeconds / TEN_THOUSAND_HOURS, 2)}</span>
            </div>
            <ProgressBar ratio={p.allTimeSeconds / TEN_THOUSAND_HOURS} />
            <p className="mt-2 text-xs text-muted">A benchmark separate from your own target. It doesn’t guarantee expert level.</p>
          </Card>
        )}

        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Recent entries</h4>
          {!recent.length ? (
            <Empty>No linked entries.</Empty>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {recent.map((e) => (
                <li key={e.id} className="flex items-center gap-2 border-b border-line py-1.5 last:border-0">
                  <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(lookup, e.categoryId) }} />
                  <span className="min-w-0 flex-1 truncate">{entryLabel(e, subsByEntry.get(e.id) ?? [], lookup)}</span>
                  <span className="text-xs text-muted">{formatDayLong(e.date)}</span>
                  <span className="shrink-0 text-right tabular-nums">{entryAmount(e, snapshot.goals)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}

export type GoalFilter = 'active' | 'achieved' | 'archived' | 'all';

const matchesFilter = (g: Goal, f: GoalFilter) =>
  f === 'all' || (f === 'archived' ? g.archived : !g.archived && (f === 'achieved') === (g.status === 'achieved'));

export function GoalList({ filter = 'active', showNew = true }: { filter?: GoalFilter; showNew?: boolean }) {
  const { snapshot, subsByEntry, lookup } = useStore();
  const [detail, setDetail] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null | undefined>(undefined);
  const all = snapshot.goals.filter((g) => matchesFilter(g, filter)).sort((a, b) => Number(a.archived) - Number(b.archived) || a.createdAt.localeCompare(b.createdAt));
  // Los tracks no son objetivos: van aparte, con su racha.
  const goals = all.filter((g) => g.type !== 'log');
  const tracks = all.filter((g) => g.type === 'log');
  const today = todayKey();
  const detailGoal = detail ? snapshot.goals.find((g) => g.id === detail) : undefined;

  return (
    <div className="flex flex-col gap-3">
      {showNew && (
        <div className="flex justify-end">
          <Button icon="plus" variant="primary" onClick={() => setEdit(null)}>New goal</Button>
        </div>
      )}
      {!goals.length && tracks.length ? null : !goals.length ? (
        <Empty>
          {filter === 'achieved'
            ? 'You haven’t achieved any goals yet.'
            : filter === 'archived'
              ? 'No archived goals.'
              : 'Create your first goal: time (100 h of English), frequency (50 sessions) or outcome (a muscle-up).'}
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {goals.map((g) => {
            const p = goalProgress(g, snapshot.goalLinks.filter((l) => l.goalId === g.id), snapshot.entries, subsByEntry);
            return (
              <button key={g.id} type="button" onClick={() => setDetail(g.id)} className={cx('flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-left hover:border-accent/50', g.archived && 'opacity-60')}>
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display font-semibold">{g.name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      {(() => {
                        const w = goalWhere(g, snapshot.goalLinks, lookup);
                        return (
                          <>
                            {w.categoryId && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(lookup, w.categoryId) }} />}
                            <span className="truncate">{w.text || GOAL_TYPE_LABEL[g.type]}</span>
                          </>
                        );
                      })()}
                      {g.targetDate && ` · until ${formatDate(g.targetDate, { day: 'numeric', month: 'short' })}`}
                      {g.archived && ' · archived'}
                    </span>
                  </span>
                  <StatusPill status={g.status} />
                </div>
                {g.type === 'log' ? null : g.type !== 'result' ? (
                  <ProgressBar ratio={p.ratio ?? 0} />
                ) : (
                  milestoneCount(g).total > 0 && <ProgressBar ratio={milestoneCount(g).done / milestoneCount(g).total} />
                )}
                {g.type !== 'result' && milestoneCount(g).total > 0 && (
                  <span className="flex items-center gap-1.5 text-xs text-muted">
                    <Icon name="target" size={14} /> {milestoneCount(g).done} / {plural(milestoneCount(g).total, 'milestone')}
                  </span>
                )}
                <div className="flex justify-between text-sm">
                  <span className="tabular-nums text-muted">{progressText(g, p)}</span>
                  <span className="tabular-nums text-muted">{formatDuration(p.seconds)} · {plural(p.count, 'session')}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {tracks.length > 0 && (
        <div className="flex flex-col gap-2 pt-2">
          <div className="flex items-center gap-2 self-start rounded-full bg-surface/85 px-3 py-1.5 backdrop-blur">
            <Icon name="flame" size={16} className="text-accent" />
            <span className="text-sm font-semibold">Tracks</span>
            <span className="text-xs text-muted">· not goals, just what you count</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {tracks.map((g) => {
              const p = goalProgress(g, snapshot.goalLinks.filter((l) => l.goalId === g.id), snapshot.entries, subsByEntry);
              const days = new Set(p.byDate.keys());
              const streak = currentStreak(days, today);
              const best = bestStreak(days);
              const week = [...days].filter((d) => d >= addDays(today, -6)).length;
              const w = goalWhere(g, snapshot.goalLinks, lookup);
              return (
                <button key={g.id} type="button" onClick={() => setDetail(g.id)}
                  className={cx('flex items-center gap-3 rounded-2xl border border-dashed border-line bg-surface/80 px-4 py-3 text-left hover:border-accent/50', g.archived && 'opacity-60')}>
                  <span className={cx('flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl', streak ? 'bg-accent/15 text-accent' : 'bg-surface2 text-muted')}>
                    <span className="font-mono text-base font-semibold leading-none tabular-nums">{streak}</span>
                    <Icon name="flame" size={12} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{g.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {streak ? `${plural(streak, 'day')} in a row` : 'No streak'} · best {best} · {week}/7 this week
                    </span>
                    {w.text && <span className="block truncate text-xs text-muted">{w.text}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {detailGoal && <GoalDetail goal={detailGoal} onClose={() => setDetail(null)} onEdit={() => { setDetail(null); setEdit(detailGoal.id); }} />}
      {edit !== undefined && <GoalForm goalId={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

