/**
 * Valoración de una noche: parte de la calidad que pones (1–5) y la sube o baja según las horas.
 * Sin calidad, se valora solo por horas.
 */

export type SleepLabel = 'Great' | 'Good' | 'Fair' | 'Poor' | 'Bad';

export interface SleepRating {
  /** Nivel final 1–5. */
  level: number;
  label: SleepLabel;
  /** Frase corta que explica la nota. */
  reason: string;
}

const LABELS: SleepLabel[] = ['Bad', 'Poor', 'Fair', 'Good', 'Great'];

/** Ajuste por horas: menos de 5 h resta 2, 5–6 h resta 1, 9 h o más suma 1. */
export function hoursAdjustment(h: number): number {
  if (h < 5) return -2;
  if (h < 6) return -1;
  if (h >= 9) return 1;
  return 0;
}

/** Nivel solo por horas (sin calidad). */
function hoursLevel(h: number): number {
  if (h < 5) return 1;
  if (h < 6) return 2;
  if (h < 7) return 3;
  if (h < 9) return 5;
  return 4;
}

const fmtH = (h: number) => `${Math.round(h * 10) / 10} h`;
const levels = (n: number) => (n === 1 ? 'one level' : `${n} levels`);

export function rateSleep(seconds: number, quality?: number): SleepRating {
  const h = seconds / 3600;
  const q = quality && quality >= 1 && quality <= 5 ? Math.round(quality) : null;
  let level: number;
  let reason: string;
  if (q === null) {
    level = hoursLevel(h);
    reason = h >= 7 && h < 9 ? `${fmtH(h)}: within the healthy 7–9 h.` : h < 7 ? `${fmtH(h)}: under the 7 h you need.` : `${fmtH(h)}: longer than 9 h.`;
  } else {
    const adj = hoursAdjustment(h);
    level = Math.min(5, Math.max(1, q + adj));
    const moved = level - q;
    reason =
      moved > 0
        ? `You rated it ${q}/5; ${fmtH(h)} of sleep lifts it ${levels(moved)}.`
        : moved < 0
          ? `You rated it ${q}/5; only ${fmtH(h)} of sleep lowers it ${levels(-moved)}.`
          : adj !== 0
            ? `You rated it ${q}/5; ${fmtH(h)} of sleep doesn’t change it.`
            : `You rated it ${q}/5 and slept ${fmtH(h)}.`;
  }
  return { level, label: LABELS[level - 1], reason };
}

/** Clase de color por valoración (tokens del tema). */
export const SLEEP_TONE: Record<SleepLabel, string> = {
  Great: 'text-accent',
  Good: 'text-accent',
  Fair: 'text-warn',
  Poor: 'text-danger',
  Bad: 'text-danger',
};
