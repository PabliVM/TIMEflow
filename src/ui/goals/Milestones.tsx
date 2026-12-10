'use client';

import { useState } from 'react';
import { formatDate } from '@/domain/format';
import { normalizeName } from '@/domain/hierarchy';
import { uuid } from '@/domain/ids';
import { todayKey } from '@/domain/time';
import type { Milestone } from '@/domain/types';
import { Icon } from '../icons';
import { IconButton, Input, cx } from '../primitives';

/** Alta rápida de un hito por nombre. */
export function AddMilestone({ onAdd, placeholder = 'New milestone' }: { onAdd: (name: string) => void; placeholder?: string }) {
  const [name, setName] = useState('');
  const add = () => {
    const n = normalizeName(name);
    if (!n) return;
    onAdd(n);
    setName('');
  };
  return (
    <div className="flex gap-2">
      <Input
        value={name}
        placeholder={placeholder}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
      />
      <IconButton icon="plus" label="Add milestone" variant="secondary" onClick={add} disabled={!normalizeName(name)} />
    </div>
  );
}

/** Edición de la lista de hitos de un objetivo (nombre y fecha en que se consiguió). */
export function MilestoneEditor({ value, onChange }: { value: Milestone[]; onChange: (v: Milestone[]) => void }) {
  const patch = (id: string, p: Partial<Milestone>) => onChange(value.map((m) => (m.id === id ? { ...m, ...p } : m)));
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Milestones · optional</span>
      <p className="text-xs text-muted">Intermediate steps towards the goal. Mark them here or when logging a session.</p>
      {value.map((m) => (
        <div key={m.id} className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={!!m.achievedAt}
            aria-label={m.achievedAt ? 'Mark as pending' : 'Mark as achieved today'}
            onClick={() => patch(m.id, m.achievedAt ? { achievedAt: undefined, entryId: undefined } : { achievedAt: todayKey() })}
            className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border', m.achievedAt ? 'border-accent bg-accent text-accentfg' : 'border-line text-muted')}
          >
            <Icon name="target" size={18} />
          </button>
          <Input aria-label="Milestone name" value={m.name} onChange={(e) => patch(m.id, { name: e.target.value })} />
          {m.achievedAt && (
            <Input aria-label="Date achieved" type="date" className="w-40 shrink-0" value={m.achievedAt} onChange={(e) => e.target.value && patch(m.id, { achievedAt: e.target.value })} />
          )}
          <IconButton icon="trash" label="Remove milestone" className="text-danger" onClick={() => onChange(value.filter((x) => x.id !== m.id))} />
        </div>
      ))}
      <AddMilestone onAdd={(name) => onChange([...value, { id: uuid(), name }])} />
    </div>
  );
}

/** Lista de solo lectura con fechas. */
export function MilestoneList({ value, onToggle }: { value: Milestone[]; onToggle?: (m: Milestone) => void }) {
  if (!value.length) return null;
  return (
    <ul className="flex flex-col gap-1">
      {value.map((m) => (
        <li key={m.id} className="flex min-h-11 items-center gap-3 text-sm">
          <button
            type="button"
            disabled={!onToggle}
            onClick={() => onToggle?.(m)}
            aria-pressed={!!m.achievedAt}
            aria-label={m.achievedAt ? `${m.name}: achieved` : `${m.name}: pending`}
            className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', m.achievedAt ? 'border-accent bg-accent text-accentfg' : 'border-line text-muted')}
          >
            <Icon name="target" size={16} />
          </button>
          <span className={cx('min-w-0 flex-1 truncate', m.achievedAt && 'font-medium')}>{m.name}</span>
          <span className="shrink-0 text-xs text-muted">{m.achievedAt ? formatDate(m.achievedAt, { day: 'numeric', month: 'short', year: 'numeric' }) : m.targetDate ? `Due ${formatDate(m.targetDate, { day: 'numeric', month: 'short' })}` : 'Pending'}</span>
        </li>
      ))}
    </ul>
  );
}
