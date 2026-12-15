// Состояние приложения: zustand + persist в localStorage. В сеть ничего не уходит.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AlarmPayload, LightScene, PurifierMode, Side, TelemetryMessage, Track } from '../emulator/protocol';
import { DEFAULT_THRESHOLDS, type Measurement, type Profile, type SleepSession, type Thresholds } from '../types';

export interface DeviceSettings {
  light: { on: boolean; hex: string; brightness: number; preset: LightScene | null };
  speaker: { on: boolean; volume: number; track: Track; sleepTimerMin: number };
  alarm: AlarmPayload;
  purifiers: Record<Side, { speed: number; mode: PurifierMode }>;
  purifierThresholds: { pm25: number; co2: number };
  /** Ночные ограничения яркости и громкости (22:00-07:00). */
  nightLimits: boolean;
}

export const DEFAULT_DEVICES: DeviceSettings = {
  light: { on: false, hex: 'FFB46B', brightness: 20, preset: null },
  speaker: { on: false, volume: 25, track: 'white', sleepTimerMin: 30 },
  alarm: { enabled: false, time: '07:00', days: [0, 1, 2, 3, 4], kind: 'both', smart: true },
  purifiers: { left: { speed: 1, mode: 'auto' }, right: { speed: 1, mode: 'auto' } },
  purifierThresholds: { pm25: 35, co2: 1000 },
  nightLimits: true,
};

export interface ChatSnapshot {
  hr: number | null;
  rr: number | null;
  pm25: number | null;
  co2: number | null;
  level: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: number;
  /** Показатели на момент ответа (требование 7.4.5 ТЗ). */
  snapshot?: ChatSnapshot;
  urgent?: boolean;
  doctor?: boolean;
}

export type ScenarioId = 'normal' | 'highHr' | 'lowRr' | 'badAir' | 'critBp';

export interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'error' | 'info';
}

interface Persisted {
  initialized: boolean;
  profile: Profile;
  thresholds: Thresholds;
  sessions: SleepSession[];
  measurements: Measurement[];
  chat: ChatMessage[];
  devices: DeviceSettings;
  scenario: ScenarioId;
  fastTime: boolean;
  forceNight: boolean;
  emergencyDismissed: string;
}

interface Runtime {
  connected: boolean;
  telemetry: TelemetryMessage | null;
  /** Последние значения для мини-графиков «сейчас». */
  live: { ts: number; hr: number | null; rr: number | null; pm25: number; co2: number }[];
  recording: { startTs: number } | null;
  toast: Toast | null;
  firmware: string | null;
}

interface Actions {
  set: (patch: Partial<Persisted & Runtime>) => void;
  setDevices: (patch: Partial<DeviceSettings>) => void;
  upsertSessions: (s: SleepSession[]) => void;
  replaceSessions: (s: SleepSession[]) => void;
  addMeasurement: (m: Omit<Measurement, 'id'>) => void;
  deleteMeasurement: (id: string) => void;
  addChat: (m: Omit<ChatMessage, 'id' | 'ts'>) => void;
  onTelemetry: (t: TelemetryMessage) => void;
  showToast: (text: string, kind?: Toast['kind']) => void;
  resetAll: () => void;
}

export type AppState = Persisted & Runtime & Actions;

const MAX_SESSIONS = 40;
const MAX_CHAT = 200;

const initialPersisted: Persisted = {
  initialized: false,
  profile: { name: '', sex: '' },
  thresholds: DEFAULT_THRESHOLDS,
  sessions: [],
  measurements: [],
  chat: [],
  devices: DEFAULT_DEVICES,
  scenario: 'normal',
  fastTime: false,
  forceNight: false,
  emergencyDismissed: '',
};

let toastSeq = 0;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      ...initialPersisted,
      connected: false,
      telemetry: null,
      live: [],
      recording: null,
      toast: null,
      firmware: null,

      set: (patch) => set(patch),
      setDevices: (patch) => set({ devices: { ...get().devices, ...patch } }),

      upsertSessions: (list) => {
        // ключ - id: сгенерированная ночь за ту же дату заменяется, записанная добавляется отдельно
        const byId = new Map(get().sessions.map((s) => [s.id, s]));
        for (const s of list) byId.set(s.id, s);
        const sessions = [...byId.values()].sort((a, b) => a.end - b.end).slice(-MAX_SESSIONS);
        set({ sessions });
      },
      replaceSessions: (list) => set({ sessions: [...list].sort((a, b) => a.end - b.end).slice(-MAX_SESSIONS) }),

      addMeasurement: (m) => set({ measurements: [...get().measurements, { ...m, id: uid() }].sort((a, b) => a.ts - b.ts) }),
      deleteMeasurement: (id) => set({ measurements: get().measurements.filter((m) => m.id !== id) }),

      addChat: (m) => set({ chat: [...get().chat, { ...m, id: uid(), ts: Date.now() }].slice(-MAX_CHAT) }),

      onTelemetry: (t) => {
        const live = [...get().live, { ts: t.ts * 1000, hr: t.hr_est, rr: t.rr_est, pm25: t.air.pm25, co2: t.air.co2 }].slice(-60);
        const patch: Partial<AppState> = { telemetry: t, live };
        // таймер сна на кровати выключил звук - отражаем это в настройках
        const d = get().devices;
        if (d.speaker.on && !t.devices.speaker.on && d.speaker.sleepTimerMin > 0) {
          patch.devices = { ...d, speaker: { ...d.speaker, on: false } };
        }
        // сценарий «отключение ко сну» закончился - подсветка выключена
        if (d.light.on && !t.devices.light.on && d.light.preset === 'sleep') {
          patch.devices = { ...(patch.devices ?? d), light: { ...d.light, on: false, preset: null } };
        }
        set(patch);
      },

      showToast: (text, kind = 'ok') => set({ toast: { id: ++toastSeq, text, kind } }),

      resetAll: () => set({ ...initialPersisted, initialized: true, live: [], recording: null }),
    }),
    {
      name: 'sleephub-v1',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      partialize: (s): Persisted => ({
        initialized: s.initialized,
        profile: s.profile,
        thresholds: s.thresholds,
        sessions: s.sessions,
        measurements: s.measurements,
        chat: s.chat,
        devices: s.devices,
        scenario: s.scenario,
        fastTime: s.fastTime,
        forceNight: s.forceNight,
        emergencyDismissed: s.emergencyDismissed,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Persisted>;
        return {
          ...current,
          ...p,
          thresholds: { ...DEFAULT_THRESHOLDS, ...p.thresholds },
          devices: { ...DEFAULT_DEVICES, ...p.devices },
        };
      },
    },
  ),
);
