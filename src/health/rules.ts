/*
 * Правила первичной оценки здоровья (раздел 7.2 ТЗ).
 * Детерминированные пороги, без ИИ. Чистые функции - покрыты тестами.
 * Приложение не ставит диагнозов: правила только сообщают, какой порог нарушен,
 * и насколько настойчиво стоит обратиться к врачу.
 */
import type { Measurement, SleepSession, Thresholds } from '../types';
import { DEFAULT_THRESHOLDS } from '../types';
import { nightMetrics } from './sleepMetrics';

export type Level = 'ok' | 'attention' | 'doctor' | 'emergency';

export const LEVEL_ORDER: Record<Level, number> = { ok: 0, attention: 1, doctor: 2, emergency: 3 };

export const LEVEL_TITLES: Record<Level, string> = {
  ok: 'Показатели в норме',
  attention: 'Внимание',
  doctor: 'Обратитесь к врачу',
  emergency: 'Срочно за помощью',
};

export type RuleId =
  | 'hr_night'
  | 'rr_night'
  | 'temp'
  | 'temp_critical'
  | 'bp'
  | 'bp_critical'
  | 'baseline_hr'
  | 'baseline_rr'
  | 'symptoms_alarm';

export interface Finding {
  rule: RuleId;
  /** Уровень, который даёт это правило само по себе. */
  level: Exclude<Level, 'ok'>;
  title: string;
  /** Понятное объяснение: что произошло и какой порог нарушен. */
  text: string;
}

export interface HealthResult {
  level: Level;
  findings: Finding[];
  /** Информационные заметки, не являющиеся отклонением (например, одно высокое давление). */
  notes: string[];
}

const fmt = (v: number) => String(v).replace('.', ',');
const DAY = 24 * 3600 * 1000;

// ---------------- ночные правила: пульс и дыхание ----------------

export interface RunResult {
  /** Самый длинный отрезок сна подряд вне диапазона, мин. */
  run: number;
  direction: 'high' | 'low' | null;
  /** Крайнее значение в этом отрезке. */
  peak: number | null;
}

/**
 * Самый длинный отрезок минут сна, когда значение вне [min, max].
 * Минуты бодрствования пропускаются (в них пульс и так выше), но не обрывают отрезок.
 */
export function longestOutOfRange(values: number[], stages: number[], min: number, max: number): RunResult {
  let best: RunResult = { run: 0, direction: null, peak: null };
  let cur = 0;
  let dir: 'high' | 'low' | null = null;
  let peak: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (stages[i] === 0) continue;
    const v = values[i];
    const d = v > max ? 'high' : v < min ? 'low' : null;
    if (d && d === dir) {
      cur++;
      peak = d === 'high' ? Math.max(peak!, v) : Math.min(peak!, v);
    } else if (d) {
      cur = 1;
      dir = d;
      peak = v;
    } else {
      cur = 0;
      dir = null;
      peak = null;
    }
    if (cur > best.run) best = { run: cur, direction: dir, peak };
  }
  return best;
}

type NightMetric = 'hr' | 'rr';

function nightViolation(s: SleepSession, metric: NightMetric, t: Thresholds): RunResult | null {
  const [min, max] = metric === 'hr' ? [t.hrMin, t.hrMax] : [t.rrMin, t.rrMax];
  const r = longestOutOfRange(s[metric], s.stage, min, max);
  return r.run > t.hrSustainMin ? r : null;
}

/** Сколько последних ночей подряд (включая последнюю) было отклонение. */
export function violationStreak(sessions: SleepSession[], metric: NightMetric, t: Thresholds): number {
  const sorted = [...sessions].sort((a, b) => a.end - b.end);
  let streak = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (nightViolation(sorted[i], metric, t)) streak++;
    else break;
  }
  return streak;
}

const NIGHT_TEXT: Record<NightMetric, { name: string; unit: string; min: keyof Thresholds; max: keyof Thresholds }> = {
  hr: { name: 'Пульс', unit: 'уд/мин', min: 'hrMin', max: 'hrMax' },
  rr: { name: 'Дыхание', unit: 'в мин', min: 'rrMin', max: 'rrMax' },
};

