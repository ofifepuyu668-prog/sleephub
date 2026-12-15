import { describe, expect, it } from 'vitest';
import {
  checkBaseline,
  checkBp,
  checkNight,
  checkTemp,
  classifyBp,
  evaluateHealth,
  levelFromFindings,
  longestOutOfRange,
  violationStreak,
} from './rules';
import { DEFAULT_THRESHOLDS as T, type Measurement, type SleepSession, type Stage, type Symptom } from '../types';
import { generateNight, generateWeek } from '../emulator/nightGenerator';
import { seeded } from '../emulator/random';
import { nightMetrics } from './sleepMetrics';

const NOW = new Date('2026-12-15T09:00:00').getTime();
const HOUR = 3600 * 1000;

/** Ночь из 60 минут сна (фаза 1) с заданным пульсом/дыханием. */
function night(dayOffset: number, hrVal: number | number[], rrVal: number | number[] = 14, n = 60): SleepSession {
  const end = NOW - dayOffset * 24 * HOUR - 2 * HOUR;
  const arr = (v: number | number[]) => (Array.isArray(v) ? v : Array(n).fill(v));
  const hr = arr(hrVal);
  return {
    id: `n${dayOffset}`,
    date: `d${dayOffset}`,
    start: end - hr.length * 60000,
    end,
    hr,
    rr: arr(rrVal),
    motion: Array(hr.length).fill(0.5),
    stage: Array(hr.length).fill(1) as Stage[],
    source: 'generated',
  };
}

let mid = 0;
function meas(hoursAgo: number, m: Partial<Measurement>, symptoms: Symptom[] = []): Measurement {
  return { id: `m${mid++}`, ts: NOW - hoursAgo * HOUR, symptoms, ...m };
}

describe('longestOutOfRange', () => {
  it('считает самый длинный отрезок и пропускает бодрствование', () => {
    const v = [60, 110, 110, 70, 110, 110, 110];
    const st = [1, 1, 1, 1, 1, 0, 1];
    const r = longestOutOfRange(v, st, 50, 100);
    expect(r.run).toBe(2);
    expect(r.direction).toBe('high');
    expect(r.peak).toBe(110);
  });
  it('граница 100 - ещё норма, 101 - уже нет', () => {
    expect(longestOutOfRange([100, 100], [1, 1], 50, 100).run).toBe(0);
    expect(longestOutOfRange([101, 101], [1, 1], 50, 100).run).toBe(2);
    expect(longestOutOfRange([50], [1], 50, 100).run).toBe(0);
    expect(longestOutOfRange([49], [1], 50, 100).direction).toBe('low');
  });
});

describe('правило пульса ночью', () => {
  it('норма - нет отклонения', () => {
    expect(checkNight([night(0, 65)], 'hr', T)).toBeNull();
  });
  it('ровно 10 минут выше 100 - ещё не отклонение, 11 минут - внимание', () => {
    const ten = [...Array(10).fill(110), ...Array(50).fill(65)];
    const eleven = [...Array(11).fill(110), ...Array(49).fill(65)];
    expect(checkNight([night(0, ten)], 'hr', T)).toBeNull();
    const f = checkNight([night(0, eleven)], 'hr', T);
    expect(f?.level).toBe('attention');
    expect(f?.text).toContain('выше 100');
    expect(f?.text).toContain('11 мин');
  });
  it('низкий пульс тоже отклонение', () => {
    const f = checkNight([night(0, 45)], 'hr', T);
    expect(f?.title).toContain('ниже');
  });
  it('3 ночи подряд - обратитесь к врачу', () => {
    const s = [night(3, 65), night(2, 110), night(1, 110), night(0, 110)];
    expect(violationStreak(s, 'hr', T)).toBe(3);
    const f = checkNight(s, 'hr', T);
    expect(f?.level).toBe('doctor');
    expect(f?.text).toContain('3 ночи подряд');
  });
  it('2 ночи подряд - ещё внимание', () => {
    const s = [night(2, 65), night(1, 110), night(0, 110)];
    expect(checkNight(s, 'hr', T)?.level).toBe('attention');
  });
  it('отклонение в прошлом, а последняя ночь в норме - нет находки', () => {
    expect(checkNight([night(1, 110), night(0, 65)], 'hr', T)).toBeNull();
  });
});

