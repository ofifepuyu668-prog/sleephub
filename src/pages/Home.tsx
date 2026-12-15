import { Link } from 'react-router-dom';
import { useApp } from '../store/useApp';
import { useHealth, useLatestNight } from '../lib/hooks';
import { Disclaimer, Est, HealthStatus, PageHeader, ScoreRing } from '../components/ui';
import { IconBulb, IconDoc, IconFan, IconFlask, IconGear, IconSpeaker } from '../components/Icons';
import { fmt1, fmtDuration, fmtInt, nightLabel } from '../lib/format';
import { pushLight, pushPurifier, pushSpeaker } from '../bed';
import { restlessLabel } from '../health/sleepMetrics';

function Greeting() {
  const name = useApp((s) => s.profile.name);
  const h = new Date().getHours();
  const part = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : h < 23 ? 'Добрый вечер' : 'Доброй ночи';
  return <>{name ? `${part}, ${name}` : part}</>;
}

export default function Home() {
  const connected = useApp((s) => s.connected);
  const t = useApp((s) => s.telemetry);
  const devices = useApp((s) => s.devices);
  const setDevices = useApp((s) => s.setDevices);
  const thr = useApp((s) => s.thresholds);
  const health = useHealth();
  const last = useLatestNight();

  const lightOn = devices.light.on;
  const speakerOn = devices.speaker.on;
  const purOn = devices.purifiers.left.mode !== 'manual' || devices.purifiers.left.speed > 0 || devices.purifiers.right.mode !== 'manual' || devices.purifiers.right.speed > 0;
  const purActual = t ? t.devices.purifiers.left.actual_speed + t.devices.purifiers.right.actual_speed : 0;

  const toggleLight = () => {
    const light = { ...devices.light, on: !lightOn, preset: null };
    setDevices({ light });
    pushLight(light);
  };
  const toggleSpeaker = () => {
    const speaker = { ...devices.speaker, on: !speakerOn };
    setDevices({ speaker });
    pushSpeaker({ speaker, alarm: devices.alarm });
  };
  const togglePurifiers = () => {
    const mode = purOn ? ('manual' as const) : ('auto' as const);
    const purifiers = {
      left: { speed: purOn ? 0 : devices.purifiers.left.speed || 1, mode },
      right: { speed: purOn ? 0 : devices.purifiers.right.speed || 1, mode },
    };
    setDevices({ purifiers });
    pushPurifier('left', purifiers.left, true);
    pushPurifier('right', purifiers.right);
  };

  const air = t?.air;
  const airBad = air && (air.pm25 > devices.purifierThresholds.pm25 || air.co2 > devices.purifierThresholds.co2);
  const hrLive = t?.presence ? t.hr_est : null;
  const rrLive = t?.presence ? t.rr_est : null;
  const hrShown = hrLive ?? last?.metrics.hr.avg ?? null;
  const rrShown = rrLive ?? last?.metrics.rr.avg ?? null;
  const hrOut = hrShown !== null && (hrShown > thr.hrMax || hrShown < thr.hrMin);
  const rrOut = rrShown !== null && (rrShown > thr.rrMax || rrShown < thr.rrMin);

  return (
    <div className="page">
      <PageHeader
        title="SleepHub"
        sub={
          <span className="row" style={{ gap: 6 }}>
            <span className="dot" style={{ background: connected ? 'var(--status-ok)' : 'var(--status-danger)' }} />
            {connected ? 'Кровать подключена (эмулятор)' : 'Нет связи с кроватью'}
          </span>
        }
        actions={
          <>
            <Link className="icon-btn" to="/report" aria-label="Отчёт для врача">
              <IconDoc />
            </Link>
            <Link className="icon-btn" to="/demo" aria-label="Демо-панель">
              <IconFlask />
            </Link>
            <Link className="icon-btn" to="/settings" aria-label="Профиль и настройки">
              <IconGear />
            </Link>
          </>
        }
      />
      <div className="muted small">
        <Greeting />
      </div>

      <section className={`card lvl-${health.level}`} aria-label="Состояние здоровья">
        <HealthStatus health={health} compact />
        {health.level !== 'ok' && (
          <Link to="/vitals" className="small" style={{ color: 'var(--accent)', display: 'inline-block', marginTop: 8 }}>
            Подробнее в «Показателях»
          </Link>
        )}
      </section>

      <Link to="/sleep" className="card" aria-label="Сон за последнюю ночь">
        <h2 className="card-title">
          Сон <span className="spacer" />
          {last && <span className="hint">ночь {nightLabel(last.session.end)}</span>}
        </h2>
        {last ? (
          <div className="row">
            <ScoreRing value={last.metrics.score} />
            <div className="grid2 grow">
              <div className="metric">
                <span className="metric-label">Длительность</span>
                <span className="metric-value sm num">{fmtDuration(last.metrics.sleepMin)}</span>
              </div>
              <div className="metric">
                <span className="metric-label">Пробуждения</span>
                <span className="metric-value sm num">{last.metrics.awakenings}</span>
              </div>
              <div className="metric">
                <span className="metric-label">Беспокойство</span>
                <span className="metric-value sm">{restlessLabel(last.metrics.restlessness)}</span>
              </div>
              <div className="metric">
                <span className="metric-label">Глубокий сон</span>
                <span className="metric-value sm num">{fmtDuration(last.metrics.stageMin[2])}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="muted small">Пока нет записанных ночей. Откройте демо-панель и сгенерируйте ночь.</div>
        )}
      </Link>

      <Link to="/vitals" className="card" aria-label="Показатели">
        <h2 className="card-title">
          Показатели <span className="spacer" />
          <span className="hint">{hrLive !== null ? 'сейчас, в кровати' : 'средние за ночь'}</span>
        </h2>
        <div className="grid2">
          <div className={`metric ${hrOut ? 'warn' : ''}`}>
            <span className="metric-label">Пульс</span>
            <span className="metric-value num">
              {fmtInt(hrShown)}
              <span className="metric-unit">уд/мин</span>
            </span>
            <Est />
          </div>
          <div className={`metric ${rrOut ? 'warn' : ''}`}>
            <span className="metric-label">Дыхание</span>
            <span className="metric-value num">
              {fmt1(rrShown)}
              <span className="metric-unit">в мин</span>
            </span>
            <Est />
          </div>
        </div>
      </Link>

      <Link to="/devices" className="card" aria-label="Воздух в комнате">
        <h2 className="card-title">
          Воздух <span className="spacer" />
          {air && <span className={`tag ${airBad ? 'warn' : 'ok'}`}>{airBad ? 'стоит проветрить' : 'норма'}</span>}
        </h2>
        {air ? (
          <div className="grid4">
            <div className={`metric ${air.pm25 > devices.purifierThresholds.pm25 ? 'warn' : ''}`}>
              <span className="metric-label">PM2.5</span>
              <span className="metric-value sm num">{fmtInt(air.pm25)}</span>
              <span className="xs muted">мкг/м³</span>
            </div>
            <div className={`metric ${air.co2 > devices.purifierThresholds.co2 ? 'warn' : ''}`}>
              <span className="metric-label">CO2</span>
              <span className="metric-value sm num">{fmtInt(air.co2)}</span>
              <span className="xs muted">ppm</span>
            </div>
            <div className="metric">
              <span className="metric-label">Темп.</span>
              <span className="metric-value sm num">{fmt1(t!.temp_room)}</span>
              <span className="xs muted">°C</span>
            </div>
            <div className="metric">
              <span className="metric-label">Влажн.</span>
              <span className="metric-value sm num">{fmtInt(air.humidity)}</span>
              <span className="xs muted">%</span>
            </div>
          </div>
        ) : (
          <div className="muted small">Ждём данные от кровати…</div>
        )}
      </Link>

      <div className="grid3" role="group" aria-label="Быстрые переключатели">
        <button className={`quick ${lightOn ? 'on' : ''}`} aria-pressed={lightOn} onClick={toggleLight}>
          <IconBulb />
          <span className="quick-name">Подсветка</span>
          <span className="quick-state">{lightOn ? `вкл, ${t?.devices.light.brightness ?? devices.light.brightness}%` : 'выкл'}</span>
        </button>
        <button className={`quick ${speakerOn ? 'on' : ''}`} aria-pressed={speakerOn} onClick={toggleSpeaker}>
          <IconSpeaker />
          <span className="quick-name">Звук</span>
          <span className="quick-state">{speakerOn ? 'вкл' : 'выкл'}</span>
        </button>
        <button className={`quick ${purOn ? 'on' : ''}`} aria-pressed={purOn} onClick={togglePurifiers}>
          <IconFan />
          <span className="quick-name">Очистители</span>
          <span className="quick-state">{purOn ? `${devices.purifiers.left.mode === 'auto' ? 'авто' : 'вкл'}, скорость ${purActual}` : 'выкл'}</span>
        </button>
      </div>

      <Disclaimer />
    </div>
  );
}