export function checkNight(sessions: SleepSession[], metric: NightMetric, t: Thresholds): Finding | null {
  if (!sessions.length) return null;
  const latest = [...sessions].sort((a, b) => a.end - b.end)[sessions.length - 1];
  const v = nightViolation(latest, metric, t);
  if (!v) return null;
  const streak = violationStreak(sessions, metric, t);
  const info = NIGHT_TEXT[metric];
  const bound = v.direction === 'high' ? `выше ${t[info.max]}` : `ниже ${t[info.min]}`;
  const many = streak >= t.streakNights;
  const text =
    `${info.name} во сне (оценочно) держался ${bound} ${info.unit} ${v.run} мин подряд, крайнее значение ${fmt(v.peak!)}. ` +
    `Порог: вне ${t[info.min]}-${t[info.max]} ${info.unit} дольше ${t.hrSustainMin} мин сна.` +
    (streak > 1 ? ` Отклонение ${streak} ночи подряд.` : '') +
    (many
      ? ' Рекомендуем обратиться к терапевту и показать отчёт.'
      : metric === 'hr'
        ? ' Рекомендуем понаблюдать и измерить пульс днём в покое.'
        : ' Рекомендуем понаблюдать следующую ночь.');
  return {
    rule: metric === 'hr' ? 'hr_night' : 'rr_night',
    level: many ? 'doctor' : 'attention',
    title: `${info.name} ночью ${v.direction === 'high' ? 'выше' : 'ниже'} нормы`,
    text,
  };
}

// ---------------- температура тела (только ручной ввод) ----------------

export function checkTemp(measurements: Measurement[], t: Thresholds, now: number): Finding[] {
  const latest = [...measurements]
    .filter((m) => m.temp !== undefined && now - m.ts <= 3 * DAY)
    .sort((a, b) => b.ts - a.ts)[0];
  if (!latest || latest.temp === undefined) return [];
  const v = latest.temp;
  if (v >= t.tempCritical) {
    return [{
      rule: 'temp_critical',
      level: 'emergency',
      title: 'Очень высокая температура',
      text: `Температура тела ${fmt(v)} °C - это критичное значение (порог ${fmt(t.tempCritical)} °C и выше).`,
    }];
  }
  if (v >= t.tempHigh || v <= t.tempLow) {
    const high = v >= t.tempHigh;
    return [{
      rule: 'temp',
      level: 'attention',
      title: high ? 'Повышенная температура' : 'Пониженная температура',
      text:
        `Температура тела ${fmt(v)} °C (норма по настройкам: от ${fmt(t.tempLow)} до ${fmt(t.tempHigh)} °C, не включая границы). ` +
        'Рекомендуем покой, питьё и повторное измерение через 1-2 часа.',
    }];
  }
  return [];
}

// ---------------- давление (ручной ввод) ----------------

export type BpClass = 'high' | 'low' | 'normal';

export function classifyBp(sys: number, dia: number, t: Thresholds): BpClass {
  if (sys >= t.bpSysHigh || dia >= t.bpDiaHigh) return 'high';
  if (sys <= t.bpSysLow || dia <= t.bpDiaLow) return 'low';
  return 'normal';
}

export function isBpCritical(sys: number, dia: number, t: Thresholds): boolean {
  return sys >= t.bpSysCritical || dia >= t.bpDiaCritical;
}

export function checkBp(measurements: Measurement[], t: Thresholds, now: number): { findings: Finding[]; notes: string[] } {
  const bp = [...measurements]
    .filter((m) => m.sys !== undefined && m.dia !== undefined)
    .sort((a, b) => b.ts - a.ts);
  const findings: Finding[] = [];
  const notes: string[] = [];
  if (!bp.length || now - bp[0].ts > 7 * DAY) return { findings, notes };
  const [last, prev] = bp;
  const lastStr = `${last.sys}/${last.dia}`;
  if (isBpCritical(last.sys!, last.dia!, t)) {
    findings.push({
      rule: 'bp_critical',
      level: 'emergency',
      title: 'Критически высокое давление',
      text: `Давление ${lastStr} мм рт. ст. - критичное значение (порог ${t.bpSysCritical}/${t.bpDiaCritical} и выше).`,
    });
    return { findings, notes };
  }
  const c1 = classifyBp(last.sys!, last.dia!, t);
  if (c1 === 'normal') return { findings, notes };
  const c2 = prev ? classifyBp(prev.sys!, prev.dia!, t) : 'normal';
  if (c2 === c1) {
    findings.push({
      rule: 'bp',
      level: 'attention',
      title: c1 === 'high' ? 'Давление выше нормы' : 'Давление ниже нормы',
      text:
        `Два измерения подряд ${c1 === 'high' ? 'выше' : 'ниже'} нормы: ${prev.sys}/${prev.dia} и ${lastStr} мм рт. ст. ` +
        (c1 === 'high'
          ? `Порог: ${t.bpSysHigh}/${t.bpDiaHigh} и выше.`
          : `Порог: ${t.bpSysLow}/${t.bpDiaLow} и ниже.`) +
        ' Рекомендуем измерять давление утром и вечером и показать записи врачу.',
    });
  } else {
    notes.push(`Последнее давление ${lastStr} ${c1 === 'high' ? 'выше' : 'ниже'} нормы. Измерьте повторно в покое через 5-10 минут: правило учитывает два измерения подряд.`);
  }
  return { findings, notes };
}

