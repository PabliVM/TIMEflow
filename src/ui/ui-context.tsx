'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ISODate } from '@/domain/types';
import { Button, Sheet } from './primitives';

export interface EntryFormRequest {
  entryId?: string;
  date?: ISODate;
  method?: 'duration' | 'range' | 'timer' | 'pomodoro';
  /** Objetivo preseleccionado (desde la pantalla Objetivos). */
  goalId?: string;
  /** Actividad preseleccionada (desde un plan). */
  activityId?: string;
}

export interface QuickLogRequest {
  goalId: string;
  /** Actividad sugerida (p. ej. la de una tarea del plan). */
  activityId?: string;
  /** Día del registro (por defecto, hoy). */
  date?: string;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface UIValue {
  entryForm: EntryFormRequest | null;
  sleepForm: { entryId?: string; date?: string } | null;
  detailId: string | null;
  timerOpen: boolean;
  openEntryForm(r?: EntryFormRequest): void;
  /** true, o 'log' para crear directamente un Just track. */
  goalFormOpen: boolean | 'log';
  /** Registro rápido ligado a un objetivo. */
  quickLog: QuickLogRequest | null;
  openQuickLog(r: QuickLogRequest | null): void;
  setGoalFormOpen(v: boolean | 'log'): void;
  /** date: día en que te despiertas (por defecto, hoy). */
  openSleepForm(entryId?: string, date?: string): void;
  openDetail(id: string): void;
  setTimerOpen(v: boolean): void;
  closeAll(): void;
  confirm(o: ConfirmOptions): Promise<boolean>;
  toast(msg: string): void;
}

const Ctx = createContext<UIValue | null>(null);

export function useUI() {
  const v = useContext(Ctx);
  if (!v) throw new Error('UIProvider missing');
  return v;
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [entryForm, setEntryForm] = useState<EntryFormRequest | null>(null);
  const [goalFormOpen, setGoalFormOpen] = useState<boolean | 'log'>(false);
  const [quickLog, setQuickLog] = useState<QuickLogRequest | null>(null);
  const [sleepForm, setSleepForm] = useState<{ entryId?: string; date?: string } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [timerOpen, setTimerOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const confirm = useCallback((o: ConfirmOptions) => {
    setConfirmState(o);
    return new Promise<boolean>((resolve) => (resolver.current = resolve));
  }, []);

  const answer = useCallback((v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setConfirmState(null);
  }, []);

  const value = useMemo<UIValue>(
    () => ({
      entryForm,
      sleepForm,
      detailId,
      timerOpen,
      openEntryForm: (r = {}) => {
        setDetailId(null);
        setEntryForm(r);
      },
      goalFormOpen,
      setGoalFormOpen,
      quickLog,
      openQuickLog: (r) => {
        setDetailId(null);
        setQuickLog(r);
      },
      openSleepForm: (entryId, date) => {
        setDetailId(null);
        setSleepForm({ entryId, date });
      },
      openDetail: setDetailId,
      setTimerOpen,
      closeAll: () => {
        setEntryForm(null);
        setSleepForm(null);
        setDetailId(null);
      },
      confirm,
      toast,
    }),
    [entryForm, goalFormOpen, quickLog, sleepForm, detailId, timerOpen, confirm, toast],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <Sheet
        open={!!confirmState}
        onClose={() => answer(false)}
        title={confirmState?.title ?? ''}
        footer={
          <>
            <Button className="flex-1" onClick={() => answer(false)}>
              Cancel
            </Button>
            <Button className="flex-1" variant={confirmState?.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
              {confirmState?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{confirmState?.message}</p>
      </Sheet>
      {toastMsg && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-[60] flex justify-center px-4 lg:bottom-8"
        >
          <div className="rounded-full bg-fg px-4 py-2 text-sm font-medium text-bg shadow-lg animate-fade">{toastMsg}</div>
        </div>
      )}
    </Ctx.Provider>
  );
}
