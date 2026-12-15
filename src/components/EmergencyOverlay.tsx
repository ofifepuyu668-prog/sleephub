import { useEffect, useMemo, useRef } from 'react';
import { useApp } from '../store/useApp';
import { useHealth } from '../lib/hooks';
import { IconPhone } from './Icons';

/**
 * Экран экстренного уровня. Показывается, когда правила дали уровень «emergency»,
 * пока пользователь не нажмёт «Я в порядке» для этого набора данных.
 */
export function EmergencyOverlay() {
  const health = useHealth();
  const measurements = useApp((s) => s.measurements);
  const dismissed = useApp((s) => s.emergencyDismissed);
  const set = useApp((s) => s.set);
  const ref = useRef<HTMLDivElement>(null);

  const key = useMemo(() => {
    if (health.level !== 'emergency') return '';
    const lastId = measurements[measurements.length - 1]?.id ?? '';
    return health.findings.filter((f) => f.level === 'emergency').map((f) => f.rule).join(',') + ':' + lastId;
  }, [health, measurements]);

  const open = key !== '' && key !== dismissed;

  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);

  if (!open) return null;
  const reasons = health.findings.filter((f) => f.level === 'emergency');
  return (
    <div className="emergency-overlay" role="alertdialog" aria-modal="true" aria-labelledby="em-title" aria-describedby="em-text">
      <div className="emergency-card" ref={ref} tabIndex={-1}>
        <h2 id="em-title">Срочно обратитесь за медицинской помощью</h2>
        <div id="em-text" className="stack-sm">
          {reasons.map((r) => (
            <p key={r.rule} style={{ margin: 0 }}>
              {r.text}
            </p>
          ))}
          <p className="small" style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Приложение не ставит диагнозов. Если вам плохо - не ждите, звоните.
          </p>
        </div>
        <a className="btn call block" href="tel:103">
          <IconPhone /> Позвонить 103
        </a>
        <a className="btn call block" href="tel:112">
          <IconPhone /> Позвонить 112
        </a>
        <button className="btn ghost block" onClick={() => set({ emergencyDismissed: key })}>
          Я в порядке, закрыть
        </button>
      </div>
    </div>
  );
}
