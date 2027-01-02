import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IndexedDBRepository } from '../data/indexeddb';
import { applyOps } from '../data/repository';
import { toBackup, validateBackup } from './backup';
import { computeRange, computeSleep, subactivitySeconds, validateEntry } from './entries';
import { goalProgress } from './goals';
import { buildSeed } from './seed';
import { applyFilter } from './stats';
import { createTimer, elapsedSeconds, finalizeTimer, pauseTimer, resumeTimer } from './timer';
import type { EntrySubactivity, Goal, TimeEntry } from './types';

const T = '2026-10-30T10:00:00.000Z';
const entry = (p: Partial<TimeEntry>): TimeEntry => ({
  id: 'e1', date: '2026-10-30', categoryId: 'c', durationSeconds: 3600, method: 'duration', timeZone: 'UTC', notes: '', createdAt: T, updatedAt: T, ...p,
});

test('horario cruzando medianoche', () => {
  const r = computeRange('2026-10-30', '23:30', '00:15')!;
  assert.equal(r.seconds, 45 * 60);
  assert.equal(r.crossesMidnight, true);
  assert.equal(computeRange('2026-10-30', '10:00', '10:00'), null);
});

test('sueño se asigna al día de despertar', () => {
  const s = computeSleep(new Date(2026, 9, 29, 22, 30), new Date(2026, 9, 30, 7, 0))!;
  assert.equal(s.seconds, 8.5 * 3600);
  assert.equal(s.date, '2026-10-30');
  assert.equal(computeSleep(new Date(2026, 9, 30, 8), new Date(2026, 9, 30, 7)), null);
});

test('validación: subactividades no superan el total, sin negativos', () => {
  assert.equal(validateEntry({ categoryId: 'c', durationSeconds: 3600, subactivities: [{ durationSeconds: 900 }, {}] }).length, 0);
  assert.ok(validateEntry({ categoryId: 'c', durationSeconds: 600, subactivities: [{ durationSeconds: 900 }] }).length);
  assert.ok(validateEntry({ categoryId: 'c', durationSeconds: -5, subactivities: [] }).length);
});

test('temporizador descuenta pausas con timestamps reales', () => {
  const t0 = new Date('2026-10-30T10:00:00Z');
  let t = createTimer({ categoryId: 'c', subactivities: [], notes: '' }, 'normal', t0, 'UTC');
  t = pauseTimer(t, new Date('2026-10-30T10:20:00Z'));
  assert.equal(elapsedSeconds(t, new Date('2026-10-30T11:00:00Z')), 1200);
  t = resumeTimer(t, new Date('2026-10-30T10:30:00Z'));
  const { entry: e } = finalizeTimer(t, new Date('2026-10-30T10:45:00Z'));
  assert.equal(e.durationSeconds, 35 * 60);
  assert.equal(e.pausedSeconds, 600);
  assert.equal(e.id, t.entryId);
});

test('pomodoro completado se cierra en su instante exacto', () => {
  const t = createTimer({ categoryId: 'c', subactivities: [], notes: '' }, 'pomodoro', new Date('2026-10-30T10:00:00Z'), 'UTC', 1500);
  const { entry: e } = finalizeTimer(t, new Date('2026-10-30T12:00:00Z'));
  assert.equal(e.durationSeconds, 1500);
  assert.equal(e.endAt, '2026-10-30T10:25:00.000Z');
});

test('sesión con varias subactividades no duplica tiempo', () => {
  const e = entry({ activityId: 'gym' });
  const subs: EntrySubactivity[] = [
    { id: 's1', entryId: 'e1', subactivityId: 'pecho' },
    { id: 's2', entryId: 'e1', subactivityId: 'mu', durationSeconds: 900 },
  ];
  assert.equal(subactivitySeconds(e, subs, 'pecho'), 0);
  assert.equal(subactivitySeconds(e, subs, 'mu'), 900);
  const ctx = { subsByEntry: new Map([['e1', subs]]) };
  const all = applyFilter([e], { start: '2026-10-01', end: '2026-10-31' }, ctx);
  assert.equal(all[0].seconds, 3600);
  const bySub = applyFilter([e], { start: '2026-10-01', end: '2026-10-31', subactivityId: 'mu' }, ctx);
  assert.equal(bySub[0].seconds, 900);
});

