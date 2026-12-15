import { useEffect, useState } from 'react';
import { useApp, type DeviceSettings } from '../store/useApp';
import { PageHeader, Seg, Slider, Toggle } from '../components/ui';
import {
  isNightNow,
  NIGHT_MAX_BRIGHTNESS,
  NIGHT_MAX_VOLUME,
  pushLight,
  pushPurifier,
  pushPurifierThresholds,
  pushScene,
  pushSpeaker,
} from '../bed';
import type { PurifierMode, Side, Track } from '../emulator/protocol';
import { IconBulb, IconFan, IconMoon, IconSpeaker } from '../components/Icons';
import { fmtInt } from '../lib/format';
import { playNoise, stopNoise } from '../lib/noise';

const PALETTE = ['FFB46B', 'FFD98A', 'FFF1D6', 'A99CFF', '6FA8FF', '6FE0C8', 'FF8FB1', 'FF6B6B'];
const PALETTE_NAMES: Record<string, string> = {
  FFB46B: 'Тёплый',
  FFD98A: 'Лунный',
  FFF1D6: 'Белый',
  A99CFF: 'Лаванда',
  '6FA8FF': 'Голубой',
  '6FE0C8': 'Бирюзовый',
  FF8FB1: 'Розовый',
  FF6B6B: 'Красный',
};

const TRACKS: { v: Track; label: string }[] = [
  { v: 'white', label: 'Белый шум' },
  { v: 'pink', label: 'Розовый шум' },
  { v: 'rain', label: 'Дождь' },
  { v: 'ocean', label: 'Океан' },
  { v: 'music', label: 'Спокойная музыка' },
];

const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function useNight() {
  const force = useApp((s) => s.forceNight);
  const enabled = useApp((s) => s.devices.nightLimits);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  const night = isNightNow(force, now);
  return { night, active: night && enabled };
}

