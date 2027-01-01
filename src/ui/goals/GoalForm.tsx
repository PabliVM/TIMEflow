'use client';

import { useState } from 'react';
import { GOAL_STATUS_LABEL } from '@/domain/goals';
import { bySort } from '@/domain/hierarchy';
import { uuid } from '@/domain/ids';
import { nowIso, todayKey } from '@/domain/time';
import type { Goal, GoalStatus, GoalType } from '@/domain/types';
import { useStore, UserError } from '@/state/store';
import { Button, Field, Input, Select, Sheet, Textarea, cx } from '../primitives';
import { Icon } from '../icons';
import { useUI } from '../ui-context';
import { KpiEditor } from './Kpis';
import { MetricEditor } from './Metrics';
import { MilestoneEditor } from './Milestones';

/** Datos para empezar un objetivo desde un track (nombre, dónde se registra y el propio track incluido). */
export interface GoalPrefill { name?: string; logCategoryId?: string; logActivityId?: string; trackId?: string }

export function GoalForm({ goalId, onClose, onSaved, initialType, prefill }: { goalId?: string; onClose: () => void; onSaved?: (id: string) => void; initialType?: 'log'; prefill?: GoalPrefill }) {
  const { snapshot, saveGoal, setGoalParent } = useStore();
  const [parentId, setParentId] = useState(() => (goalId ? (snapshot.goalLinks.find((l) => l.childGoalId === goalId)?.goalId ?? '') : ''));
  const ui = useUI();
  const existing = goalId ? snapshot.goals.find((g) => g.id === goalId) : undefined;
  const [g, setG] = useState<Goal>(
    () =>
      (existing && { ...existing, logCategoryId: existing.logCategoryId ?? existing.categoryId }) ?? {
        id: uuid(), description: '', type: initialType ?? 'time', targetValue: initialType ? undefined : 100 * 3600, startDate: todayKey(), status: 'in_progress',
        archived: false, showTenThousand: false, createdAt: nowIso(), updatedAt: nowIso(),
        name: prefill?.name ?? '', logCategoryId: prefill?.logCategoryId, logActivityId: prefill?.logActivityId,
      },
  );
  const [links, setLinks] = useState<{ categoryId?: string; activityId?: string; subactivityId?: string; childGoalId?: string }[]>(() =>
    prefill?.trackId
      ? [{ childGoalId: prefill.trackId }]
      : snapshot.goalLinks.filter((l) => l.goalId === goalId).map(({ categoryId, activityId, subactivityId, childGoalId }) => ({ categoryId, activityId, subactivityId, childGoalId })),
  );
  const [error, setError] = useState('');
  const set = (p: Partial<Goal>) => setG((x) => ({ ...x, ...p }));

  const cats = snapshot.categories.filter((c) => !c.archived && (!g.categoryId || c.id === g.categoryId)).sort(bySort);
  type LinkKey = 'categoryId' | 'activityId' | 'subactivityId' | 'childGoalId';
  const tracks = snapshot.goals.filter((x) => x.type === 'log' && !x.archived && x.id !== g.id);
  const has = (k: LinkKey, id: string) => links.some((l) => l[k] === id);
  const toggle = (k: LinkKey, id: string) => setLinks(has(k, id) ? links.filter((l) => l[k] !== id) : [...links, { [k]: id }]);

  // Medida principal de los objetivos "amount" (p. ej. 600 páginas).
  const primary = g.metrics?.find((m) => m.id === g.primaryMetricId);
  const [amountMetric, setAmountMetric] = useState<{ name: string; unit: string; position?: number }>({
    name: primary?.name ?? 'Pages read',
    unit: primary?.unit ?? 'pages',
    position: primary?.position,
  });
  const [primaryId] = useState(() => g.primaryMetricId ?? uuid());
  const otherMetrics = (g.metrics ?? []).filter((m) => m.id !== g.primaryMetricId || g.type !== 'amount');

  const save = async () => {
    try {
      if ((g.type === 'time' || g.type === 'frequency' || g.type === 'amount') && !(Number(g.targetValue) > 0)) throw new UserError('Enter a target greater than 0.');
      if (!g.logCategoryId) throw new UserError('Choose where you log this goal (Logged as).');
      if (g.type === 'amount' && !amountMetric.name.trim()) throw new UserError('Say what you measure, e.g. Pages read.');
      if (g.targetDate && g.targetDate < g.startDate) throw new UserError('The target date is before the start date.');
      const completedAt = g.status === 'achieved' ? (g.completedAt ?? nowIso()) : undefined;
      const milestones = (g.milestones ?? []).map((m) => ({ ...m, name: m.name.trim() })).filter((m) => m.name);
      let metrics = (g.metrics ?? []).map((m) => ({ ...m, name: m.name.trim(), unit: m.unit.trim() || m.name.trim().toLowerCase() })).filter((m) => m.name);
      let primaryMetricId = g.primaryMetricId;
      if (g.type === 'amount') {
        primaryMetricId = primaryMetricId ?? primaryId;
        const main = {
          id: primaryMetricId,
          name: amountMetric.name.trim(),
          unit: amountMetric.unit.trim() || amountMetric.name.trim().toLowerCase(),
          target: g.targetValue,
          position: amountMetric.position,
        };
        metrics = [main, ...metrics.filter((m) => m.id !== primaryMetricId && m.name.toLowerCase() !== main.name.toLowerCase())];
      }
      const numeric = g.type === 'time' || g.type === 'frequency' || g.type === 'amount';
      const childIds = new Set(links.map((l) => l.childGoalId).filter(Boolean));
      const firstTrackDay = snapshot.entries.filter((e) => e.goalId && childIds.has(e.goalId)).reduce((m, e) => (e.date < m ? e.date : m), g.startDate);
      await saveGoal({ ...g, startDate: firstTrackDay, completedAt, milestones, metrics, primaryMetricId, targetValue: numeric ? g.targetValue : undefined }, links);
      if (g.type === 'log') await setGoalParent(g.id, parentId || null);
      ui.toast('Goal saved');
      onSaved?.(g.id);
      onClose();
    } catch (e) {
      setError(e instanceof UserError ? e.message : 'Couldn’t save.');
    }
  };

  const targetUnit = g.type === 'time' ? 'Target hours' : 'Target sessions';
  const targetValue = g.targetValue == null ? '' : g.type === 'time' ? String(Math.round(g.targetValue / 3600)) : String(g.targetValue);

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={existing ? (g.type === 'log' ? 'Edit track' : 'Edit goal') : g.type === 'log' ? 'New track' : 'New goal'}
      footer={
        <>
          {existing && (
            <Button variant="ghost" onClick={async () => { await saveGoal({ ...g, archived: !g.archived }, links); ui.toast(g.archived ? 'Goal restored' : 'Goal archived'); onClose(); }}>
              {g.archived ? 'Restore' : 'Archive'}
            </Button>
          )}
          <Button className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1" variant="primary" onClick={save}>Save</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name">{(id) => <Input id={id} value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder="100 hours of English" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Logged as" hint="Filled in when you log from this goal.">
            {(id) => (
              <Select id={id} value={g.logCategoryId ?? ''} onChange={(e) => set({ logCategoryId: e.target.value || undefined, logActivityId: undefined })}>
                <option value="">Choose a category</option>
                {snapshot.categories.filter((c) => !c.archived).sort(bySort).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Activity · optional">
            {(id) => (
              <Select id={id} value={g.logActivityId ?? ''} disabled={!g.logCategoryId} onChange={(e) => set({ logActivityId: e.target.value || undefined })}>
                <option value="">None</option>
                {snapshot.activities.filter((a) => a.categoryId === g.logCategoryId && !a.archived).sort(bySort).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Description · optional">{(id) => <Textarea id={id} rows={2} value={g.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
        <div role="radiogroup" aria-label="Goal type" className="grid grid-cols-3 gap-1 rounded-xl bg-surface2 p-1 sm:grid-cols-5">
          {([
            ['amount', 'Amount'],
            ['time', 'Time'],
            ['frequency', 'Sessions'],
            ['result', 'Outcome'],
            ['log', 'Track'],
          ] as [GoalType, string][]).map(([type, label]) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={g.type === type}
              onClick={() => set({ type, targetValue: type === 'time' ? 100 * 3600 : type === 'frequency' ? 50 : type === 'amount' ? 600 : undefined })}
              className={cx('min-h-9 rounded-lg px-2 text-xs font-semibold', g.type === type ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg')}
            >
              {label}
            </button>
          ))}
        </div>
        {g.type === 'amount' && (
          <div className="-mt-1 flex flex-col gap-3">
            <p className="text-xs text-muted">Log how much you do each day (time is optional). You’ll see how much is left and the daily pace to finish on time.</p>
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
              <Field label="What do you measure?">{(id) => <Input id={id} value={amountMetric.name} onChange={(e) => setAmountMetric({ ...amountMetric, name: e.target.value })} placeholder="Pages read" />}</Field>
              <Field label="Unit">{(id) => <Input id={id} value={amountMetric.unit} onChange={(e) => setAmountMetric({ ...amountMetric, unit: e.target.value })} placeholder="pages" />}</Field>
            </div>
            {/page|p[aá]g/i.test(amountMetric.unit) && (
              <Field label="Currently on page · optional" hint="Your next log starts from here; after that it follows on from where you stop.">
                {(id) => (
                  <Input id={id} type="number" min={0} inputMode="numeric" placeholder="0" value={amountMetric.position ?? ''}
                    onChange={(e) => setAmountMetric({ ...amountMetric, position: e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value))) })} />
                )}
              </Field>
            )}
            <Field label={`Goal · total ${amountMetric.unit || 'amount'}`}>
              {(id) => (
                <Input id={id} type="number" min={1} inputMode="decimal" value={g.targetValue ?? ''}
                  onChange={(e) => set({ targetValue: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} />
              )}
            </Field>
          </div>
        )}
        {g.type === 'log' && (
          <div className="-mt-1 flex flex-col gap-3">
            <p className="text-xs text-muted">No target needed: log each time you do it (time is optional) and see how many times, which days and your streak.</p>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">How often · optional</span>
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Times"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  placeholder="—"
                  className="w-20 text-center"
                  value={g.cadence?.times ?? ''}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    set({ cadence: e.target.value === '' || !(n > 0) ? undefined : { times: n, per: g.cadence?.per ?? 'week' } });
                  }}
                />
                <span className="text-sm text-muted">times per</span>
                <Select
                  aria-label="Per"
                  className="w-auto"
                  value={g.cadence?.per ?? 'week'}
                  disabled={!g.cadence}
                  onChange={(e) => g.cadence && set({ cadence: { ...g.cadence, per: e.target.value as 'day' | 'week' | 'month' } })}
                >
                  <option value="day">day</option>
                  <option value="week">week</option>
                  <option value="month">month</option>
                </Select>
              </div>
              <p className="text-xs text-muted">e.g. gym 4 times per week. Leave empty to just count.</p>
            </div>
            <Field label="Part of a goal · optional" hint="What you log here also counts toward that goal.">
              {(id) => (
                <Select id={id} value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">None</option>
                  {snapshot.goals.filter((x) => x.id !== g.id && !x.archived && x.type !== 'log').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </Select>
              )}
            </Field>
          </div>
        )}
        {(g.type === 'time' || g.type === 'frequency') && (
          <Field label={targetUnit}>
            {(id) => (
              <Input id={id} type="number" min={1} inputMode="numeric" value={targetValue}
                onChange={(e) => set({ targetValue: e.target.value === '' ? undefined : g.type === 'time' ? Number(e.target.value) * 3600 : Math.round(Number(e.target.value)) })} />
            )}
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start">{(id) => <Input id={id} type="date" value={g.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} />}</Field>
          <Field label={g.type === 'amount' ? 'Finish by' : 'Target date · optional'}>{(id) => <Input id={id} type="date" value={g.targetDate ?? ''} onChange={(e) => set({ targetDate: e.target.value || undefined })} />}</Field>
        </div>
        <Field label="Status">
          {(id) => (
            <Select id={id} value={g.status} onChange={(e) => set({ status: e.target.value as GoalStatus })}>
              {(Object.keys(GOAL_STATUS_LABEL) as GoalStatus[]).map((s) => <option key={s} value={s}>{GOAL_STATUS_LABEL[s]}</option>)}
            </Select>
          )}
        </Field>
        {g.type !== 'log' && (
          <details open={!!prefill?.trackId || undefined} className="group rounded-xl border border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold">
              <span className="flex-1">Also count other time · optional</span>
              <Icon name="down" size={16} className="text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-4 border-t border-line p-3">
              {tracks.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">Include your tracks</span>
                  <p className="text-xs text-muted">Everything already logged in them counts too, from their first day.</p>
                  <div className="flex flex-wrap gap-2">
                    {tracks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={has('childGoalId', t.id)}
                        onClick={() => toggle('childGoalId', t.id)}
                        className={cx('min-h-10 rounded-full border px-3.5 text-sm font-semibold', has('childGoalId', t.id) ? 'border-accent bg-accent text-accentfg' : 'border-line bg-surface')}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <Field label="Count all time in a category · optional" hint="With no linked activities, every entry in this category counts toward the goal.">
                {(id) => (
                  <Select id={id} value={g.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || undefined })}>
                    <option value="">None</option>
                    {snapshot.categories.filter((c) => !c.archived).sort(bySort).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">Linked activities</span>
                <p className="text-xs text-muted">Category or activity: counts the entry’s full duration. Subactivity: counts frequency and only its known individual time. An entry never counts twice.</p>
                <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-xl border border-line p-3">
                  {cats.map((c) => (
                    <div key={c.id} className="flex flex-col gap-1.5">
                      {snapshot.activities.some((a) => a.categoryId === c.id && !a.archived) ? (
                        <span className="flex items-center gap-2 text-sm font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.name}</span>
                      ) : (
                        // Sin actividades: se vincula la categoría entera.
                        <label className="flex min-h-9 items-center gap-2 text-sm font-semibold">
                          <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={has('categoryId', c.id)} onChange={() => toggle('categoryId', c.id)} />
                          <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                          {c.name}
                        </label>
                      )}
                      {snapshot.activities.filter((a) => a.categoryId === c.id && !a.archived).sort(bySort).map((a) => (
                        <div key={a.id} className="ml-3 flex flex-col gap-1">
                          <label className="flex min-h-9 items-center gap-2 text-sm">
                            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={has('activityId', a.id)} onChange={() => toggle('activityId', a.id)} />
                            {a.name}
                          </label>
                          <div className="ml-6 flex flex-wrap gap-1.5">
                            {snapshot.subactivities.filter((s) => s.activityId === a.id && !s.archived).sort(bySort).map((s) => (
                              <button key={s.id} type="button" onClick={() => toggle('subactivityId', s.id)} aria-pressed={has('subactivityId', s.id)}
                                className={cx('min-h-8 rounded-full border px-3 text-xs', has('subactivityId', s.id) ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted')}>
                                {s.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </details>
        )}
        <Fold title={g.type === 'log' ? 'What do you count? · optional' : 'Track other numbers? · optional'} count={otherMetrics.length}>
          <MetricEditor
            value={otherMetrics}
            exclude={g.type === 'amount' ? [amountMetric.name] : []}
            onChange={(others) => set({ metrics: g.type === 'amount' && primary ? [primary, ...others] : others })}
          />
        </Fold>
        <Fold title="Add KPIs? · optional" count={g.kpis?.length ?? 0}>
          <KpiEditor value={g.kpis ?? []} metrics={g.type === 'amount' ? [{ id: primaryId, name: amountMetric.name, unit: amountMetric.unit }, ...otherMetrics] : (g.metrics ?? [])} onChange={(kpis) => set({ kpis })} />
        </Fold>
        <Fold title="Add milestones? · optional" count={g.milestones?.length ?? 0}>
          <MilestoneEditor value={g.milestones ?? []} onChange={(milestones) => set({ milestones })} />
        </Fold>
        {g.type !== 'log' && (
          <Fold title="More options" count={0}>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={g.showTenThousand} onChange={(e) => set({ showTenThousand: e.target.checked })} />
              Show comparison with 10,000 hours
            </label>
          </Fold>
        )}
        {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}

/** Sección plegada: cerrada salvo que ya tenga algo dentro. */
function Fold({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <details open={count > 0 || undefined} className="group rounded-xl border border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold">
        <span className="flex-1">{title}</span>
        {count > 0 && <span className="rounded-full bg-surface2 px-2 text-xs tabular-nums text-muted">{count}</span>}
        <Icon name="down" size={16} className="text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-line p-3">{children}</div>
    </details>
  );
}
