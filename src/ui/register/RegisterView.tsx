'use client';

import { useMemo, useState } from 'react';
import { formatDayLong, formatDayShort, formatDuration, formatMonthYear } from '@/domain/format';
import { addDays, addMonths, endOfMonth, startOfWeek } from '@/domain/time';
import type { CalendarView, ISODate } from '@/domain/types';
import { useStore } from '@/state/store';
import { readLocal, useToday, writeLocal } from '../hooks';
import { Icon } from '../icons';
import { Button, IconButton, Segmented } from '../primitives';
import { useUI } from '../ui-context';
import { MonthView } from './MonthView';
import { CategorySummary, DayList, groupByDate } from './shared';
import { TargetsStrip } from './TargetsStrip';
import { WeekView } from './WeekView';

export function RegisterView() {
  const { snapshot } = useStore();
  const ui = useUI();
  const today = useToday();
  const ws = snapshot.settings.weekStartsOn;
  const [view, setView] = useState<CalendarView>(snapshot.settings.defaultCalendarView);
  const [dayMode, setDayMode] = useState<'detail' | 'overview'>(() => (readLocal('timeflow.dayMode') === 'overview' ? 'overview' : 'detail'));
  const [cursor, setCursor] = useState<ISODate>(today);
  const byDate = useMemo(() => groupByDate(snapshot.entries), [snapshot.entries]);

  const step = (dir: -1 | 1) =>
    setCursor((c) => (view === 'day' ? addDays(c, dir) : view === 'week' ? addDays(c, 7 * dir) : addMonths(c, dir)));

  const weekStart = startOfWeek(cursor, ws);
  const title =
    view === 'day'
      ? formatDayLong(cursor)
      : view === 'week'
        ? `${formatDayShort(weekStart)} – ${formatDayShort(addDays(weekStart, 6))}`
        : formatMonthYear(cursor);

  const [sleepDismissed, setSleepDismissed] = useState(() => readLocal('timeflow.sleepHint') === today);
  const hasSleepToday = (byDate.get(today) ?? []).some((e) => e.method === 'sleep');
  const showSleepHint = !hasSleepToday && !sleepDismissed && !!snapshot.settings.sleepActivityId && new Date().getHours() >= 4;

  const isCurrent =
    view === 'day' ? cursor === today : view === 'week' ? weekStart === startOfWeek(today, ws) : cursor.slice(0, 7) === today.slice(0, 7);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h1 className="on-bg flex-1 font-display text-2xl font-semibold tracking-tight">My Time</h1>
          <IconButton icon="moon" label="Log sleep" onClick={() => ui.openSleepForm()} variant="secondary" />
          <Button icon="plus" variant="primary" className="hidden md:inline-flex" onClick={() => ui.openEntryForm({ date: view === 'week' && !isCurrent ? weekStart : cursor })}>
            Add
          </Button>
        </div>
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
          ]}
          className="md:max-w-sm"
        />
        <div className="flex items-center gap-1">
          <IconButton icon="left" label="Previous" onClick={() => step(-1)} className="on-bg" />
          <p className="on-bg min-w-0 flex-1 truncate text-center font-display text-base font-semibold first-letter:uppercase md:flex-none md:px-2 md:text-left">{title}</p>
          <IconButton icon="right" label="Next" onClick={() => step(1)} className="on-bg" />
          <Button onClick={() => setCursor(today)} disabled={isCurrent} className="ml-1 md:ml-2">
            Today
          </Button>
        </div>
      </header>

      <TargetsStrip
        from={view === 'day' ? cursor : view === 'week' ? weekStart : `${cursor.slice(0, 7)}-01`}
        to={view === 'day' ? cursor : view === 'week' ? addDays(weekStart, 6) : endOfMonth(cursor)}
        label={view === 'day' ? (cursor === today ? 'today' : 'this day') : view === 'week' ? 'this week' : 'this month'}
        period={view}
        logDate={view === 'day' ? cursor : isCurrent ? today : view === 'week' ? weekStart : `${cursor.slice(0, 7)}-01`}
      />

      {showSleepHint && (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pl-4 text-sm">
          <Icon name="moon" size={18} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">Last night’s sleep isn’t logged.</span>
          <Button variant="primary" onClick={() => ui.openSleepForm()}>Log</Button>
          <IconButton
            icon="x"
            label="Dismiss"
            onClick={() => {
              writeLocal('timeflow.sleepHint', today);
              setSleepDismissed(true);
            }}
          />
        </div>
      )}

      {view === 'week' && (
        <WeekView
          weekStart={weekStart}
          byDate={byDate}
          today={today}
          onOpenDay={(d) => {
            setCursor(d);
            setView('day');
          }}
        />
      )}
      {view === 'month' && <MonthView cursor={cursor} selected={cursor} onSelect={setCursor} byDate={byDate} today={today} />}
      {view === 'day' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Segmented
              value={dayMode}
              onChange={(v) => {
                setDayMode(v);
                writeLocal('timeflow.dayMode', v);
              }}
              options={[
                { value: 'detail', label: 'Detailed' },
                { value: 'overview', label: 'Overview' },
              ]}
              className="flex-1 md:max-w-xs md:flex-none"
            />
            <span className="on-bg ml-auto shrink-0 font-mono text-sm font-semibold tabular-nums">
              {formatDuration((byDate.get(cursor) ?? []).reduce((a, e) => a + e.durationSeconds, 0))}
            </span>
          </div>
          {dayMode === 'detail' ? (
            <DayList entries={byDate.get(cursor) ?? []} />
          ) : (
            <div className="rounded-2xl border border-line bg-surface p-4">
              <CategorySummary entries={byDate.get(cursor) ?? []} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