function LightCard({ limited }: { limited: boolean }) {
  const light = useApp((s) => s.devices.light);
  const actual = useApp((s) => s.telemetry?.devices.light);
  const setDevices = useApp((s) => s.setDevices);
  const update = (patch: Partial<DeviceSettings['light']>, send = true) => {
    const next = { ...light, ...patch };
    setDevices({ light: next });
    if (send) pushLight(next);
  };
  const scene = actual?.scene;
  const shownHex = scene === 'wake' || scene === 'sleep' ? actual!.hex : light.hex;
  const shownOn = scene === 'wake' || scene === 'sleep' ? actual!.on : light.on;
  const shownB = scene === 'wake' || scene === 'sleep' ? actual!.brightness : Math.min(light.brightness, limited ? NIGHT_MAX_BRIGHTNESS : 100);
  const glow = `#${shownHex}`;

  const preset = (p: 'nightlight' | 'reading' | 'wake' | 'sleep') => {
    if (p === 'nightlight') update({ on: true, hex: 'FF9E57', brightness: 15, preset: p });
    else if (p === 'reading') update({ on: true, hex: 'FFF1D6', brightness: 75, preset: p });
    else {
      setDevices({ light: { ...light, on: true, preset: p, ...(p === 'wake' ? { hex: 'FFD98A' } : {}) } });
      pushScene(p, 15);
    }
  };

  return (
    <section className="card stack">
      <h2 className="card-title" style={{ margin: 0 }}>
        <IconBulb size={20} /> Подсветка
      </h2>
      <div className="bed-preview" aria-label={`Превью: подсветка ${shownOn ? `включена, яркость ${shownB}%` : 'выключена'}`} role="img">
        <div
          className="bed-glow"
          style={{
            background: glow,
            opacity: shownOn ? 0.25 + (shownB / 100) * 0.75 : 0.05,
            boxShadow: shownOn ? `0 0 ${12 + shownB * 0.5}px ${4 + shownB * 0.25}px ${glow}` : 'none',
          }}
        />
        <div className="bed-frame" />
      </div>
      {scene && (scene === 'wake' || scene === 'sleep') && (
        <div className="note">
          {scene === 'wake' ? 'Плавное пробуждение' : 'Отключение ко сну'}: яркость сейчас {actual!.brightness}%
        </div>
      )}
      <Toggle label="Включена" checked={light.on} onChange={(on) => update({ on, preset: null })} />
      <div className="swatches" role="group" aria-label="Цвет">
        {PALETTE.map((c) => (
          <button
            key={c}
            className="swatch"
            style={{ background: `#${c}` }}
            aria-label={PALETTE_NAMES[c]}
            aria-pressed={light.hex.toUpperCase() === c}
            onClick={() => update({ hex: c, on: true, preset: null })}
          />
        ))}
      </div>
      <label className="row">
        <span className="grow small muted">Свой цвет (HEX #{light.hex.toUpperCase()})</span>
        <input
          type="color"
          className="color-input"
          value={`#${light.hex}`}
          onChange={(e) => update({ hex: e.target.value.slice(1).toUpperCase(), on: true, preset: null }, false)}
          onBlur={() => pushLight({ ...light, on: true })}
        />
      </label>
      <Slider
        label="Яркость"
        value={light.brightness}
        limit={limited ? NIGHT_MAX_BRIGHTNESS : undefined}
        onChange={(brightness) => update({ brightness, preset: null }, false)}
        onCommit={(brightness) => pushLight({ ...light, brightness, on: true })}
      />
      <div>
        <div className="small muted" style={{ marginBottom: 6 }}>
          Пресеты
        </div>
        <div className="grid2">
          <button className="chip" aria-pressed={light.preset === 'nightlight'} onClick={() => preset('nightlight')}>
            Ночник
          </button>
          <button className="chip" aria-pressed={light.preset === 'reading'} onClick={() => preset('reading')}>
            Чтение
          </button>
          <button className="chip" aria-pressed={light.preset === 'wake'} onClick={() => preset('wake')}>
            Плавное пробуждение
          </button>
          <button className="chip" aria-pressed={light.preset === 'sleep'} onClick={() => preset('sleep')}>
            Отключение ко сну
          </button>
        </div>
        <div className="xs muted" style={{ marginTop: 6 }}>
          Пробуждение - яркость растёт 15 минут, отключение ко сну - затухает 15 минут.
        </div>
      </div>
    </section>
  );
}

function SpeakerCard({ limited }: { limited: boolean }) {
  const speaker = useApp((s) => s.devices.speaker);
  const alarm = useApp((s) => s.devices.alarm);
  const actual = useApp((s) => s.telemetry?.devices.speaker);
  const setDevices = useApp((s) => s.setDevices);
  const [playLocal, setPlayLocal] = useState(false);

  const update = (patch: Partial<DeviceSettings['speaker']>, send = true) => {
    const next = { ...speaker, ...patch };
    setDevices({ speaker: next });
    if (send) pushSpeaker({ speaker: next, alarm });
  };
  const updateAlarm = (patch: Partial<DeviceSettings['alarm']>) => {
    const next = { ...alarm, ...patch };
    setDevices({ alarm: next });
    pushSpeaker({ speaker, alarm: next });
  };

  const vol = Math.min(speaker.volume, limited ? NIGHT_MAX_VOLUME : 100);
  useEffect(() => {
    if (playLocal && speaker.on && speaker.track !== 'music') playNoise(speaker.track, vol);
    else stopNoise();
  }, [playLocal, speaker.on, speaker.track, vol]);
  useEffect(() => () => stopNoise(), []);

  const left = actual?.on && actual.timer_left_s > 0 ? Math.ceil(actual.timer_left_s / 60) : null;

  return (
    <section className="card stack">
      <h2 className="card-title" style={{ margin: 0 }}>
        <IconSpeaker size={20} /> Звук
      </h2>
      <Toggle label="Включён" hint={left ? `Выключится через ${left} мин` : undefined} checked={speaker.on} onChange={(on) => update({ on })} />
      <Slider
        label="Громкость"
        value={speaker.volume}
        limit={limited ? NIGHT_MAX_VOLUME : undefined}
        onChange={(volume) => update({ volume }, false)}
        onCommit={(volume) => pushSpeaker({ speaker: { ...speaker, volume }, alarm })}
      />
      <div className="chips" role="group" aria-label="Трек">
        {TRACKS.map((t) => (
          <button key={t.v} className="chip" aria-pressed={speaker.track === t.v} onClick={() => update({ track: t.v })}>
            {t.label}
          </button>
        ))}
      </div>
      <div>
        <div className="small muted" style={{ marginBottom: 6 }}>
          Таймер сна
        </div>
        <Seg
          label="Таймер сна"
          value={speaker.sleepTimerMin}
          onChange={(sleepTimerMin) => update({ sleepTimerMin })}
          options={[
            { v: 0, label: 'Нет' },
            { v: 15, label: '15 мин' },
            { v: 30, label: '30 мин' },
            { v: 60, label: '60 мин' },
          ]}
        />
      </div>
      <Toggle
        label="Слушать на этом телефоне"
        hint="Шум через динамик телефона, для демонстрации. Музыка не воспроизводится."
        checked={playLocal}
        onChange={setPlayLocal}
      />

      <hr style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: 0 }} />
      <h3 className="card-title" style={{ margin: 0 }}>
        Будильник
      </h3>
      <Toggle label="Будильник включён" checked={alarm.enabled} onChange={(enabled) => updateAlarm({ enabled })} />
      <label className="field">
        <span>Время</span>
        <input className="input num" type="time" value={alarm.time} onChange={(e) => setDevices({ alarm: { ...alarm, time: e.target.value } })} onBlur={() => updateAlarm({})} />
      </label>
      <div className="chips" role="group" aria-label="Дни недели">
        {DAYS.map((d, i) => (
          <button
            key={d}
            className="chip"
            style={{ minWidth: 44, justifyContent: 'center' }}
            aria-pressed={alarm.days.includes(i)}
            onClick={() => updateAlarm({ days: alarm.days.includes(i) ? alarm.days.filter((x) => x !== i) : [...alarm.days, i].sort() })}
          >
            {d}
          </button>
        ))}
      </div>
      <Seg
        label="Тип будильника"
        value={alarm.kind}
        onChange={(kind) => updateAlarm({ kind })}
        options={[
          { v: 'sound', label: 'Звук' },
          { v: 'light', label: 'Свет' },
          { v: 'both', label: 'Звук + свет' },
        ]}
      />
      <Toggle
        label="Умное пробуждение ±15 мин"
        hint="Кровать разбудит в фазе поверхностного сна в окне 15 минут до и после времени будильника."
        checked={alarm.smart}
        onChange={(smart) => updateAlarm({ smart })}
      />
    </section>
  );
}

