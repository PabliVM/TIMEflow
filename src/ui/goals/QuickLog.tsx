'use client';

import { useState } from 'react';
import { computeRange, validateEntry } from '@/domain/entries';
import { formatDuration, maskClockInput, parseClockInput } from '@/domain/format';
import { bySort } from '@/domain/hierarchy';
import { formatAmount, goalMetrics, metricTotal } from '@/domain/goals';
import { uuid } from '@/domain/ids';
import { localTimeZone, nowIso, todayKey } from '@/domain/time';
import type { Goal, TimeEntry } from '@/domain/types';
import { useStore } from '@/state/store';
import { readLocal, writeLocal } from '../hooks';
import { Icon } from '../icons';
import { GoalForm } from './GoalForm';
import { NewTrackForm } from './NewTrackForm';
import { Button, Field, Input, Sheet, Textarea, cx } from '../primitives';
import { useUI } from '../ui-context';
import type { QuickLogRequest } from '../ui-context';

const QUICK = [15, 30, 45, 60];

export function QuickLog() {
  const ui = useUI();
  const { quickLog } = ui;
  const { snapshot } = useStore();
  const goal = quickLog ? snapshot.goals.find((g) => g.id === quickLog.goalId) : undefined;
  if (!quickLog || !goal) return null;
  // Tracks: mismo formulario que New track (varias actividades, valores comunes o por actividad).
  if (goal.type === 'log') return <NewTrackForm key={goal.id} track={goal} date={quickLog.date} onClose={() => ui.openQuickLog(null)} />;
  return <QuickLogInner key={`${goal.id}-${quickLog.activityId ?? ''}`} goal={goal} req={quickLog} />;
}

