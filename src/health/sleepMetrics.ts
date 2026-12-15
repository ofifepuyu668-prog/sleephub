// Расчёт показателей ночи из поминутных рядов. Чистые функции.
import type { SleepSession, Stage } from '../types';

export interface Stats {
  avg: number;
  min: number;
  max: number;
}

export interface NightMetrics {
  /** Минут в кровати. */
  inBedMin: number;
  /** Минут сна (все фазы, кроме бодрствования). */
  sleepMin: number;
  /** Минут до засыпания. */
  latencyMin: number;
  awakenings: number;
  /** Беспокойство 0-100 (по движениям во сне). */
  restlessness: number;
  stageMin: Record<Stage, number>;
  hr: Stats;
  rr: Stats;
  score: number;
}

function stats(values: number[]): Stats {
  if (!values.length) return { avg: 0, min: 0, max: 0 };
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { avg: Math.round((sum / values.length) * 10) / 10, min, max };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function nightMetrics(s: SleepSession): NightMetrics {
  const n = s.stage.length;
  const stageMin: Record<Stage, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const st of s.stage) stageMin[st]++;
  const sleepMin = n - stageMin[0];

  const firstSleep = s.stage.findIndex((x) => x !== 0);
  let lastSleep = -1;
  for (let i = n - 1; i >= 0; i--) if (s.stage[i] !== 0) { lastSleep = i; break; }
  const latencyMin = firstSleep < 0 ? n : firstSleep;

  // пробуждение - отрезок бодрствования между двумя отрезками сна
  let awakenings = 0;
  for (let i = firstSleep + 1; firstSleep >= 0 && i <= lastSleep; i++) {
    if (s.stage[i] === 0 && s.stage[i - 1] !== 0) awakenings++;
  }

  const sleepIdx = s.stage.map((st, i) => (st !== 0 ? i : -1)).filter((i) => i >= 0);
  const motionSleep = sleepIdx.map((i) => s.motion[i]);
  const meanMotion = motionSleep.length ? motionSleep.reduce((a, b) => a + b, 0) / motionSleep.length : 0;
  const restlessness = Math.round(Math.min(100, meanMotion * 50));

  const hr = stats(sleepIdx.map((i) => s.hr[i]));
  const rr = stats(sleepIdx.map((i) => s.rr[i]));

  const sleepH = sleepMin / 60;
  const durScore = sleepH < 7 ? 40 * (sleepH / 7) : sleepH <= 9 ? 40 : Math.max(0, 40 - (sleepH - 9) * 10);
  const eff = n ? sleepMin / n : 0;
  const effScore = 25 * clamp01((eff - 0.7) / 0.25);
  const deepScore = sleepMin ? 15 * clamp01(stageMin[2] / sleepMin / 0.18) : 0;
  const remScore = sleepMin ? 10 * clamp01(stageMin[3] / sleepMin / 0.2) : 0;
  const wakeScore = Math.max(0, 10 - 2 * awakenings);
  const score = Math.round(Math.min(100, Math.max(0, durScore + effScore + deepScore + remScore + wakeScore)));

  return { inBedMin: n, sleepMin, latencyMin, awakenings, restlessness, stageMin, hr, rr, score };
}

export function restlessLabel(v: number): string {
  if (v < 30) return 'низкое';
  if (v < 60) return 'среднее';
  return 'высокое';
}