test('objetivo: un registro cuenta una sola vez aunque coincidan varios vínculos', () => {
  const g: Goal = { id: 'g', name: 'MU', description: '', type: 'frequency', targetValue: 10, startDate: '2026-01-01', status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T };
  const e = entry({ activityId: 'cal' });
  const subs: EntrySubactivity[] = [
    { id: 's1', entryId: 'e1', subactivityId: 'a', durationSeconds: 600 },
    { id: 's2', entryId: 'e1', subactivityId: 'b', durationSeconds: 600 },
  ];
  const links = [{ id: 'l1', goalId: 'g', subactivityId: 'a' }, { id: 'l2', goalId: 'g', subactivityId: 'b' }, { id: 'l3', goalId: 'g', activityId: 'cal' }];
  const p = goalProgress(g, links, [e], new Map([['e1', subs]]));
  assert.equal(p.count, 1);
  assert.equal(p.seconds, 3600);
  assert.equal(p.ratio, 0.1);
});

test('copia JSON: exporta, valida y rechaza referencias rotas', () => {
  const s = buildSeed();
  const ok = validateBackup(JSON.parse(JSON.stringify(toBackup(s))));
  assert.equal(ok.ok, true);
  const bad = JSON.parse(JSON.stringify(toBackup(s)));
  bad.data.activities[0].categoryId = 'x';
  assert.equal(validateBackup(bad).ok, false);
  assert.equal(validateBackup({ foo: 1 }).ok, false);
});

test('IndexedDB: persiste y aplica operaciones atómicas', async () => {
  const repo = new IndexedDBRepository();
  assert.equal(await repo.loadAll(), null);
  const s = buildSeed();
  await repo.replaceAll(s);
  const ops = [{ type: 'put' as const, store: 'entries' as const, value: entry({ categoryId: s.categories[0].id }) }];
  await repo.apply(ops);
  const loaded = (await repo.loadAll())!;
  assert.equal(loaded.entries.length, 1);
  assert.equal(applyOps(s, ops).entries.length, 1);
  assert.equal(loaded.categories.length, s.categories.length);
});

test('migración v2: quita Desarrollo profesional sin registros y crea App RM, App PV, RM', async () => {
  const { migrationOps } = await import('../data/migrations');
  const s = buildSeed();
  const legacy = { ...s, settings: { ...s.settings, seedVersion: 1 }, categories: [...s.categories, { ...s.categories[0], id: 'old', name: 'Desarrollo profesional' }] };
  legacy.categories = legacy.categories.filter((c) => !['App RM', 'App PV', 'RM', 'Casita'].includes(c.name));
  const out = applyOps(legacy, migrationOps(legacy));
  const names = out.categories.map((c) => c.name);
  assert.ok(!names.includes('Desarrollo profesional'));
  assert.ok(['App RM', 'App PV', 'RM'].every((n) => names.includes(n)));
  assert.equal(migrationOps(out).length, 0);
  const casita = out.categories.find((c) => c.name === 'Casita')!;
  assert.deepEqual(out.activities.filter((a) => a.categoryId === casita.id).map((a) => a.name).sort(), ['Laura', 'Manuela']);
  const used = { ...legacy, entries: [entry({ categoryId: 'old' })] };
  const out2 = applyOps(used, migrationOps(used));
  assert.equal(out2.categories.find((c) => c.id === 'old')?.archived, true);
});

