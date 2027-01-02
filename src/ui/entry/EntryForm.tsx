'use client';

import { useEffect, useRef, useState } from 'react';
import { computeRange, validateEntry } from '@/domain/entries';
import { formatDuration, maskClockInput, parseClockInput, toClockInput } from '@/domain/format';
import { goalMetrics } from '@/domain/goals';
import { uuid } from '@/domain/ids';
import { localTimeZone, nowIso, timeOfDay, todayKey } from '@/domain/time';
import type { EntryMethod, GoalMetric, TimeEntry } from '@/domain/types';
import { useStore, UserError } from '@/state/store';
import { GoalForm } from '../goals/GoalForm';
import { AddMilestone } from '../goals/Milestones';
import { COUNT_PRESETS } from '../goals/Metrics';
import { Icon } from '../icons';
import { Button, Field, FormSection, Input, Select, Sheet, Textarea, cx } from '../primitives';
import { useUI } from '../ui-context';
import type { EntryFormRequest } from '../ui-context';
import { HierarchyPicker } from './HierarchyPicker';
import type { Selection } from './HierarchyPicker';
import { selectedActivities } from './HierarchyPicker';

const QUICK = [15, 30, 45, 60, 90];

export function EntryForm() {
  const { entryForm } = useUI();
  if (!entryForm) return null;
  return <EntryFormInner key={entryForm.entryId ?? 'new'} req={entryForm} />;
}