describe('правило дыхания', () => {
  it('10 и 24 - норма, 9 и 25 - отклонение', () => {
    expect(checkNight([night(0, 60, 10)], 'rr', T)).toBeNull();
    expect(checkNight([night(0, 60, 24)], 'rr', T)).toBeNull();
    expect(checkNight([night(0, 60, 9)], 'rr', T)?.rule).toBe('rr_night');
    expect(checkNight([night(0, 60, 25)], 'rr', T)?.text).toContain('выше 24');
  });
});

describe('температура тела', () => {
  it('граничные значения', () => {
    expect(checkTemp([meas(1, { temp: 37.4 })], T, NOW)).toHaveLength(0);
    expect(checkTemp([meas(1, { temp: 35.6 })], T, NOW)).toHaveLength(0);
    expect(checkTemp([meas(1, { temp: 37.5 })], T, NOW)[0].rule).toBe('temp');
    expect(checkTemp([meas(1, { temp: 35.5 })], T, NOW)[0].title).toContain('Пониженная');
    expect(checkTemp([meas(1, { temp: 39.9 })], T, NOW)[0].level).toBe('attention');
    expect(checkTemp([meas(1, { temp: 40 })], T, NOW)[0].level).toBe('emergency');
  });
  it('учитывается только последнее свежее измерение', () => {
    expect(checkTemp([meas(5, { temp: 38.5 }), meas(1, { temp: 36.6 })], T, NOW)).toHaveLength(0);
    expect(checkTemp([meas(24 * 5, { temp: 38.5 })], T, NOW)).toHaveLength(0);
  });
});

describe('давление', () => {
  it('классификация на границах', () => {
    expect(classifyBp(139, 89, T)).toBe('normal');
    expect(classifyBp(140, 80, T)).toBe('high');
    expect(classifyBp(120, 90, T)).toBe('high');
    expect(classifyBp(91, 61, T)).toBe('normal');
    expect(classifyBp(90, 70, T)).toBe('low');
    expect(classifyBp(110, 60, T)).toBe('low');
  });
  it('одно высокое измерение - только заметка, два подряд - внимание', () => {
    const one = checkBp([meas(3, { sys: 120, dia: 80 }), meas(1, { sys: 150, dia: 95 })], T, NOW);
    expect(one.findings).toHaveLength(0);
    expect(one.notes[0]).toContain('повторно');
    const two = checkBp([meas(3, { sys: 145, dia: 92 }), meas(1, { sys: 150, dia: 95 })], T, NOW);
    expect(two.findings[0].rule).toBe('bp');
    expect(two.findings[0].level).toBe('attention');
    expect(two.findings[0].text).toContain('140/90');
  });
  it('два низких подряд', () => {
    const r = checkBp([meas(3, { sys: 88, dia: 58 }), meas(1, { sys: 85, dia: 55 })], T, NOW);
    expect(r.findings[0].title).toContain('ниже');
  });
  it('180/120 - экстренный уровень, 179/119 - нет', () => {
    expect(checkBp([meas(1, { sys: 180, dia: 100 })], T, NOW).findings[0].level).toBe('emergency');
    expect(checkBp([meas(1, { sys: 150, dia: 120 })], T, NOW).findings[0].rule).toBe('bp_critical');
    expect(checkBp([meas(1, { sys: 179, dia: 119 })], T, NOW).findings).toHaveLength(0);
  });
});

describe('базовая линия', () => {
  it('ровная неделя - нет находки, резкий рост последней ночи - внимание', () => {
    const prev = [6, 5, 4, 3, 2, 1].map((d, i) => night(d, 60 + (i % 2)));
    expect(checkBaseline([...prev, night(0, 61)], 'hr', T)).toBeNull();
    const f = checkBaseline([...prev, night(0, 75)], 'hr', T);
    expect(f?.rule).toBe('baseline_hr');
    expect(f?.level).toBe('attention');
  });
  it('мало данных - правило не срабатывает', () => {
    expect(checkBaseline([night(2, 60), night(1, 60), night(0, 90)], 'hr', T)).toBeNull();
  });
});

