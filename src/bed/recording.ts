// Запись сессии сна через протокол: SESSION_START -> ... -> SESSION_STOP -> GET_HISTORY.
// Фазы считаются в приложении (health/classifyStages.ts), как требует ТЗ (F3).
import type { HistorySample } from '../emulator/protocol';
import { isoDate } from '../emulator/nightGenerator';
import { sessionFromSamples } from '../health/classifyStages';
import { useApp } from '../store/useApp';
import { bed, command } from './index';

export const MIN_SESSION_MIN = 20;

export async function startRecording() {
  const ack = await command('SESSION_START');
  if (ack.ok) useApp.getState().set({ recording: { startTs: (ack.data as { start_ts: number }).start_ts } });
}

export async function stopRecording(): Promise<string> {
  const st = useApp.getState();
  const stop = await command('SESSION_STOP', undefined, { silent: true });
  st.set({ recording: null });
  if (!stop.ok) return 'Не удалось остановить запись';
  const { start_ts, end_ts } = stop.data as { start_ts: number; end_ts: number };
  const hist = await bed.send('GET_HISTORY', { from_ts: start_ts, to_ts: end_ts });
  if (!hist.ok) return 'Не удалось получить данные сессии';
  const samples = hist.data as HistorySample[];
  if (samples.length < MIN_SESSION_MIN) {
    return `Запись слишком короткая (${samples.length} мин, нужно от ${MIN_SESSION_MIN}), ночь не сохранена. Включите «ускорить время» в демо-панели.`;
  }
  const session = sessionFromSamples(samples, start_ts, (ms) => isoDate(new Date(ms)));
  useApp.getState().upsertSessions([session]);
  return `Ночь сохранена: ${samples.length} мин данных`;
}