test('campo de duración tipo reloj', async () => {
  const { maskClockInput, parseClockInput, toClockInput } = await import('./format');
  assert.equal(maskClockInput('130'), '1:30');
  assert.equal(maskClockInput('1:3'), '13');
  assert.equal(maskClockInput('0045'), '0:45');
  assert.equal(parseClockInput('1:30'), 5400);
  assert.equal(parseClockInput('45'), 2700);
  assert.equal(parseClockInput(''), 0);
  assert.equal(parseClockInput('1:75'), null);
  assert.equal(toClockInput(90), '1:30');
});

test('migración v3 sobre datos en v2: añade Casita sin duplicar', async () => {
  const { migrationOps } = await import('../data/migrations');
  const s = buildSeed();
  const v2data = { ...s, settings: { ...s.settings, seedVersion: 2 }, categories: s.categories.filter((c) => c.name !== 'Casita' && c.name !== 'Conducir') };
  const out = applyOps(v2data, migrationOps(v2data));
  assert.equal(out.categories.filter((c) => c.name === 'Casita').length, 1);
  assert.equal(out.settings.seedVersion, 5);
  const conducir = out.categories.find((c) => c.name === 'Conducir')!;
  assert.ok(out.activities.some((a) => a.categoryId === conducir.id && a.name === 'Al trabajo'));
  assert.equal(out.categories.filter((c) => c.name === 'App RM').length, 1);
});

test('hitos: recuento y hitos de un registro', async () => {
  const { milestoneCount, milestonesOfEntry } = await import('./goals');
  const g: Goal = {
    id: 'g', name: 'MU', description: '', type: 'result', startDate: '2026-01-01', status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T,
    milestones: [{ id: 'm1', name: 'Primera dominada', achievedAt: '2026-12-01', entryId: 'e1' }, { id: 'm2', name: 'Muscle-up asistido' }],
  };
  assert.deepEqual(milestoneCount(g), { done: 1, total: 2 });
  assert.deepEqual(milestonesOfEntry([g], 'e1').map((x) => x.milestone.id), ['m1']);
  assert.equal(milestonesOfEntry([g], 'otro').length, 0);
});

test('migración v5: tema del sistema pasa a claro; oscuro elegido se respeta', async () => {
  const { migrationOps } = await import('../data/migrations');
  const s = buildSeed();
  const sys = { ...s, settings: { ...s.settings, seedVersion: 4, theme: 'system' as const } };
  assert.equal(applyOps(sys, migrationOps(sys)).settings.theme, 'light');
  const dark = { ...s, settings: { ...s.settings, seedVersion: 4, theme: 'dark' as const } };
  assert.equal(applyOps(dark, migrationOps(dark)).settings.theme, 'dark');
});

test('ritmo: horas por semana necesarias y en ritmo', async () => {
  const { goalPace } = await import('./plan');
  const g: Goal = {
    id: 'g', name: 'Inglés', description: '', type: 'time', targetValue: 10 * 3600, startDate: '2026-12-01', targetDate: '2026-12-27',
    status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T, categoryId: 'c',
  };
  // 2 h hechas esta semana (lun 7 dic), 2 h antes.
  const es = [entry({ id: 'a', date: '2026-12-03', durationSeconds: 7200 }), entry({ id: 'b', date: '2026-12-08', durationSeconds: 7200 })];
  const p = goalPace(g, [], es, new Map(), '2026-12-10', 1)!;
  assert.equal(p.remaining, 6 * 3600);
  assert.equal(p.doneThisWeek, 7200);
  assert.ok(Math.abs(p.weeksLeft - 18 / 7) < 1e-9);
  assert.ok(Math.abs(p.perWeekNeeded - (6 * 3600) / (18 / 7)) < 1e-6);
  assert.equal(p.onTrack, true);
  assert.equal(goalPace({ ...g, type: 'result' }, [], es, new Map(), '2026-12-10', 1), null);
});

