import { useState } from 'react';
import { useApp } from '../store/useApp';
import { PageHeader } from '../components/ui';
import { DEFAULT_THRESHOLDS, type Thresholds } from '../types';
import { emulator } from '../bed';

const THRESHOLD_FIELDS: { k: keyof Thresholds; label: string; min: number; max: number; step?: number }[] = [
  { k: 'hrMin', label: 'Пульс во сне: нижняя граница, уд/мин', min: 30, max: 80 },
  { k: 'hrMax', label: 'Пульс во сне: верхняя граница, уд/мин', min: 70, max: 160 },
  { k: 'hrSustainMin', label: 'Сколько минут сна подряд вне нормы считать отклонением', min: 1, max: 60 },
  { k: 'rrMin', label: 'Дыхание: нижняя граница, в мин', min: 5, max: 16 },
  { k: 'rrMax', label: 'Дыхание: верхняя граница, в мин', min: 16, max: 40 },
  { k: 'tempHigh', label: 'Температура тела: повышенная от, °C', min: 37, max: 39, step: 0.1 },
  { k: 'tempLow', label: 'Температура тела: пониженная до, °C', min: 34, max: 36.5, step: 0.1 },
  { k: 'bpSysHigh', label: 'Давление высокое: верхнее от', min: 120, max: 180 },
  { k: 'bpDiaHigh', label: 'Давление высокое: нижнее от', min: 80, max: 110 },
  { k: 'bpSysLow', label: 'Давление низкое: верхнее до', min: 70, max: 110 },
  { k: 'bpDiaLow', label: 'Давление низкое: нижнее до', min: 40, max: 70 },
  { k: 'streakNights', label: 'Ночей подряд с отклонением до совета «к врачу»', min: 2, max: 7 },
];

function ProfileCard() {
  const profile = useApp((s) => s.profile);
  const set = useApp((s) => s.set);
  const showToast = useApp((s) => s.showToast);
  const [p, setP] = useState({
    name: profile.name,
    birthYear: profile.birthYear ? String(profile.birthYear) : '',
    sex: profile.sex ?? '',
    height: profile.height ? String(profile.height) : '',
    weight: profile.weight ? String(profile.weight).replace('.', ',') : '',
  });
  const [err, setErr] = useState<Record<string, string>>({});
  const year = new Date().getFullYear();

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    const by = p.birthYear ? Number(p.birthYear) : undefined;
    const h = p.height ? Number(p.height) : undefined;
    const w = p.weight ? Number(p.weight.replace(',', '.')) : undefined;
    if (by !== undefined && !(Number.isInteger(by) && by >= 1900 && by <= year)) er.birthYear = `Год от 1900 до ${year}`;
    if (h !== undefined && !(h >= 80 && h <= 250)) er.height = 'Рост от 80 до 250 см';
    if (w !== undefined && !(w >= 20 && w <= 300)) er.weight = 'Вес от 20 до 300 кг';
    setErr(er);
    if (Object.keys(er).length) return;
    set({ profile: { name: p.name.trim().slice(0, 40), birthYear: by, sex: p.sex as 'm' | 'f' | '', height: h, weight: w } });
    showToast('Профиль сохранён', 'ok');
  };

  return (
    <form className="card stack" onSubmit={save} noValidate>
      <h2 className="card-title" style={{ margin: 0 }}>
        Профиль
      </h2>
      <div className="xs muted">Все поля необязательны и хранятся только на этом устройстве.</div>
      <label className="field">
        <span>Имя</span>
        <input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoComplete="off" />
      </label>
      <div className="grid2">
        <label className="field">
          <span>Год рождения</span>
          <input className="input num" inputMode="numeric" value={p.birthYear} aria-invalid={!!err.birthYear} onChange={(e) => setP({ ...p, birthYear: e.target.value })} />
          {err.birthYear && <span className="field-error">{err.birthYear}</span>}
        </label>
        <label className="field">
          <span>Пол</span>
          <select className="input" value={p.sex} onChange={(e) => setP({ ...p, sex: e.target.value as '' | 'm' | 'f' })}>
            <option value="">Не указан</option>
            <option value="m">Мужской</option>
            <option value="f">Женский</option>
          </select>
        </label>
      </div>
      <div className="grid2">
        <label className="field">
          <span>Рост, см</span>
          <input className="input num" inputMode="numeric" value={p.height} aria-invalid={!!err.height} onChange={(e) => setP({ ...p, height: e.target.value })} />
          {err.height && <span className="field-error">{err.height}</span>}
        </label>
        <label className="field">
          <span>Вес, кг</span>
          <input className="input num" inputMode="decimal" value={p.weight} aria-invalid={!!err.weight} onChange={(e) => setP({ ...p, weight: e.target.value })} />
          {err.weight && <span className="field-error">{err.weight}</span>}
        </label>
      </div>
      <button className="btn primary" type="submit">
        Сохранить профиль
      </button>
    </form>
  );
}

