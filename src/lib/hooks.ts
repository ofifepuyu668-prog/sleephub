import { useMemo } from 'react';
import { useApp } from '../store/useApp';
import { evaluateHealth, type HealthResult } from '../health/rules';
import { nightMetrics } from '../health/sleepMetrics';
import type { AssistantContext } from '../assistant/assistant';

/** Результат правил оценки здоровья по текущим данным. */
export function useHealth(): HealthResult {
  const sessions = useApp((s) => s.sessions);
  const measurements = useApp((s) => s.measurements);
  const thresholds = useApp((s) => s.thresholds);
  return useMemo(() => evaluateHealth({ sessions, measurements, thresholds }), [sessions, measurements, thresholds]);
}

export function useLatestNight() {
  const sessions = useApp((s) => s.sessions);
  return useMemo(() => {
    const s = sessions[sessions.length - 1];
    return s ? { session: s, metrics: nightMetrics(s) } : null;
  }, [sessions]);
}

/** Контекст для помощника: текущие данные. */
export function useAssistantContext(): AssistantContext {
  const sessions = useApp((s) => s.sessions);
  const measurements = useApp((s) => s.measurements);
  const thresholds = useApp((s) => s.thresholds);
  const telemetry = useApp((s) => s.telemetry);
  const purifierThresholds = useApp((s) => s.devices.purifierThresholds);
  const health = useHealth();
  return {
    sessions,
    measurements,
    thresholds,
    health,
    purifierThresholds,
    air: telemetry ? { ...telemetry.air, temp_room: telemetry.temp_room } : null,
    live: telemetry ? { hr: telemetry.hr_est, rr: telemetry.rr_est, presence: telemetry.presence } : null,
  };
}
