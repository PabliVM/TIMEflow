'use client';

import { uuid } from '@/domain/ids';
import { kpiValue } from '@/domain/kpi';
import { todayKey } from '@/domain/time';
import type { Goal, GoalKpi, GoalMetric } from '@/domain/types';
import { useStore } from '@/state/store';
import { IconButton, Input, ProgressBar, cx } from '../primitives';

const KINDS: { kind: GoalKpi['kind']; label: string }[] = [
  { kind: 'per_day', label: 'Per day' },
  { kind: 'days_week', label: 'Days / week' },
  { kind: 'per_week', label: 'Per week' },
  { kind: 'best', label: 'Best' },
];

/** KPIs del objetivo: qué número quieres vigilar y tu meta para él. */
export function KpiEditor({ value, metrics, onChange }: { value: GoalKpi[]; metrics: GoalMetric[]; onChange: (v: GoalKpi[]) => void }) {
  const patch = (id: string, p: Partial<GoalKpi>) => onChange(value.map((k) => (k.id === id ? { ...k, ...p } : k)));
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">KPIs · optional</span>
      <p className="text-xs text-muted">Numbers to keep an eye on, e.g. pages per day or days per week. You’ll see them here and in Insights.</p>
      {value.map((k) => (
        <div key={k.id} className="flex flex-col gap-2 rounded-xl border border-line p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((x) => (
              <button key={x.kind} type="button" aria-pressed={k.kind === x.kind} onClick={() => patch(k.id, { kind: x.kind })}
                className={cx('min-h-9 rounded-full border px-3 text-xs font-semibold', k.kind === x.kind ? 'border-accent bg-accent text-accentfg' : 'border-line')}>
                {x.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {k.kind !== 'days_week' && (
              <select aria-label="What" value={k.metricId ?? ''} onChange={(e) => patch(k.id, { metricId: e.target.value || undefined })}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-2 text-sm">
                <option value="">Time</option>
                {metrics.filter((m) => m.name.trim()).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            )}
            <Input aria-label="KPI target" type="number" min={0} inputMode="decimal" className="max-w-[7rem]"
              placeholder={k.kind === 'days_week' ? 'Goal: days' : k.metricId ? 'Goal' : 'Goal: min'}
              value={k.target ?? ''} onChange={(e) => patch(k.id, { target: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} />
            <IconButton icon="trash" label="Remove KPI" className="text-danger" onClick={() => onChange(value.filter((x) => x.id !== k.id))} />
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, { id: uuid(), kind: 'per_day', metricId: metrics[0]?.id }])}
        className="min-h-9 self-start rounded-full border border-dashed border-line px-3 text-xs text-muted hover:text-fg">
        + KPI
      </button>
    </div>
  );
}

/** Tarjetas de KPI (últimas 4 semanas, con tendencia y meta). */
export function KpiList({ goal, compact }: { goal: Goal; compact?: boolean }) {
  const { snapshot, subsByEntry } = useStore();
  if (!goal.kpis?.length) return null;
  const today = todayKey();
  return (
    <div className={cx('grid gap-2', compact ? 'grid-cols-1' : 'grid-cols-2')}>
      {goal.kpis.map((k) => {
        const v = kpiValue(goal, snapshot.goalLinks, snapshot.entries, subsByEntry, k, today);
        const up = v.value > v.previous, down = v.value < v.previous;
        return (
          <div key={k.id} className="flex flex-col gap-1 rounded-xl bg-surface2 p-3">
            <span className="text-xs text-muted">{v.label}</span>
            <span className="flex items-baseline gap-1.5">
              <span className="font-mono text-lg font-semibold tabular-nums">{v.text}</span>
              {(up || down) && <span className={cx('text-xs font-semibold', up ? 'text-accent' : 'text-danger')}>{up ? '▲' : '▼'}</span>}
              {v.targetText && <span className="text-xs text-muted">/ {v.targetText}</span>}
            </span>
            {v.ratio !== undefined && <ProgressBar ratio={v.ratio} />}
            <span className="text-[11px] text-muted">{k.kind === 'best' ? 'All time' : 'Last 4 weeks'}</span>
          </div>
        );
      })}
    </div>
  );
}
