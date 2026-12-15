import { useMemo, useState } from 'react';
import { useApp } from '../store/useApp';
import { useHealth } from '../lib/hooks';
import { nightMetrics } from '../health/sleepMetrics';
import { classifyBp, isBpCritical, LEVEL_TITLES } from '../health/rules';
import { Disclaimer, Empty, PageHeader, Seg } from '../components/ui';
import { BpChart, NightlyTrend } from '../components/charts';
import { fmt1, fmtDate, fmtDateLong, fmtDateTime, fmtDuration } from '../lib/format';
import { SYMPTOM_NAMES } from '../types';

const DAY = 24 * 3600 * 1000;

export default function Report() {
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const sessions = useApp((s) => s.sessions);
  const measurements = useApp((s) => s.measurements);
  const profile = useApp((s) => s.profile);
  const t = useApp((s) => s.thresholds);
  const health = useHealth();
  const now = Date.now();
  const from = now - days * DAY;

  const nights = useMemo(
    () =>
      sessions
        .filter((s) => s.end >= from)
        .sort((a, b) => a.end - b.end)
        .map((s) => ({ s, m: nightMetrics(s) })),
    [sessions, from],
  );
  const meas = useMemo(() => measurements.filter((m) => m.ts >= from).sort((a, b) => a.ts - b.ts), [measurements, from]);
  const bp = meas.filter((m) => m.sys !== undefined && m.dia !== undefined).map((m) => ({ t: m.ts, sys: m.sys!, dia: m.dia! }));

  const avg = (f: (x: (typeof nights)[number]) => number) => (nights.length ? nights.reduce((a, x) => a + f(x), 0) / nights.length : 0);
  const hrAll = nights.flatMap((x) => [x.m.hr.min, x.m.hr.max]);
  const rrAll = nights.flatMap((x) => [x.m.rr.min, x.m.rr.max]);

  const summary: string[] = [];
  if (nights.length) {
    summary.push(
      `За ${nights.length} ноч${nights.length === 1 ? 'ь' : nights.length < 5 ? 'и' : 'ей'} средняя длительность сна ${fmtDuration(avg((x) => x.m.sleepMin))}, средняя оценка сна ${Math.round(avg((x) => x.m.score))} из 100, в среднем ${fmt1(avg((x) => x.m.awakenings))} пробуждения за ночь.`,
    );
    summary.push(
      `Пульс во сне (оценочно): в среднем ${fmt1(avg((x) => x.m.hr.avg))} уд/мин, диапазон ${Math.min(...hrAll)}-${Math.max(...hrAll)}. Дыхание (оценочно): в среднем ${fmt1(avg((x) => x.m.rr.avg))} в мин, диапазон ${fmt1(Math.min(...rrAll))}-${fmt1(Math.max(...rrAll))}.`,
    );
  }
  if (bp.length) summary.push(`Ручных измерений давления: ${bp.length}, последнее ${bp[bp.length - 1].sys}/${bp[bp.length - 1].dia} мм рт. ст.`);
  if (health.level === 'ok') summary.push('Правила приложения не нашли отклонений по последним данным.');
  else summary.push(`Уровень: «${LEVEL_TITLES[health.level]}». Пользователю рекомендовано обратиться к врачу.`);

  return (
    <div className="page">
      <div className="no-print stack">
        <PageHeader title="Отчёт для врача" back />
        <Seg
          label="Период"
          value={days}
          onChange={setDays}
          options={[
            { v: 7, label: '7 дней' },
            { v: 14, label: '14 дней' },
            { v: 30, label: '30 дней' },
          ]}
        />
        <button className="btn primary block" onClick={() => window.print()}>
          Сохранить PDF
        </button>
        <p className="xs muted" style={{ margin: 0 }}>
          Откроется окно печати. На iPhone: «Параметры» → «Сохранить в Файлы» или жест увеличения превью → «Поделиться». На Android: принтер «Сохранить как PDF».
        </p>
      </div>

      <section className="card">
        <h1 style={{ fontSize: 20, margin: '0 0 4px' }}>Отчёт SleepHub</h1>
        <div className="small muted num">
          Сформирован {fmtDateTime(now)}. Период: {fmtDateLong(from)} - {fmtDateLong(now)}.
        </div>
        {(profile.name || profile.birthYear) && (
          <div className="small" style={{ marginTop: 6 }}>
            {profile.name && <>Пациент: {profile.name}. </>}
            {profile.birthYear && <>Год рождения: {profile.birthYear}. </>}
            {profile.sex && <>Пол: {profile.sex === 'm' ? 'мужской' : 'женский'}. </>}
            {profile.height && <>Рост: {profile.height} см. </>}
            {profile.weight && <>Вес: {fmt1(profile.weight)} кг.</>}
          </div>
        )}
        <p className="note" style={{ marginBottom: 0 }}>
          Сформировано приложением, не является диагнозом. Пульс, дыхание и фазы сна - оценочные значения датчиков кровати, не медицинское
          измерение. Давление, температура и самочувствие введены пользователем вручную.
        </p>
      </section>

      <section className="card">
        <h2 className="card-title">Сводка правил и помощника</h2>
        <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
          {summary.map((s) => (
            <li key={s} style={{ marginBottom: 4 }}>
              {s}
            </li>
          ))}
        </ul>
        {health.findings.length > 0 && (
          <div className="stack" style={{ marginTop: 12 }}>
            {health.findings.map((f) => (
              <div key={f.rule} className={`finding ${f.level}`}>
                <h4>{f.title}</h4>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Сон, пульс и дыхание по ночам</h2>
        {nights.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ночь</th>
                  <th className="r">Сон</th>
                  <th className="r">Оц.</th>
                  <th className="r">Пульс ср/мин/макс</th>
                  <th className="r">Дых. ср/мин/макс</th>
                </tr>
              </thead>
              <tbody>
                {nights.map(({ s, m }) => (
                  <tr key={s.id}>
                    <td>{fmtDate(s.end)}</td>
                    <td className="r num">{fmtDuration(m.sleepMin)}</td>
                    <td className="r num">{m.score}</td>
                    <td className={`r num ${m.hr.max > t.hrMax || m.hr.min < t.hrMin ? 'warn' : ''}`}>
                      {fmt1(m.hr.avg)} / {m.hr.min} / {m.hr.max}
                    </td>
                    <td className={`r num ${m.rr.max > t.rrMax || m.rr.min < t.rrMin ? 'warn' : ''}`}>
                      {fmt1(m.rr.avg)} / {fmt1(m.rr.min)} / {fmt1(m.rr.max)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Нет ночей за выбранный период" />
        )}
      </section>

      {nights.length > 1 && (
        <>
          <section className="card">
            <h2 className="card-title">Пульс во сне по ночам, уд/мин (оценочно)</h2>
            <NightlyTrend data={nights.map((x) => ({ t: x.s.end, ...x.m.hr }))} color="var(--chart-hr)" unit="уд/мин" refMin={t.hrMin} refMax={t.hrMax} />
            <div className="xs muted">Сплошная линия - среднее, пунктир - минимум и максимум. Зелёная зона - норма.</div>
          </section>
          <section className="card">
            <h2 className="card-title">Дыхание во сне по ночам, в мин (оценочно)</h2>
            <NightlyTrend data={nights.map((x) => ({ t: x.s.end, ...x.m.rr }))} color="var(--chart-rr)" unit="в мин" refMin={t.rrMin} refMax={t.rrMax} />
          </section>
        </>
      )}

      {bp.length > 1 && (
        <section className="card">
          <h2 className="card-title">Давление, мм рт. ст.</h2>
          <BpChart data={bp} />
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Ручные измерения</h2>
        {meas.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Дата</th>
                  <th className="r">Давление</th>
                  <th className="r">Пульс</th>
                  <th className="r">Темп.</th>
                  <th className="r">Вес</th>
                  <th>Самочувствие</th>
                </tr>
              </thead>
              <tbody>
                {meas.map((m) => {
                  const bpCls =
                    m.sys !== undefined && m.dia !== undefined
                      ? isBpCritical(m.sys, m.dia, t)
                        ? 'danger'
                        : classifyBp(m.sys, m.dia, t) !== 'normal'
                          ? 'warn'
                          : ''
                      : '';
                  const tCls = m.temp !== undefined && (m.temp >= t.tempHigh || m.temp <= t.tempLow) ? 'warn' : '';
                  return (
                    <tr key={m.id}>
                      <td>{fmtDateTime(m.ts)}</td>
                      <td className={`r num ${bpCls}`}>{m.sys !== undefined ? `${m.sys}/${m.dia}` : '-'}</td>
                      <td className="r num">{m.pulse ?? '-'}</td>
                      <td className={`r num ${tCls}`}>{m.temp !== undefined ? fmt1(m.temp) : '-'}</td>
                      <td className="r num">{m.weight !== undefined ? fmt1(m.weight) : '-'}</td>
                      <td style={{ whiteSpace: 'normal', minWidth: 140 }}>
                        {[...m.symptoms.map((s) => SYMPTOM_NAMES[s]), m.note].filter(Boolean).join('; ') || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Нет ручных измерений за выбранный период" />
        )}
      </section>

      <Disclaimer />
    </div>
  );
}