/** Registro del día desde un objetivo: la categoría y la actividad se deducen del objetivo. */
function QuickLogInner({ goal, req }: { goal: Goal; req: QuickLogRequest }) {
  const store = useStore();
  const { snapshot, lookup } = store;
  const ui = useUI();

  // Actividad: la sugerida, la del último registro del objetivo o la primera vinculada.
  const last = snapshot.entries
    .filter((e) => e.goalId === goal.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
  const links = snapshot.goalLinks.filter((l) => l.goalId === goal.id);
  const linkedActivity =
    links.find((l) => l.activityId)?.activityId ??
    (links.find((l) => l.subactivityId) ? lookup.subactivity.get(links.find((l) => l.subactivityId)!.subactivityId!)?.activityId : undefined);
  const [editing, setEditing] = useState(false);
  const [activityId, setActivityId] = useState<string | undefined>(() => {
    const a = req.activityId ?? goal.logActivityId ?? last?.activityId ?? linkedActivity;
    return a && lookup.activity.has(a) ? a : undefined;
  });
  const [categoryId, setCategoryId] = useState<string | undefined>(
    () => (activityId && lookup.activity.get(activityId)?.categoryId) || goal.logCategoryId || last?.categoryId || goal.categoryId,
  );

  const [date, setDate] = useState(req.date ?? todayKey());
  const [dur, setDur] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const metrics = goalMetrics(goal);
  // Páginas: cantidad leída o "hasta la página N" (se calcula la diferencia con lo registrado).
  const [upto, setUpto] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(metrics.map((m) => [m.id, readLocal(`timeflow.upto.${goal.id}.${m.id}`) === '1'])),
  );
  const isPages = (unit: string) => /page|p[aá]g/i.test(unit);
  /** Página en la que vas: la guardada o, si no hay, lo leído hasta ahora. */
  const lastPage = (id: string) => metrics.find((m) => m.id === id)?.position ?? metricTotal(goal, snapshot.entries, id);
  const [from, setFrom] = useState<Record<string, string>>({});
  const fromOf = (id: string) => (from[id]?.trim() ? Number(from[id]) : lastPage(id));
  /** Valor final (cantidad) de una medida según el modo. */
  const amountOf = (id: string): number | null => {
    const raw = amounts[id]?.trim();
    if (!raw) return 0;
    const n = Number(raw);
    if (!(n >= 0) || (upto[id] && !(fromOf(id) >= 0))) return null;
    return upto[id] ? n - fromOf(id) : n;
  };
  const pending = (goal.milestones ?? []).filter((m) => !m.achievedAt);
  const parsed = parseClockInput(dur);
  // Hora de inicio y fin opcionales (para saber a qué horas lo haces).
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const range = start && end ? computeRange(date, start, end) : null;
  const close = () => ui.openQuickLog(null);
  // Tracks activos (el más usado recientemente primero) para cambiar de track sin salir.
  const lastUse = new Map<string, string>();
  for (const e of snapshot.entries) if (e.goalId && (lastUse.get(e.goalId) ?? '') < e.date) lastUse.set(e.goalId, e.date);
  const tracks = snapshot.goals
    .filter((g) => g.type === 'log' && !g.archived && g.status !== 'achieved')
    .sort((a, b) => (lastUse.get(b.id) ?? '').localeCompare(lastUse.get(a.id) ?? '') || a.name.localeCompare(b.name));
  const needsCategory = !categoryId;
  const cats = snapshot.categories.filter((c) => !c.archived).sort(bySort);
  const acts = snapshot.activities.filter((a) => a.categoryId === categoryId && !a.archived).sort(bySort);
  const subsOfAct = activityId ? snapshot.subactivities.filter((x) => x.activityId === activityId && !x.archived).sort(bySort) : [];
  // Subactividades de este registro (varias; tiempo y medidas comunes). Por defecto, las del último registro.
  const [subIds, setSubIds] = useState<string[]>(() =>
    last && last.activityId === activityId ? snapshot.entrySubactivities.filter((l) => l.entryId === last.id).map((l) => l.subactivityId) : [],
  );

  const save = async () => {
    if (busy) return;
    if (parsed === null) return setErrors(['Invalid duration: use H:MM (minutes 00–59).']);
    const bad = metrics.find((m) => {
      const v = amountOf(m.id);
      return v === null || (upto[m.id] && amounts[m.id]?.trim() && v <= 0);
    });
    if (bad) {
      return setErrors([upto[bad.id] ? `The end page must be after page ${formatAmount(fromOf(bad.id))}.` : 'Amounts must be positive numbers.']);
    }
    const measures = Object.fromEntries(metrics.map((m) => [m.id, amountOf(m.id) ?? 0]).filter(([, v]) => (v as number) > 0));
    const hasAmounts = Object.keys(measures).length > 0;
    const countsTimes = goal.type === 'log' || goal.type === 'frequency';
    if ((start || end) && !range) return setErrors(['Enter both start and end times (different), or leave them empty.']);
    const seconds = parsed || range?.seconds || 0;
    if (range && parsed && parsed > range.seconds) return setErrors(['Time can’t exceed the time between start and end.']);
    if (!seconds && !hasAmounts && !countsTimes) return setErrors([metrics.length ? 'Enter how long, or how much you did.' : 'Enter how long you spent.']);
    const errs = validateEntry({ categoryId, durationSeconds: seconds, subactivities: subIds.map(() => ({})), allowZeroDuration: hasAmounts || countsTimes });
    if (errs.length) return setErrors(errs);
    const t = nowIso();
    const entry: TimeEntry = {
      id: uuid(),
      date,
      categoryId: categoryId!,
      activityId,
      durationSeconds: seconds,
      method: range ? 'range' : 'duration',
      startAt: range?.startAt,
      endAt: range?.endAt,
      goalId: goal.id,
      measures: hasAmounts ? measures : undefined,
      notes: notes.trim(),
      timeZone: localTimeZone(),
      createdAt: t,
      updatedAt: t,
    };
    setBusy(true);
    try {
      await store.saveEntry(entry, subIds.filter((x) => subsOfAct.some((s) => s.id === x)).map((x) => ({ subactivityId: x })));
      // Recordar en qué página vas para el próximo registro.
      const positions = new Map<string, number>();
      for (const m of metrics) {
        const raw = amounts[m.id]?.trim();
        if (!raw || !isPages(m.unit)) continue;
        if (upto[m.id]) positions.set(m.id, Number(raw));
        else if (m.position !== undefined || from[m.id]?.trim()) positions.set(m.id, fromOf(m.id) + Number(raw));
      }
      if (positions.size) {
        await store.updateGoal(goal.id, { metrics: (goal.metrics ?? []).map((m) => (positions.has(m.id) ? { ...m, position: positions.get(m.id) } : m)) });
      }
      if (done.size) {
        await store.setGoalMilestones(
          goal.id,
          (goal.milestones ?? []).map((m) => (done.has(m.id) ? { ...m, achievedAt: date, entryId: entry.id } : m)),
        );
      }
      if (!goal.logCategoryId) await store.updateGoal(goal.id, { logCategoryId: categoryId, logActivityId: activityId });
      ui.toast(done.size ? `Logged · ${done.size} milestone${done.size > 1 ? 's' : ''}` : 'Logged');
      close();
    } catch {
      setErrors(['Couldn’t save. Please try again.']);
    } finally {
      setBusy(false);
    }
  };

  const where = [categoryId && lookup.category.get(categoryId)?.name, activityId && lookup.activity.get(activityId)?.name].filter(Boolean).join(' › ');

  return (
    <Sheet
      open
      onClose={close}
      title={goal.type === 'log' ? 'Track' : `Log · ${goal.name}`}
      footer={
        <>
          <Button className="flex-1" onClick={close}>Cancel</Button>
          <Button className="flex-[2]" variant="primary" icon={goal.type === 'log' || goal.type === 'frequency' ? 'check' : undefined} onClick={save} disabled={busy}>
            {goal.type === 'log' || goal.type === 'frequency' ? 'Done' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {goal.type === 'log' && (
          <div role="radiogroup" aria-label="Which track" className="flex flex-wrap gap-2">
            {tracks.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={t.id === goal.id}
                onClick={() => t.id !== goal.id && ui.openQuickLog({ goalId: t.id, date })}
                className={cx(
                  'min-h-10 rounded-full border px-3.5 text-sm font-semibold',
                  t.id === goal.id ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface hover:bg-surface2',
                )}
              >
                {t.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                close();
                ui.setGoalFormOpen('log');
              }}
              className="min-h-10 rounded-full border border-dashed border-line px-3.5 text-sm font-semibold text-accent"
            >
              + New
            </button>
          </div>
        )}
        {goal.type === 'log' && (
          <button type="button" onClick={() => setEditing(true)} className="-mt-2 self-start text-xs font-semibold text-accent">
            Edit what you count{metrics.length ? ` · ${metrics.map((m) => m.name).join(', ')}` : ''}
          </button>
        )}
        {editing && <GoalForm goalId={goal.id} onClose={() => setEditing(false)} />}
        {needsCategory ? (
          <div className="flex flex-col gap-2 rounded-xl bg-surface2 p-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Where does this goal belong?</span>
            <p className="text-xs text-muted">Pick it once; next time it’s filled in for you.</p>
            <div className="flex flex-wrap gap-2">
              {cats.map((c) => (
                <button key={c.id} type="button" onClick={() => setCategoryId(c.id)} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: lookup.category.get(categoryId!)?.color }} />
              <span className="min-w-0 flex-1 truncate">{where}</span>
              <button
                type="button"
                className="shrink-0 text-xs font-semibold text-accent"
                onClick={() => {
                  close();
                  ui.openEntryForm({ goalId: goal.id, activityId, date });
                }}
              >
                Change
              </button>
            </div>
            {subsOfAct.length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Subactivities">
                {subsOfAct.map((x) => {
                  const on = subIds.includes(x.id);
                  return (
                    <button key={x.id} type="button" aria-pressed={on} onClick={() => setSubIds(on ? subIds.filter((y) => y !== x.id) : [...subIds, x.id])}
                      className={cx('min-h-9 rounded-full border px-3 text-xs font-semibold', on ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface')}>
                      {x.name}
                    </button>
                  );
                })}
              </div>
            )}
            {!activityId && acts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {acts.map((a) => (
                  <button key={a.id} type="button" onClick={() => setActivityId(a.id)} className="min-h-9 rounded-full border border-dashed border-line px-3 text-xs text-muted hover:text-fg">
                    {a.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <Field label="Day">{(id) => <Input id={id} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />}</Field>

        {metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {metrics.map((m) => {
              const pages = isPages(m.unit);
              const delta = amountOf(m.id);
              return (
                <div key={m.id} className={cx('flex flex-col gap-1.5', pages && 'col-span-2')}>
                  {pages && (
                    <div role="radiogroup" aria-label={`${m.name} mode`} className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
                      {[false, true].map((u) => (
                        <button
                          key={String(u)}
                          type="button"
                          role="radio"
                          aria-checked={!!upto[m.id] === u}
                          onClick={() => {
                            setUpto({ ...upto, [m.id]: u });
                            setAmounts({ ...amounts, [m.id]: '' });
                            writeLocal(`timeflow.upto.${goal.id}.${m.id}`, u ? '1' : '0');
                          }}
                          className={cx('min-h-9 rounded-lg text-xs font-semibold', !!upto[m.id] === u ? 'bg-surface text-fg shadow-sm' : 'text-muted')}
                        >
                          {u ? 'Up to page' : m.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {upto[m.id] ? (
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="From page">
                        {(id) => (
                          <Input
                            id={id}
                            type="number"
                            min={0}
                            inputMode="numeric"
                            className="text-center font-mono text-xl tabular-nums sm:text-xl"
                            value={from[m.id] ?? String(lastPage(m.id))}
                            onChange={(e) => setFrom({ ...from, [m.id]: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="To page">
                        {(id) => (
                          <Input
                            id={id}
                            type="number"
                            min={0}
                            inputMode="numeric"
                            placeholder="—"
                            className="text-center font-mono text-xl tabular-nums sm:text-xl"
                            value={amounts[m.id] ?? ''}
                            onChange={(e) => setAmounts({ ...amounts, [m.id]: e.target.value })}
                          />
                        )}
                      </Field>
                    </div>
                  ) : (
                    <Field label={m.name}>
                      {(id) => (
                        <div className="flex items-center gap-2">
                          <Input
                            id={id}
                            type="number"
                            min={0}
                            inputMode="decimal"
                            placeholder="0"
                            className="max-w-[10rem] text-center font-mono text-xl tabular-nums sm:text-xl"
                            value={amounts[m.id] ?? ''}
                            onChange={(e) => setAmounts({ ...amounts, [m.id]: e.target.value })}
                          />
                          <span className="shrink-0 text-xs text-muted">{m.unit}</span>
                        </div>
                      )}
                    </Field>
                  )}
                  {upto[m.id] && (
                    <p className="text-xs text-muted">
                      {delta && delta > 0 ? (
                        <strong className="text-fg">
                          +{formatAmount(delta)} {m.unit}
                        </strong>
                      ) : (
                        'Next time it starts from where you stop today.'
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start · optional">{(id) => <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="End · optional">{(id) => <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
          </div>
          {range && !parsed && <p className="-mt-1 text-xs text-muted">= {formatDuration(range.seconds)}</p>}
          <Field label={range || metrics.length || goal.type === 'log' || goal.type === 'frequency' ? 'Time · optional' : 'Time'} hint={parsed ? `= ${formatDuration(parsed)}` : range ? 'Leave empty to use start–end.' : 'H:MM · e.g. 45 → 0:45'}>
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0:00"
                value={dur}
                onChange={(e) => setDur(maskClockInput(e.target.value))}
                className="max-w-[10rem] text-center font-mono text-xl tabular-nums sm:text-xl"
              />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            {QUICK.map((m) => (
              <button key={m} type="button" onClick={() => setDur(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`)} className="min-h-10 rounded-full border border-line px-3 text-sm hover:bg-surface2">
                {formatDuration(m * 60)}
              </button>
            ))}
          </div>
        </div>

        {pending.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Milestones reached today · optional</span>
            <div className="flex flex-wrap gap-2">
              {pending.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={done.has(m.id)}
                  onClick={() => setDone((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
                  className={cx('inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm', done.has(m.id) ? 'border-accent bg-accent text-accentfg' : 'border-line')}
                >
                  <Icon name="target" size={16} /> {m.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <Field label="Note · optional">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you do?" />}</Field>

        {errors.length > 0 && (
          <ul className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
