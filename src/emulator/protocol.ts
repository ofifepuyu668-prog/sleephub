/*
 * Протокол обмена «приложение <-> контроллер кровати» (раздел 5 полного ТЗ).
 *
 * Все сообщения - JSON в UTF-8. Ровно в этом формате в версии 2 их будет
 * передавать настоящий контроллер ESP32 по BLE (Write - команды, Notify -
 * телеметрия и события) или по Wi-Fi/MQTT. В версии 1 тот же формат
 * обрабатывает программный эмулятор (BedEmulator).
 *
 * Расширения относительно ТЗ (помечены «ext»): в ACK может быть поле data
 * с ответом на GET_INFO / GET_HISTORY, в TELEMETRY - фактическое состояние
 * устройств (devices) и влажность air.humidity.
 */

export type CommandName =
  | 'GET_INFO'
  | 'LIGHT_SET'
  | 'LIGHT_SCENE'
  | 'SPEAKER_SET'
  | 'PURIFIER_SET'
  | 'SESSION_START'
  | 'SESSION_STOP'
  | 'GET_HISTORY'
  | 'GET_THRESHOLDS'
  | 'SET_THRESHOLDS';

export const ALL_COMMANDS: CommandName[] = [
  'GET_INFO',
  'LIGHT_SET',
  'LIGHT_SCENE',
  'SPEAKER_SET',
  'PURIFIER_SET',
  'SESSION_START',
  'SESSION_STOP',
  'GET_HISTORY',
  'GET_THRESHOLDS',
  'SET_THRESHOLDS',
];

export type Track = 'white' | 'pink' | 'rain' | 'ocean' | 'music';
export type PurifierMode = 'manual' | 'auto' | 'night';
export type Side = 'left' | 'right';
export type LightScene = 'nightlight' | 'reading' | 'wake' | 'sleep';

export interface LightPayload {
  on: boolean;
  hex: string; // без '#', например "FFAA33"
  brightness: number; // 0-100
}
export interface LightScenePayload {
  scene: LightScene;
  duration_min: number;
}
export interface AlarmPayload {
  enabled: boolean;
  time: string; // "07:00"
  days: number[]; // 0 - пн ... 6 - вс
  kind: 'sound' | 'light' | 'both';
  smart: boolean;
}
export interface SpeakerPayload {
  on: boolean;
  volume: number; // 0-100
  track: Track;
  sleep_timer_min: number; // 0 - без таймера
  alarm?: AlarmPayload; // ext
}
export interface PurifierPayload {
  side: Side;
  speed: number; // 0-3
  mode: PurifierMode;
}
export interface PurifierThresholds {
  pm25: number;
  co2: number;
}
export interface HistoryPayload {
  from_ts: number; // секунды
  to_ts: number;
}

export interface CommandMessage {
  id: string;
  type: 'CMD';
  cmd: CommandName;
  ts: number; // секунды unix
  payload?: unknown;
}

export interface AckMessage {
  id: string;
  type: 'ACK';
  ok: boolean;
  err: string | null;
  data?: unknown; // ext
}

export interface AirReading {
  pm25: number; // мкг/м3
  co2: number; // ppm
  voc: number; // мг/м3
  humidity: number; // % (ext)
}

export interface DevicesState {
  light: LightPayload & { scene: LightScene | null };
  speaker: SpeakerPayload & { timer_left_s: number };
  purifiers: Record<Side, PurifierPayload & { actual_speed: number }>;
}

export interface TelemetryMessage {
  type: 'TELEMETRY';
  ts: number;
  temp_room: number;
  temp_bed: number;
  air: AirReading;
  hr_est: number | null;
  rr_est: number | null;
  presence: boolean;
  position: 'center' | 'left' | 'right' | 'none';
  fiber_map_b64: string;
  motion_index: number;
  session_active: boolean;
  devices: DevicesState; // ext
}

export type BedEventName =
  | 'BED_ENTER'
  | 'BED_EXIT'
  | 'REBOOT'
  | 'PURIFIER_FAULT'
  | 'SPEAKER_FAULT'
  | 'LIGHT_FAULT'
  | 'FIBER_ERROR';

export interface EventMessage {
  type: 'EVENT';
  ts: number;
  event: BedEventName;
}

export type BedToAppMessage = AckMessage | TelemetryMessage | EventMessage;

/** Сэмпл записи сессии сна, который контроллер отдаёт по GET_HISTORY. */
export interface HistorySample {
  ts: number; // секунды
  hr: number;
  rr: number;
  motion: number;
}

export interface DeviceInfo {
  model: string;
  firmware: string;
  modules: string[];
  power: string;
  emulator: boolean;
}
