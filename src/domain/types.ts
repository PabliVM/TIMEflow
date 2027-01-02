export type ID = string;
/** Día local, formato YYYY-MM-DD. */
export type ISODate = string;
/** Instante absoluto ISO 8601 (UTC, sufijo Z). */
export type ISODateTime = string;

interface Base {
  id: ID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Category extends Base {
  name: string;
  color: string;
  sortOrder: number;
  archived: boolean;
}

export interface Activity extends Base {
  categoryId: ID;
  name: string;
  sortOrder: number;
  archived: boolean;
}

export interface Subactivity extends Base {
  activityId: ID;
  name: string;
  sortOrder: number;
  archived: boolean;
}

export type EntryMethod = 'duration' | 'range' | 'timer' | 'pomodoro' | 'sleep';

export interface TimeEntry extends Base {
  /** Día al que se asigna el registro (el sueño nocturno: día de despertar). */
  date: ISODate;
  categoryId: ID;
  activityId?: ID;
  /** Otras actividades de la misma categoría en este registro (la principal es activityId). */
  extraActivityIds?: ID[];
  startAt?: ISODateTime;
  endAt?: ISODateTime;
  /** Zona horaria IANA en la que se registró. */
  timeZone: string;
  durationSeconds: number;
  pausedSeconds?: number;
  method: EntryMethod;
  goalId?: ID;
  /** Cantidades de las medidas del objetivo (id de medida → valor), p. ej. páginas leídas. */
  measures?: Record<ID, number>;
  sleepQuality?: number;
  notes: string;
}

export interface EntrySubactivity {
  id: ID;
  entryId: ID;
  subactivityId: ID;
  /** Tiempo individual conocido, incluido en el total del registro. */
  durationSeconds?: number;
}

/** log: sin meta ni mínimo, solo ir registrando lo que se hace cada día. */
export type GoalType = 'time' | 'frequency' | 'result' | 'log' | 'amount';
export type GoalStatus = 'pending' | 'in_progress' | 'achieved';

export interface Goal extends Base {
  name: string;
  description: string;
  categoryId?: ID;
  type: GoalType;
  /** Segundos (tiempo) o número de sesiones (frecuencia). */
  targetValue?: number;
  startDate: ISODate;
  targetDate?: ISODate;
  status: GoalStatus;
  completedAt?: ISODateTime;
  archived: boolean;
  showTenThousand: boolean;
  milestones?: Milestone[];
  /** Punto de partida descrito por el usuario. */
  baseline?: string;
  /** Respuestas para planificar: días/semana, qué días (0=lun), minutos por sesión, notas. */
  planPrefs?: { daysPerWeek?: number; days?: number[]; minutes?: number; notes?: string };
  plan?: GoalPlan;
  week?: WeekPlan;
  metrics?: GoalMetric[];
  /** Frecuencia opcional de un "Just track": N veces por día, semana o mes. */
  cadence?: { times: number; per: 'day' | 'week' | 'month' };
  /** Categoría y actividad con que se registra desde el objetivo (no cambia lo que cuenta). */
  logCategoryId?: ID;
  logActivityId?: ID;
  /** Objetivos "amount": la medida cuya suma se compara con targetValue (p. ej. 600 páginas). */
  primaryMetricId?: ID;
  /** Semana anterior (para darle contexto a la siguiente). */
  lastWeek?: WeekPlan;
  kpis?: GoalKpi[];
}

/** Hito de un objetivo; conseguido cuando tiene fecha. */
export interface Milestone {
  id: ID;
  name: string;
  achievedAt?: ISODate;
  /** Registro en el que se consiguió, si se marcó al registrar. */
  entryId?: ID;
  /** Fecha prevista (propuesta por el plan o fijada a mano). */
  targetDate?: ISODate;
}

/** Actividad recurrente de un plan. */
export interface PlanItem {
  id: ID;
  title: string;
  timesPerWeek: number;
  minutes: number;
  activityId?: ID;
  notes: string;
}

/** Medida propia de un objetivo además del tiempo (p. ej. páginas leídas). */
export interface GoalMetric {
  id: ID;
  name: string;
  unit: string;
  /** Meta opcional para el total. */
  target?: number;
  /** Páginas: página en la que vas (el siguiente registro parte de aquí). */
  position?: number;
  /** Cómo se suman varios registros: 'max' para el peso máximo (por defecto, suma). */
  agg?: 'max';
}

/** KPI de un objetivo: un número que quieres vigilar (p. ej. páginas/día, días/semana). */
export interface GoalKpi {
  id: ID;
  /** per_day: media por día que lo haces · days_week: días por semana · per_week: total por semana · best: mejor registro. */
  kind: 'per_day' | 'days_week' | 'per_week' | 'best';
  /** Medida del objetivo; sin ella, tiempo. */
  metricId?: ID;
  target?: number;
}

/** Tarea concreta de la semana. */
export interface WeekTask {
  id: ID;
  title: string;
  minutes: number;
  /** Día sugerido: Mon…Sun o "Any". */
  day: string;
  activityId?: ID;
  done: boolean;
}

/** Plan de una semana concreta (se sustituye al planificar la siguiente). */
export interface WeekPlan {
  weekStart: ISODate;
  createdAt: ISODateTime;
  feedback: string;
  focus: string;
  tasks: WeekTask[];
}

/** Plan para conseguir un objetivo (propuesto con IA y aceptado por el usuario). */
export interface GoalPlan {
  createdAt: ISODateTime;
  summary: string;
  routine: PlanItem[];
  firstWeek: string[];
}

export interface GoalLink {
  id: ID;
  goalId: ID;
  /** Categoría completa (cuenta todo lo registrado en ella). */
  categoryId?: ID;
  /** Seguimiento (Just track) vinculado: sus registros cuentan en este objetivo. */
  childGoalId?: ID;
  activityId?: ID;
  subactivityId?: ID;
}

export interface EntryDraft {
  categoryId: ID;
  activityId?: ID;
  subactivities: { subactivityId: ID; durationSeconds?: number }[];
  goalId?: ID;
  notes: string;
}

export type TimerMode = 'normal' | 'pomodoro';

export interface TimerState {
  /** Id del registro que se creará al finalizar (evita duplicados). */
  entryId: ID;
  startedAt: ISODateTime;
  pausedAt?: ISODateTime;
  accumulatedPauseSeconds: number;
  mode: TimerMode;
  plannedDurationSeconds?: number;
  status: 'running' | 'paused';
  timeZone: string;
  draft: EntryDraft;
}

export type CalendarView = 'day' | 'week' | 'month';

export type Background = 'forest' | 'ocean' | 'galaxy' | 'stars' | 'plain';

/** Fondos y si su parte superior es oscura (para el texto que va encima). */
export const BACKGROUNDS: { id: Background; label: string; dark: boolean }[] = [
  { id: 'forest', label: 'Forest', dark: false },
  { id: 'ocean', label: 'Ocean', dark: true },
  { id: 'galaxy', label: 'Galaxy', dark: true },
  { id: 'stars', label: 'Stars', dark: false },
  { id: 'plain', label: 'Plain', dark: false },
];

export const resolveBackground = (bg: Settings['background']): Background =>
  BACKGROUNDS.some((b) => b.id === bg) ? (bg as Background) : 'forest';

export interface Settings {
  id: 'settings';
  theme: 'system' | 'light' | 'dark' | 'glass';
  defaultCalendarView: CalendarView;
  weekStartsOn: 0 | 1;
  /** Minutos. */
  pomodoroDurations: number[];
  use24h: boolean;
  sleepCategoryId?: ID;
  sleepActivityId?: ID;
  sleepSubactivityId?: ID;
  /** Valores no reconocidos (p. ej. 'flowers' antiguo) se tratan como 'forest'. */
  background?: Background | 'flowers';
  /** Versión de la estructura inicial aplicada (migraciones de categorías). */
  seedVersion?: number;
}

export interface Snapshot {
  schemaVersion: number;
  categories: Category[];
  activities: Activity[];
  subactivities: Subactivity[];
  entries: TimeEntry[];
  entrySubactivities: EntrySubactivity[];
  goals: Goal[];
  goalLinks: GoalLink[];
  settings: Settings;
  timer: TimerState | null;
}

export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  theme: 'light',
  defaultCalendarView: 'week',
  weekStartsOn: 1,
  pomodoroDurations: [25, 45, 60],
  use24h: true,
};

export const METHOD_LABEL: Record<EntryMethod, string> = {
  duration: 'Duration',
  range: 'Time range',
  timer: 'Timer',
  pomodoro: 'Pomodoro',
  sleep: 'Sleep',
};

export const MAX_ENTRY_SECONDS = 24 * 3600;
