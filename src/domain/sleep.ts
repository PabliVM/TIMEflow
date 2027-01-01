/** Valoración de una noche de sueño a partir de las horas y la calidad (1–5) opcional. */

export type SleepLabel = 'Great' | 'Good' | 'Fair' | 'Poor';

export interface SleepRating {
  /** 0–100. */
  score: number;
  label: SleepLabel;
  /** Frase corta que explica la nota. */
  reason: string;
}

/** Puntuación por horas: 7–9 h es lo ideal. */
function hoursScore(h: number): number {
  if (h >= 7 && h <= 9) return 100;
  if (h >= 6 && h < 7) return 75;
  if (h > 9 && h <= 10) return 75;
  if (h >= 5 && h < 6) return 45;
  if (h > 10) return 55;
  return 20;
}

function hoursReason(h: number): string {
  if (h >= 7 && h <= 9) return 'within the healthy 7–9 h';
  if (h < 7) return `${h < 6 ? 'well ' : ''}under the 7 h you need`;
  return 'longer than 9 h';
}

export function rateSleep(seconds: number, quality?: number): SleepRating {
  const h = seconds / 3600;
  const hs = hoursScore(h);
  const q = quality && quality >= 1 && quality <= 5 ? ((quality - 1) / 4) * 100 : null;
  const score = Math.round(q === null ? hs : 0.6 * hs + 0.4 * q);
  const label: SleepLabel = score >= 85 ? 'Great' : score >= 65 ? 'Good' : score >= 45 ? 'Fair' : 'Poor';
  const reason = `${hoursReason(h)}${q === null ? '' : `, quality ${quality}/5`}`;
  return { score, label, reason: reason.charAt(0).toUpperCase() + reason.slice(1) + '.' };
}

/** Clase de color por valoración (tokens del tema). */
export const SLEEP_TONE: Record<SleepLabel, string> = {
  Great: 'text-accent',
  Good: 'text-accent',
  Fair: 'text-warn',
  Poor: 'text-danger',
};