const MODES: { v: PurifierMode; label: string }[] = [
  { v: 'manual', label: 'Ручной' },
  { v: 'auto', label: 'Авто' },
  { v: 'night', label: 'Ночной' },
];

function PurifierRow({ side }: { side: Side }) {
  const p = useApp((s) => s.devices.purifiers[side]);
  const all = useApp((s) => s.devices.purifiers);
  const actual = useApp((s) => s.telemetry?.devices.purifiers[side]);
  const setDevices = useApp((s) => s.setDevices);
  const update = (patch: Partial<DeviceSettings['purifiers'][Side]>) => {
    const next = { ...p, ...patch };
    if (next.mode === 'night') next.speed = Math.min(next.speed, 1);
    setDevices({ purifiers: { ...all, [side]: next } });
    pushPurifier(side, next);
  };
  return (
    <div className="stack-sm">
      <div className="row between">
        <b>{side === 'left' ? 'Левый' : 'Правый'}</b>
        <span className="small muted num">
          работает на скорости {actual?.actual_speed ?? '-'}
        </span>
      </div>
      <Seg label={`Режим, ${side === 'left' ? 'левый' : 'правый'}`} value={p.mode} onChange={(mode) => update({ mode })} options={MODES} />
      {p.mode === 'auto' ? (
        <div className="xs muted">Скорость выбирается сама по порогам PM2.5 и CO2.</div>
      ) : (
        <div className="seg" role="group" aria-label="Скорость">
          {[0, 1, 2, 3].map((v) => (
            <button key={v} type="button" aria-pressed={p.speed === v} disabled={p.mode === 'night' && v > 1} onClick={() => update({ speed: v })}>
              {v === 0 ? 'Выкл' : v}
            </button>
          ))}
        </div>
      )}
      {p.mode === 'night' && <div className="xs muted">Ночной режим - тихо, скорость не выше 1.</div>}
    </div>
  );
}

