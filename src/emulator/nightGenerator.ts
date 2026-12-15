// Генератор ночей сна для эмулятора: правдоподобные циклы ~90 минут,
// поминутные пульс, дыхание, движения и оценочные фазы.
import type { SleepSession, Stage } from '../types';
import { between, clamp, gauss, round1, type Rand } from './random';

export type NightProfile = 'normal' | 'highHr' | 'lowRr';

const HR_OFFSET: Record<Stage, number> = { 0: 7, 1: 0, 2: -5, 3: 4 };
const RR_OFFSET: Record<Stage, number> = { 0: 2, 1: 0, 2: -1.5, 3: 1 };
const MOTION: Record<Stage, [number, number]> = { 0: [3.5, 8], 1: [0.6, 1.8], 2: [0.05, 0.35], 3: [0.2, 0.7] };

/** Строит последовательность фаз на n минут: засыпание, циклы ~90 мин, короткие пробуждения, подъём. */
export function buildStages(n: number, rand: Rand): Stage[] {
  const out: Stage[] = [];
  const push = (s: Stage, len: number) => {
    for (let i = 0; i < Math.round(len) && out.length < n; i++) out.push(s);
  };
  push(0, between(rand, 8, 20)); // засыпание
  const finalWake = Math.round(between(rand, 3, 7));
  let cycle = 0;
  while (out.length < n - finalWake) {
    push(1, between(rand, 12, 22));
    push(2, Math.max(0, 38 - cycle * 9 + between(rand, -4, 8)));
    push(1, between(rand, 6, 12));
    push(3, Math.min(40, 8 + cycle * 6 + between(rand, 0, 6)));
    if (rand() < 0.4) push(0, between(rand, 2, 5)); // пробуждение между циклами
    cycle++;
  }
  out.length = Math.min(out.length, n - finalWake);
  while (out.length < n) out.push(0);
  return out;
}

export interface SeriesProfile {
  hrBase: number;
  rrBase: number;
  /** Множитель колебаний пульса по фазам (при «высоком пульсе» разброс меньше). */
  hrSwing: number;
}

export function profileParams(profile: NightProfile, rand: Rand): SeriesProfile {
  switch (profile) {
    case 'highHr':
      return { hrBase: between(rand, 109, 111), rrBase: between(rand, 14, 15), hrSwing: 0.4 };
    case 'lowRr':
      return { hrBase: between(rand, 59, 63), rrBase: between(rand, 7.5, 8.5), hrSwing: 1 };
    default:
      return { hrBase: between(rand, 59, 63), rrBase: between(rand, 13.5, 14.5), hrSwing: 1 };
  }
}

/** Значения датчиков для одной минуты с учётом фазы; noise - сглаженный шум (меняется плавно). */
export function sampleFor(stage: Stage, p: SeriesProfile, noise: { hr: number; rr: number }, rand: Rand) {
  const [mMin, mMax] = MOTION[stage];
  return {
    hr: Math.round(p.hrBase + HR_OFFSET[stage] * p.hrSwing + noise.hr),
    rr: round1(clamp(p.rrBase + RR_OFFSET[stage] * (p.rrBase < 10 ? 0.4 : 1) + noise.rr, 4, 40)),
    motion: round1(between(rand, mMin, mMax)),
  };
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Генерирует ночь, которая заканчивается утром дня `morning` (берётся только дата).
 * Отход ко сну около 23:10, подъём около 07:05.
 */
export function generateNight(morning: Date, profile: NightProfile, rand: Rand): SleepSession {
  const wake = new Date(morning);
  wake.setHours(7, 5, 0, 0);
  wake.setMinutes(wake.getMinutes() + Math.round(between(rand, -20, 20)));
  const start = new Date(morning);
  start.setDate(start.getDate() - 1);
  start.setHours(23, 10, 0, 0);
  start.setMinutes(start.getMinutes() + Math.round(between(rand, -30, 30)));
  const n = Math.round((wake.getTime() - start.getTime()) / 60000);

  const stage = buildStages(n, rand);
  const p = profileParams(profile, rand);
  const hr: number[] = [];
  const rr: number[] = [];
  const motion: number[] = [];
  const noise = { hr: 0, rr: 0 };
  for (let i = 0; i < n; i++) {
    // процесс Орнштейна - Уленбека: плавный шум без скачков
    noise.hr += -0.15 * noise.hr + gauss(rand, 0.9);
    noise.rr += -0.15 * noise.rr + gauss(rand, 0.2);
    const s = sampleFor(stage[i], p, noise, rand);
    hr.push(s.hr);
    rr.push(s.rr);
    motion.push(s.motion);
  }
  return {
    id: `night-${isoDate(wake)}`,
    date: isoDate(wake),
    start: start.getTime(),
    end: start.getTime() + n * 60000,
    hr,
    rr,
    motion,
    stage,
    source: 'generated',
  };
}

/** Неделя ночей, заканчивающаяся утром `lastMorning`. profiles[i] - профиль i-й ночи от старой к новой. */
export function generateWeek(lastMorning: Date, rand: Rand, profiles?: NightProfile[]): SleepSession[] {
  const out: SleepSession[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(lastMorning);
    d.setDate(d.getDate() - i);
    out.push(generateNight(d, profiles?.[6 - i] ?? 'normal', rand));
  }
  return out;
}

export { isoDate };
