'use client';

import { useMemo, useState } from 'react';
import { formatDate } from '@/domain/format';
import { addDays } from '@/domain/time';
import { useStore } from '@/state/store';
import { GoalList } from '../analysis/GoalsTab';
import type { GoalFilter } from '../analysis/GoalsTab';
import { useToday } from '../hooks';
import { Icon } from '../icons';
import { Button, Card, Empty, Segmented } from '../primitives';
import { GoalForm } from './GoalForm';

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
      <span className="truncate text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      <span className="font-mono text-2xl font-semibold tabular-nums">{value}</span>
      {sub && <span className="truncate text-xs text-muted">{sub}</span>}
    </div>
  );
}

/** Pantalla principal de objetivos: resumen, tarjetas por estado y cronología de hitos. */
export function GoalsView() {
  const { snapshot } = useStore();
  const today = useToday();
  const [filter, setFilter] = useState<Exclude<GoalFilter, 'all'>>('active');
  const [creating, setCreating] = useState(false);

  const stats = useMemo(() => {
    const live = snapshot.goals.filter((g) => !g.archived);
    const since = addDays(today, -29);
    const hitos = snapshot.goals
      .flatMap((g) => (g.milestones ?? []).filter((m) => m.achievedAt).map((m) => ({ goal: g, m })))
      .sort((a, b) => b.m.achievedAt!.localeCompare(a.m.achievedAt!));
    return {
      active: live.filter((g) => g.status !== 'achieved').length,
      achieved: live.filter((g) => g.status === 'achieved').length,
      pending: live.reduce((n, g) => n + (g.milestones ?? []).filter((m) => !m.achievedAt).length, 0),
      recent: hitos.filter((h) => h.m.achievedAt! >= since).length,
      timeline: hitos.slice(0, 12),
    };
  }, [snapshot.goals, today]);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-2">
        <h1 className="flex-1 font-display text-2xl font-semibold tracking-tight">Targets</h1>
        <Button icon="plus" variant="primary" onClick={() => setCreating(true)}>Nuevo objetivo</Button>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="En curso" value={String(stats.active)} />
        <Stat label="Conseguidos" value={String(stats.achieved)} />
        <Stat label="Hitos · 30 días" value={String(stats.recent)} sub="conseguidos" />
        <Stat label="Hitos pendientes" value={String(stats.pending)} />
      </div>

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: 'En curso' },
              { value: 'achieved', label: 'Conseguidos' },
              { value: 'archived', label: 'Archivados' },
            ]}
            className="md:max-w-md"
          />
          <GoalList filter={filter} showNew={false} />
        </div>

        <Card title="Últimos hitos">
          {!stats.timeline.length ? (
            <Empty>Marca hitos al registrar una sesión o desde el detalle de un objetivo.</Empty>
          ) : (
            <ol className="flex flex-col">
              {stats.timeline.map(({ goal, m }) => (
                <li key={m.id} className="flex gap-3 border-l-2 border-accent/40 pb-3 pl-3 last:pb-0">
                  <Icon name="target" size={16} className="mt-0.5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{m.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {goal.name} · {formatDate(m.achievedAt!, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {creating && <GoalForm onClose={() => setCreating(false)} />}
    </div>
  );
}
