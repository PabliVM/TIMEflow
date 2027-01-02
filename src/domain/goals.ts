import { entryActivityIds } from './hierarchy';
import { subactivitySeconds } from './entries';
import { startOfMonth, startOfWeek } from './time';
import type { EntrySubactivity, Goal, GoalLink, GoalMetric, TimeEntry } from './types';

export interface Contribution {
  matched: boolean;
  seconds: number;
}

/**
 * Aporte de un registro a un objetivo. Un registro cuenta como máximo una vez:
 * - vinculado explícitamente o por actividad/categoría → duración completa;
 * - por subactividades → solo el tiempo individual conocido (sin inventar horas).
 */
export function goalContribution(goal: Goal, links: GoalLink[], entry: TimeEntry, subs: EntrySubactivity[]): Contribution {
  if (entry.goalId === goal.id) return { matched: true, seconds: entry.durationSeconds };
  let matched = false;
  let full = false;
  let partial = 0;
  if (!links.length && goal.categoryId && entry.categoryId === goal.categoryId) matched = full = true;
  for (const l of links) {
    if (l.subactivityId) {
      const s = subactivitySeconds(entry, subs, l.subactivityId);
      if (s !== null) {
        matched = true;
        partial += s;
      }
    } else if (l.activityId && entryActivityIds(entry).includes(l.activityId)) {
      matched = full = true;
    } else if (l.categoryId && !l.activityId && entry.categoryId === l.categoryId) {
      matched = full = true;
    } else if (l.childGoalId && entry.goalId === l.childGoalId) {
      matched = full = true;
    }
  }
  if (!matched) return { matched: false, seconds: 0 };
  return { matched, seconds: full ? entry.durationSeconds : Math.min(partial, entry.durationSeconds) };
}

export interface GoalProgress {
  seconds: number;
  count: number;
  allTimeSeconds: number;
  ratio: number | null;
  /** Suma de la medida principal (objetivos "amount"). */
  amount: number;
  /** Aportes por día (para la evolución). */
  byDate: Map<string, { seconds: number; count: number; amount: number }>;
}

export function goalProgress(
  goal: Goal,
  links: GoalLink[],
  entries: TimeEntry[],
  subsByEntry: Map<string, EntrySubactivity[]>,
): GoalProgress {
  let seconds = 0, count = 0, allTimeSeconds = 0, amount = 0;
  const metricId = goal.type === 'amount' ? goal.primaryMetricId : undefined;
  const byDate = new Map<string, { seconds: number; count: number; amount: number }>();
  for (const e of entries) {
    const c = goalContribution(goal, links, e, subsByEntry.get(e.id) ?? []);
    if (!c.matched) continue;
    allTimeSeconds += c.seconds;
    if (e.date < goal.startDate) continue;
    // Cantidad: la del propio objetivo o, si viene de un track vinculado, su única medida (p. ej. reps).
    const fromChild = metricId && e.goalId !== goal.id && links.some((l) => l.childGoalId && l.childGoalId === e.goalId);
    const childVals = fromChild ? Object.values(e.measures ?? {}) : [];
    const a = metricId && e.goalId === goal.id ? (e.measures?.[metricId] ?? 0) : childVals.length === 1 ? childVals[0] : 0;
    seconds += c.seconds;
    count += 1;
    amount += a;
    const d = byDate.get(e.date) ?? { seconds: 0, count: 0, amount: 0 };
    d.seconds += c.seconds;
    d.count += 1;
    d.amount += a;
    byDate.set(e.date, d);
  }
  let ratio: number | null = null;
  if (goal.type === 'time' && goal.targetValue) ratio = seconds / goal.targetValue;
  else if (goal.type === 'frequency' && goal.targetValue) ratio = count / goal.targetValue;
  else if (goal.type === 'amount' && goal.targetValue) ratio = amount / goal.targetValue;
  else if (goal.type === 'result') ratio = goal.status === 'achieved' ? 1 : null;
  return { seconds, count, allTimeSeconds, ratio, amount, byDate };
}

export const TEN_THOUSAND_HOURS = 10000 * 3600;

export const GOAL_STATUS_LABEL = { pending: 'Pending', in_progress: 'In progress', achieved: 'Achieved' } as const;
export const GOAL_TYPE_LABEL = { time: 'Time', frequency: 'Sessions', result: 'Outcome', log: 'Track', amount: 'Amount' } as const;

/** Objetivos con meta numérica (tiempo o sesiones). */
export const hasNumericTarget = (g: Goal) => g.type === 'time' || g.type === 'frequency' || g.type === 'amount';

/** Medida principal de un objetivo "amount" (p. ej. Pages read · pages). */
export const primaryMetric = (g: Goal) => (g.type === 'amount' ? g.metrics?.find((m) => m.id === g.primaryMetricId) : undefined);

export function milestoneCount(goal: Goal) {
  const list = goal.milestones ?? [];
  return { done: list.filter((m) => m.achievedAt).length, total: list.length };
}

/** Hitos marcados en un registro concreto. */
export function milestonesOfEntry(goals: Goal[], entryId: string) {
  return goals.flatMap((g) => (g.milestones ?? []).filter((m) => m.entryId === entryId).map((m) => ({ goal: g, milestone: m })));
}

export interface MetricTotal {
  metric: GoalMetric;
  total: number;
  thisWeek: number;
}

