import { useMemo, useState } from 'react';
import { useApp } from '../store/useApp';
import { nightMetrics, restlessLabel } from '../health/sleepMetrics';
import { Disclaimer, Empty, Est, PageHeader, ScoreRing, Seg } from '../components/ui';
import { Hypnogram, NightSeries, WeekBars } from '../components/charts';
import { fmt1, fmtDateTime, fmtDuration, fmtTime, fmtWeekday, nightLabel } from '../lib/format';
import { startRecording, stopRecording } from '../bed/recording';
import { IconPlay, IconStop } from '../components/Icons';
import { Link } from 'react-router-dom';

function RecordingCard() {
  const recording = useApp((s) => s.recording);
  const t = useApp((s) => s.telemetry);
  const fast = useApp((s) => s.fastTime);
  const showToast = useApp((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const onStop = async () => {
    setBusy(true);
    const msg = await stopRecording();
    showToast(msg, msg.startsWith('Ночь сохранена') ? 'ok' : 'info');
    setBusy(false);
  };
  return (
    <section className="card">
      <div className="row">
        <div className="grow">
          {recording ? (
            <div className="recording">
              <span className="rec-dot" aria-hidden="true" />
              <b>Идёт запись сна</b>
            </div>
          ) : (
            <b>Запись сна</b>
          )}
          <div className="xs muted">
            {recording
              ? `Пульс ${t?.hr_est ?? '-'}, дыхание ${t?.rr_est ?? '-'} (оценочно). ${fast ? 'Время ускорено.' : 'Для быстрой демонстрации включите «ускорить время».'}`
              : 'Кровать сама начинает запись, когда вы ложитесь. Здесь можно запустить вручную.'}
          </div>
        </div>
        {recording ? (
          <button className="btn sm" onClick={onStop} disabled={busy}>
            <IconStop size={18} /> Стоп
          </button>
        ) : (
          <button className="btn sm primary" onClick={startRecording}>
            <IconPlay size={18} /> Старт
          </button>
        )}
      </div>
    </section>
  );
}

const STAGE_LEGEND = [
  { k: 0 as const, name: 'Бодрствование', color: 'var(--stage-wake)' },
  { k: 3 as const, name: 'REM', color: 'var(--stage-rem)' },
  { k: 1 as const, name: 'Поверхностный', color: 'var(--stage-light)' },
  { k: 2 as const, name: 'Глубокий', color: 'var(--stage-deep)' },
];

function NightView() {
  const sessions = useApp((s) => s.sessions);
  const thr = useApp((s) => s.thresholds);
  const [selId, setSelId] = useState<string | null>(null);
  const sorted = useMemo(() => [...sessions].sort((a, b) => b.end - a.end), [sessions]);
  const s = sorted.find((x) => x.id === selId) ?? sorted[0];
  const m = useMemo(() => (s ? nightMetrics(s) : null), [s]);

  if (!s || !m) {
    return (
      <section className="card">
        <Empty
          title="Нет данных о сне"
          text="Ночи появятся после записи сна или генерации в демо-панели."
          action={
            <Link className="btn primary" to="/demo">
              Открыть демо-панель
            </Link>
          }
        />
      </section>
    );
  }

  const asleepAt = s.start + m.latencyMin * 60000;
  return (
    <>
      <label className="field">
        <span>Ночь</span>
        <select className="input" value={s.id} onChange={(e) => setSelId(e.target.value)}>
          {sorted.map((x) => (
            <option key={x.id} value={x.id}>
              {x.source === 'recorded' ? `Запись ${fmtDateTime(x.start)}` : `${nightLabel(x.end)} (${fmtWeekday(x.end)})`}
            </option>
          ))}
        </select>
      </label>

      <section className="card">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <ScoreRing value={m.score} size={92} />
          <div className="grid2 grow">
            <div className="metric">
              <span className="metric-label">Сон</span>
              <span className="metric-value sm num">{fmtDuration(m.sleepMin)}</span>
            </div>
            <div className="metric">
              <span className="metric-label">В кровати</span>
              <span className="metric-value sm num">{fmtDuration(m.inBedMin)}</span>
            </div>
            <div className="metric">
              <span className="metric-label">Заснул(а)</span>
              <span className="metric-value sm num">{fmtTime(asleepAt)}</span>
            </div>
            <div className="metric">
              <span className="metric-label">Подъём</span>
              <span className="metric-value sm num">{fmtTime(s.end)}</span>
            </div>
          </div>
        </div>
        <div className="grid3" style={{ marginTop: 12 }}>
          <div className="metric">
            <span className="metric-label">Засыпание</span>
            <span className="metric-value sm num">{m.latencyMin} мин</span>
          </div>
          <div className="metric">
            <span className="metric-label">Пробуждения</span>
            <span className="metric-value sm num">{m.awakenings}</span>
          </div>
          <div className="metric">
            <span className="metric-label">Беспокойство</span>
            <span className="metric-value sm">{restlessLabel(m.restlessness)}</span>
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">
          Фазы сна <span className="spacer" />
          <Est />
        </h2>
        <Hypnogram s={s} />
        <div className="legend" style={{ marginTop: 8 }}>
          {STAGE_LEGEND.map((l) => (
            <span key={l.k} className="num">
              <i style={{ background: l.color }} />
              {l.name} {fmtDuration(m.stageMin[l.k])}
            </span>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">
          Пульс за ночь <span className="spacer" />
          <Est />
        </h2>
        <NightSeries s={s} metric="hr" min={thr.hrMin} max={thr.hrMax} />
        <div className="xs muted num">
          Среднее {fmt1(m.hr.avg)}, мин {m.hr.min}, макс {m.hr.max} уд/мин. Зелёная зона - норма {thr.hrMin}-{thr.hrMax}. Оценка по
          датчикам кровати, не медицинское измерение.
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">
          Дыхание за ночь <span className="spacer" />
          <Est>оценочно</Est>
        </h2>
        <NightSeries s={s} metric="rr" min={thr.rrMin} max={thr.rrMax} />
        <div className="xs muted num">
          Среднее {fmt1(m.rr.avg)}, мин {fmt1(m.rr.min)}, макс {fmt1(m.rr.max)} в мин. Норма {thr.rrMin}-{thr.rrMax}.
        </div>
      </section>
    </>
  );
}

function WeekView() {
  const sessions = useApp((s) => s.sessions);
  const week = useMemo(() => {
    const last = [...sessions].sort((a, b) => a.end - b.end).slice(-7);
    return last.map((s) => {
      const m = nightMetrics(s);
      return { label: fmtWeekday(s.end), hours: Math.round((m.sleepMin / 60) * 10) / 10, score: m.score, m };
    });
  }, [sessions]);
  if (!week.length) {
    return (
      <section className="card">
        <Empty title="Нет данных за неделю" text="Сгенерируйте неделю в демо-панели." />
      </section>
    );
  }
  const avgH = week.reduce((a, b) => a + b.hours, 0) / week.length;
  const avgS = week.reduce((a, b) => a + b.score, 0) / week.length;
  const avgW = week.reduce((a, b) => a + b.m.awakenings, 0) / week.length;
  return (
    <>
      <section className="card">
        <div className="grid3">
          <div className="metric">
            <span className="metric-label">Сон в среднем</span>
            <span className="metric-value sm num">{fmt1(avgH)} ч</span>
          </div>
          <div className="metric">
            <span className="metric-label">Оценка</span>
            <span className="metric-value sm num">{Math.round(avgS)}</span>
          </div>
          <div className="metric">
            <span className="metric-label">Пробуждений</span>
            <span className="metric-value sm num">{fmt1(avgW)}</span>
          </div>
        </div>
        <div className="xs muted" style={{ marginTop: 6 }}>
          За {week.length} {week.length === 1 ? 'ночь' : week.length < 5 ? 'ночи' : 'ночей'}
        </div>
      </section>
      <section className="card">
        <h2 className="card-title">Длительность сна, часы</h2>
        <WeekBars data={week} metric="hours" />
      </section>
      <section className="card">
        <h2 className="card-title">Оценка сна, 0-100</h2>
        <WeekBars data={week} metric="score" />
      </section>
    </>
  );
}

export default function Sleep() {
  const [tab, setTab] = useState<'night' | 'week'>('night');
  return (
    <div className="page">
      <PageHeader title="Сон" />
      <RecordingCard />
      <Seg
        label="Период"
        value={tab}
        onChange={setTab}
        options={[
          { v: 'night', label: 'Ночь' },
          { v: 'week', label: 'Неделя' },
        ]}
      />
      {tab === 'night' ? <NightView /> : <WeekView />}
      <Disclaimer />
    </div>
  );
}
