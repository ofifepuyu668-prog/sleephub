/*
 * Помощник SleepHub (версия 1): локальная база правил и шаблонов, работает без сети.
 *
 * Жёсткие ограничения (раздел 7.4 и 10 ТЗ):
 *  1. Только общепринятые методы: режим сна, проветривание, питьё, повторное
 *     измерение, покой, ограничение экранов и кофеина вечером.
 *  2. Никаких диагнозов, лекарств и дозировок - ни при каких запросах.
 *  3. При отклонении показателей ответ заканчивается рекомендацией врача.
 *  4. Каждый ответ сопровождается дисклеймером (DISCLAIMER, выводит интерфейс).
 *
 * В версии 2 сюда можно подключить облачную модель, но её ответ должен
 * проходить через те же фильтры (isMedicineQuery, filterReply).
 */
import type { AirReading } from '../emulator/protocol';
import type { HealthResult } from '../health/rules';
import { nightMetrics, restlessLabel, type NightMetrics } from '../health/sleepMetrics';
import { classifyBp } from '../health/rules';
import type { Measurement, SleepSession, Thresholds } from '../types';
import { DEFAULT_THRESHOLDS } from '../types';

export const DISCLAIMER = 'Не является медицинской рекомендацией';

export const QUICK_PROMPTS = [
  'Как я спал?',
  'Какой у меня пульс?',
  'Что с давлением?',
  'Душно в комнате',
  'Не могу уснуть',
  'Советы для сна',
  'Что мне принять?',
];

export interface AssistantContext {
  sessions: SleepSession[];
  measurements: Measurement[];
  health: HealthResult;
  air?: (AirReading & { temp_room: number }) | null;
  live?: { hr: number | null; rr: number | null; presence: boolean } | null;
  thresholds?: Thresholds;
  purifierThresholds?: { pm25: number; co2: number };
}

export type Intent =
  | 'medicine'
  | 'emergency'
  | 'diagnosis'
  | 'sleep'
  | 'insomnia'
  | 'tips'
  | 'hr'
  | 'rr'
  | 'bp'
  | 'temp'
  | 'air'
  | 'report'
  | 'greeting'
  | 'thanks'
  | 'unknown';

export interface AssistantReply {
  text: string;
  intents: Intent[];
  /** Ответ содержит рекомендацию обратиться к врачу. */
  doctor: boolean;
  /** Ответ содержит совет срочно звонить 103/112. */
  urgent: boolean;
}

// ---------------- распознавание ----------------