function EntryFormInner({ req }: { req: EntryFormRequest }) {
  const store = useStore();
  const ui = useUI();
  const { snapshot, subsByEntry } = store;
  const existing = req.entryId ? snapshot.entries.find((e) => e.id === req.entryId) : undefined;
  const lockedTimes = !!existing && (existing.method === 'timer' || existing.method === 'pomodoro');

  const [id] = useState(() => existing?.id ?? uuid());
  const [date, setDate] = useState(existing?.date ?? req.date ?? todayKey());
  const [sel, setSel] = useState<Selection>(() => ({
    categoryId: existing?.categoryId ?? (req.activityId ? store.lookup.activity.get(req.activityId)?.categoryId : undefined),
    activityId: existing?.activityId ?? (req.activityId && store.lookup.activity.has(req.activityId) ? req.activityId : undefined),
    extraActivityIds: existing?.extraActivityIds,
    subs: (existing ? (subsByEntry.get(existing.id) ?? []) : []).map((l) => ({ subactivityId: l.subactivityId, durationSeconds: l.durationSeconds })),
  }));
  const initMin = existing ? Math.round(existing.durationSeconds / 60) : 0;
  const [dur, setDur] = useState(existing ? toClockInput(initMin) : '');
  const [start, setStart] = useState(existing?.startAt ? timeOfDay(existing.startAt) : '');
  const [end, setEnd] = useState(existing?.endAt ? timeOfDay(existing.endAt) : '');
  const [goalId, setGoalId] = useState(existing?.goalId ?? req.goalId ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const errRef = useRef<HTMLUListElement>(null);
  // Si falla al guardar, lleva el aviso a la vista (está al final del formulario).
  useEffect(() => { if (errors.length) errRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [errors]);
  const [busy, setBusy] = useState(false);

  const range = start && end ? computeRange(date, start, end) : null;
  const goals = snapshot.goals.filter((g) => !g.archived || g.id === goalId);
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  // Hitos marcados en esta sesión: ids existentes + nombres nuevos.
  const [hitos, setHitos] = useState<Set<string>>(
    () => new Set(existing ? snapshot.goals.flatMap((g) => (g.milestones ?? []).filter((m) => m.entryId === existing.id).map((m) => m.id)) : []),
  );
  const [newHitos, setNewHitos] = useState<string[]>([]);
  // Cantidades de las medidas del objetivo (texto del input por id de medida).
  const [measures, setMeasures] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(existing?.measures ?? {}).map(([k, v]) => [k, String(v)])),
  );
  const baseGoal = goalId ? snapshot.goals.find((g) => g.id === goalId) : undefined;
  // Medidas nuevas añadidas desde aquí (series, reps, kg…): se guardan en el objetivo/track al guardar.
  const [extraMetrics, setExtraMetrics] = useState<GoalMetric[]>([]);
  // Medidas del track que no cuentas en este registro (al editar, las que no tenían valor).
  const [off, setOff] = useState<Set<string>>(() =>
    new Set(existing ? (baseGoal?.metrics ?? []).filter((m) => !existing.measures?.[m.id]).map((m) => m.id) : []),
  );
  // Time se puede desmarcar: registro solo con cantidades o conteo.
  const [useTime, setUseTime] = useState(() => !existing || existing.durationSeconds > 0 || !!existing.startAt);
  const goal = baseGoal && extraMetrics.length ? { ...baseGoal, metrics: [...(baseGoal.metrics ?? []), ...extraMetrics] } : baseGoal;
  const hitoOptions = (goal?.milestones ?? []).filter((m) => !m.achievedAt || m.entryId === id);
  const toggleHito = (mid: string) =>
    setHitos((s) => {
      const n = new Set(s);
      if (n.has(mid)) n.delete(mid);
      else n.add(mid);
      return n;
    });

  /** Guarda en los objetivos los hitos marcados en este registro. */
  const saveHitos = async (entryDate: string) => {
    for (const g of snapshot.goals) {
      const list = g.milestones ?? [];
      const isTarget = g.id === goalId;
      const next = list.map((m) => {
        if (isTarget && hitos.has(m.id)) return m.entryId === id ? m : { ...m, achievedAt: entryDate, entryId: id };
        if (m.entryId === id) return { ...m, achievedAt: undefined, entryId: undefined };
        return m;
      });
      if (isTarget) next.push(...newHitos.map((name) => ({ id: uuid(), name, achievedAt: entryDate, entryId: id })));
      const changed = next.length !== list.length || next.some((m, i) => m !== list[i]);
      if (changed) await store.setGoalMilestones(g.id, next);
    }
  };
  const timerActive = !!snapshot.timer;

  const path = sel.categoryId
    ? [
        store.lookup.category.get(sel.categoryId)?.name,
        selectedActivities(sel).map((x) => store.lookup.activity.get(x)?.name).join(' + '),
        sel.subs.length ? sel.subs.map((x) => store.lookup.subactivity.get(x.subactivityId)?.name).join(', ') : '',
      ].filter(Boolean).join(' › ')
    : 'Not chosen';
  const whenSummary = range
    ? `${start}–${end}`
    : parseClockInput(dur)
      ? formatDuration(parseClockInput(dur)!)
      : 'Not set';

  const setDuration = (totalMin: number) => setDur(toClockInput(totalMin));
  const parsedDur = parseClockInput(dur);

  /** Al completar inicio y final, la duración se rellena con el intervalo. */
  const setTimes = (s: string, e: string) => {
    setStart(s);
    setEnd(e);
    const r = s && e ? computeRange(date, s, e) : null;
    if (r) setDuration(Math.round(r.seconds / 60));
  };

  const close = () => ui.closeAll();

  const save = async () => {
    if (busy) return;
    const metricIds = new Set((goal?.metrics ?? []).map((m) => m.id).filter((id) => !off.has(id)));
    const amounts = Object.fromEntries(
      Object.entries(measures).filter(([k, v]) => metricIds.has(k) && v.trim() !== '' && Number(v) > 0).map(([k, v]) => [k, Number(v)]),
    );
    const hasAmounts = Object.keys(amounts).length > 0;
    if (Object.entries(measures).some(([k, v]) => metricIds.has(k) && v.trim() !== '' && !(Number(v) >= 0))) {
      return setErrors(['Amounts must be positive numbers.']);
    }
    if (parsedDur === null && (useTime || lockedTimes)) return setErrors(['Invalid duration: use H:MM (minutes 00–59).']);
    const timeOff = !useTime && !lockedTimes;
    const typed = timeOff ? 0 : (parsedDur ?? 0);
    let durationSeconds = typed;
    let startAt: string | undefined;
    let endAt: string | undefined;
    const errs: string[] = [];
    // Tracks y sesiones se pueden contar sin tiempo (igual que al registrarlos).
    const countOnly = timeOff || goal?.type === 'log' || goal?.type === 'frequency' || (!!existing && !existing.durationSeconds);
    if (!typed && !start && !end && !lockedTimes && !hasAmounts && !countOnly) {
      return setErrors([goal?.metrics?.length ? 'Enter a duration, a time range or an amount.' : 'Enter a duration or a start and end time.']);
    }
    if (!timeOff && (start || end || lockedTimes)) {
      if (!range) errs.push('Enter different start and end times, or leave both empty.');
      else {
        startAt = range.startAt;
        endAt = range.endAt;
        durationSeconds = typed || range.seconds;
        if (durationSeconds > range.seconds) errs.push('Duration can’t exceed the time between start and end.');
      }
    }
    errs.push(...validateEntry({ categoryId: sel.categoryId, durationSeconds, subactivities: sel.subs, allowZeroDuration: hasAmounts || countOnly }));
    if (errs.length) return setErrors(errs);
    const method: EntryMethod =
      existing && existing.method !== 'duration' && existing.method !== 'range' ? existing.method : startAt ? 'range' : 'duration';
    const t = nowIso();
    const entry = {
      ...(existing ?? { createdAt: t, timeZone: localTimeZone() }),
      id,
      date,
      categoryId: sel.categoryId!,
      activityId: sel.activityId,
      extraActivityIds: sel.extraActivityIds?.length ? sel.extraActivityIds : undefined,
      startAt,
      endAt,
      durationSeconds,
      method,
      goalId: goalId || undefined,
      measures: hasAmounts ? amounts : undefined,
      notes: notes.trim(),
      updatedAt: t,
    } as TimeEntry;
    setBusy(true);
    try {
      if (baseGoal && extraMetrics.length) await store.updateGoal(baseGoal.id, { metrics: [...(baseGoal.metrics ?? []), ...extraMetrics] });
      await store.saveEntry(entry, sel.subs);
      await saveHitos(date);
      const marked = (goalId ? hitos.size : 0) + newHitos.length;
      ui.toast(marked ? `Entry saved · ${marked} milestone${marked > 1 ? 's' : ''}` : existing ? 'Entry updated' : 'Entry saved');
      close();
    } catch {
      setErrors(['Couldn’t save. Please try again.']);
    } finally {
      setBusy(false);
    }
  };

  const startTimer = async () => {
    if (busy) return;
    if (!sel.categoryId) return setErrors(['Choose a category.']);
    const subErr = validateEntry({ categoryId: sel.categoryId, durationSeconds: 24 * 3600, subactivities: sel.subs });
    if (subErr.length) return setErrors(subErr);
    setBusy(true);
    try {
      await store.startTimer(
        { categoryId: sel.categoryId, activityId: sel.activityId, subactivities: sel.subs, goalId: goalId || undefined, notes: notes.trim() },
        'normal',
      );
      ui.toast('Timer started');
      close();
    } catch (e) {
      setErrors([e instanceof UserError ? e.message : 'Couldn’t start.']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      wide
      onClose={close}
      title={existing ? 'Edit entry' : 'New entry'}
      footer={
        <>
            <Button className="flex-1" onClick={close}>Cancel</Button>
            {!existing && (
              <Button className="flex-1" icon="play" onClick={startTimer} disabled={busy || timerActive} title="Start timing now">
                Start
              </Button>
            )}
            <Button className="flex-1" variant="primary" onClick={save} disabled={busy}>Save</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {timerActive && !existing && (
          <p className="rounded-xl bg-warn/15 p-3 text-sm">A timer is already running: finish it from the top bar to start another.</p>
        )}

        <FormSection step={1} title="What you did" summary={path}>
          <HierarchyPicker value={sel} onChange={setSel} />
        </FormSection>

        <FormSection step={2} title="When and how much" summary={whenSummary}>
            <Field label="Date">{(fid) => <Input id={fid} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />}</Field>
          {(
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">What do you count?</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={useTime} disabled={!!lockedTimes} onClick={() => setUseTime(!useTime)}
                  className={cx('min-h-9 rounded-full border px-3 text-xs font-semibold', useTime ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface')}>
                  Time
                </button>
                {goal && COUNT_PRESETS.map((p) => {
                  const savedM = baseGoal?.metrics?.find((m) => m.name.toLowerCase() === p.name.toLowerCase());
                  const saved = !!savedM && !off.has(savedM.id);
                  const added = extraMetrics.find((m) => m.name.toLowerCase() === p.name.toLowerCase());
                  return (
                    <button key={p.name} type="button" aria-pressed={!!(saved || added)}
                      onClick={() => {
                        if (savedM) { const n = new Set(off); if (n.has(savedM.id)) n.delete(savedM.id); else n.add(savedM.id); setOff(n); return; }
                        setExtraMetrics(added ? extraMetrics.filter((m) => m.id !== added.id) : [...extraMetrics, { id: uuid(), ...p }]);
                      }}
                      className={cx('min-h-9 rounded-full border px-3 text-xs font-semibold', saved || added ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface')}>
                      {p.name}
                    </button>
                  );
                })}
              </div>
              {!goal && <p className="text-xs text-muted">To count reps, sets, weight… link a goal or track in step 3.</p>}
            </div>
          )}
          {goal && goalMetrics(goal).some((m) => !off.has(m.id)) && (
            <div className="flex flex-col gap-2 rounded-xl bg-surface2 p-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">How much today</span>
              <div className="grid grid-cols-2 gap-2">
                {goalMetrics(goal).filter((m) => !off.has(m.id)).map((m) => (
                  <Field key={m.id} label={m.name}>
                    {(fid) => (
                      <div className="flex items-center gap-2">
                        <Input
                          id={fid}
                          type="number"
                          min={0}
                          inputMode="decimal"
                          placeholder="0"
                          value={measures[m.id] ?? ''}
                          onChange={(e) => setMeasures({ ...measures, [m.id]: e.target.value })}
                        />
                        <span className="shrink-0 text-xs text-muted">{m.unit}</span>
                      </div>
                    )}
                  </Field>
                ))}
              </div>
                          </div>
          )}
            {useTime && <>
            <p className="rounded-xl bg-surface2 px-3 py-2 text-xs text-muted">Enter a duration, a time range or both. With a time range, duration is calculated for you.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-3">
                <Field label="Duration" hint={parsedDur ? `= ${formatDuration(parsedDur)}` : 'H:MM · e.g. 130 → 1:30'}>
                  {(fid) => (
                    <Input
                      id={fid}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="0:00"
                      value={dur}
                      onChange={(e) => setDur(maskClockInput(e.target.value))}
                      className="max-w-[10rem] text-center font-mono text-2xl tabular-nums sm:text-2xl"
                    />
                  )}
                </Field>
                <div className="flex flex-wrap gap-2">
                  {QUICK.map((m) => (
                    <button key={m} type="button" onClick={() => setDuration(m)} className="min-h-10 rounded-full border border-line px-3 text-sm hover:bg-surface2">
                      {formatDuration(m * 60)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-3 border-t border-line pt-4 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Start time">{(fid) => <Input id={fid} type="time" value={start} onChange={(e) => setTimes(e.target.value, end)} />}</Field>
                  <Field label="End time">{(fid) => <Input id={fid} type="time" value={end} onChange={(e) => setTimes(start, e.target.value)} />}</Field>
                </div>
                <p className="text-xs text-muted">
                  {range ? (
                    <>
                      Range <strong className="text-fg">{formatDuration(range.seconds)}</strong>
                      {range.crossesMidnight && ' · ends the next day'}. Shorten the duration to exclude breaks.
                    </>
                  ) : lockedTimes ? (
                    'Required for timer entries.'
                  ) : (
                    'Optional.'
                  )}
                </p>
              </div>
            </div>
            </>}
          </FormSection>
        <FormSection step={3} title="Goal and milestones" summary={goal ? goal.name : 'optional'}>
          <div className="flex items-end gap-2">
            <Field label="Related goal" className="flex-1">
              {(fid) => (
                <Select id={fid} value={goalId} onChange={(e) => { setGoalId(e.target.value); setHitos(new Set()); setNewHitos([]); setMeasures({}); }}>
                  <option value="">None</option>
                  {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </Select>
              )}
            </Field>
            <Button icon="plus" onClick={() => setGoalFormOpen(true)}>New goal</Button>
          </div>
          {goal && (
            <div className="flex flex-col gap-2 rounded-xl bg-surface2 p-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Milestones achieved this session</span>
              {hitoOptions.length > 0 || newHitos.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {hitoOptions.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={hitos.has(m.id)}
                      onClick={() => toggleHito(m.id)}
                      className={cx('inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm', hitos.has(m.id) ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface')}
                    >
                      <Icon name="target" size={16} /> {m.name}
                    </button>
                  ))}
                  {newHitos.map((n) => (
                    <button key={n} type="button" onClick={() => setNewHitos(newHitos.filter((x) => x !== n))} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-accent bg-accent px-3.5 text-sm text-accentfg" aria-label={`Remove ${n}`}>
                      <Icon name="target" size={16} /> {n} <Icon name="x" size={14} />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">This goal has no pending milestones.</p>
              )}
              <AddMilestone placeholder="New milestone achieved today" onAdd={(n) => !newHitos.includes(n) && setNewHitos([...newHitos, n])} />
              <p className="text-xs text-muted">Saved when you tap Save, with the entry’s date.</p>
            </div>
          )}
        </FormSection>
        <FormSection step={4} title="Notes" summary={notes.trim() ? 'written' : 'optional'}>
          <Field label="Notes">{(fid) => <Textarea id={fid} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Anything about this entry: how it went, weights, feelings…" />}</Field>
        </FormSection>

        {errors.length > 0 && (
          <ul ref={errRef} className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
      </div>
      {goalFormOpen && <GoalForm onClose={() => setGoalFormOpen(false)} onSaved={(gid) => { setGoalId(gid); setHitos(new Set()); setNewHitos([]); }} />}
    </Sheet>
  );
}
