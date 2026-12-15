/*
 * BedEmulator - программная модель контроллера умной кровати (ESP32 + датчики).
 *
 * ВАЖНО: эмулятор общается с приложением ТОЛЬКО сообщениями протокола из
 * раздела 5 ТЗ (см. protocol.ts): принимает JSON-строки CMD через receive()
 * и отдаёт JSON-строки ACK / TELEMETRY / EVENT через функцию attach().
 * Никаких прямых вызовов из интерфейса в эмулятор нет: между ними стоит
 * транспорт BedTransport (transport.ts). В версии 2 вместо эмулятора
 * будет настоящий ESP32, а приложение останется прежним.
 *
 * Единственное исключение - объект `world`: это «физический мир» вокруг
 * кровати (человек лёг/встал, в комнате накурено, пульс у человека высокий).
 * Его меняет только демо-панель, имитируя реальность, а не приложение.
 */
import type {
  AckMessage,
  AirReading,
  CommandMessage,
  DeviceInfo,
  DevicesState,
  HistoryPayload,
  HistorySample,
  LightPayload,
  LightScenePayload,
  PurifierPayload,
  PurifierThresholds,
  Side,
  SpeakerPayload,
  TelemetryMessage,
  EventMessage,
} from './protocol';
import { ALL_COMMANDS } from './protocol';
import { between, clamp, gauss, round1, type Rand } from './random';
import { buildStages, profileParams, sampleFor, type NightProfile, type SeriesProfile } from './nightGenerator';
import type { Stage } from '../types';

export type WorldScenario = 'normal' | 'highHr' | 'lowRr' | 'badAir';

const AIR_BASE: Record<'clean' | 'bad', { pm25: number; co2: number; voc: number }> = {
  clean: { pm25: 12, co2: 650, voc: 0.25 },
  bad: { pm25: 60, co2: 1400, voc: 0.9 },
};
const OUTDOOR_CO2 = 420;

export interface EmulatorOptions {
  random?: Rand;
  now?: () => number;
  /** Интервал телеметрии в реальном времени, мс. */
  intervalMs?: number;
}

export class BedEmulator {
  private out: (raw: string) => void = () => {};
  private timer: ReturnType<typeof setInterval> | null = null;
  private rand: Rand;
  private now: () => number;
  private intervalMs: number;

  // ---- физический мир ----
  private scenario: WorldScenario = 'normal';
  private presence: boolean;
  /** Во сколько раз симулированное время быстрее реального. */
  private timeScale = 1;

  // ---- состояние датчиков ----
  air: AirReading = { pm25: 12, co2: 650, voc: 0.25, humidity: 45 };
  private tempRoom = 21.5;
  private noise = { hr: 0, rr: 0, temp: 0 };
  private hr = 62;
  private rr = 14;
  private motion = 0.5;

  // ---- устройства ----
  private devices: DevicesState = {
    light: { on: false, hex: 'FFB46B', brightness: 20, scene: null },
    speaker: { on: false, volume: 25, track: 'white', sleep_timer_min: 0, timer_left_s: 0 },
    purifiers: {
      left: { side: 'left', speed: 0, mode: 'auto', actual_speed: 0 },
      right: { side: 'right', speed: 0, mode: 'auto', actual_speed: 0 },
    },
  };
  private scene: { kind: 'wake' | 'sleep'; from: number; to: number; elapsed: number; total: number } | null = null;
  private purifierThresholds: PurifierThresholds = { pm25: 35, co2: 1000 };

  // ---- запись сессии сна ----
  private session: {
    startTs: number; // секунды
    simElapsed: number; // симулированные секунды
    stages: Stage[];
    profile: SeriesProfile;
    samples: HistorySample[];
  } | null = null;

  constructor(opts: EmulatorOptions = {}) {
    this.rand = opts.random ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.intervalMs = opts.intervalMs ?? 3000;
    const h = new Date(this.now()).getHours();
    this.presence = h >= 22 || h < 8;
  }

  /** Подключить «радиоканал»: сюда эмулятор отдаёт исходящие сообщения. */
  attach(out: (raw: string) => void) {
    this.out = out;
  }

