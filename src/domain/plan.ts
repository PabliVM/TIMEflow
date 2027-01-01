import { formatDuration, plural } from './format';
import { formatAmount, goalProgress } from './goals';
import { diffDays, startOfWeek } from './time';
import type { EntrySubactivity, Goal, GoalLink, GoalPlan, ISODate, TimeEntry } from './types';

export interface Pace {
  /** Lo que falta (segundos, sesiones o cantidad). */
  remaining: number;
  /** Ritmo diario necesario (misma unidad). */
  perDayNeeded: number;
  weeksLeft: number;
  /** Ritmo semanal necesario para llegar a la fecha. */
  perWeekNeeded: number;
  /** Hecho esta semana (misma unidad). */
  doneThisWeek: number;
  unit: 'seconds' | 'sessions' | 'amount';
  /** Unidad de la medida para objetivos "amount" (p. ej. pages). */
  amountUnit?: string;
  onTrack: boolean;
}

/** Ritmo necesario para cumplir un objetivo de tiempo o frecuencia antes de su fecha. */
export function goalPace(
  goal: Goal,
  links: GoalLink[],
  entries: TimeEntry[],
  subsByEntry: Map<string, EntrySubactivity[]>,
  today: ISODate,
  weekStartsOn: 0 | 1,
): Pace | null {
  if (goal.type === 'result' || goal.type === 'log' || !goal.targetValue || !goal.targetDate || goal.status === 'achieved') return null;
  const p = goalProgress(goal, links, entries, subsByEntry);
  const unit = goal.type === 'time' ? 'seconds' : goal.type === 'amount' ? 'amount' : 'sessions';
  const pick = (v: { seconds: number; count: number; amount: number }) => (unit === 'seconds' ? v.seconds : unit === 'amount' ? v.amount : v.count);
  const done = pick(p);
  const remaining = Math.max(0, goal.targetValue - done);
  const weekStart = startOfWeek(today, weekStartsOn);
  let doneThisWeek = 0;
  for (const [d, v] of p.byDate) if (d >= weekStart && d <= today) doneThisWeek += pick(v);
  const daysLeft = Math.max(1, diffDays(today, goal.targetDate) + 1);
  const weeksLeft = daysLeft / 7;
  const perWeekNeeded = remaining / Math.max(weeksLeft, 1 / 7);
  // En ritmo si lo hecho esta semana cubre la parte proporcional de los días ya pasados.
  const elapsed = (diffDays(weekStart, today) + 1) / 7;
  const amountUnit = goal.type === 'amount' ? goal.metrics?.find((m) => m.id === goal.primaryMetricId)?.unit : undefined;
  return { remaining, perDayNeeded: remaining / daysLeft, weeksLeft, perWeekNeeded, doneThisWeek, unit, amountUnit, onTrack: remaining === 0 || doneThisWeek >= perWeekNeeded * elapsed };
}

export const planWeeklyMinutes = (plan: GoalPlan) => plan.routine.reduce((a, r) => a + r.minutes * r.timesPerWeek, 0);
export const planWeeklySessions = (plan: GoalPlan) => plan.routine.reduce((a, r) => a + r.timesPerWeek, 0);

/** Petición al planificador IA (cliente → /api/plan). */
export interface PlanRequest {
  today: ISODate;
  goal: {
    name: string;
    description: string;
    type: Goal['type'];
    targetValue?: number;
    startDate: ISODate;
    targetDate?: ISODate;
    baseline: string;
    milestones: { name: string; achieved: boolean }[];
  };
  progress: { hours: number; sessions: number };
  activities: { id: string; path: string }[];
}

/** Respuesta del planificador (ya validada en el servidor). */
export interface PlanResponse {
  summary: string;
  routine: { title: string; times_per_week: number; minutes: number; activity_id: string; notes: string }[];
  milestones: { name: string; target_date: string }[];
  first_week: string[];
}

/** Petición de plan semanal (cliente → /api/plan/week). */
export interface WeekRequest {
  today: ISODate;
  weekStart: ISODate;
  goal: PlanRequest['goal'] & { pendingMilestones: { name: string; targetDate?: string }[] };
  routine: { title: string; timesPerWeek: number; minutes: number; activityId?: string }[];
  pace: { neededPerWeek: string; doneThisWeek: string } | null;
  lastWeek: {
    focus: string;
    tasks: { title: string; done: boolean }[];
    logged: { date: string; activity: string; minutes: number }[];
  };
  activities: { id: string; path: string }[];
}

export interface WeekResponse {
  feedback: string;
  focus: string;
  tasks: { title: string; minutes: number; day: string; activity_id: string }[];
}

/** Valor del ritmo en su unidad: "2h 30m", "3 sessions" o "22 pages". */
export function formatPaceValue(v: number, pace: Pick<Pace, 'unit' | 'amountUnit'>): string {
  if (pace.unit === 'seconds') return formatDuration(v);
  if (pace.unit === 'sessions') return plural(Math.ceil(v), 'session');
  return `${formatAmount(Math.ceil(v * 10) / 10)} ${pace.amountUnit ?? ''}`.trim();
}
