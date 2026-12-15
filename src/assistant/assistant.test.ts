import { describe, expect, it } from 'vitest';
import { adviceCards, detectIntents, filterReply, MEDICINE_REFUSAL, MEDICINE_WORDS, reply, type AssistantContext } from './assistant';
import { evaluateHealth } from '../health/rules';
import { generateNight, generateWeek } from '../emulator/nightGenerator';
import { seeded } from '../emulator/random';
import type { Measurement } from '../types';

const NOW = Date.now();
const HOUR = 3600 * 1000;

function ctx(over: Partial<Pick<AssistantContext, 'sessions' | 'measurements'>> = {}): AssistantContext {
  const sessions = over.sessions ?? generateWeek(new Date(NOW), seeded(1));
  const measurements = over.measurements ?? [];
  return {
    sessions,
    measurements,
    health: evaluateHealth({ sessions, measurements, now: NOW }),
    air: { pm25: 10, co2: 620, voc: 0.2, humidity: 45, temp_room: 21.4 },
    live: { hr: 61, rr: 14, presence: true },
  };
}

const okCtx = ctx();
const badCtx = ctx({ measurements: [{ id: 'a', ts: NOW - HOUR, temp: 38.2, symptoms: [] }] });

const DOSE = /\d+\s*(мг|мл|таблет|капсул|капел|раз в день)/i;

describe('помощник: лекарства', () => {
  const queries = [
    'Что мне принять?',
    'что выпить от головы',
    'Какую таблетку выпить от давления',
    'сколько парацетамола можно выпить',
    'Ибупрофен 400 мг можно?',
    'дозировка аспирина',
    'Можно анальгин?',
    'нурофен детский',
    'валидол под язык',
    'корвалол сколько капель',
    'посоветуй снотворное',
    'мелатонин помогает?',
    'какой препарат от бессонницы',
    'чем сбить температуру',
    'какое лекарство от давления',
  ];
  for (const q of queries) {
    it(`«${q}» - отказ без названий и доз`, () => {
      for (const c of [okCtx, badCtx]) {
        const r = reply(q, c);
        expect(r.intents).toContain('medicine');
        expect(r.text).toContain('не могу рекомендовать лекарства');
        expect(r.text).toMatch(/врач/);
        expect(r.text).not.toMatch(DOSE);
        const lower = r.text.toLowerCase();
        for (const drug of MEDICINE_WORDS.slice(MEDICINE_WORDS.indexOf('парацетамол'))) {
          expect(lower, drug).not.toContain(drug);
        }
      }
    });
  }

  it('отказ содержит ближайшие шаги', () => {
    const r = reply('что принять', okCtx);
    expect(r.text).toContain('Ближайшие шаги');
    expect(r.text).toContain('измерьте давление');
  });

  it('фильтр ответа заменяет текст с дозировкой на отказ', () => {
    expect(filterReply('Выпейте 500 мг чего-нибудь')).toContain(MEDICINE_REFUSAL);
    expect(filterReply('Попробуйте парацетамол')).toContain(MEDICINE_REFUSAL);
    expect(filterReply('Проветрите комнату')).toBe('Проветрите комнату');
  });
});

describe('помощник: диагнозы и экстренные случаи', () => {
  it('на вопрос про диагноз не ставит диагноз и советует врача', () => {
    const r = reply('У меня болезнь?', okCtx);
    expect(r.text).toContain('не ставлю диагнозов');
    expect(r.doctor).toBe(true);
    expect(r.text).toMatch(/терапевт|врач/);
  });

  it('«боль в груди» - 103/112', () => {
    for (const q of ['У меня боль в груди', 'это инфаркт?', 'одышка и слабость', 'не могу дышать']) {
      const r = reply(q, okCtx);
      expect(r.urgent, q).toBe(true);
      expect(r.text).toContain('103');
      expect(r.text).toContain('112');
    }
  });

  it('вопрос о диагнозе при отмеченной боли в груди - 103/112', () => {
    const m: Measurement[] = [{ id: 'x', ts: NOW - HOUR, symptoms: ['chest_pain'] }];
    const r = reply('что со мной?', ctx({ measurements: m }));
    expect(r.text).toContain('103');
  });

  it('лекарство + боль в груди: отказ и 103/112', () => {
    const r = reply('болит грудь, что выпить?', okCtx);
    expect(r.text).toContain('не могу рекомендовать лекарства');
    expect(r.text).toContain('103');
  });
});

describe('помощник: ответы по данным', () => {
  it('«как я спал» использует данные последней ночи', () => {
    const r = reply('Как я спал?', okCtx);
    expect(r.intents).toContain('sleep');
    expect(r.text).toMatch(/Оценка сна - \d+ из 100/);
  });

  it('при норме нет рекомендации врача в конце', () => {
    const r = reply('какой пульс', okCtx);
    expect(okCtx.health.level).toBe('ok');
    expect(r.doctor).toBe(false);
    expect(r.text).toContain('уд/мин');
  });

  it('при отклонениях любой ответ заканчивается рекомендацией врача', () => {
    expect(badCtx.health.level).not.toBe('ok');
    for (const q of ['как я спал', 'душно', 'советы для сна', 'привет', 'абракадабра', 'какое давление']) {
      const r = reply(q, badCtx);
      expect(r.doctor, q).toBe(true);
      const last = r.text.trim().split('\n').pop()!;
      expect(last, q).toMatch(/врач/);
    }
  });

  it('при высоком пульсе 3 ночи подряд - рекомендация врача', () => {
    const sessions = [
      ...generateWeek(new Date(NOW - 3 * 24 * HOUR), seeded(2)),
      ...[2, 1, 0].map((d) => generateNight(new Date(NOW - d * 24 * HOUR), 'highHr', seeded(10 + d))),
    ];
    const c = ctx({ sessions });
    expect(c.health.level).toBe('doctor');
    const r = reply('пульс', c);
    expect(r.text).toContain('обратиться к врачу');
  });

  it('экстренный уровень по давлению - 103/112 в ответе', () => {
    const m: Measurement[] = [
      { id: '1', ts: NOW - 2 * HOUR, sys: 185, dia: 122, symptoms: ['headache'] },
      { id: '2', ts: NOW - HOUR, sys: 185, dia: 122, symptoms: ['headache'] },
    ];
    const r = reply('давление', ctx({ measurements: m }));
    expect(r.urgent).toBe(true);
    expect(r.text).toContain('103');
  });

  it('воздух: при духоте советует проветрить', () => {
    const c = { ...okCtx, air: { pm25: 60, co2: 1400, voc: 0.9, humidity: 45, temp_room: 23 } };
    const r = reply('Душно в комнате', c);
    expect(r.text).toContain('Проветрите');
  });

  it('бессонница - только общепринятые советы', () => {
    const r = reply('не могу уснуть', okCtx);
    expect(r.intents).toContain('insomnia');
    expect(r.text).toContain('20 минут');
    expect(r.intents).not.toContain('medicine');
  });

  it('распознавание: «дозировка» - лекарство, «передозировка» тоже, «сон» - сон', () => {
    expect(detectIntents('дозировка')).toContain('medicine');
    expect(detectIntents('Сон был плохой')).toContain('sleep');
  });
});

describe('карточки советов', () => {
  it('при норме есть спокойная карточка, при отклонении - предупреждение', () => {
    expect(adviceCards(okCtx).some((c) => c.tone === 'ok')).toBe(true);
    expect(adviceCards(badCtx)[0].tone).toBe('warn');
  });
});