test('frase del día: estable en el día y cambia con offset', async () => {
  const { quoteOfDay, QUOTES } = await import('./quotes');
  assert.equal(quoteOfDay('2026-12-10'), quoteOfDay('2026-12-10'));
  assert.notEqual(quoteOfDay('2026-12-10'), quoteOfDay('2026-12-10', 1));
  assert.notEqual(quoteOfDay('2026-12-10'), quoteOfDay('2026-12-11'));
  assert.ok(QUOTES.includes(quoteOfDay('2020-01-01')));
});

test('daily log: días, racha, totales de medidas y registros sin tiempo', async () => {
  const { goalDays, currentStreak, metricTotals, measuresText } = await import('./goals');
  const g: Goal = {
    id: 'g', name: 'Read', description: '', type: 'log', startDate: '2026-12-01', status: 'in_progress', archived: false, showTenThousand: false,
    createdAt: T, updatedAt: T, metrics: [{ id: 'p', name: 'Pages read', unit: 'pages', target: 100 }],
  };
  const es = [
    entry({ id: 'a', date: '2026-12-28', durationSeconds: 1800, goalId: 'g', measures: { p: 20 } }),
    entry({ id: 'b', date: '2026-12-29', durationSeconds: 0, goalId: 'g', measures: { p: 15 } }),
    entry({ id: 'c', date: '2026-12-31', durationSeconds: 900, goalId: 'g' }),
    entry({ id: 'x', date: '2026-12-31', durationSeconds: 900 }),
  ];
  const days = goalDays(g, [], es, new Map());
  assert.deepEqual([...days.keys()].sort(), ['2026-12-28', '2026-12-29', '2026-12-31']);
  assert.equal(days.get('2026-12-31')!.seconds, 900);
  assert.equal(currentStreak(new Set(days.keys()), '2026-12-31'), 1);
  assert.equal(currentStreak(new Set(days.keys()), '2026-12-30'), 2);
  assert.deepEqual(metricTotals(g, es, '2026-12-29').map((t) => [t.total, t.thisWeek]), [[35, 15]]);
  assert.equal(measuresText(es[1], [g]), '15 pages');
  assert.equal(validateEntry({ categoryId: 'c', durationSeconds: 0, subactivities: [] }).length, 1);
  assert.equal(validateEntry({ categoryId: 'c', durationSeconds: 0, subactivities: [], allowZeroDuration: true }).length, 0);
});

test('objetivo amount: progreso, lo que falta y ritmo diario', async () => {
  const { goalProgress } = await import('./goals');
  const { goalPace, formatPaceValue } = await import('./plan');
  const g: Goal = {
    id: 'g', name: 'Book', description: '', type: 'amount', targetValue: 600, startDate: '2026-12-01', targetDate: '2027-01-10',
    status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T,
    primaryMetricId: 'p', metrics: [{ id: 'p', name: 'Pages read', unit: 'pages', target: 600 }],
  };
  const es = [
    entry({ id: 'a', date: '2026-12-20', durationSeconds: 0, goalId: 'g', measures: { p: 50 } }),
    entry({ id: 'b', date: '2026-12-28', durationSeconds: 3600, goalId: 'g', measures: { p: 50 } }),
  ];
  const p = goalProgress(g, [], es, new Map());
  assert.equal(p.amount, 100);
  assert.ok(Math.abs(p.ratio! - 100 / 600) < 1e-9);
  const pace = goalPace(g, [], es, new Map(), '2027-01-01', 1)!;
  assert.equal(pace.remaining, 500);
  assert.equal(pace.unit, 'amount');
  assert.equal(pace.doneThisWeek, 50);
  assert.ok(Math.abs(pace.perDayNeeded - 50) < 1e-9); // 500 páginas en 10 días (1–10 ene)
  assert.equal(formatPaceValue(pace.perDayNeeded, pace), '50 pages');
});

