import { diffDays } from './time';
import type { ISODate } from './types';

/** Frases propias (sin atribuir a nadie) sobre tiempo, constancia y objetivos. */
export const QUOTES = [
  'Small hours, kept every week, become the skill you wanted.',
  'You don’t need more time. You need to decide where this hour goes.',
  'Progress is quiet. Log it anyway; one day it will speak for you.',
  'The plan is a promise to your future self. Keep one part of it today.',
  'A slow week still counts if you showed up.',
  'Ten honest minutes beat an hour you only planned.',
  'What you repeat, you become. Choose the repetition.',
  'Don’t wait to feel ready. Start, and readiness catches up.',
  'Your calendar tells the truth about your priorities. Make it say what you mean.',
  'Every milestone was once a first, clumsy attempt.',
  'Consistency is just starting again, as many times as it takes.',
  'You are not behind. You are exactly at the start of the next step.',
  'Time spent learning is never lost; it compounds.',
  'Make it small enough to do today and big enough to matter.',
  'Done imperfectly today is better than perfect someday.',
  'The best goals change how you spend an ordinary Tuesday.',
  'Rest is part of the plan, not a break from it.',
  'One more session is how long journeys are actually made.',
  'Measure the effort, not just the outcome. The outcome follows.',
  'Hard days count double: they build the habit and the person.',
  'If it matters, give it a slot. If it has a slot, it happens.',
  'Look back a month. That distance is proof you can go further.',
  'Focus on the next block of time, not the whole mountain.',
  'Your future skills are being built in today’s minutes.',
  'Missed a day? Don’t miss two.',
  'Ambition sets the direction. Routine does the walking.',
  'The goal is far. The next step is right here.',
  'Fifteen minutes is enough to keep a promise alive.',
  'Track it, and you can improve it.',
  'You’ve already started. That was the hardest part.',
];

/** Frase del día (estable durante el día; `offset` para ver otra). */
export function quoteOfDay(today: ISODate, offset = 0): string {
  const day = diffDays('2026-01-01', today);
  const n = QUOTES.length;
  return QUOTES[(((day + offset) % n) + n) % n];
}