  powerOn() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(this.intervalMs / 1000), this.intervalMs);
    // первая телеметрия сразу, чтобы экран не был пустым
    setTimeout(() => this.emitTelemetry(), 0);
  }

  powerOff() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Физический мир (только для демо-панели). */
  readonly world = {
    setScenario: (s: WorldScenario) => {
      const wasBad = this.scenario === 'badAir';
      this.scenario = s;
      // для наглядности воздух меняется сразу (как будто открыли/закрыли окно на загруженную улицу)
      if (s === 'badAir') Object.assign(this.air, AIR_BASE.bad);
      else if (wasBad) Object.assign(this.air, AIR_BASE.clean);
      this.updatePurifiers();
    },
    getScenario: () => this.scenario,
    setPresence: (p: boolean) => this.setPresence(p),
    getPresence: () => this.presence,
    setTimeScale: (k: number) => {
      this.timeScale = k;
    },
    getTimeScale: () => this.timeScale,
  };

  private setPresence(p: boolean) {
    if (p === this.presence) return;
    this.presence = p;
    this.emit<EventMessage>({ type: 'EVENT', ts: this.sec(), event: p ? 'BED_ENTER' : 'BED_EXIT' });
  }

  private sec() {
    return Math.floor(this.now() / 1000);
  }

  private emit<T>(msg: T) {
    this.out(JSON.stringify(msg));
  }

  // ================= приём команд =================

  receive(raw: string) {
    let msg: CommandMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return; // мусор в канале игнорируется, как на реальном контроллере
    }
    if (msg?.type !== 'CMD' || typeof msg.id !== 'string') return;
    const ack = (ok: boolean, err: string | null = null, data?: unknown) =>
      this.emit<AckMessage>({ id: msg.id, type: 'ACK', ok, err, ...(data !== undefined ? { data } : {}) });

    if (!ALL_COMMANDS.includes(msg.cmd)) return ack(false, 'UNKNOWN_CMD');
    try {
      const data = this.handle(msg);
      ack(true, null, data);
    } catch (e) {
      ack(false, e instanceof Error ? e.message : 'ERROR');
    }
  }

  private handle(msg: CommandMessage): unknown {
    const p = (msg.payload ?? {}) as Record<string, unknown>;
    switch (msg.cmd) {
      case 'GET_INFO': {
        const info: DeviceInfo = {
          model: 'SleepHub-EMU',
          firmware: '1.0.0-emu',
          modules: ['piezo', 'capacitive', 'fiber', 'thermo', 'light', 'speaker', 'purifier_left', 'purifier_right'],
          power: 'сеть 220 В',
          emulator: true,
        };
        return info;
      }
      case 'LIGHT_SET': {
        const l = p as unknown as LightPayload;
        if (typeof l.on !== 'boolean') throw new Error('BAD_PAYLOAD');
        if (!/^[0-9a-f]{6}$/i.test(String(l.hex))) throw new Error('BAD_PAYLOAD');
        if (!(l.brightness >= 0 && l.brightness <= 100)) throw new Error('BAD_PAYLOAD');
        this.scene = null;
        this.devices.light = { on: l.on, hex: l.hex.toUpperCase(), brightness: Math.round(l.brightness), scene: null };
        return undefined;
      }
      case 'LIGHT_SCENE': {
        const s = p as unknown as LightScenePayload;
        const dur = Number(s.duration_min ?? 15);
        const light = this.devices.light;
        if (s.scene === 'nightlight') {
          this.scene = null;
          this.devices.light = { on: true, hex: 'FF9E57', brightness: 15, scene: 'nightlight' };
        } else if (s.scene === 'reading') {
          this.scene = null;
          this.devices.light = { on: true, hex: 'FFF1D6', brightness: 75, scene: 'reading' };
        } else if (s.scene === 'wake') {
          this.scene = { kind: 'wake', from: 0, to: 100, elapsed: 0, total: dur * 60 };
          this.devices.light = { on: true, hex: 'FFD98A', brightness: 0, scene: 'wake' };
        } else if (s.scene === 'sleep') {
          const from = light.on ? light.brightness : 30;
          this.scene = { kind: 'sleep', from, to: 0, elapsed: 0, total: dur * 60 };
          this.devices.light = { ...light, on: true, brightness: from, scene: 'sleep' };
        } else throw new Error('BAD_PAYLOAD');
        return undefined;
      }
      case 'SPEAKER_SET': {
        const s = p as unknown as SpeakerPayload;
        if (typeof s.on !== 'boolean' || !(s.volume >= 0 && s.volume <= 100)) throw new Error('BAD_PAYLOAD');
        if (!['white', 'pink', 'rain', 'ocean', 'music'].includes(s.track)) throw new Error('BAD_PAYLOAD');
        const timer = Number(s.sleep_timer_min ?? 0);
        const prev = this.devices.speaker;
        // таймер перезапускается только если изменилась его длительность или звук только что включили
        const restart = timer !== prev.sleep_timer_min || (s.on && !prev.on);
        this.devices.speaker = {
          on: s.on,
          volume: Math.round(s.volume),
          track: s.track,
          sleep_timer_min: timer,
          timer_left_s: s.on && timer > 0 ? (restart ? timer * 60 : prev.timer_left_s) : 0,
          alarm: s.alarm ?? prev.alarm,
        };
        return undefined;
      }
      case 'PURIFIER_SET': {
        const s = p as unknown as PurifierPayload;
        if (s.side !== 'left' && s.side !== 'right') throw new Error('BAD_PAYLOAD');
        if (!['manual', 'auto', 'night'].includes(s.mode)) throw new Error('BAD_PAYLOAD');
        if (!(Number.isInteger(s.speed) && s.speed >= 0 && s.speed <= 3)) throw new Error('BAD_PAYLOAD');
        const cur = this.devices.purifiers[s.side];
        this.devices.purifiers[s.side] = { side: s.side, speed: s.speed, mode: s.mode, actual_speed: cur.actual_speed };
        this.updatePurifiers();
        return undefined;
      }
      case 'GET_THRESHOLDS':
        return { ...this.purifierThresholds };
      case 'SET_THRESHOLDS': {
        const t = p as unknown as PurifierThresholds;
        if (!(t.pm25 > 0 && t.co2 > 0)) throw new Error('BAD_PAYLOAD');
        this.purifierThresholds = { pm25: t.pm25, co2: t.co2 };
        this.updatePurifiers();
        return undefined;
      }
      case 'SESSION_START': {
        this.setPresence(true);
        this.session = {
          startTs: this.sec(),
          simElapsed: 0,
          stages: buildStages(9 * 60, this.rand),
          profile: this.seriesProfile(),
          samples: [],
        };
        return { start_ts: this.session.startTs };
      }
      case 'SESSION_STOP': {
        if (!this.session) throw new Error('NO_SESSION');
        const s = this.session;
        this.session = null;
        return { start_ts: s.startTs, end_ts: s.startTs + Math.round(s.simElapsed), samples: s.samples.length };
      }
      case 'GET_HISTORY': {
        const h = p as unknown as HistoryPayload;
        return this.history.filter((x) => x.ts >= h.from_ts && x.ts <= h.to_ts);
      }
    }
    return undefined;
  }

  /** Буфер сэмплов последних сессий (как кольцевой буфер контроллера). */
  private history: HistorySample[] = [];

  private nightProfile(): NightProfile {
    return this.scenario === 'highHr' ? 'highHr' : this.scenario === 'lowRr' ? 'lowRr' : 'normal';
  }

  private seriesProfile(): SeriesProfile {
    return profileParams(this.nightProfile(), this.rand);
  }

  private live: { prof: NightProfile; p: SeriesProfile } | null = null;
  private level = { hr: 62, rr: 14 };

  /** Профиль человека вне записи сессии (кэшируется, пока не сменится сценарий). */
  private liveProfile(): SeriesProfile {
    const prof = this.nightProfile();
    if (!this.live || this.live.prof !== prof) this.live = { prof, p: this.seriesProfile() };
    return this.live.p;
  }

  // ================= физика =================

  private updatePurifiers() {
    const { pm25, co2 } = this.air;
    const thr = this.purifierThresholds;
    for (const side of ['left', 'right'] as Side[]) {
      const p = this.devices.purifiers[side];
      if (p.mode === 'manual') p.actual_speed = p.speed;
      else if (p.mode === 'night') p.actual_speed = Math.min(p.speed, 1);
      else {
        // авто: включение по порогам, выключение с гистерезисом
        if (pm25 > thr.pm25 || co2 > thr.co2) {
          p.actual_speed = pm25 > thr.pm25 * 1.6 || co2 > thr.co2 * 1.3 ? 3 : 2;
        } else if (pm25 < thr.pm25 * 0.8 && co2 < thr.co2 * 0.9) {
          p.actual_speed = 0;
        }
      }
    }
  }

  /** Продвинуть мир на dtReal секунд реального времени и отправить телеметрию. */
  tick(dtReal: number) {
    const dt = dtReal * this.timeScale; // симулированные секунды
    const k = Math.min(1, dt / 60); // доля «минуты» - скорость процессов

    // ---- воздух: приток из комнаты к базовому уровню, очистка пропорционально скорости ----
    const base = AIR_BASE[this.scenario === 'badAir' ? 'bad' : 'clean'];
    const speed = this.devices.purifiers.left.actual_speed + this.devices.purifiers.right.actual_speed;
    const a = this.air;
    a.pm25 += (0.06 * (base.pm25 - a.pm25) - 0.035 * speed * a.pm25) * k * 4 + gauss(this.rand, 0.3);
    a.co2 += (0.06 * (base.co2 - a.co2) - 0.025 * speed * (a.co2 - OUTDOOR_CO2)) * k * 4 + gauss(this.rand, 4);
    a.voc += (0.06 * (base.voc - a.voc) - 0.03 * speed * a.voc) * k * 4;
    a.humidity += 0.05 * (45 - a.humidity) * k + gauss(this.rand, 0.15);
    a.pm25 = clamp(a.pm25, 1, 500);
    a.co2 = clamp(a.co2, 400, 5000);
    a.voc = clamp(a.voc, 0.01, 10);
    a.humidity = clamp(a.humidity, 20, 80);
    this.updatePurifiers();

    // ---- температура в комнате ----
    this.noise.temp += -0.1 * this.noise.temp + gauss(this.rand, 0.03);
    this.tempRoom = 21.5 + this.noise.temp;

    // ---- человек ----
    this.noise.hr += -0.2 * this.noise.hr + gauss(this.rand, 0.8);
    this.noise.rr += -0.2 * this.noise.rr + gauss(this.rand, 0.15);
    if (this.session) {
      const s = this.session;
      const before = Math.floor(s.simElapsed / 60);
      s.simElapsed += dt;
      const after = Math.floor(s.simElapsed / 60);
      let sample = this.personSample(s.stages[Math.min(before, s.stages.length - 1)], s.profile);
      for (let m = before; m < after; m++) {
        const st = s.stages[Math.min(m, s.stages.length - 1)];
        sample = this.personSample(st, s.profile);
        const rec = { ts: s.startTs + (m + 1) * 60, ...sample };
        s.samples.push(rec);
        this.history.push(rec);
      }
      this.hr = sample.hr;
      this.rr = sample.rr;
      this.motion = sample.motion;
      if (this.history.length > 12 * 60) this.history.splice(0, this.history.length - 12 * 60);
    } else {
      // человек лежит спокойно: уровень плавно тянется к норме сценария
      const target = this.liveProfile();
      this.level.hr += (target.hrBase - this.level.hr) * 0.25;
      this.level.rr += (target.rrBase - this.level.rr) * 0.25;
      this.hr = Math.round(this.level.hr + this.noise.hr);
      this.rr = round1(clamp(this.level.rr + this.noise.rr, 4, 40));
      this.motion = round1(between(this.rand, 0.4, 1.6));
    }

    // ---- сценарии освещения ----
    if (this.scene) {
      const sc = this.scene;
      sc.elapsed += dt;
      const t = clamp(sc.elapsed / sc.total, 0, 1);
      this.devices.light.brightness = Math.round(sc.from + (sc.to - sc.from) * t);
      if (t >= 1) {
        if (sc.kind === 'sleep') this.devices.light = { ...this.devices.light, on: false, scene: null, brightness: sc.from };
        else this.devices.light.scene = null;
        this.scene = null;
      }
    }

    // ---- таймер сна колонок ----
    const sp = this.devices.speaker;
    if (sp.on && sp.timer_left_s > 0) {
      sp.timer_left_s = Math.max(0, sp.timer_left_s - dt);
      if (sp.timer_left_s === 0) sp.on = false;
    }

    this.emitTelemetry();
  }

  private personSample(stage: Stage, profile: SeriesProfile) {
    return sampleFor(stage, profile, { hr: this.noise.hr, rr: this.noise.rr }, this.rand);
  }

  telemetry(): TelemetryMessage {
    const present = this.presence;
    const map = new Uint8Array(12).map(() => (present ? Math.floor(between(this.rand, 20, 200)) : 0));
    return {
      type: 'TELEMETRY',
      ts: this.sec(),
      temp_room: round1(this.tempRoom),
      temp_bed: round1(present ? 33.8 + this.noise.temp * 2 : this.tempRoom + 0.4),
      air: {
        pm25: Math.round(this.air.pm25),
        co2: Math.round(this.air.co2),
        voc: Math.round(this.air.voc * 100) / 100,
        humidity: Math.round(this.air.humidity),
      },
      hr_est: present ? this.hr : null,
      rr_est: present ? this.rr : null,
      presence: present,
      position: present ? 'center' : 'none',
      fiber_map_b64: btoa(String.fromCharCode(...map)),
      motion_index: present ? this.motion : 0,
      session_active: !!this.session,
      devices: JSON.parse(JSON.stringify(this.devices)),
    };
  }

  private emitTelemetry() {
    this.emit(this.telemetry());
  }
}
