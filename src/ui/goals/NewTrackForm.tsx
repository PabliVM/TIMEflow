'use client';

import { useState } from 'react';
import { computeRange, validateEntry } from '@/domain/entries';
import { formatDuration, maskClockInput, parseClockInput } from '@/domain/format';
import { bySort } from '@/domain/hierarchy';
import { uuid } from '@/domain/ids';
import { localTimeZone, nowIso, todayKey } from '@/domain/time';
import type { Goal, GoalMetric, TimeEntry } from '@/domain/types';
import { useStore } from '@/state/store';
import { Button, Field, Input, Select, Sheet, Textarea } from '../primitives';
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
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const cats = snapshot.categories.filter((c) => !c.archived).sort(bySort);
  // Un solo desplegable: categoría, actividad o subactividad.
  const pick = subactivityId ? `s:${subactivityId}` : activityId ? `a:${activityId}` : categoryId ? `c:${categoryId}` : '';
  const choose = (v: string) => {
    const [k, id] = v.split(':');
    const sub = k === 's' ? snapshot.subactivities.find((x) => x.id === id) : undefined;
    const act = k === 'a' ? snapshot.activities.find((x) => x.id === id) : sub ? snapshot.activities.find((x) => x.id === sub.activityId) : undefined;
    setSubactivityId(sub?.id ?? '');
    setActivityId(act?.id ?? '');
    setCategoryId(k === 'c' ? id : (act?.categoryId ?? ''));
  };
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
        <Field label="What did you do?">
          {(id) => (
            <Select id={id} value={pick} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose…</option>
              {cats.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  <option value={`c:${c.id}`}>{c.name}</option>
                  {snapshot.activities.filter((a) => a.categoryId === c.id && !a.archived).sort(bySort).flatMap((a) => [
                    <option key={a.id} value={`a:${a.id}`}>{a.name}</option>,
                    ...snapshot.subactivities.filter((x) => x.activityId === a.id && !x.archived).sort(bySort).map((x) => (
                      <option key={x.id} value={`s:${x.id}`}>{`${a.name} › ${x.name}`}</option>
                    )),
                  ])}
                </optgroup>
              ))}
            </Select>
          )}
        </Field>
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
