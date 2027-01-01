'use client';

import { formatDayLong, formatDuration, formatTime } from '@/domain/format';
import { categoryColor, entryLabel, entryPath } from '@/domain/hierarchy';
import { measuresText, milestonesOfEntry } from '@/domain/goals';
import { rateSleep, SLEEP_TONE } from '@/domain/sleep';
import { METHOD_LABEL } from '@/domain/types';
import { useStore } from '@/state/store';
import { Icon } from '../icons';
import { Button, Dot, Sheet, cx } from '../primitives';
import { useUI } from '../ui-context';

export function useEntryActions() {
  const store = useStore();
  const ui = useUI();
  return {
    edit(id: string) {
      const e = store.snapshot.entries.find((x) => x.id === id);
      if (!e) return;
      if (e.method === 'sleep') ui.openSleepForm(id);
      else ui.openEntryForm({ entryId: id });
    },
    async duplicate(id: string) {
      await store.duplicateEntry(id);
      ui.toast('Entry duplicated');
    },
    async remove(id: string) {
      const ok = await ui.confirm({ title: 'Delete entry', message: 'The entry and its time will be deleted. This can’t be undone.', confirmLabel: 'Delete', danger: true });
      if (!ok) return false;
      await store.deleteEntry(id);
      ui.toast('Entry deleted');
      return true;
    },
  };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-line py-2.5 text-sm last:border-0">
      <dt className="w-28 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

export function EntryDetail() {
  const { detailId, openDetail } = useUI();
  const { snapshot, lookup, subsByEntry } = useStore();
  const actions = useEntryActions();
  const e = detailId ? snapshot.entries.find((x) => x.id === detailId) : undefined;
  if (!e) return null;
  const use24 = snapshot.settings.use24h;
  const subs = subsByEntry.get(e.id) ?? [];
  const goal = e.goalId ? snapshot.goals.find((g) => g.id === e.goalId) : undefined;
  const hitos = milestonesOfEntry(snapshot.goals, e.id);
  const close = () => openDetail('');

  return (
    <Sheet
      open
      onClose={close}
      title={e.method === 'sleep' ? 'Sleep' : entryLabel(e, subs, lookup)}
      footer={
        <>
          <Button icon="trash" variant="ghost" className="text-danger" onClick={async () => (await actions.remove(e.id)) && close()}>
            <span className="sr-only sm:not-sr-only">Delete</span>
          </Button>
          <Button icon="copy" className="flex-1" onClick={() => actions.duplicate(e.id)}>Duplicate</Button>
          <Button icon="edit" variant="primary" className="flex-1" onClick={() => actions.edit(e.id)}>Edit</Button>
        </>
      }
    >
      <div className="mb-3 flex items-center gap-2 text-sm">
        <Dot color={categoryColor(lookup, e.categoryId)} />
        <span className="truncate">{entryPath(e, lookup)}</span>
      </div>
      <p className="font-mono text-3xl font-semibold tabular-nums">{e.durationSeconds || !e.measures ? formatDuration(e.durationSeconds) : measuresText(e, snapshot.goals)}</p>
      {!!e.durationSeconds && measuresText(e, snapshot.goals) && <p className="text-sm font-semibold text-accent">{measuresText(e, snapshot.goals)}</p>}
      <dl className="mt-4">
        <Row label="Date">{formatDayLong(e.date)}</Row>
        {e.startAt && e.endAt && (
          <Row label="Time">
            {formatTime(e.startAt, use24)} – {formatTime(e.endAt, use24)}
            {!!e.pausedSeconds && <span className="text-muted"> · paused {formatDuration(e.pausedSeconds)}</span>}
          </Row>
        )}
        <Row label="Method">
          {/* Sin tiempo: es un conteo (páginas, veces…). Con tiempo y cantidad: las dos cosas. */}
          {e.durationSeconds ? `${METHOD_LABEL[e.method]}${e.measures && Object.keys(e.measures).length ? ' + count' : ''}` : 'Count'}
        </Row>
        {subs.length > 0 && (
          <Row label="Subactivities">
            <ul className="flex flex-col gap-1">
              {subs.map((s) => (
                <li key={s.id} className="flex justify-between gap-2">
                  <span className="truncate">{lookup.subactivity.get(s.subactivityId)?.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">{s.durationSeconds != null ? formatDuration(s.durationSeconds) : subs.length === 1 ? 'all' : 'done'}</span>
                </li>
              ))}
            </ul>
          </Row>
        )}
        {e.method === 'sleep' && (
          <Row label="Sleep rating">
            <span className={cx('font-semibold', SLEEP_TONE[rateSleep(e.durationSeconds, e.sleepQuality).label])}>{rateSleep(e.durationSeconds, e.sleepQuality).label}</span>
            <span className="text-muted"> · level {rateSleep(e.durationSeconds, e.sleepQuality).level}/5</span>
            <span className="block text-xs text-muted">{rateSleep(e.durationSeconds, e.sleepQuality).reason}</span>
          </Row>
        )}
        {e.sleepQuality && <Row label="Quality">{e.sleepQuality} / 5</Row>}
        {goal && <Row label="Goal">{goal.name}</Row>}
        {hitos.length > 0 && (
          <Row label="Milestones">
            <ul className="flex flex-col gap-1">
              {hitos.map(({ goal: g, milestone: m }) => (
                <li key={m.id} className="flex items-center gap-2">
                  <Icon name="target" size={16} className="shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                  {g.id !== goal?.id && <span className="shrink-0 truncate text-xs text-muted">{g.name}</span>}
                </li>
              ))}
            </ul>
          </Row>
        )}
        {e.notes && <Row label="Notes">{e.notes}</Row>}
      </dl>
    </Sheet>
  );
}
