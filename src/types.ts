// Общие типы данных приложения (хранятся в localStorage).

/** Оценочная фаза сна: 0 - бодрствование, 1 - поверхностный, 2 - глубокий, 3 - REM. */
export type Stage = 0 | 1 | 2 | 3;

export const STAGE_NAMES: Record<Stage, string> = {
  0: 'Бодрствование',
  1: 'Поверхностный',
  2: 'Глубокий',
  3: 'REM',
};

/** Запись ночи. Поминутные ряды хранятся компактно - параллельными массивами. */
export interface SleepSession {
  id: string;
  /** Дата утра (YYYY-MM-DD), к которому относится ночь. */
  date: string;
  /** Время отхода ко сну и подъёма, мс. */
  start: number;
  end: number;
  hr: number[];
  rr: number[];
  motion: number[];
  stage: Stage[];
  /** Источник: сгенерировано демо-панелью или записано из телеметрии эмулятора. */
  source: 'generated' | 'recorded';
}

export type Symptom = 'headache' | 'dizziness' | 'chest_pain' | 'dyspnea' | 'weakness';

export const SYMPTOM_NAMES: Record<Symptom, string> = {
  headache: 'Головная боль',
  dizziness: 'Головокружение',
  chest_pain: 'Боль в груди',
  dyspnea: 'Одышка',
  weakness: 'Слабость',
};

/** Ручное измерение (тонометр, градусник, весы, самочувствие). */
export interface Measurement {
  id: string;
  ts: number;
  sys?: number;
  dia?: number;
  pulse?: number;
  temp?: number;
  weight?: number;
  note?: string;
  symptoms: Symptom[];
  /** Добавлено сценарием демо-панели. */
  demo?: boolean;
}

/** Пороги правил оценки здоровья (редактируются в настройках). */
export interface Thresholds {
  hrMin: number;
  hrMax: number;
  /** Сколько минут сна подряд пульс должен быть вне нормы, чтобы это считалось отклонением (строго больше). */
  hrSustainMin: number;
  rrMin: number;
  rrMax: number;
  tempHigh: number;
  tempLow: number;
  bpSysHigh: number;
  bpDiaHigh: number;
  bpSysLow: number;
  bpDiaLow: number;
  bpSysCritical: number;
  bpDiaCritical: number;
  tempCritical: number;
  /** Во сколько стандартных отклонений от личной нормы считать резким изменением. */
  baselineSd: number;
  /** Сколько ночей подряд с отклонением - уже «обратитесь к врачу». */
  streakNights: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  hrMin: 50,
  hrMax: 100,
  hrSustainMin: 10,
  rrMin: 10,
  rrMax: 24,
  tempHigh: 37.5,
  tempLow: 35.5,
  bpSysHigh: 140,
  bpDiaHigh: 90,
  bpSysLow: 90,
  bpDiaLow: 60,
  bpSysCritical: 180,
  bpDiaCritical: 120,
  tempCritical: 40,
  baselineSd: 2,
  streakNights: 3,
};

export interface Profile {
  name: string;
  birthYear?: number;
  sex?: 'm' | 'f' | '';
  height?: number;
  weight?: number;
}
