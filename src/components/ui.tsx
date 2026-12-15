import { useEffect, useId, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useApp } from '../store/useApp';
import { LEVEL_TITLES, type HealthResult } from '../health/rules';
import {
  IconAlert,
  IconBack,
  IconBed,
  IconChat,
  IconCheck,
  IconHeart,
  IconHome,
  IconInfo,
  IconMoon,
} from './Icons';

export const MEDICAL_DISCLAIMER = 'Не является медицинским изделием. Не заменяет консультацию врача.';

export function Disclaimer() {
  return <p className="disclaimer">{MEDICAL_DISCLAIMER}</p>;
}

export function Est({ children = 'оценочно' }: { children?: ReactNode }) {
  return <span className="est">{children}</span>;
}

export function PageHeader({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: boolean; actions?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className="page-header">
      {back && (
        <button className="icon-btn" onClick={() => nav(-1)} aria-label="Назад">
          <IconBack />
        </button>
      )}
      <div className="grow">
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions}
    </header>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="toggle-row">
      <label htmlFor={id}>
        <div>{label}</div>
        {hint && <div className="xs muted">{hint}</div>}
      </label>
      <input id={id} type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '%',
  limit,
  onChange,
  onCommit,
  disabled,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Ограничение (ночной режим): значение выше не применяется. */
  limit?: number;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const effective = limit !== undefined ? Math.min(value, limit) : value;
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="slider-head">
        <label htmlFor={id}>{label}</label>
        <span className="num">
          {effective}
          {unit}
          {limit !== undefined && value > limit ? ` (из ${value}${unit})` : ''}
        </span>
      </div>
      <input
        id={id}
        className="slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onTouchEnd={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
      />
    </div>
  );
}

export function Seg<T extends string | number>({ options, value, onChange, label }: { options: { v: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" aria-pressed={o.v === value} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ScoreRing({ value, size = 84, caption = 'из 100' }: { value: number; size?: number; caption?: string }) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = value >= 75 ? 'var(--status-ok)' : value >= 55 ? 'var(--morning)' : 'var(--status-warn)';
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`Оценка сна ${value} из 100`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-raised)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(100, value)) / 100)}
        />
      </svg>
      <div className="ring-label">
        <span className="ring-value">{value}</span>
        <span className="ring-caption">{caption}</span>
      </div>
    </div>
  );
}

export function HealthStatus({ health, compact }: { health: HealthResult; compact?: boolean }) {
  const { level, findings } = health;
  const tone = level === 'ok' ? 'ok' : level;
  return (
    <div className={`status ${tone}`}>
      <div className="status-icon">{level === 'ok' ? <IconCheck /> : <IconAlert />}</div>
      <div className="grow">
        <div style={{ fontWeight: 650 }}>{LEVEL_TITLES[level]}</div>
        {level === 'ok' && <div className="small muted">Правила не нашли отклонений по последним данным.</div>}
        {level !== 'ok' && (
          <div className="small muted">
            {compact ? findings.map((f) => f.title).join(', ') : findings[0]?.text}
          </div>
        )}
        {(level === 'doctor' || level === 'emergency') && (
          <div className="row wrap" style={{ marginTop: 8 }}>
            <Link className="btn sm primary" to="/report">
              Отчёт для врача
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export function ToastHost() {
  const toast = useApp((s) => s.toast);
  const set = useApp((s) => s.set);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => set({ toast: null }), 1800);
    return () => clearTimeout(t);
  }, [toast, set]);
  if (!toast) return null;
  return (
    <div key={toast.id} className={`toast ${toast.kind}`} role="status" aria-live="polite">
      {toast.kind === 'ok' ? <IconCheck size={18} /> : toast.kind === 'error' ? <IconAlert size={18} /> : <IconInfo size={18} />}
      {toast.text}
    </div>
  );
}

export function BottomNav() {
  const items = [
    { to: '/', label: 'Главная', icon: IconHome, end: true },
    { to: '/sleep', label: 'Сон', icon: IconMoon },
    { to: '/vitals', label: 'Показатели', icon: IconHeart },
    { to: '/devices', label: 'Устройства', icon: IconBed },
    { to: '/assistant', label: 'Помощник', icon: IconChat },
  ];
  return (
    <nav className="bottom-nav no-print" aria-label="Разделы">
      {items.map(({ to, label, icon: I, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')}>
          <I size={24} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{title}</div>
      {text && <div className="small">{text}</div>}
      {action}
    </div>
  );
}
