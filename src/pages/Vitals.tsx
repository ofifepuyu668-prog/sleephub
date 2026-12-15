import { useState } from 'react';
import { useApp } from '../store/useApp';
import { useHealth } from '../lib/hooks';
import { Disclaimer, Empty, Est, HealthStatus, PageHeader } from '../components/ui';
import { SYMPTOM_NAMES, type Symptom } from '../types';
import { classifyBp, isBpCritical } from '../health/rules';
import { fmt1, fmtDateTime, fmtInt } from '../lib/format';
import { IconTrash } from '../components/Icons';

type FieldKey = 'sys' | 'dia' | 'pulse' | 'temp' | 'weight';

const RANGES: Record<FieldKey, { min: number; max: number; label: string; unit: string; decimal?: boolean }> = {
  sys: { min: 60, max: 260, label: 'Давление верхнее', unit: 'мм рт. ст.' },
  dia: { min: 30, max: 160, label: 'Давление нижнее', unit: 'мм рт. ст.' },
  pulse: { min: 30, max: 220, label: 'Пульс', unit: 'уд/мин' },
  temp: { min: 34, max: 43, label: 'Температура тела', unit: '°C', decimal: true },
  weight: { min: 20, max: 300, label: 'Вес', unit: 'кг', decimal: true },
};