function ThresholdsCard() {
  const thresholds = useApp((s) => s.thresholds);
  const set = useApp((s) => s.set);
  const showToast = useApp((s) => s.showToast);
  const toStr = (t: Thresholds) => Object.fromEntries(THRESHOLD_FIELDS.map((f) => [f.k, String(t[f.k]).replace('.', ',')]));
  const [v, setV] = useState<Record<string, string>>(toStr(thresholds));
  const [err, setErr] = useState<Record<string, string>>({});

  const save = () => {
    const er: Record<string, string> = {};
    const next: Thresholds = { ...thresholds };
    for (const f of THRESHOLD_FIELDS) {
      const n = Number(v[f.k].replace(',', '.'));
      if (!Number.isFinite(n) || n < f.min || n > f.max) er[f.k] = `От ${String(f.min).replace('.', ',')} до ${String(f.max).replace('.', ',')}`;
      else next[f.k] = n;
    }
    if (!er.hrMin && !er.hrMax && next.hrMin >= next.hrMax) er.hrMax = 'Верхняя граница должна быть больше нижней';
    if (!er.rrMin && !er.rrMax && next.rrMin >= next.rrMax) er.rrMax = 'Верхняя граница должна быть больше нижней';
    setErr(er);
    if (Object.keys(er).length) return;
    set({ thresholds: next });
    showToast('Пороги сохранены', 'ok');
  };

  return (
    <details className="card">
      <summary>Пороги правил оценки</summary>
      <div className="stack">
        <div className="xs muted">
          По умолчанию - общепринятые значения из ТЗ. Меняйте только по согласованию с врачом. Критические пороги (180/120, 40 °C) не
          редактируются.
        </div>
        {THRESHOLD_FIELDS.map((f) => (
          <label key={f.k} className="field">
            <span>{f.label}</span>
            <input
              className="input num"
              inputMode={f.step ? 'decimal' : 'numeric'}
              value={v[f.k]}
              aria-invalid={!!err[f.k]}
              onChange={(e) => setV({ ...v, [f.k]: e.target.value })}
            />
            {err[f.k] && <span className="field-error">{err[f.k]}</span>}
          </label>
        ))}
        <div className="row">
          <button className="btn primary grow" onClick={save}>
            Сохранить
          </button>
          <button
            className="btn ghost grow"
            onClick={() => {
              set({ thresholds: DEFAULT_THRESHOLDS });
              setV(toStr(DEFAULT_THRESHOLDS));
              setErr({});
              showToast('Пороги сброшены по умолчанию', 'info');
            }}
          >
            Сбросить по умолчанию
          </button>
        </div>
      </div>
    </details>
  );
}

export default function Settings() {
  const resetAll = useApp((s) => s.resetAll);
  const showToast = useApp((s) => s.showToast);
  return (
    <div className="page">
      <PageHeader title="Профиль и настройки" back />
      <ProfileCard />
      <ThresholdsCard />

      <details className="card">
        <summary>О проекте</summary>
        <div className="stack small">
          <p style={{ margin: 0 }}>
            <b>SleepHub</b> - приложение-компаньон для концепции «умная кровать»: смотреть данные о сне и самочувствии, управлять
            устройствами кровати и получать безопасные рекомендации. Школьный проект, 10 класс, IT-вертикаль.
          </p>
          <div>
            <b>Датчики и устройства кровати</b>
            <ul style={{ paddingLeft: 18, margin: '4px 0 0' }}>
              <li>пьезодатчики в центре матраса - пульс, дыхание, микродвижения;</li>
              <li>ёмкостные датчики по краям - присутствие человека, выход из кровати;</li>
              <li>оптоволоконная сеть по всему матрасу с шагом около 30 см - карта давления, поза, дыхание;</li>
              <li>термодатчики снаружи кровати - температура воздуха около спящего (не тела);</li>
              <li>RGB-подсветка, два очистителя воздуха по бокам, колонки.</li>
            </ul>
          </div>
          <div>
            <b>Версия 1 (эта)</b> - веб-приложение (PWA) с программным эмулятором кровати. Эмулятор общается с приложением теми же
            JSON-сообщениями, что и будущий контроллер.
          </div>
          <div>
            <b>Версия 2</b> - контроллер ESP32 в кровати, связь по Bluetooth (BLE) или Wi-Fi. В приложении заменяется только слой
            транспорта.
          </div>
          <div className="muted">
            Данные хранятся только в этом браузере и никуда не отправляются. Приложение не является медицинским изделием и не заменяет
            консультацию врача.
          </div>
          <div className="xs muted">Версия приложения 1.0.0 · прошивка эмулятора 1.0.0-emu</div>
        </div>
      </details>

      <section className="card stack-sm">
        <h2 className="card-title" style={{ margin: 0 }}>
          Данные
        </h2>
        <div className="xs muted">Удаляет ночи, измерения, историю чата, профиль и настройки с этого устройства.</div>
        <button
          className="btn danger"
          onClick={() => {
            if (confirm('Удалить все данные? Это нельзя отменить.')) {
              resetAll();
              emulator.world.setScenario('normal');
              emulator.world.setTimeScale(1);
              showToast('Все данные удалены', 'info');
            }
          }}
        >
          Удалить все данные
        </button>
      </section>
    </div>
  );
}