test('vincular una categoría entera cuenta sus registros aunque no tenga actividades', async () => {
  const { goalContribution } = await import('./goals');
  const g: Goal = { id: 'g', name: 'Spanish reading', description: '', type: 'log', startDate: '2026-01-01', status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T };
  const links = [{ id: 'l', goalId: 'g', categoryId: 'lect' }];
  assert.deepEqual(goalContribution(g, links, entry({ categoryId: 'lect', durationSeconds: 1200 }), []), { matched: true, seconds: 1200 });
  assert.equal(goalContribution(g, links, entry({ categoryId: 'otra' }), []).matched, false);
});

test('medidas sin duplicados y total histórico', async () => {
  const { goalMetrics, metricTotal } = await import('./goals');
  const g: Goal = {
    id: 'g', name: 'Book', description: '', type: 'amount', targetValue: 600, startDate: '2026-01-01', status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T,
    primaryMetricId: 'p', metrics: [{ id: 'x', name: 'Pages read', unit: 'pages' }, { id: 'p', name: 'Pages read', unit: 'pages' }, { id: 'w', name: 'Words', unit: 'words' }],
  };
  assert.deepEqual(goalMetrics(g).map((m) => m.id), ['p', 'w']);
  const es = [entry({ id: 'a', goalId: 'g', measures: { p: 20 } }), entry({ id: 'b', goalId: 'g', measures: { p: 30 } }), entry({ id: 'c', measures: { p: 99 } })];
  assert.equal(metricTotal(g, es, 'p'), 50);
});

test('just track: veces y frecuencia por periodo', async () => {
  const { goalDays, cadenceStatus, timesSince } = await import('./goals');
  const g: Goal = {
    id: 'g', name: 'Gym', description: '', type: 'log', startDate: '2026-01-01', status: 'in_progress', archived: false, showTenThousand: false,
    createdAt: T, updatedAt: T, cadence: { times: 4, per: 'week' },
  };
  const es = [
    entry({ id: 'a', date: '2026-12-21', durationSeconds: 0, goalId: 'g' }),
    entry({ id: 'b', date: '2026-12-28', durationSeconds: 0, goalId: 'g' }),
    entry({ id: 'c', date: '2026-12-30', durationSeconds: 3600, goalId: 'g' }),
    entry({ id: 'd', date: '2026-12-30', durationSeconds: 0, goalId: 'g' }),
  ];
  const days = goalDays(g, [], es, new Map());
  assert.equal(timesSince(days), 4);
  assert.equal(timesSince(days, '2026-12-28'), 3);
  assert.deepEqual(cadenceStatus(g, days, '2026-12-31', 1), { count: 3, times: 4, per: 'week', met: false, label: 'This week' });
  assert.equal(cadenceStatus({ ...g, cadence: { times: 2, per: 'day' } }, days, '2026-12-30', 1)!.met, true);
});

test('just track vinculado a un objetivo: sus registros cuentan en el objetivo', async () => {
  const { goalProgress, parentGoalOf, childGoalsOf } = await import('./goals');
  const parent: Goal = { id: 'p', name: 'Half marathon', description: '', type: 'frequency', targetValue: 40, startDate: '2026-01-01', status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T };
  const child: Goal = { ...parent, id: 'c', name: 'Running', type: 'log', targetValue: undefined };
  const links = [{ id: 'l', goalId: 'p', childGoalId: 'c' }];
  const es = [entry({ id: 'a', goalId: 'c', durationSeconds: 0 }), entry({ id: 'b', goalId: 'c', durationSeconds: 1800 }), entry({ id: 'x' })];
  const p = goalProgress(parent, links, es, new Map());
  assert.equal(p.count, 2);
  assert.equal(p.seconds, 1800);
  assert.equal(parentGoalOf('c', links, [parent, child])?.name, 'Half marathon');
  assert.deepEqual(childGoalsOf('p', links, [parent, child]).map((g) => g.name), ['Running']);
});

