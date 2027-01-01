'use client';

import { useState } from 'react';
import { computeRange, validateEntry } from '@/domain/entries';
import { formatDuration, maskClockInput, parseClockInput } from '@/domain/format';
import { bySort, CATEGORY_COLORS } from '@/domain/hierarchy';
import { uuid } from '@/domain/ids';
import { localTimeZone, nowIso, todayKey } from '@/domain/time';
import type { Goal, GoalMetric, TimeEntry } from '@/domain/types';
import { useStore } from '@/state/store';
import { Button, Field, Input, Sheet, Textarea, cx } from '../primitives';
import { Icon } from '../icons';
import { useUI } from '../ui-context';

/**
 * Registrar algo que has hecho sin objetivo (p. ej. "hoy he corrido 30 min", "300 sentadillas").
 * Se guarda como Track con el nombre de la subactividad/actividad, para poder contarlo después.
 */
export function NewTrackForm({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const { snapshot } = store;
  const ui = useUI();
  const [categoryId, setCategoryId] = useState('');
  const [activityId, setActivityId] = useState('');
  const [subactivityId, setSubactivityId] = useState('');
  const [date, setDate] = useState(todayKey());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [dur, setDur] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [targetId, setTargetId] = useState('');
  const targets = snapshot.goals.filter((g) => g.type !== 'log' && !g.archived && g.status !== 'achieved');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const cats = snapshot.categories.filter((c) => !c.archived).sort(bySort);
  const acts = snapshot.activities.filter((a) => a.categoryId === categoryId && !a.archived).sort(bySort);
  const subs = snapshot.subactivities.filter((x) => x.activityId === activityId && !x.archived).sort(bySort);
  const name =
    (subactivityId && snapshot.subactivities.find((s) => s.id === subactivityId)?.name) ||
    (activityId && snapshot.activities.find((a) => a.id === activityId)?.name) ||
    (categoryId && snapshot.categories.find((c) => c.id === categoryId)?.name) ||
    '';
  const parsed = parseClockInput(dur);
  const range = start && end ? computeRange(date, start, end) : null;

  const save = async () => {
    if (busy) return;
    if (!categoryId) return setErrors(['Choose what you did.']);
    if (parsed === null) return setErrors(['Invalid time: use H:MM (minutes 00–59).']);
    if ((start || end) && !range) return setErrors(['Enter both start and end times (different), or leave them empty.']);
    const n = amount.trim() ? Number(amount) : 0;
    if (amount.trim() && !(n > 0)) return setErrors(['The amount must be a positive number.']);
    if (n && !unit.trim()) return setErrors(['Say what the amount is (e.g. squats, km).']);
    const seconds = parsed || range?.seconds || 0;
    if (range && parsed && parsed > range.seconds) return setErrors(['Time can’t exceed the time between start and end.']);
    const errs = validateEntry({ categoryId, durationSeconds: seconds, subactivities: [], allowZeroDuration: true });
    if (errs.length) return setErrors(errs);
    setBusy(true);
    try {
      const t = nowIso();
      // Reutiliza el track si ya existe con ese nombre; si no, lo crea.
      const key = name.trim().toLocaleLowerCase('es');
      let track: Goal | undefined = snapshot.goals.find((g) => g.type === 'log' && !g.archived && g.name.trim().toLocaleLowerCase('es') === key);
      let metric: GoalMetric | undefined = n ? track?.metrics?.find((m) => m.unit.trim().toLowerCase() === unit.trim().toLowerCase()) : undefined;
      if (n && !metric) metric = { id: uuid(), name: unit.trim(), unit: unit.trim() };
      if (!track) {
        track = {
          id: uuid(), name, description: '', type: 'log', startDate: date, status: 'in_progress', archived: false, showTenThousand: false,
          createdAt: t, updatedAt: t, logCategoryId: categoryId, logActivityId: activityId || undefined, metrics: metric ? [metric] : undefined,
        };
        await store.saveGoal(track, []);
      } else if (metric && !track.metrics?.some((m) => m.id === metric!.id)) {
        await store.updateGoal(track.id, { metrics: [...(track.metrics ?? []), metric] });
      }
      const entry: TimeEntry = {
        id: uuid(),
        date,
        categoryId,
        activityId: activityId || undefined,
        durationSeconds: seconds,
        method: range ? 'range' : 'duration',
        startAt: range?.startAt,
        endAt: range?.endAt,
        goalId: track.id,
        measures: metric ? { [metric.id]: n } : undefined,
        notes: notes.trim(),
        timeZone: localTimeZone(),
        createdAt: t,
        updatedAt: t,
      };
      await store.saveEntry(entry, subactivityId ? [{ subactivityId }] : []);
      if (targetId) await store.setGoalParent(track.id, targetId);
      ui.toast('Logged');
      onClose();
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Could not save.']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="New track"
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-[2]" variant="primary" icon="check" onClick={save} disabled={busy}>Done</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <p className="text-sm text-muted">Something you did, with no goal behind it: a run, 300 squats… Next time it’s one tap away.</p>
        <Level title="What did you do?">
          {cats.map((c) => (
            <Chip key={c.id} on={categoryId === c.id} color={c.color} onClick={() => { setCategoryId(c.id); setActivityId(''); setSubactivityId(''); }}>
              {c.name}
            </Chip>
          ))}
          <AddChip label="category" onAdd={async (n) => { const id = await store.createNode('category', null, n, CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length]); setCategoryId(id); setActivityId(''); setSubactivityId(''); }} />
        </Level>
        {categoryId && (
          <Level title="Activity · optional">
            {acts.map((a) => (
              <Chip key={a.id} on={activityId === a.id} onClick={() => { setActivityId(activityId === a.id ? '' : a.id); setSubactivityId(''); }}>
                {a.name}
              </Chip>
            ))}
            <AddChip label="activity" onAdd={async (n) => { const id = await store.createNode('activity', categoryId, n); setActivityId(id); setSubactivityId(''); }} />
          </Level>
        )}
        {activityId && (
          <Level title="Subactivity · optional">
            {subs.map((x) => (
              <Chip key={x.id} on={subactivityId === x.id} onClick={() => setSubactivityId(subactivityId === x.id ? '' : x.id)}>
                {x.name}
              </Chip>
            ))}
            <AddChip label="subactivity" onAdd={async (n) => { const id = await store.createNode('subactivity', activityId, n); setSubactivityId(id); }} />
          </Level>
        )}
        <Field label="Day">{(id) => <Input id={id} type="date" value={date} max={todayKey()} onChange={(e) => setDate(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="How much · optional">{(id) => <Input id={id} type="number" min={0} inputMode="decimal" placeholder="300" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          <Field label="Unit">{(id) => <Input id={id} placeholder="squats, km…" value={unit} onChange={(e) => setUnit(e.target.value)} />}</Field>
        </div>
        <Field label="Time · optional" hint={parsed ? `= ${formatDuration(parsed)}` : range ? `= ${formatDuration(range.seconds)} (from start–end)` : 'H:MM · e.g. 30 → 0:30'}>
          {(id) => (
            <Input id={id} inputMode="numeric" autoComplete="off" placeholder="0:00" value={dur} onChange={(e) => setDur(maskClockInput(e.target.value))} className="max-w-[10rem] text-center font-mono text-xl tabular-nums sm:text-xl" />
          )}
        </Field>
        <details className="group rounded-xl border border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-muted">
            <span className="flex-1">Part of a target · optional</span>
            <Icon name="down" size={16} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-3 border-t border-line p-3">
            <Field label="Counts toward" hint="What you log here also counts for that target.">
              {(id) => (
                <select id={id} value={targetId} onChange={(e) => setTargetId(e.target.value)} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm">
                  <option value="">None</option>
                  {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </Field>
            <p className="text-xs text-muted">Want a target for it? Create it in the Targets tab and include this track: everything you logged before counts.</p>
          </div>
        </details>
        <details className="group rounded-xl border border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-muted">
            <span className="flex-1">Start, end and note · optional</span>
          </summary>
          <div className="flex flex-col gap-4 border-t border-line p-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start · optional">{(id) => <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
              <Field label="End · optional">{(id) => <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
            </div>
            <Field label="Note · optional">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
          </div>
        </details>
        {errors.length > 0 && (
          <div role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">
            {errors.map((e) => <p key={e}>{e}</p>)}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Level({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ on, color, onClick, children }: { on: boolean; color?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'inline-flex min-h-12 items-center gap-2 rounded-2xl border px-4 text-sm font-semibold transition-colors',
        on ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface hover:bg-surface2',
      )}
    >
      {color && <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/60" style={{ background: color }} />}
      {children}
    </button>
  );
}

/** Ficha "+ New": se convierte en un campo para escribir el nombre. */
function AddChip({ label, onAdd }: { label: string; onAdd: (name: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border border-dashed border-line px-4 text-sm font-semibold text-accent hover:bg-surface2">
        <Icon name="plus" size={16} /> New
      </button>
    );
  const add = async () => {
    try {
      await onAdd(name);
      setEditing(false);
      setName('');
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add.');
    }
  };
  return (
    <div className="flex w-full flex-col gap-1">
      <div className="flex gap-2">
        <Input
          autoFocus
          aria-label={`New ${label}`}
          placeholder={`New ${label}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <Button variant="primary" onClick={add}>Add</Button>
        <Button onClick={() => { setEditing(false); setName(''); setErr(''); }}>Cancel</Button>
      </div>
      {err && <p className="text-xs text-danger">{err}</p>}
    </div>
  );
}
