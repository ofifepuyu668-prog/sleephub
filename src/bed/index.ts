/*
 * Сборка связи с кроватью.
 *
 *   приложение -> BedClient -> BedTransport -> [ эмулятор | ESP32 ]
 *
 * Версия 2: заменить EmulatorTransport на BleTransport/MqttTransport -
 * это единственная строка, которую нужно поменять (см. README).
 */
import { BedEmulator } from '../emulator/BedEmulator';
import type { CommandName, EventMessage, LightScene, Side } from '../emulator/protocol';
import { EmulatorTransport, type BedTransport } from '../emulator/transport';
import { useApp, type DeviceSettings } from '../store/useApp';
import { BedClient } from './client';

export const emulator = new BedEmulator({ intervalMs: 3000 });
const transport: BedTransport = new EmulatorTransport(emulator);
export const bed = new BedClient(transport);

export const FAST_TIME_SCALE = 120;

export const NIGHT_MAX_BRIGHTNESS = 30;
export const NIGHT_MAX_VOLUME = 40;

/** Сейчас ночь (22:00-07:00) или включена имитация ночи в демо-панели. */
export function isNightNow(forceNight: boolean, now = new Date()): boolean {
  const h = now.getHours();
  return forceNight || h >= 22 || h < 7;
}

export function nightLimitsActive(): boolean {
  const s = useApp.getState();
  return s.devices.nightLimits && isNightNow(s.forceNight);
}

const EVENT_TEXT: Partial<Record<EventMessage['event'], string>> = {
  BED_ENTER: 'Кровать: человек лёг',
  BED_EXIT: 'Кровать: человек встал',
  REBOOT: 'Кровать перезагрузилась',
  PURIFIER_FAULT: 'Кровать: неисправность очистителя',
  SPEAKER_FAULT: 'Кровать: неисправность колонок',
  LIGHT_FAULT: 'Кровать: неисправность подсветки',
  FIBER_ERROR: 'Кровать: ошибка оптоволоконной сети',
};

const ERR_TEXT: Record<string, string> = {
  TIMEOUT: 'кровать не ответила',
  BAD_PAYLOAD: 'неверные параметры',
  UNKNOWN_CMD: 'неизвестная команда',
  NO_SESSION: 'запись не идёт',
};

/** Отправить команду и показать подтверждение ACK тостом. */
export async function command(cmd: CommandName, payload?: unknown, opts: { silent?: boolean } = {}) {
  const ack = await bed.send(cmd, payload);
  const { showToast } = useApp.getState();
  if (ack.ok) {
    if (!opts.silent) showToast('Кровать: принято', 'ok');
  } else {
    showToast(`Кровать: ошибка - ${ERR_TEXT[ack.err ?? ''] ?? ack.err}`, 'error');
  }
  return ack;
}

// ---------------- отправка состояния устройств ----------------

export function lightPayload(l: DeviceSettings['light']) {
  const max = nightLimitsActive() ? NIGHT_MAX_BRIGHTNESS : 100;
  return { on: l.on, hex: l.hex.replace('#', '').toUpperCase(), brightness: Math.min(l.brightness, max) };
}

export function pushLight(l: DeviceSettings['light'], silent = false) {
  return command('LIGHT_SET', lightPayload(l), { silent });
}

export function pushScene(scene: LightScene, durationMin: number) {
  return command('LIGHT_SCENE', { scene, duration_min: durationMin });
}

export function pushSpeaker(d: Pick<DeviceSettings, 'speaker' | 'alarm'>, silent = false) {
  const max = nightLimitsActive() ? NIGHT_MAX_VOLUME : 100;
  return command(
    'SPEAKER_SET',
    {
      on: d.speaker.on,
      volume: Math.min(d.speaker.volume, max),
      track: d.speaker.track,
      sleep_timer_min: d.speaker.sleepTimerMin,
      alarm: d.alarm,
    },
    { silent },
  );
}

export function pushPurifier(side: Side, p: DeviceSettings['purifiers'][Side], silent = false) {
  const speed = p.mode === 'night' ? Math.min(p.speed, 1) : p.speed;
  return command('PURIFIER_SET', { side, speed, mode: p.mode }, { silent });
}

export function pushPurifierThresholds(t: DeviceSettings['purifierThresholds'], silent = false) {
  return command('SET_THRESHOLDS', t, { silent });
}

// ---------------- запуск ----------------

let started = false;

export async function startBed() {
  if (started) return;
  started = true;
  const st = useApp.getState();
  bed.onTelemetry((t) => useApp.getState().onTelemetry(t));
  bed.onEvent((e) => {
    const text = EVENT_TEXT[e.event];
    if (text) useApp.getState().showToast(text, e.event.endsWith('FAULT') || e.event === 'FIBER_ERROR' ? 'error' : 'info');
  });

  // «физический мир» эмулятора восстанавливаем из демо-настроек
  emulator.world.setScenario(st.scenario === 'critBp' ? 'normal' : st.scenario);
  emulator.world.setTimeScale(st.fastTime ? FAST_TIME_SCALE : 1);

  await bed.connect();
  useApp.getState().set({ connected: true });

  const info = await bed.send('GET_INFO');
  if (info.ok) useApp.getState().set({ firmware: (info.data as { firmware: string }).firmware });

  // синхронизируем сохранённые настройки устройств с кроватью (без тостов)
  const d = useApp.getState().devices;
  await Promise.all([
    pushPurifierThresholds(d.purifierThresholds, true),
    pushLight(d.light, true),
    pushSpeaker(d, true),
    pushPurifier('left', d.purifiers.left, true),
    pushPurifier('right', d.purifiers.right, true),
  ]);
}
