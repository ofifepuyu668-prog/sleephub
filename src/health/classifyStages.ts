// Оценочная классификация фаз сна по пульсу, дыханию и движениям.
// По ТЗ (F3) алгоритм работает в приложении на данных от контроллера.
// Это простая эвристика для демонстрации, а не медицинский алгоритм.
import type { HistorySample } from '../emulator/protocol';
import type { SleepSession, Stage } from '../types';

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

export function classifyStages(hr: number[], rr: number[], motion: number[]): Stage[] {
  const hrMed = median(hr);
  const rrMed = median(rr);
  const raw: Stage[] = hr.map((h, i) => {
    const m = motion[i];
    if (m >= 3) return 0;
    if (m < 0.4 && h <= hrMed - 3 && rr[i] <= rrMed) return 2;
    if (m < 1 && h >= hrMed + 2) return 3;
    return 1;
  });
  // сглаживание: мода в окне 5 минут, чтобы фазы не «дрожали»
  return raw.map((_, i) => {
    const cnt = [0, 0, 0, 0];
    for (let j = Math.max(0, i - 2); j <= Math.min(raw.length - 1, i + 2); j++) cnt[raw[j]]++;
    let best: Stage = raw[i];
    for (let s = 0 as Stage; s <= 3; s = (s + 1) as Stage) if (cnt[s] > cnt[best]) best = s;
    return best;
  });
}

/** Собрать запись ночи из поминутных сэмплов, полученных по GET_HISTORY. */
export function sessionFromSamples(samples: HistorySample[], startTs: number, dateOf: (ms: number) => string): SleepSession {
  const hr = samples.map((s) => s.hr);
  const rr = samples.map((s) => s.rr);
  const motion = samples.map((s) => s.motion);
  const start = startTs * 1000;
  const end = start + samples.length * 60000;
  return {
    id: `rec-${startTs}`,
    date: dateOf(end),
    start,
    end,
    hr,
    rr,
    motion,
    stage: classifyStages(hr, rr, motion),
    source: 'recorded',
  };
}