export function parseNum(v: string): number | undefined {
  const s = v.trim().replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function validateField(k: FieldKey, raw: string): string | null {
  const n = parseNum(raw);
  if (n === undefined) return null;
  const r = RANGES[k];
  if (Number.isNaN(n)) return 'Введите число, например ' + (r.decimal ? '36,6' : '120');
  if (!r.decimal && !Number.isInteger(n)) return 'Введите целое число';
  if (n < r.min || n > r.max) return `Проверьте значение: допустимо от ${String(r.min).replace('.', ',')} до ${r.max} ${r.unit}`;
  return null;
}

function MeasureForm() {
  const add = useApp((s) => s.addMeasurement);
  const showToast = useApp((s) => s.showToast);
  const empty = { sys: '', dia: '', pulse: '', temp: '', weight: '' };
  const [v, setV] = useState<Record<FieldKey, string>>(empty);
  const [err, setErr] = useState<Partial<Record<FieldKey | 'form', string>>>({});
  const [note, setNote] = useState('');
  const [symptoms, setSymptoms] = useState<Symptom[]>([]);

  const blur = (k: FieldKey) => setErr((e) => ({ ...e, [k]: validateField(k, v[k]) ?? undefined, form: undefined }));

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: typeof err = {};
    (Object.keys(RANGES) as FieldKey[]).forEach((k) => {
      const m = validateField(k, v[k]);
      if (m) e[k] = m;
    });
    const sys = parseNum(v.sys);
    const dia = parseNum(v.dia);
    if ((sys === undefined) !== (dia === undefined)) e.form = 'Для давления введите оба числа: верхнее и нижнее.';
    else if (sys !== undefined && dia !== undefined && !e.sys && !e.dia && sys <= dia) e.dia = 'Нижнее давление должно быть меньше верхнего';
    const anyValue = (Object.keys(RANGES) as FieldKey[]).some((k) => v[k].trim()) || note.trim() || symptoms.length;
    if (!anyValue) e.form = 'Заполните хотя бы одно поле или отметьте самочувствие.';
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    add({
      ts: Date.now(),
      sys,
      dia,
      pulse: parseNum(v.pulse),
      temp: parseNum(v.temp),
      weight: parseNum(v.weight),
      note: note.trim() || undefined,
      symptoms,
    });
    setV(empty);
    setNote('');
    setSymptoms([]);
    showToast('Измерение сохранено', 'ok');
  };

  const field = (k: FieldKey) => (
    <label className="field">
      <span>
        {RANGES[k].label}
        {k === 'sys' || k === 'dia' ? '' : `, ${RANGES[k].unit}`}
      </span>
      <input
        className="input num"
        inputMode={RANGES[k].decimal ? 'decimal' : 'numeric'}
        value={v[k]}
        aria-invalid={!!err[k]}
        aria-describedby={err[k] ? `err-${k}` : undefined}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
        onBlur={() => blur(k)}
        placeholder={k === 'sys' ? '120' : k === 'dia' ? '80' : k === 'pulse' ? '70' : k === 'temp' ? '36,6' : '70'}
      />
      {err[k] && (
        <span className="field-error" id={`err-${k}`}>
          {err[k]}
        </span>
      )}
    </label>
  );

  return (
    <form className="card stack" onSubmit={submit} noValidate>
      <h2 className="card-title" style={{ margin: 0 }}>
        Новое измерение
      </h2>
      <div className="grid2">
        {field('sys')}
        {field('dia')}
      </div>
      <div className="xs muted" style={{ marginTop: -8 }}>
        Давление - в мм рт. ст., измеряйте сидя после 5 минут покоя.
      </div>
      <div className="grid2">
        {field('pulse')}
        {field('temp')}
      </div>
      {field('weight')}
      <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend className="small muted" style={{ marginBottom: 4 }}>
          Самочувствие
        </legend>
        {(Object.keys(SYMPTOM_NAMES) as Symptom[]).map((s) => (
          <label key={s} className="check">
            <input
              type="checkbox"
              checked={symptoms.includes(s)}
              onChange={(e) => setSymptoms(e.target.checked ? [...symptoms, s] : symptoms.filter((x) => x !== s))}
            />
            {SYMPTOM_NAMES[s]}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>Как вы себя чувствуете (необязательно)</span>
        <textarea className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Например: плохо спал, болит голова с утра" />
      </label>
      {err.form && <div className="field-error">{err.form}</div>}
      <button className="btn primary block" type="submit">
        Сохранить
      </button>
      <div className="xs muted">Температуру тела измеряйте градусником: датчики кровати меряют только воздух около неё.</div>
    </form>
  );
}

function History() {
  const measurements = useApp((s) => s.measurements);
  const del = useApp((s) => s.deleteMeasurement);
  const t = useApp((s) => s.thresholds);
  const list = [...measurements].sort((a, b) => b.ts - a.ts);
  if (!list.length) {
    return (
      <section className="card">
        <h2 className="card-title">История измерений</h2>
        <Empty title="Измерений пока нет" text="Добавьте давление, пульс или температуру в форме выше." />
      </section>
    );
  }
  return (
    <section className="card">
      <h2 className="card-title">
        История измерений <span className="spacer" />
        <span className="hint">{list.length}</span>
      </h2>
      {list.map((m) => {
        const bpCls = m.sys !== undefined && m.dia !== undefined ? (isBpCritical(m.sys, m.dia, t) ? 'danger' : classifyBp(m.sys, m.dia, t) !== 'normal' ? 'warn' : '') : '';
        const tempCls = m.temp !== undefined ? (m.temp >= t.tempCritical ? 'danger' : m.temp >= t.tempHigh || m.temp <= t.tempLow ? 'warn' : '') : '';
        return (
          <div key={m.id} className="list-item">
            <div className="grow">
              <div className="xs muted">
                {fmtDateTime(m.ts)}
                {m.demo ? ' - демо' : ''}
              </div>
              <div className="row wrap num" style={{ gap: 12 }}>
                {m.sys !== undefined && (
                  <span style={{ color: bpCls ? `var(--status-${bpCls})` : undefined, fontWeight: 600 }}>
                    {m.sys}/{m.dia} <span className="xs muted">мм рт. ст.</span>
                  </span>
                )}
                {m.pulse !== undefined && (
                  <span>
                    {fmtInt(m.pulse)} <span className="xs muted">уд/мин</span>
                  </span>
                )}
                {m.temp !== undefined && (
                  <span style={{ color: tempCls ? `var(--status-${tempCls})` : undefined, fontWeight: 600 }}>
                    {fmt1(m.temp)} <span className="xs muted">°C</span>
                  </span>
                )}
                {m.weight !== undefined && (
                  <span>
                    {fmt1(m.weight)} <span className="xs muted">кг</span>
                  </span>
                )}
              </div>
              {(m.symptoms.length > 0 || m.note) && (
                <div className="small muted">
                  {m.symptoms.map((s) => SYMPTOM_NAMES[s]).join(', ')}
                  {m.symptoms.length > 0 && m.note ? '. ' : ''}
                  {m.note}
                </div>
              )}
            </div>
            <button className="icon-btn" aria-label="Удалить измерение" onClick={() => confirm('Удалить это измерение?') && del(m.id)}>
              <IconTrash size={20} />
            </button>
          </div>
        );
      })}
    </section>
  );
}

export default function Vitals() {
  const health = useHealth();
  const t = useApp((s) => s.telemetry);
  const thr = useApp((s) => s.thresholds);
  return (
    <div className="page">
      <PageHeader title="Показатели" />

      <section className={`card lvl-${health.level}`} aria-labelledby="check-title">
        <h2 className="card-title" id="check-title">
          Проверка
        </h2>
        <HealthStatus health={health} compact />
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
        {health.notes.map((n) => (
          <p key={n} className="note" style={{ marginBottom: 0 }}>
            {n}
          </p>
        ))}
        <details style={{ marginTop: 10 }}>
          <summary className="small muted" style={{ cursor: 'pointer' }}>
            Какие правила проверяются
          </summary>
          <ul className="small muted" style={{ paddingLeft: 18, marginBottom: 0 }}>
            <li>
              пульс во сне вне {thr.hrMin}-{thr.hrMax} уд/мин дольше {thr.hrSustainMin} минут подряд;
            </li>
            <li>
              дыхание во сне вне {thr.rrMin}-{thr.rrMax} в минуту;
            </li>
            <li>
              температура тела {fmt1(thr.tempHigh)} °C и выше или {fmt1(thr.tempLow)} °C и ниже;
            </li>
            <li>
              давление {thr.bpSysHigh}/{thr.bpDiaHigh} и выше или {thr.bpSysLow}/{thr.bpDiaLow} и ниже - два измерения подряд;
            </li>
            <li>резкое отклонение от вашей нормы за 7 ночей (больше {thr.baselineSd} стандартных отклонений);</li>
            <li>
              {thr.streakNights} ночи подряд с отклонением - совет обратиться к врачу;
            </li>
            <li>
              критично: давление от {thr.bpSysCritical}/{thr.bpDiaCritical}, температура от {thr.tempCritical} °C, боль в груди или одышка
              вместе с отклонением.
            </li>
          </ul>
          <p className="xs muted">Пороги можно изменить в настройках.</p>
        </details>
      </section>

      <section className="card">
        <h2 className="card-title">
          Сейчас по датчикам кровати <span className="spacer" />
          <Est />
        </h2>
        {t?.presence ? (
          <div className="grid2">
            <div className="metric">
              <span className="metric-label">Пульс</span>
              <span className="metric-value num">
                {fmtInt(t.hr_est)}
                <span className="metric-unit">уд/мин</span>
              </span>
            </div>
            <div className="metric">
              <span className="metric-label">Дыхание</span>
              <span className="metric-value num">
                {fmt1(t.rr_est)}
                <span className="metric-unit">в мин</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="small muted">В кровати никого нет - пульс и дыхание появятся, когда вы ляжете.</div>
        )}
      </section>

      <MeasureForm />
      <History />
      <Disclaimer />
    </div>
  );
}
