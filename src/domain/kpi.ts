import { formatDuration } from './format';
import { goalContribution, goalMetrics } from './goals';
import { addDays, diffDays } from './time';
import type { EntrySubactivity, Goal, GoalKpi, GoalLink, TimeEntry } from './types';

export const KPI_KIND_LABEL: Record<GoalKpi['kind'], string> = {
  per_day: 'per day I do it',
  days_week: 'Days per week',
  per_week: 'per week',
  best: 'Best single entry',
};

export interface KpiValue {
  label: string;
  value: number;
  previous: number;
  text: string;
  targetText?: string;
  /** 0..1 respecto a la meta, si la hay. */
  ratio?: number;
}

const WINDOW = 28;

/** Valor del KPI en las últimas 4 semanas (y las 4 anteriores, para la tendencia). */
export function kpiValue(goal: Goal, links: GoalLink[], entries: TimeEntry[], subsByEntry: Map<string, EntrySubactivity[]>, kpi: GoalKpi, today: string): KpiValue {
  const metric = kpi.metricId ? goalMetrics(goal).find((m) => m.id === kpi.metricId) : undefined;
  const childIds = new Set(links.filter((l) => l.goalId === goal.id && l.childGoalId).map((l) => l.childGoalId!));
  const amountOf = (e: TimeEntry, seconds: number) => {
    if (!metric) return seconds;
    if (e.goalId === goal.id) return e.measures?.[metric.id] ?? 0;
    if (e.goalId && childIds.has(e.goalId)) {
      const vals = Object.values(e.measures ?? {});
      return vals.length === 1 ? vals[0] : 0;
    }
    return 0;
  };
  const rows = entries
    .map((e) => {
      const c = goalContribution(goal, links.filter((l) => l.goalId === goal.id), e, subsByEntry.get(e.id) ?? []);
      return c.matched ? { date: e.date, v: amountOf(e, c.seconds) } : null;
    })
    .filter((r): r is { date: string; v: number } => !!r);
  // Objetivo reciente: divide solo entre los días que lleva (no 4 semanas enteras).
  const span = (from: string, to: string) => Math.max(1, Math.min(WINDOW, diffDays(from < goal.startDate ? goal.startDate : from, to) + 1));
  const calc = (from: string, to: string) => {
    const w = rows.filter((r) => r.date >= from && r.date <= to);
    const days = new Set(w.filter((r) => r.v > 0 || !metric).map((r) => r.date));
    const total = w.reduce((a, r) => a + r.v, 0);
    switch (kpi.kind) {
      case 'per_day': return days.size ? total / days.size : 0;
      case 'days_week': return Math.min(7, (days.size / Math.max(span(from, to), 7)) * 7);
      case 'per_week': return (total / Math.max(span(from, to), 7)) * 7;
      case 'best': return w.reduce((a, r) => Math.max(a, r.v), 0);
    }
  };
  const end = today;
  const start = addDays(today, -(WINDOW - 1));
  const value = kpi.kind === 'best' ? calc('0000-01-01', end) : calc(start, end);
  const previous = kpi.kind === 'best' ? calc('0000-01-01', addDays(start, -1)) : calc(addDays(start, -WINDOW), addDays(start, -1));
  const unit = metric?.unit ?? '';
  const fmt = (v: number) =>
    kpi.kind === 'days_week' ? `${v.toLocaleString('en-GB', { maximumFractionDigits: 1 })} days` : metric ? `${v.toLocaleString('en-GB', { maximumFractionDigits: 1 })} ${unit}` : formatDuration(Math.round(v));
  const what = metric?.name ?? 'Time';
  const label = kpi.kind === 'days_week' ? 'Days per week' : kpi.kind === 'best' ? `Best · ${what}` : `${what} ${KPI_KIND_LABEL[kpi.kind]}`;
  const target = kpi.target ? (metric || kpi.kind === 'days_week' ? kpi.target : kpi.target * 60) : undefined;
  return { label, value, previous, text: fmt(value), targetText: target ? fmt(target) : undefined, ratio: target ? Math.min(1, value / target) : undefined };
}