function PurifierCard() {
  const thr = useApp((s) => s.devices.purifierThresholds);
  const setDevices = useApp((s) => s.setDevices);
  const air = useApp((s) => s.telemetry?.air);
  const [pm, setPm] = useState(String(thr.pm25));
  const [co2, setCo2] = useState(String(thr.co2));
  const [err, setErr] = useState('');
  const save = () => {
    const a = Number(pm);
    const b = Number(co2);
    if (!(a >= 5 && a <= 300) || !(b >= 450 && b <= 5000)) {
      setErr('PM2.5: от 5 до 300 мкг/м³, CO2: от 450 до 5000 ppm');
      return;
    }
    setErr('');
    const next = { pm25: Math.round(a), co2: Math.round(b) };
    setDevices({ purifierThresholds: next });
    pushPurifierThresholds(next);
  };
  return (
    <section className="card stack">
      <h2 className="card-title" style={{ margin: 0 }}>
        <IconFan size={20} /> Очистители воздуха
      </h2>
      {air && (
        <div className="grid3">
          <div className={`metric ${air.pm25 > thr.pm25 ? 'warn' : ''}`}>
            <span className="metric-label">PM2.5, мкг/м³</span>
            <span className="metric-value sm num">{fmtInt(air.pm25)}</span>
          </div>
          <div className={`metric ${air.co2 > thr.co2 ? 'warn' : ''}`}>
            <span className="metric-label">CO2, ppm</span>
            <span className="metric-value sm num">{fmtInt(air.co2)}</span>
          </div>
          <div className="metric">
            <span className="metric-label">VOC, мг/м³</span>
            <span className="metric-value sm num">{air.voc.toLocaleString('ru-RU')}</span>
          </div>
        </div>
      )}
      <PurifierRow side="left" />
      <PurifierRow side="right" />
      <details>
        <summary className="small" style={{ cursor: 'pointer', minHeight: 32 }}>
          Пороги авто-режима: PM2.5 &gt; {thr.pm25} или CO2 &gt; {thr.co2}
        </summary>
        <div className="grid2" style={{ marginTop: 8 }}>
          <label className="field">
            <span>PM2.5, мкг/м³</span>
            <input className="input num" inputMode="numeric" value={pm} onChange={(e) => setPm(e.target.value)} />
          </label>
          <label className="field">
            <span>CO2, ppm</span>
            <input className="input num" inputMode="numeric" value={co2} onChange={(e) => setCo2(e.target.value)} />
          </label>
        </div>
        {err && <div className="field-error">{err}</div>}
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn sm primary" onClick={save}>
            Сохранить пороги
          </button>
          <button
            className="btn sm ghost"
            onClick={() => {
              setPm('35');
              setCo2('1000');
            }}
          >
            По умолчанию
          </button>
        </div>
      </details>
    </section>
  );
}

export default function Devices() {
  const { night, active } = useNight();
  const nightLimits = useApp((s) => s.devices.nightLimits);
  const setDevices = useApp((s) => s.setDevices);
  const devices = useApp((s) => s.devices);

  // при смене ночного режима переотправляем свет и звук с учётом ограничений
  useEffect(() => {
    pushLight(devices.light, true);
    pushSpeaker(devices, true);
  }, [active]);

  return (
    <div className="page">
      <PageHeader title="Устройства" sub="Команды уходят кровати, она подтверждает приём" />
      <section className="card">
        <Toggle
          label={
            <span className="row" style={{ gap: 6 }}>
              <IconMoon size={18} /> Ночной режим 22:00-07:00
            </span>
          }
          hint={night ? (nightLimits ? 'Сейчас действует' : 'Сейчас ночь, но ограничения выключены') : 'Сейчас день - ограничения не действуют'}
          checked={nightLimits}
          onChange={(v) => setDevices({ nightLimits: v })}
        />
        {active && (
          <p className="note" style={{ margin: '8px 0 0' }}>
            Яркость не выше {NIGHT_MAX_BRIGHTNESS}%, громкость не выше {NIGHT_MAX_VOLUME}%. Яркий свет и громкий звук ночью мешают
            засыпанию и могут разбудить - поэтому кровать ограничивает их сама.
          </p>
        )}
      </section>
      <LightCard limited={active} />
      <SpeakerCard limited={active} />
      <PurifierCard />
    </div>
  );
}