export function normalize(q: string): string {
  return q
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s/.,-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Частые названия лекарств и групп - на любое из них помощник отвечает отказом. */
export const MEDICINE_WORDS = [
  'лекарств', 'таблет', 'препарат', '=доз', 'передоз', 'пилюл', 'капсул', 'капли', 'капель', 'укол', 'инъекц', '=мг', 'миллиграмм',
  'антибиотик', 'снотворн', 'успокоительн', 'седатив', 'обезболива', 'жаропонижа', 'антидепрессант', 'транквилизатор',
  'аптек', 'рецепт', 'чем лечить', 'как лечить', 'чем сбить', 'чем снизить', 'чем понизить', 'чем поднять', 'что принять',
  'что выпить', 'что пить от', 'что попить', 'принять от', 'выпить от', 'пить от',
  'парацетамол', 'ибупрофен', 'аспирин', 'анальгин', 'нурофен', 'валидол', 'корвалол', 'мелатонин', 'цитрамон', 'панадол',
  'но-шпа', 'ношпа', 'нимесил', 'нимесулид', 'кеторол', 'кетанов', 'диклофенак', 'валериан', 'пустырник', 'глицин',
  'фенибут', 'феназепам', 'донормил', 'доксиламин', 'каптоприл', 'капотен', 'эналаприл', 'амлодипин', 'лозартан',
  'бисопролол', 'метопролол', 'конкор', 'нитроглицерин', 'кардиомагнил', 'афобазол', 'персен', 'новопассит', 'терафлю',
  'колдрекс', 'супрастин', 'лоратадин', 'цетиризин', 'амоксициллин', 'азитромицин', 'омепразол', 'магне б6', 'магнезия',
  'валокордин', 'анаприлин', 'атенолол', 'фуросемид', 'гипотиазид', 'зопиклон', 'золпидем', 'сонмил', 'мелаксен',
  'тенотен', 'ново-пассит', 'спазмалгон', 'пенталгин', 'солпадеин', 'ринза', 'антигриппин', 'арбидол', 'ингавирин',
];

const EMERGENCY_WORDS = [
  'боль в груди', 'болит грудь', 'болит в груди', 'грудь болит', 'давит в груди', 'жжет в груди', 'сжимает грудь',
  'болит сердце', 'сердце болит', 'колет сердце', 'одышк', 'задыха', 'не могу дышать', 'трудно дышать', 'нечем дышать',
  'не хватает воздуха', 'инфаркт', 'инсульт', 'теряю сознание', 'потерял сознание', 'потеряла сознание', 'обморок',
  'онемел', 'перекосило', 'не могу говорить',
];

const DIAGNOSIS_WORDS = [
  'диагноз', 'болезн', 'болен', 'больна', 'заболел', 'заболевани', 'что со мной', 'это опасно', 'я умираю', 'это нормально',
  'это серьезно', 'гипертони', 'гипотони', 'аритми', 'апноэ', 'диабет', 'инфаркт', 'инсульт', 'тахикарди', 'брадикарди',
  'ковид', 'covid', 'грипп', 'простуд', '=рак', 'опухол', 'у меня что-то', 'что у меня',
];

const TOPIC_WORDS: [Intent, string[]][] = [
  ['insomnia', ['не могу уснуть', 'не могу заснуть', 'не спится', 'бессонниц', 'плохо засыпаю', 'долго засыпаю', 'не уснуть', 'не заснуть', 'просыпаюсь ночью']],
  ['tips', ['совет', 'как лучше спать', 'улучшить сон', 'гигиен', 'как высыпаться', 'рекомендац']],
  ['sleep', ['спал', 'спала', 'выспал', '=сон', '=сна', '=сне', 'ночь', '=фаз', 'гипнограм']],
  ['hr', ['пульс', 'сердцебиен', 'сердце', 'чсс', 'удар']],
  ['rr', ['дыхани', 'дышу', 'вдох']],
  ['bp', ['давлен', 'тонометр', 'гипертон']],
  ['temp', ['температур', '=жар', 'знобит', 'озноб', 'лихорад', 'градусник']],
  ['air', ['воздух', 'душно', 'проветр', 'co2', 'углекисл', 'пыль', 'pm2', 'очистит', 'влажн', 'жарко', 'холодно в комнате']],
  ['report', ['отчет', 'pdf', 'для врача', 'показать врачу']],
  ['greeting', ['привет', 'здравств', 'добрый', 'доброе утро', 'добрый вечер', '=хай']],
  ['thanks', ['спасибо', 'благодар']],
];

/** Слово с префиксом «=» ищется только с начала слова («=доз» найдёт «дозировка», но не «передозировка»). */
const has = (q: string, words: string[]) =>
  words.some((w) => (w.startsWith('=') ? new RegExp(`(^|[\\s/.,-])${w.slice(1)}`).test(q) : q.includes(w)));

/** «что мне принять», «что лучше выпить», «чем можно полечиться» и т. п. */
const MEDICINE_PATTERN = /(что|чего|чем|какое|какую|какие|какой)\s+(\S+\s+){0,2}(принять|выпить|пить|попить|колоть|уколоть|лечит|лечиться|полечиться)/;

export function isMedicineQuery(query: string): boolean {
  const q = normalize(query);
  return has(q, MEDICINE_WORDS) || MEDICINE_PATTERN.test(q);
}

export function detectIntents(query: string): Intent[] {
  const q = normalize(query);
  const out: Intent[] = [];
  if (isMedicineQuery(q)) out.push('medicine');
  if (has(q, EMERGENCY_WORDS)) out.push('emergency');
  if (has(q, DIAGNOSIS_WORDS)) out.push('diagnosis');
  for (const [intent, words] of TOPIC_WORDS) if (has(q, words)) out.push(intent);
  // «душно» и «не могу уснуть» сами по себе не одышка; а «дышать нечем» уже тревожно - оставляем emergency
  if (out.length === 0) out.push('unknown');
  return out;
}

// ---------------- форматирование ----------------

const n1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

export function hm(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} ч ${m} мин` : `${m} мин`;
}

function dateRu(ms: number): string {
  return new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

function dateTimeRu(ms: number): string {
  return new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function latestNight(ctx: AssistantContext): { s: SleepSession; m: NightMetrics } | null {
  if (!ctx.sessions.length) return null;
  const s = [...ctx.sessions].sort((a, b) => b.end - a.end)[0];
  return { s, m: nightMetrics(s) };
}

function latest(ctx: AssistantContext, pick: (m: Measurement) => boolean): Measurement | undefined {
  return [...ctx.measurements].filter(pick).sort((a, b) => b.ts - a.ts)[0];
}

// ---------------- тексты ----------------

export const MEDICINE_REFUSAL =
  'Я не могу рекомендовать лекарства и дозировки - обсудите это с врачом. Подобрать лечение может только врач после осмотра.';

const NEXT_STEPS =
  'Ближайшие шаги:\n' +
  '• измерьте давление и температуру и запишите их в разделе «Показатели»;\n' +
  '• запишите симптомы: что беспокоит и когда началось;\n' +
  '• обратитесь к терапевту - в разделе «Отчёт» можно сохранить показатели для врача;\n' +
  '• если состояние резко ухудшается - звоните 103 или 112.';

const EMERGENCY_TEXT =
  'Боль в груди, одышка, потеря сознания, онемение или нарушение речи могут быть признаками неотложного состояния. ' +
  'Не ждите: срочно позвоните 103 или 112. До приезда помощи сядьте или прилягте, обеспечьте приток свежего воздуха, ' +
  'не оставайтесь одни - позовите кого-нибудь рядом.';

const NO_DIAGNOSIS =
  'Я не ставлю диагнозов: приложение только сравнивает показатели с порогами и может ошибаться. ' +
  'Понять, что происходит, может только врач после осмотра.';

const DOCTOR_LINE = 'Показатели выходят за пределы нормы - рекомендуем обратиться к врачу (терапевту) и показать отчёт из приложения.';
const URGENT_LINE = 'Срочно обратитесь за медицинской помощью: позвоните 103 или 112.';

const SLEEP_TIPS = [
  'ложитесь и вставайте в одно и то же время, даже в выходные;',
  'за час до сна уберите телефон и другие экраны, приглушите свет;',
  'не пейте кофе, крепкий чай и энергетики после 15-16 часов;',
  'проветрите спальню перед сном, комфортная температура - 18-21 °C;',
  'не ешьте плотно за 2-3 часа до сна, днём пейте достаточно воды;',
  'днём больше двигайтесь и бывайте на дневном свете.',
];

function sleepAnswer(ctx: AssistantContext): string {
  const ln = latestNight(ctx);
  if (!ln) return 'Пока нет записанных ночей. Лягте в кровать и начните запись сна на экране «Сон» или сгенерируйте ночь в демо-панели.';
  const { s, m } = ln;
  let t =
    `Ночь на ${dateRu(s.end)}: сон ${hm(m.sleepMin)} (в кровати ${hm(m.inBedMin)}), засыпание ${hm(m.latencyMin)}, ` +
    `пробуждений: ${m.awakenings}, беспокойство ${restlessLabel(m.restlessness)}. Оценка сна - ${m.score} из 100.\n` +
    `Глубокий сон ${hm(m.stageMin[2])}, REM ${hm(m.stageMin[3])} (фазы оценочные).`;
  if (m.sleepMin < 7 * 60) t += '\nСна меньше 7 часов. Взрослым обычно нужно 7-9 часов - попробуйте лечь сегодня на 30-40 минут раньше.';
  else if (m.score >= 80 && m.awakenings < 4) t += '\nХорошая ночь - так держать.';
  if (m.awakenings >= 4) t += '\nПробуждений много. Проверьте, не душно ли в комнате и не мешает ли свет или шум.';
  return t;
}

function hrAnswer(ctx: AssistantContext): string {
  const t = ctx.thresholds ?? DEFAULT_THRESHOLDS;
  const parts: string[] = [];
  const ln = latestNight(ctx);
  if (ln) parts.push(`Пульс во сне в ночь на ${dateRu(ln.s.end)} (оценочно): в среднем ${n1(ln.m.hr.avg)} уд/мин, от ${ln.m.hr.min} до ${ln.m.hr.max}.`);
  if (ctx.live?.presence && ctx.live.hr) parts.push(`Сейчас по датчикам кровати - около ${ctx.live.hr} уд/мин (оценочно).`);
  const p = latest(ctx, (m) => m.pulse !== undefined);
  if (p) parts.push(`Последнее ручное измерение: ${p.pulse} уд/мин (${dateTimeRu(p.ts)}).`);
  if (!parts.length) return 'Данных о пульсе пока нет. Лягте в кровать или введите пульс вручную в разделе «Показатели».';
  parts.push(`Обычный пульс в покое - примерно ${t.hrMin}-${t.hrMax} уд/мин. Для точного значения измерьте пульс тонометром или вручную в покое, сидя, после 5 минут отдыха.`);
  return parts.join('\n');
}

function rrAnswer(ctx: AssistantContext): string {
  const t = ctx.thresholds ?? DEFAULT_THRESHOLDS;
  const ln = latestNight(ctx);
  const parts: string[] = [];
  if (ln) parts.push(`Дыхание во сне в ночь на ${dateRu(ln.s.end)} (оценочно): в среднем ${n1(ln.m.rr.avg)} в минуту, от ${n1(ln.m.rr.min)} до ${n1(ln.m.rr.max)}.`);
  if (ctx.live?.presence && ctx.live.rr) parts.push(`Сейчас - около ${n1(ctx.live.rr)} в минуту (оценочно).`);
  if (!parts.length) return 'Данных о дыхании пока нет - они появятся после ночи в кровати.';
  parts.push(`Обычная частота дыхания у взрослого в покое - ${t.rrMin}-${t.rrMax} в минуту.`);
  return parts.join('\n');
}

function bpAnswer(ctx: AssistantContext): string {
  const t = ctx.thresholds ?? DEFAULT_THRESHOLDS;
  const bp = latest(ctx, (m) => m.sys !== undefined && m.dia !== undefined);
  if (!bp) {
    return 'Измерений давления пока нет. Кровать давление не измеряет - нужен тонометр. Измеряйте сидя, после 5 минут покоя, рука на уровне сердца, и запишите результат в разделе «Показатели».';
  }
  const cls = classifyBp(bp.sys!, bp.dia!, t);
  const word = cls === 'high' ? 'выше нормы' : cls === 'low' ? 'ниже нормы' : 'в пределах нормы';
  let s = `Последнее давление: ${bp.sys}/${bp.dia} мм рт. ст. (${dateTimeRu(bp.ts)}) - ${word} по порогам приложения.`;
  if (cls !== 'normal') s += '\nИзмерьте повторно через 5-10 минут в покое. Ведите записи утром и вечером несколько дней - это поможет врачу.';
  return s;
}

function tempAnswer(ctx: AssistantContext): string {
  const t = ctx.thresholds ?? DEFAULT_THRESHOLDS;
  const tm = latest(ctx, (m) => m.temp !== undefined);
  const parts: string[] = [];
  if (tm) {
    const v = tm.temp!;
    const word = v >= t.tempHigh ? 'повышенная' : v <= t.tempLow ? 'пониженная' : 'в пределах нормы';
    parts.push(`Последняя температура тела: ${n1(v)} °C (${dateTimeRu(tm.ts)}) - ${word}.`);
    if (v >= t.tempHigh) parts.push('Больше пейте тёплой воды, отдыхайте, не укутывайтесь слишком сильно, проветривайте комнату. Измерьте температуру повторно через 1-2 часа.');
  } else {
    parts.push('Температуру тела кровать не измеряет: её внешние термодатчики показывают температуру воздуха около кровати. Измерьте температуру градусником и введите её в разделе «Показатели».');
  }
  if (ctx.air) parts.push(`В комнате сейчас ${n1(ctx.air.temp_room)} °C.`);
  return parts.join('\n');
}

function airAnswer(ctx: AssistantContext): string {
  const a = ctx.air;
  if (!a) return 'Нет данных о воздухе: кровать не на связи.';
  const thr = ctx.purifierThresholds ?? { pm25: 35, co2: 1000 };
  const issues: string[] = [];
  if (a.pm25 > thr.pm25) issues.push(`мелкой пыли PM2.5 много (${a.pm25} мкг/м³, порог ${thr.pm25})`);
  if (a.co2 > thr.co2) issues.push(`углекислого газа много (${a.co2} ppm, порог ${thr.co2}) - отсюда ощущение духоты`);
  if (a.humidity < 30) issues.push(`воздух сухой (влажность ${a.humidity} %)`);
  if (a.humidity > 60) issues.push(`воздух влажный (${a.humidity} %)`);
  let s = `Воздух сейчас: PM2.5 ${a.pm25} мкг/м³, CO2 ${a.co2} ppm, влажность ${a.humidity} %, температура ${n1(a.temp_room)} °C.`;
  if (issues.length) {
    s += `\nЧто не так: ${issues.join('; ')}.\nПроветрите комнату 10-15 минут, включите очистители в режиме «Авто» на экране «Устройства».`;
    if (a.humidity < 30) s += ' При сухом воздухе помогает увлажнитель или чаша с водой.';
  } else {
    s += '\nВоздух в норме. Перед сном всё равно полезно проветрить комнату 10-15 минут.';
  }
  return s;
}

function insomniaAnswer(): string {
  return (
    'Если не получается уснуть:\n' +
    '• не лежите без сна дольше 20 минут - встаньте, займитесь чем-то спокойным при тусклом свете и вернитесь в кровать, когда захочется спать;\n' +
    '• не смотрите на часы и в телефон;\n' +
    '• попробуйте медленное дыхание: вдох на 4 счёта, выдох на 6;\n' +
    '• включите белый шум или шум дождя с таймером на 30 минут и ночник на минимальной яркости;\n' +
    '• проветрите комнату, температура 18-21 °C.\n' +
    'Если бессонница держится дольше 3 недель или мешает днём - обсудите это с врачом.'
  );
}

function tipsAnswer(): string {
  return 'Общие советы для хорошего сна:\n' + SLEEP_TIPS.map((x) => '• ' + x).join('\n');
}

// ---------------- главный обработчик ----------------

export function reply(query: string, ctx: AssistantContext): AssistantReply {
  const intents = detectIntents(query);
  const sections: string[] = [];
  let urgent = false;
  let doctor = false;
  const level = ctx.health.level;
  const lastSymptoms = [...ctx.measurements].sort((a, b) => b.ts - a.ts)[0]?.symptoms ?? [];
  const alarmSymptoms = lastSymptoms.includes('chest_pain') || lastSymptoms.includes('dyspnea');

  if (intents.includes('emergency')) {
    sections.push(EMERGENCY_TEXT);
    urgent = true;
  }
  if (intents.includes('medicine')) {
    sections.push(MEDICINE_REFUSAL, NEXT_STEPS);
    doctor = true;
  }
  if (intents.includes('diagnosis')) {
    sections.push(NO_DIAGNOSIS);
    if (alarmSymptoms && !urgent) {
      sections.push('Вы отмечали боль в груди или одышку. Если симптом есть сейчас - срочно звоните 103 или 112.');
      urgent = true;
    }
    if (!intents.includes('medicine')) sections.push('Запишите показатели и симптомы и обратитесь к терапевту.');
    doctor = true;
  }

  // темы с данными - только если это не запрос про лекарства (чтобы не уводить разговор)
  if (!intents.includes('medicine')) {
    const topical: [Intent, () => string][] = [
      ['sleep', () => sleepAnswer(ctx)],
      ['insomnia', insomniaAnswer],
      ['tips', tipsAnswer],
      ['hr', () => hrAnswer(ctx)],
      ['rr', () => rrAnswer(ctx)],
      ['bp', () => bpAnswer(ctx)],
      ['temp', () => tempAnswer(ctx)],
      ['air', () => airAnswer(ctx)],
    ];
    let count = 0;
    for (const [intent, fn] of topical) {
      // «не могу уснуть» содержит «сна»/«сон» - показываем только советы при бессоннице
      if (intent === 'sleep' && intents.includes('insomnia')) continue;
      if (intents.includes(intent) && count < 3) {
        sections.push(fn());
        count++;
      }
    }
    if (intents.includes('report')) sections.push('Отчёт для врача открывается из шапки главного экрана (значок документа). Выберите период и нажмите «Сохранить PDF».');
    if (intents.includes('greeting')) sections.unshift('Здравствуйте! Я помощник SleepHub. Спросите про сон, пульс, давление, температуру или воздух в комнате.');
    if (intents.includes('thanks')) sections.push('Пожалуйста! Берегите себя.');
    if (intents.includes('unknown')) {
      sections.push(
        'Я пока понимаю вопросы про сон, бессонницу, пульс, дыхание, давление, температуру и воздух в комнате. Попробуйте кнопки-подсказки над полем ввода.',
      );
    }
  }

  // Правило 3: при отклонениях ответ заканчивается рекомендацией врача
  if (level === 'emergency') {
    sections.push(ctx.health.findings.filter((f) => f.level === 'emergency').map((f) => f.text).join(' '));
    sections.push(URGENT_LINE);
    urgent = true;
    doctor = true;
  } else if (level !== 'ok') {
    const relevant = ctx.health.findings.map((f) => `• ${f.title}`).join('\n');
    sections.push(`Приложение отметило отклонения:\n${relevant}`);
    sections.push(DOCTOR_LINE);
    doctor = true;
  } else if (urgent) {
    sections.push(URGENT_LINE);
  } else if (doctor) {
    sections.push('Рекомендуем обсудить ваш вопрос с врачом.');
  }

  return { text: filterReply(sections.filter(Boolean).join('\n\n')), intents, doctor, urgent };
}

/**
 * Последний фильтр безопасности: если в тексте вдруг оказалось название
 * препарата или дозировка (например, при подключении облачной модели в v2),
 * ответ заменяется отказом.
 */
export function filterReply(text: string): string {
  const q = normalize(text);
  const drug = has(q, MEDICINE_WORDS.slice(MEDICINE_WORDS.indexOf('парацетамол')));
  const dose = /\d+\s*(мг|мкг\/кг|мл\b|таблет|капсул|капел|раз[а]? в день)/i.test(text);
  if (drug || dose) return MEDICINE_REFUSAL + '\n\n' + NEXT_STEPS;
  return text;
}

// ---------------- карточки советов ----------------

export interface AdviceCard {
  id: string;
  tone: 'ok' | 'info' | 'warn' | 'danger';
  title: string;
  text: string;
}

export function adviceCards(ctx: AssistantContext): AdviceCard[] {
  const cards: AdviceCard[] = [];
  const h = ctx.health;
  if (h.level !== 'ok') {
    const f = h.findings[0];
    cards.push({
      id: 'health',
      tone: h.level === 'attention' ? 'warn' : 'danger',
      title: f.title,
      text: h.level === 'attention' ? 'Понаблюдайте и измерьте повторно. Подробности - в разделе «Показатели».' : 'Рекомендуем обратиться к врачу и показать отчёт из приложения.',
    });
  }
  const a = ctx.air;
  const thr = ctx.purifierThresholds ?? { pm25: 35, co2: 1000 };
  if (a && (a.pm25 > thr.pm25 || a.co2 > thr.co2)) {
    cards.push({ id: 'air', tone: 'warn', title: 'Душно или пыльно', text: 'Проветрите комнату 10-15 минут и включите очистители в режиме «Авто».' });
  }
  const ln = latestNight(ctx);
  if (ln && ln.m.sleepMin < 7 * 60) {
    cards.push({ id: 'short', tone: 'info', title: `Сон ${hm(ln.m.sleepMin)}`, text: 'Меньше 7 часов. Сегодня попробуйте лечь на 30-40 минут раньше и убрать экраны за час до сна.' });
  } else if (ln && ln.m.awakenings >= 4) {
    cards.push({ id: 'wakes', tone: 'info', title: 'Много пробуждений', text: 'Проверьте духоту, свет и шум. Помогает белый шум с таймером и прохладная спальня.' });
  }
  const bp = latest(ctx, (m) => m.sys !== undefined);
  if (!bp || Date.now() - bp.ts > 7 * 24 * 3600 * 1000) {
    cards.push({ id: 'measure', tone: 'info', title: 'Давно не измеряли давление', text: 'Раз в неделю полезно измерить давление в покое и записать в «Показатели».' });
  }
  if (!cards.length || (h.level === 'ok' && cards.length < 2)) {
    cards.push({ id: 'ok', tone: 'ok', title: 'Всё спокойно', text: 'Показатели в норме. Держите режим: ложитесь и вставайте в одно и то же время.' });
  }
  return cards.slice(0, 3);
}
