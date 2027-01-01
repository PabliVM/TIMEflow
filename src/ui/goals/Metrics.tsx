'use client';

import { uuid } from '@/domain/ids';
import type { GoalMetric } from '@/domain/types';
import { IconButton, Input } from '../primitives';

/** Lo que se puede contar en un track. */
export const COUNT_PRESETS: Omit<GoalMetric, 'id'>[] = [
  { name: 'Sets', unit: 'sets' },
  { name: 'Reps', unit: 'reps' },
  { name: 'Max weight', unit: 'kg', agg: 'max' },
  { name: 'Drop sets', unit: 'drop sets' },
  { name: 'Pages read', unit: 'pages' },
  { name: 'Distance', unit: 'km' },
];

const PRESETS: Omit<GoalMetric, 'id'>[] = [
  { name: 'Pages read', unit: 'pages' },
  { name: 'Words learned', unit: 'words' },
  { name: 'Exercises done', unit: 'exercises' },
  { name: 'Distance', unit: 'km' },
  { name: 'Reps', unit: 'reps' },
  { name: 'Sets', unit: 'sets' },
  { name: 'Max weight', unit: 'kg', agg: 'max' },
  { name: 'Drop sets', unit: 'drop sets' },
];

/** Medidas propias del objetivo además del tiempo (p. ej. páginas leídas), con meta opcional. */
export function MetricEditor({ value, onChange, exclude = [] }: { value: GoalMetric[]; onChange: (v: GoalMetric[]) => void; exclude?: string[] }) {
  const patch = (id: string, p: Partial<GoalMetric>) => onChange(value.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const taken = new Set([...value.map((m) => m.name), ...exclude].map((n) => n.trim().toLowerCase()));
  const unused = PRESETS.filter((p) => !taken.has(p.name.toLowerCase()));
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">What else do you track? · optional</span>
      <p className="text-xs text-muted">Besides time, log amounts for this goal on each entry, like pages read or words learned.</p>
      {value.map((m) => (
        <div key={m.id} className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_auto] items-center gap-2">
          <Input aria-label="Measure name" placeholder="Pages read" value={m.name} onChange={(e) => patch(m.id, { name: e.target.value })} />
          <Input aria-label="Unit" placeholder="pages" value={m.unit} onChange={(e) => patch(m.id, { unit: e.target.value })} />
          <Input
            aria-label="Target total (optional)"
            placeholder="Target"
            type="number"
            min={0}
            inputMode="decimal"
            value={m.target ?? ''}
            onChange={(e) => patch(m.id, { target: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })}
          />
          <IconButton icon="trash" label="Remove measure" className="text-danger" onClick={() => onChange(value.filter((x) => x.id !== m.id))} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {unused.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => onChange([...value, { id: uuid(), ...p }])}
            className="min-h-9 rounded-full border border-dashed border-line px-3 text-xs text-muted hover:text-fg"
          >
            + {p.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange([...value, { id: uuid(), name: '', unit: '' }])}
          className="min-h-9 rounded-full border border-dashed border-line px-3 text-xs text-muted hover:text-fg"
        >
          + Custom
        </button>
      </div>
    </div>
  );
}