/** Totales de las medidas propias del objetivo (solo registros vinculados a él). */
export function metricTotals(goal: Goal, entries: TimeEntry[], weekStart: string): MetricTotal[] {
  return goalMetrics(goal).map((metric) => {
    let total = 0;
    let thisWeek = 0;
    for (const e of entries) {
      if (e.goalId !== goal.id) continue;
      const v = e.measures?.[metric.id];
      if (!v) continue;
      total += v;
      if (e.date >= weekStart) thisWeek += v;
    }
    return { metric, total, thisWeek };
  });
}

/** Texto corto de las cantidades de un registro: "25 pages · 40 words". */
export function measuresText(entry: TimeEntry, goals: Goal[]): string {
  if (!entry.measures || !entry.goalId) return '';
  const goal = goals.find((g) => g.id === entry.goalId);
  return (goal ? goalMetrics(goal) : [])
    .filter((m) => entry.measures![m.id])
    .map((m) => `${formatAmount(entry.measures![m.id])} ${m.unit}`)
    .join(' · ');
}

export const formatAmount = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 });

export interface GoalDay {
  seconds: number;
  entries: TimeEntry[];
}

/** Días en los que se trabajó el objetivo, con el tiempo atribuido y sus registros. */
export function goalDays(goal: Goal, links: GoalLink[], entries: TimeEntry[], subsByEntry: Map<string, EntrySubactivity[]>): Map<string, GoalDay> {
  const days = new Map<string, GoalDay>();
  for (const e of entries) {
    const c = goalContribution(goal, links, e, subsByEntry.get(e.id) ?? []);
    if (!c.matched) continue;
    const d = days.get(e.date) ?? { seconds: 0, entries: [] };
    d.seconds += c.seconds;
    d.entries.push(e);
    days.set(e.date, d);
  }
  return days;
}

/** Días seguidos con actividad hasta hoy (si hoy aún no hay nada, cuenta hasta ayer). */
export function currentStreak(days: Set<string>, today: string): number {
  const prev = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    const dt = new Date(y, m - 1, d - 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };
  let day = days.has(today) ? today : prev(today);
  let n = 0;
  while (days.has(day)) {
    n += 1;
    day = prev(day);
  }
  return n;
}

/** Mejor racha de días seguidos. */
export function bestStreak(days: Set<string>): number {
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = '';
  for (const d of sorted) {
    const [y, m, dd] = d.split('-').map(Number);
    const p = new Date(y, m - 1, dd - 1);
    const pk = `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, '0')}-${String(p.getDate()).padStart(2, '0')}`;
    run = prev === pk ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

const metricKey = (m: GoalMetric) => m.name.trim().toLocaleLowerCase('en');

/** Medidas del objetivo sin duplicados por nombre (la principal primero y gana). */
export function goalMetrics(goal: Goal): GoalMetric[] {
  const list = goal.metrics ?? [];
  const ordered = [...list.filter((m) => m.id === goal.primaryMetricId), ...list.filter((m) => m.id !== goal.primaryMetricId)];
  const seen = new Set<string>();
  return ordered.filter((m) => {
    const k = metricKey(m);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Total histórico de una medida en el objetivo (p. ej. páginas leídas hasta hoy). */
export function metricTotal(goal: Goal, entries: TimeEntry[], metricId: string): number {
  return entries.reduce((a, e) => a + (e.goalId === goal.id ? (e.measures?.[metricId] ?? 0) : 0), 0);
}

export interface CadenceStatus {
  count: number;
  times: number;
  per: 'day' | 'week' | 'month';
  met: boolean;
  /** "Today", "This week" o "This month". */
  label: string;
}

/** Veces hechas en el periodo actual frente a la frecuencia marcada (si hay). */
export function cadenceStatus(goal: Goal, days: Map<string, GoalDay>, today: string, weekStartsOn: 0 | 1): CadenceStatus | null {
  const c = goal.cadence;
  if (!c || !(c.times > 0)) return null;
  const start = c.per === 'day' ? today : c.per === 'week' ? startOfWeek(today, weekStartsOn) : startOfMonth(today);
  let count = 0;
  for (const [d, v] of days) if (d >= start && d <= today) count += v.entries.length;
  const label = c.per === 'day' ? 'Today' : c.per === 'week' ? 'This week' : 'This month';
  return { count, times: c.times, per: c.per, met: count >= c.times, label };
}

/** Veces (registros) en total y desde una fecha. */
export function timesSince(days: Map<string, GoalDay>, from?: string): number {
  let n = 0;
  for (const [d, v] of days) if (!from || d >= from) n += v.entries.length;
  return n;
}

/** Objetivo al que está vinculado un seguimiento (Just track), si lo hay. */
export const parentGoalOf = (goalId: string, links: GoalLink[], goals: Goal[]) => {
  const l = links.find((x) => x.childGoalId === goalId);
  return l ? goals.find((g) => g.id === l.goalId) : undefined;
};

/** Seguimientos vinculados a un objetivo. */
export const childGoalsOf = (goalId: string, links: GoalLink[], goals: Goal[]) =>
  links.filter((l) => l.goalId === goalId && l.childGoalId).map((l) => goals.find((g) => g.id === l.childGoalId)).filter((g): g is Goal => !!g);