test('valoración del sueño: la calidad se ajusta por horas', async () => {
  const { rateSleep } = await import('./sleep');
  assert.equal(rateSleep(8 * 3600).label, 'Great');
  assert.equal(rateSleep(4 * 3600).label, 'Bad');
  assert.equal(rateSleep(10 * 3600, 2).level, 3);
  assert.match(rateSleep(10 * 3600, 2).reason, /lifts it one level/);
  assert.equal(rateSleep(4 * 3600, 5).level, 3);
  assert.match(rateSleep(4 * 3600, 5).reason, /lowers it 2 levels/);
  assert.equal(rateSleep(5.5 * 3600, 4).level, 3);
  assert.equal(rateSleep(8 * 3600, 4).level, 4);
  assert.equal(rateSleep(10 * 3600, 5).level, 5);
});

test('objetivo Amount que incluye un track: cuenta sus cantidades', async () => {
  const { goalProgress } = await import('./goals');
  const target: Goal = {
    id: 't', name: '1000 muscle-ups', description: '', type: 'amount', targetValue: 1000, startDate: '2026-12-01', status: 'in_progress', archived: false, showTenThousand: false,
    createdAt: T, updatedAt: T, primaryMetricId: 'm', metrics: [{ id: 'm', name: 'Muscle-ups', unit: 'reps', target: 1000 }],
  };
  const links = [{ id: 'l', goalId: 't', childGoalId: 'tr' }];
  const es = [entry({ id: 'a', date: '2026-12-02', goalId: 'tr', durationSeconds: 0, measures: { x: 100 } }), entry({ id: 'b', date: '2026-12-03', goalId: 'tr', durationSeconds: 600, measures: { x: 50 } })];
  const p = goalProgress(target, links, es, new Map());
  assert.equal(p.amount, 150);
  assert.equal(p.seconds, 600);
});

test('KPI: páginas por día y días por semana (últimas 4 semanas)', async () => {
  const { kpiValue } = await import('./kpi');
  const g: Goal = {
    id: 'g', name: 'Leer', description: '', type: 'amount', targetValue: 1000, startDate: '2026-11-01', status: 'in_progress', archived: false, showTenThousand: false,
    createdAt: T, updatedAt: T, primaryMetricId: 'p', metrics: [{ id: 'p', name: 'Pages read', unit: 'pages' }],
  };
  const es = [
    entry({ id: 'a', date: '2026-12-30', goalId: 'g', durationSeconds: 1800, measures: { p: 20 } }),
    entry({ id: 'b', date: '2026-12-31', goalId: 'g', durationSeconds: 1800, measures: { p: 40 } }),
  ];
  const perDay = kpiValue(g, [], es, new Map(), { id: 'k', kind: 'per_day', metricId: 'p', target: 25 }, '2027-01-01');
  assert.equal(perDay.value, 30);
  assert.equal(perDay.ratio, 1);
  const days = kpiValue(g, [], es, new Map(), { id: 'k2', kind: 'days_week' }, '2027-01-01');
  assert.equal(days.value, 0.5);
});

test('varias actividades en un registro: el tiempo se reparte en stats y cuenta para objetivos', async () => {
  const { sumBy, activityKey, attributedSeconds } = await import('./stats');
  const { goalContribution } = await import('./goals');
  const e = entry({ id: 'm', categoryId: 'c', activityId: 'a1', extraActivityIds: ['a2'], durationSeconds: 3600 });
  const by = sumBy([{ entry: e, seconds: 3600 }], activityKey);
  assert.deepEqual(by.map((x) => [x.key, x.seconds]).sort(), [['a1', 1800], ['a2', 1800]]);
  assert.equal(attributedSeconds(e, { activityId: 'a2' }, { subsByEntry: new Map() }), 1800);
  const g: Goal = { id: 'g', name: 'x', description: '', type: 'time', startDate: '2020-01-01', status: 'in_progress', archived: false, showTenThousand: false, createdAt: T, updatedAt: T };
  assert.equal(goalContribution(g, [{ id: 'l', goalId: 'g', activityId: 'a2' }], e, []).matched, true);
});
