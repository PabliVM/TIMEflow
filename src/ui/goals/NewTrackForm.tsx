'use client';

import { useState } from 'react';
import { computeRange, validateEntry } from '@/domain/entries';
import { formatDuration, maskClockInput, parseClockInput } from '@/domain/format';
import { bySort, CATEGORY_COLORS, entryActivityIds } from '@/domain/hierarchy';
import { uuid } from '@/domain/ids';
import { localTimeZone, nowIso, todayKey } from '@/domain/time';
import type { Goal, GoalMetric, TimeEntry } from '@/domain/types';
import { useStore } from '@/state/store';
import { Button, Field, Input, Sheet, Textarea, cx } from '../primitives';
import { Icon } from '../icons';
import { COUNT_PRESETS } from './Metrics';
import { GoalForm } from './GoalForm';
import type { GoalPrefill } from './GoalForm';
import { useUI } from '../ui-context';

/**
 * Registrar algo que has hecho sin objetivo (p. ej. "hoy he corrido 30 min", "300 sentadillas").
 * Se guarda como Track con el nombre de la subactividad/actividad, para poder contarlo después.
 */
export function NewTrackForm({ onClose, track: fixed, date: initialDate }: { onClose: () => void; track?: Goal; date?: string }) {
  const store = useStore();
  const { snapshot } = store;
  const ui = useUI();
  // Repetir un track: parte de su última sesión (categoría, actividades, subactividades y modo).
  const [session] = useState(() => {
    if (!fixed) return [] as TimeEntry[];
    const mine = snapshot.entries.filter((e) => e.goalId === fixed.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    return mine.length ? mine.filter((e) => e.date === mine[0].date && e.createdAt === mine[0].createdAt) : [];
  });
  const [categoryId, setCategoryId] = useState(() => session[0]?.categoryId ?? fixed?.logCategoryId ?? '');
  // Varias actividades (misma categoría): la primera es la principal.
  const [actIds, setActIds] = useState<string[]>(() =>
    session.length ? [...new Set(session.flatMap((e) => entryActivityIds(e)))] : fixed?.logActivityId ? [fixed.logActivityId] : [],
  );
  // Varias actividades: mismos valores para todas o cada una los suyos (se guarda un registro por actividad).
  const [each, setEach] = useState(session.length > 1);
  const [per, setPer] = useState<Record<string, { dur: string; vals: Record<string, string> }>>({});
  const perOf = (aid: string) => per[aid] ?? { dur: '', vals: {} };
  const splitting = each && actIds.length > 1;
  const activityId = actIds.length === 1 ? actIds[0] : '';
  const mainActivityId = actIds[0] ?? '';
  // Varias subactividades en un mismo registro (medidas y tiempo, comunes).
  const [subIds, setSubIds] = useState<string[]>(() =>
    session.flatMap((e) => snapshot.entrySubactivities.filter((l) => l.entryId === e.id).map((l) => l.subactivityId)),
  );
  const subactivityId = subIds.length === 1 && actIds.length <= 1 ? subIds[0] : '';
  const [date, setDate] = useState(initialDate ?? todayKey());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [dur, setDur] = useState('');
  // Qué cuentas: tiempo y/o medidas (series, reps, peso…). Se recuerdan en el track.
  const [useTime, setUseTime] = useState(() => !fixed || !fixed.metrics?.length || snapshot.entries.some((e) => e.goalId === fixed.id && e.durationSeconds > 0));
  const [metrics, setMetrics] = useState<GoalMetric[]>(fixed?.metrics ?? []);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<{ name: string; unit: string } | null>(null);
  const trackFor = (n: string) => {
    const k = n.trim().toLocaleLowerCase('es');
    return k ? snapshot.goals.find((g) => g.type === 'log' && !g.archived && g.name.trim().toLocaleLowerCase('es') === k) : undefined;
  };
  /** Al elegir qué has hecho: si ya existe ese track, carga lo que cuenta. */
  const loadCounts = (n: string) => {
    if (fixed) return; // repitiendo un track: se queda con lo que cuenta ese track
    const t = trackFor(n);
    if (!t) return;
    setMetrics(t.metrics ?? []);
    setVals({});
    setUseTime(!t.metrics?.length || snapshot.entries.some((e) => e.goalId === t.id && e.durationSeconds > 0));
  };
  const nameOf = (c: string, a: string, s: string) =>
    (s && snapshot.subactivities.find((x) => x.id === s)?.name) || (a && snapshot.activities.find((x) => x.id === a)?.name) || (c && snapshot.categories.find((x) => x.id === c)?.name) || '';
  const toggleMetric = (p: Omit<GoalMetric, 'id'>) => {
    const on = metrics.find((m) => m.name.toLowerCase() === p.name.toLowerCase());
    setMetrics(on ? metrics.filter((m) => m.id !== on.id) : [...metrics, { id: uuid(), ...p }]);
  };
  const [notes, setNotes] = useState('');
  const [targetId, setTargetId] = useState('');
  const [goalFor, setGoalFor] = useState<GoalPrefill | null>(null);
  const targets = snapshot.goals.filter((g) => g.type !== 'log' && !g.archived && g.status !== 'achieved');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const cats = snapshot.categories.filter((c) => !c.archived).sort(bySort);
  const lastUse = new Map<string, string>();
  for (const e of snapshot.entries) if (e.goalId && (lastUse.get(e.goalId) ?? '') < e.date + e.createdAt) lastUse.set(e.goalId, e.date + e.createdAt);
  const tracks = snapshot.goals
    .filter((g) => g.type === 'log' && !g.archived && g.status !== 'achieved')
    .sort((a, b) => (lastUse.get(b.id) ?? '').localeCompare(lastUse.get(a.id) ?? '') || a.name.localeCompare(b.name));
  const acts = snapshot.activities.filter((a) => a.categoryId === categoryId && !a.archived).sort(bySort);
  const subs = snapshot.subactivities
    .filter((x) => actIds.includes(x.activityId) && !x.archived)
    .sort((a, b) => actIds.indexOf(a.activityId) - actIds.indexOf(b.activityId) || a.sortOrder - b.sortOrder);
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
    if (splitting) {
      const badDur = actIds.find((a) => parseClockInput(perOf(a).dur) === null);
      if (badDur) return setErrors([`Invalid time for ${snapshot.activities.find((x) => x.id === badDur)?.name}: use H:MM.`]);
    }
    const bad = metrics.find((m) => (splitting ? actIds.some((a) => perOf(a).vals[m.id]?.trim() && !(Number(perOf(a).vals[m.id]) >= 0)) : vals[m.id]?.trim() && !(Number(vals[m.id]) >= 0)));
    if (bad) return setErrors([`${bad.name}: enter a number.`]);
    const measures = Object.fromEntries(metrics.map((m) => [m.id, Number(vals[m.id] || 0)]).filter(([, v]) => (v as number) > 0));
    const seconds = parsed || range?.seconds || 0;
    if (range && parsed && parsed > range.seconds) return setErrors(['Time can’t exceed the time between start and end.']);
    const errs = validateEntry({ categoryId, durationSeconds: seconds, subactivities: [], allowZeroDuration: true });
    if (errs.length) return setErrors(errs);
    setBusy(true);
    try {
      const t = nowIso();
      // Reutiliza el track si ya existe con ese nombre; si no, lo crea.
      let track: Goal | undefined = fixed ? snapshot.goals.find((g) => g.id === fixed.id) : trackFor(name);
      if (!track) {
        track = {
          id: uuid(), name, description: '', type: 'log', startDate: date, status: 'in_progress', archived: false, showTenThousand: false,
          createdAt: t, updatedAt: t, logCategoryId: categoryId, logActivityId: mainActivityId || undefined, metrics: metrics.length ? metrics : undefined,
        };
        await store.saveGoal(track, []);
      } else if (metrics.length !== (track.metrics ?? []).length || metrics.some((m) => !track!.metrics?.some((x) => x.id === m.id))) {
        // Lo que cuentas queda guardado en el track (los registros antiguos conservan sus medidas).
        const keep = (track.metrics ?? []).filter((m) => !metrics.some((x) => x.id === m.id) && snapshot.entries.some((e) => e.goalId === track!.id && e.measures?.[m.id]));
        await store.updateGoal(track.id, { metrics: [...metrics, ...keep] });
      }
      if (splitting) {
        // Un registro por actividad, cada uno con su tiempo, medidas y subactividades.
        for (const aid of actIds) {
          const pv = perOf(aid);
          const ms = Object.fromEntries(metrics.map((m) => [m.id, Number(pv.vals[m.id] || 0)]).filter(([, v]) => (v as number) > 0));
          const mine = subIds.filter((sid) => snapshot.subactivities.find((x) => x.id === sid)?.activityId === aid);
          await store.saveEntry(
            {
              id: uuid(), date, categoryId, activityId: aid, durationSeconds: useTime ? (parseClockInput(pv.dur) ?? 0) : 0, method: 'duration',
              goalId: track.id, measures: Object.keys(ms).length ? ms : undefined, notes: notes.trim(), timeZone: localTimeZone(), createdAt: t, updatedAt: t,
            },
            mine.map((x) => ({ subactivityId: x })),
          );
        }
      }
      const entry: TimeEntry = {
        id: uuid(),
        date,
        categoryId,
        activityId: mainActivityId || undefined,
        extraActivityIds: actIds.length > 1 ? actIds.slice(1) : undefined,
        durationSeconds: seconds,
        method: range ? 'range' : 'duration',
        startAt: range?.startAt,
        endAt: range?.endAt,
        goalId: track.id,
        measures: Object.keys(measures).length ? measures : undefined,
        notes: notes.trim(),
        timeZone: localTimeZone(),
        createdAt: t,
        updatedAt: t,
      };
      if (!splitting) await store.saveEntry(entry, subIds.map((x) => ({ subactivityId: x })));
      if (targetId === '__new') {
        ui.toast('Logged · now set up your target');
        setGoalFor({ name: fixed?.name ?? name, logCategoryId: categoryId, logActivityId: mainActivityId || undefined, trackId: track.id });
        return;
      }
      if (targetId) await store.setGoalParent(track.id, targetId);
      ui.toast('Logged');
      onClose();
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Could not save.']);
    } finally {
      setBusy(false);
    }
  };

  if (goalFor) return <GoalForm prefill={goalFor} onClose={onClose} />;

  return (
    <Sheet
      open
      onClose={onClose}
      title={fixed ? 'Track' : 'New track'}
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-[2]" variant="primary" icon="check" onClick={save} disabled={busy}>Done</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {fixed && (
          <div role="radiogroup" aria-label="Which track" className="flex flex-wrap gap-2">
            {tracks.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={t.id === fixed.id}
                onClick={() => t.id !== fixed.id && ui.openQuickLog({ goalId: t.id, date })}
                className={cx('min-h-10 rounded-full border px-3.5 text-sm font-semibold', t.id === fixed.id ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface hover:bg-surface2')}>
                {t.name}
              </button>
            ))}
            <button type="button" onClick={() => { onClose(); ui.setGoalFormOpen('log'); }}
              className="min-h-10 rounded-full border border-dashed border-line px-3.5 text-sm font-semibold text-accent">
              + New
            </button>
          </div>
        )}
        {!fixed && <p className="text-sm text-muted">Something you did, with no goal behind it: a run, 300 squats… Next time it’s one tap away.</p>}
        <Level title="What did you do?">
          {cats.map((c) => (
            <Chip key={c.id} on={categoryId === c.id} color={c.color} onClick={() => { setCategoryId(c.id); setActIds([]); setSubIds([]); loadCounts(nameOf(c.id, '', '')); }}>
              {c.name}
            </Chip>
          ))}
          <AddChip label="category" onAdd={async (n) => { const id = await store.createNode('category', null, n, CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length]); setCategoryId(id); setActIds([]); setSubIds([]); }} />
        </Level>
        {categoryId && (
          <Level title="Activities · optional, pick several">
            {acts.map((a) => (
              <Chip key={a.id} on={actIds.includes(a.id)} onClick={() => {
                const next = actIds.includes(a.id) ? actIds.filter((y) => y !== a.id) : [...actIds, a.id];
                setActIds(next);
                const keep = subIds.filter((sid) => next.includes(snapshot.subactivities.find((x) => x.id === sid)?.activityId ?? ''));
                setSubIds(keep);
                loadCounts(nameOf(categoryId, next.length === 1 ? next[0] : '', keep.length === 1 && next.length === 1 ? keep[0] : ''));
              }}>
                {a.name}
              </Chip>
            ))}
            <AddChip label="activity" onAdd={async (n) => { const id = await store.createNode('activity', categoryId, n); setActIds([...actIds, id]); }} />
          </Level>
        )}
        {actIds.length > 0 && (
          <Level title="Subactivities · optional, pick several">
            {subs.map((x) => (
              <Chip key={x.id} on={subIds.includes(x.id)} onClick={() => { const next = subIds.includes(x.id) ? subIds.filter((y) => y !== x.id) : [...subIds, x.id]; setSubIds(next); loadCounts(nameOf(categoryId, activityId, next.length === 1 && activityId ? next[0] : '')); }}>
                {x.name}
              </Chip>
            ))}
            <AddChip label="subactivity" onAdd={async (n) => { const id = await store.createNode('subactivity', actIds[actIds.length - 1], n); setSubIds([...subIds, id]); }} />
          </Level>
        )}
        <Field label="Day">{(id) => <Input id={id} type="date" value={date} max={todayKey()} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Level title="What do you count?">
          <Chip on={useTime} onClick={() => setUseTime(!useTime)}>Time</Chip>
          {COUNT_PRESETS.map((p) => (
            <Chip key={p.name} on={metrics.some((m) => m.name.toLowerCase() === p.name.toLowerCase())} onClick={() => toggleMetric(p)}>{p.name}</Chip>
          ))}
          {metrics.filter((m) => !COUNT_PRESETS.some((p) => p.name.toLowerCase() === m.name.toLowerCase())).map((m) => (
            <Chip key={m.id} on onClick={() => setMetrics(metrics.filter((x) => x.id !== m.id))}>{m.name}</Chip>
          ))}
          {custom ? (
            <div className="flex w-full gap-2">
              <Input aria-label="What" placeholder="What (e.g. Squats)" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
              <Input aria-label="Unit of custom" placeholder="unit" className="max-w-[6rem]" value={custom.unit} onChange={(e) => setCustom({ ...custom, unit: e.target.value })} />
              <Button variant="primary" onClick={() => { if (custom.name.trim()) setMetrics([...metrics, { id: uuid(), name: custom.name.trim(), unit: custom.unit.trim() || custom.name.trim().toLowerCase() }]); setCustom(null); }}>Add</Button>
            </div>
          ) : (
            <button type="button" onClick={() => setCustom({ name: '', unit: '' })} className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border border-dashed border-line px-4 text-sm font-semibold text-accent hover:bg-surface2">
              <Icon name="plus" size={16} /> Custom
            </button>
          )}
        </Level>
        {actIds.length > 1 && (
          <div role="radiogroup" aria-label="Values" className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
            {[['Same for all', false], ['Each different', true]].map(([label, v]) => (
              <button key={String(label)} type="button" role="radio" aria-checked={each === v} onClick={() => setEach(v as boolean)}
                className={cx('min-h-10 rounded-lg text-sm font-semibold', each === v ? 'bg-surface shadow-sm' : 'text-muted')}>
                {label as string}
              </button>
            ))}
          </div>
        )}
        {splitting && (
          <div className="flex flex-col gap-3">
            {actIds.map((aid) => {
              const pv = perOf(aid);
              const setPv = (p: Partial<{ dur: string; vals: Record<string, string> }>) => setPer({ ...per, [aid]: { ...pv, ...p } });
              return (
                <div key={aid} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                  <span className="text-sm font-semibold">{snapshot.activities.find((x) => x.id === aid)?.name}</span>
                  <div className="grid grid-cols-2 gap-2">
                    {useTime && (
                      <Field label="Time">
                        {(id) => <Input id={id} inputMode="numeric" placeholder="0:00" value={pv.dur} onChange={(e) => setPv({ dur: maskClockInput(e.target.value) })} className="font-mono tabular-nums" />}
                      </Field>
                    )}
                    {metrics.map((m) => (
                      <Field key={m.id} label={m.name}>
                        {(id) => <Input id={id} type="number" min={0} inputMode="decimal" placeholder="0" value={pv.vals[m.id] ?? ''} onChange={(e) => setPv({ vals: { ...pv.vals, [m.id]: e.target.value } })} />}
                      </Field>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {!splitting && metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {metrics.map((m) => (
              <Field key={m.id} label={m.agg === 'max' ? `${m.name} (${m.unit})` : m.name}>
                {(id) => <Input id={id} type="number" min={0} inputMode="decimal" placeholder="0" value={vals[m.id] ?? ''} onChange={(e) => setVals({ ...vals, [m.id]: e.target.value })} />}
              </Field>
            ))}
          </div>
        )}
        {useTime && !splitting && <Field label="Time · optional" hint={parsed ? `= ${formatDuration(parsed)}` : range ? `= ${formatDuration(range.seconds)} (from start–end)` : 'H:MM · e.g. 30 → 0:30'}>
          {(id) => (
            <Input id={id} inputMode="numeric" autoComplete="off" placeholder="0:00" value={dur} onChange={(e) => setDur(maskClockInput(e.target.value))} className="max-w-[10rem] text-center font-mono text-xl tabular-nums sm:text-xl" />
          )}
        </Field>}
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
                  <option value="__new">+ New target…</option>
                </select>
              )}
            </Field>
            <p className="text-xs text-muted">
              {targetId === '__new'
                ? 'After Done, you’ll set up the new target. This track (and everything logged in it before) counts toward it.'
                : 'Pick a target, or “+ New target…” to create one now.'}
            </p>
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
