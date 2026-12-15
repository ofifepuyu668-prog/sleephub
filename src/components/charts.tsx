import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SleepSession, Stage } from '../types';
import { fmt1, fmtDate, fmtTime } from '../lib/format';

const AXIS = { stroke: 'var(--chart-axis)', fontSize: 12, tickLine: false, axisLine: false } as const;
const GRID = <CartesianGrid stroke="var(--chart-grid)" vertical={false} />;

/** Позиция фазы на гипнограмме: бодрствование сверху, глубокий сон снизу. */
const STAGE_Y: Record<Stage, number> = { 0: 3, 3: 2, 1: 1, 2: 0 };
const Y_LABEL = ['Глубокий', 'Поверхн.', 'REM', 'Бодрств.'];

function hourTicks(start: number, end: number): number[] {
  const d = new Date(start);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  const out: number[] = [];
  for (let t = d.getTime(); t < end; t += 2 * 3600 * 1000) out.push(t);
  return out;
}

function Tip({ active, payload, label, fmt }: { active?: boolean; payload?: { value: number; name: string }[]; label?: number; fmt: (v: number, name: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="muted">{fmtTime(label ?? 0)}</div>
      {payload.map((p) => (
        <div key={p.name}>{fmt(p.value, p.name)}</div>
      ))}
    </div>
  );
}

export function Hypnogram({ s }: { s: SleepSession }) {
  const data = s.stage.map((st, i) => ({ t: s.start + i * 60000, y: STAGE_Y[st] }));
  return (
    <div className="chart" role="img" aria-label="Гипнограмма: оценочные фазы сна за ночь">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <ReferenceArea y1={2.5} y2={3.2} fill="var(--stage-wake)" fillOpacity={0.08} />
          {GRID}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} ticks={hourTicks(s.start, s.end)} tickFormatter={fmtTime} {...AXIS} />
          <YAxis type="number" domain={[0, 3]} ticks={[0, 1, 2, 3]} tickFormatter={(v: number) => Y_LABEL[v]} width={68} {...AXIS} />
          <Tooltip content={<Tip fmt={(v) => Y_LABEL[v]} />} />
          <Line type="stepAfter" dataKey="y" stroke="var(--accent)" strokeWidth={2} dot={false} isAnimationActive={false} name="Фаза" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Средние по 5 минут - чтобы график читался на телефоне. */
function bucket(s: SleepSession, key: 'hr' | 'rr', size = 5) {
  const out: { t: number; v: number }[] = [];
  for (let i = 0; i < s[key].length; i += size) {
    const chunk = s[key].slice(i, i + size);
    out.push({ t: s.start + i * 60000, v: Math.round((chunk.reduce((a, b) => a + b, 0) / chunk.length) * 10) / 10 });
  }
  return out;
}

export function NightSeries({ s, metric, min, max }: { s: SleepSession; metric: 'hr' | 'rr'; min: number; max: number }) {
  const data = bucket(s, metric);
  const color = metric === 'hr' ? 'var(--chart-hr)' : 'var(--chart-rr)';
  const unit = metric === 'hr' ? 'уд/мин' : 'в мин';
  const values = data.map((d) => d.v);
  const lo = Math.floor(Math.min(min, ...values) - 4);
  const hi = Math.ceil(Math.max(max, ...values) + 4);
  return (
    <div className="chart" role="img" aria-label={`${metric === 'hr' ? 'Пульс' : 'Дыхание'} за ночь, оценочно`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <ReferenceArea y1={min} y2={max} fill="var(--status-ok)" fillOpacity={0.07} />
          {GRID}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} ticks={hourTicks(s.start, s.end)} tickFormatter={fmtTime} {...AXIS} />
          <YAxis domain={[Math.max(0, lo), hi]} width={36} {...AXIS} />
          <Tooltip content={<Tip fmt={(v) => `${fmt1(v)} ${unit}`} />} />
          <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} name={unit} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface WeekPoint {
  label: string;
  hours: number;
  score: number;
}

function BarTip({ active, payload, label, unit }: { active?: boolean; payload?: { value: number }[]; label?: string; unit: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="muted">{label}</div>
      <div>
        {fmt1(payload[0].value)} {unit}
      </div>
    </div>
  );
}

export function WeekBars({ data, metric }: { data: WeekPoint[]; metric: 'hours' | 'score' }) {
  const color = metric === 'hours' ? 'var(--accent)' : 'var(--morning)';
  return (
    <div className="chart" role="img" aria-label={metric === 'hours' ? 'Длительность сна по ночам' : 'Оценка сна по ночам'}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          {GRID}
          <XAxis dataKey="label" {...AXIS} interval={0} />
          <YAxis domain={metric === 'hours' ? [0, 10] : [0, 100]} width={32} {...AXIS} />
          <Tooltip cursor={{ fill: 'var(--accent-soft)' }} content={<BarTip unit={metric === 'hours' ? 'ч' : 'из 100'} />} />
          <Bar dataKey={metric} fill={color} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface TrendPoint {
  t: number;
  avg: number;
  min: number;
  max: number;
}

/** Тренд по ночам (для отчёта): среднее и диапазон. */
export function NightlyTrend({ data, color, unit, refMin, refMax }: { data: TrendPoint[]; color: string; unit: string; refMin: number; refMax: number }) {
  return (
    <div className="chart" role="img" aria-label={`Тренд по ночам, ${unit}`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <ReferenceArea y1={refMin} y2={refMax} fill="var(--status-ok)" fillOpacity={0.07} />
          {GRID}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={fmtDate} {...AXIS} />
          <YAxis width={36} domain={['auto', 'auto']} {...AXIS} />
          <Tooltip content={<Tip fmt={(v, n) => `${n}: ${fmt1(v)} ${unit}`} />} labelFormatter={fmtDate} />
          <Line dataKey="max" stroke={color} strokeOpacity={0.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} name="макс" />
          <Line dataKey="avg" stroke={color} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} name="среднее" />
          <Line dataKey="min" stroke={color} strokeOpacity={0.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} name="мин" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface BpPoint {
  t: number;
  sys: number;
  dia: number;
}

export function BpChart({ data }: { data: BpPoint[] }) {
  const short = data.length > 0 && data[data.length - 1].t - data[0].t < 2 * 24 * 3600 * 1000;
  const fmtX = short ? fmtTime : fmtDate;
  return (
    <div className="chart" role="img" aria-label="Давление по измерениям">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          {GRID}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={fmtX} tickCount={4} {...AXIS} />
          <YAxis width={36} domain={[40, 'auto']} {...AXIS} />
          <Tooltip content={<Tip fmt={(v, n) => `${n}: ${v} мм рт. ст.`} />} />
          <Line dataKey="sys" stroke="var(--chart-hr)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} name="сист." />
          <Line dataKey="dia" stroke="var(--chart-rr)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} name="диаст." />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