// ---------------- личная базовая линия ----------------

const SD_FLOOR: Record<NightMetric, number> = { hr: 2, rr: 0.7 };

/**
 * Сравнение последней ночи с личной нормой за предыдущие 7 ночей.
 * Нужно минимум 5 предыдущих ночей. Стандартное отклонение ограничено снизу,
 * чтобы при очень ровных данных мелкий шум не считался «резким изменением».
 */
export function checkBaseline(sessions: SleepSession[], metric: NightMetric, t: Thresholds): Finding | null {
  const sorted = [...sessions].sort((a, b) => a.end - b.end);
  if (sorted.length < 6) return null;
  const latest = sorted[sorted.length - 1];
  const prev = sorted.slice(-8, -1);
  const avgs = prev.map((s) => nightMetrics(s)[metric].avg);
  const mean = avgs.reduce((a, b) => a + b, 0) / avgs.length;
  const sd = Math.max(SD_FLOOR[metric], Math.sqrt(avgs.reduce((a, b) => a + (b - mean) ** 2, 0) / avgs.length));
  const v = nightMetrics(latest)[metric].avg;
  if (Math.abs(v - mean) <= t.baselineSd * sd) return null;
  const info = NIGHT_TEXT[metric];
  const up = v > mean;
  return {
    rule: metric === 'hr' ? 'baseline_hr' : 'baseline_rr',
    level: 'attention',
    title: `${info.name} необычно ${up ? 'высокий' : 'низкий'} для вас`,
    text:
      `Средний ${metric === 'hr' ? 'пульс' : 'ритм дыхания'} за ночь ${fmt(v)} ${info.unit}, ваша норма за прошлые ночи - ${fmt(Math.round(mean * 10) / 10)}. ` +
      `Отклонение больше ${t.baselineSd} стандартных отклонений. Понаблюдайте за самочувствием.`,
  };
}

// ---------------- итоговая оценка ----------------

export interface HealthInput {
  sessions: SleepSession[];
  measurements: Measurement[];
  thresholds?: Thresholds;
  now?: number;
}

export function levelFromFindings(findings: Finding[]): Level {
  if (!findings.length) return 'ok';
  if (findings.some((f) => f.level === 'emergency')) return 'emergency';
  if (findings.length >= 2 || findings.some((f) => f.level === 'doctor')) return 'doctor';
  return 'attention';
}

export function evaluateHealth({ sessions, measurements, thresholds = DEFAULT_THRESHOLDS, now = Date.now() }: HealthInput): HealthResult {
  const t = thresholds;
  const findings: Finding[] = [];
  const notes: string[] = [];

  for (const metric of ['hr', 'rr'] as NightMetric[]) {
    const abs = checkNight(sessions, metric, t);
    if (abs) findings.push(abs);
    else {
      const base = checkBaseline(sessions, metric, t);
      if (base) findings.push(base);
    }
  }
  findings.push(...checkTemp(measurements, t, now));
  const bp = checkBp(measurements, t, now);
  findings.push(...bp.findings);
  notes.push(...bp.notes);

  // тревожные симптомы вместе с любым отклонением - экстренный уровень
  const recent = [...measurements].sort((a, b) => b.ts - a.ts)[0];
  const alarm = recent && now - recent.ts <= DAY ? recent.symptoms.filter((s) => s === 'chest_pain' || s === 'dyspnea') : [];
  if (alarm.length && !findings.length) {
    notes.push('Вы отметили боль в груди или одышку. Если симптом сильный, нарастает или не проходит - сразу звоните 103 или 112.');
  }
  if (alarm.length && findings.length) {
    findings.push({
      rule: 'symptoms_alarm',
      level: 'emergency',
      title: 'Тревожные симптомы',
      text: `Отмечены ${alarm.map((s) => (s === 'chest_pain' ? 'боль в груди' : 'одышка')).join(' и ')} вместе с отклонением показателей.`,
    });
  }

  return { level: levelFromFindings(findings), findings, notes };
}