describe('итоговые уровни', () => {
  it('ok без отклонений', () => {
    const r = evaluateHealth({ sessions: [night(0, 62)], measurements: [meas(1, { sys: 120, dia: 80, temp: 36.6 })], now: NOW });
    expect(r.level).toBe('ok');
    expect(r.findings).toHaveLength(0);
  });
  it('attention - одно отклонение', () => {
    const r = evaluateHealth({ sessions: [night(0, 62)], measurements: [meas(1, { temp: 37.8 })], now: NOW });
    expect(r.level).toBe('attention');
  });
  it('doctor - несколько отклонений', () => {
    const r = evaluateHealth({ sessions: [night(0, 62, 8)], measurements: [meas(1, { temp: 37.8 })], now: NOW });
    expect(r.level).toBe('doctor');
    expect(r.findings).toHaveLength(2);
  });
  it('doctor - одно отклонение 3 ночи подряд', () => {
    const r = evaluateHealth({ sessions: [night(2, 110), night(1, 110), night(0, 110)], measurements: [], now: NOW });
    expect(r.level).toBe('doctor');
  });
  it('emergency - давление 185/122 два раза с головной болью', () => {
    const r = evaluateHealth({
      sessions: [night(0, 62)],
      measurements: [meas(2, { sys: 185, dia: 122 }, ['headache']), meas(1, { sys: 185, dia: 122 }, ['headache'])],
      now: NOW,
    });
    expect(r.level).toBe('emergency');
  });
  it('emergency - температура 40', () => {
    expect(evaluateHealth({ sessions: [], measurements: [meas(1, { temp: 40.2 })], now: NOW }).level).toBe('emergency');
  });
  it('emergency - боль в груди вместе с отклонением; без отклонения - только заметка', () => {
    const withDev = evaluateHealth({ sessions: [], measurements: [meas(1, { temp: 37.9 }, ['chest_pain'])], now: NOW });
    expect(withDev.level).toBe('emergency');
    expect(withDev.findings.some((f) => f.rule === 'symptoms_alarm')).toBe(true);
    const noDev = evaluateHealth({ sessions: [], measurements: [meas(1, { temp: 36.6 }, ['dyspnea'])], now: NOW });
    expect(noDev.level).toBe('ok');
    expect(noDev.notes.join(' ')).toContain('103');
  });
  it('levelFromFindings', () => {
    expect(levelFromFindings([])).toBe('ok');
  });
  it('пороги редактируются', () => {
    const custom = { ...T, tempHigh: 38 };
    expect(evaluateHealth({ sessions: [], measurements: [meas(1, { temp: 37.8 })], thresholds: custom, now: NOW }).level).toBe('ok');
  });
});

describe('сгенерированные данные', () => {
  it('нормальная неделя проходит проверку без отклонений', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const week = generateWeek(new Date(NOW), seeded(seed));
      const r = evaluateHealth({ sessions: week, measurements: [], now: NOW });
      expect(r.level, `seed ${seed}: ${r.findings.map((f) => f.text).join('; ')}`).toBe('ok');
    }
  });
  it('ночь с высоким пульсом даёт отклонение, низкое дыхание тоже', () => {
    const hi = generateNight(new Date(NOW), 'highHr', seeded(7));
    expect(checkNight([hi], 'hr', T)).not.toBeNull();
    const m = nightMetrics(hi);
    expect(m.hr.avg).toBeGreaterThanOrEqual(104);
    expect(m.hr.avg).toBeLessThanOrEqual(116);
    const lo = generateNight(new Date(NOW), 'lowRr', seeded(8));
    expect(checkNight([lo], 'rr', T)).not.toBeNull();
  });
  it('ночь длится около 8 часов и содержит все фазы', () => {
    const n = generateNight(new Date(NOW), 'normal', seeded(3));
    const m = nightMetrics(n);
    expect(m.inBedMin).toBeGreaterThan(400);
    expect(m.inBedMin).toBeLessThan(560);
    expect(m.stageMin[2]).toBeGreaterThan(30);
    expect(m.stageMin[3]).toBeGreaterThan(30);
    expect(m.score).toBeGreaterThan(50);
  });
});
