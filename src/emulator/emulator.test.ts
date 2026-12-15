import { describe, expect, it } from 'vitest';
import { BedEmulator } from './BedEmulator';
import { ALL_COMMANDS, type AckMessage, type BedToAppMessage, type CommandName, type TelemetryMessage } from './protocol';
import { seeded } from './random';

function setup() {
  const emu = new BedEmulator({ random: seeded(42), now: () => new Date('2026-12-15T23:30:00').getTime() });
  const inbox: BedToAppMessage[] = [];
  emu.attach((raw) => inbox.push(JSON.parse(raw)));
  let n = 0;
  const send = (cmd: CommandName, payload?: unknown): AckMessage => {
    const id = `msg-${++n}`;
    emu.receive(JSON.stringify({ id, type: 'CMD', cmd, ts: 0, payload }));
    const ack = inbox.find((m): m is AckMessage => m.type === 'ACK' && m.id === id);
    if (!ack) throw new Error('нет ACK на ' + cmd);
    return ack;
  };
  const lastTelemetry = () => [...inbox].reverse().find((m): m is TelemetryMessage => m.type === 'TELEMETRY')!;
  return { emu, inbox, send, lastTelemetry };
}

const VALID: Record<CommandName, unknown> = {
  GET_INFO: undefined,
  LIGHT_SET: { on: true, hex: 'FFAA33', brightness: 40 },
  LIGHT_SCENE: { scene: 'wake', duration_min: 15 },
  SPEAKER_SET: { on: true, volume: 30, track: 'rain', sleep_timer_min: 30 },
  PURIFIER_SET: { side: 'left', speed: 2, mode: 'auto' },
  SESSION_START: undefined,
  SESSION_STOP: undefined,
  GET_HISTORY: { from_ts: 0, to_ts: 2e9 },
  GET_THRESHOLDS: undefined,
  SET_THRESHOLDS: { pm25: 35, co2: 1000 },
};

describe('BedEmulator: протокол', () => {
  it('отвечает ACK ok на каждую команду из раздела 5.3', () => {
    const { send } = setup();
    for (const cmd of ALL_COMMANDS) {
      const ack = send(cmd, VALID[cmd]);
      expect(ack, cmd).toMatchObject({ type: 'ACK', ok: true, err: null });
    }
  });

  it('ACK с ошибкой на неверные данные и неизвестную команду', () => {
    const { send } = setup();
    expect(send('LIGHT_SET', { on: true, hex: 'zzz', brightness: 40 }).ok).toBe(false);
    expect(send('PURIFIER_SET', { side: 'left', speed: 5, mode: 'manual' }).ok).toBe(false);
    expect(send('SESSION_STOP').err).toBe('NO_SESSION');
    expect(send('FLY_TO_MOON' as CommandName).err).toBe('UNKNOWN_CMD');
  });

  it('GET_INFO возвращает версию прошивки и модули', () => {
    const { send } = setup();
    const ack = send('GET_INFO');
    expect(ack.data).toMatchObject({ firmware: expect.any(String), emulator: true });
  });

  it('телеметрия содержит поля протокола; пульс и дыхание только при присутствии', () => {
    const { emu, lastTelemetry } = setup();
    emu.world.setPresence(true);
    emu.tick(3);
    const t = lastTelemetry();
    for (const k of ['temp_room', 'air', 'hr_est', 'rr_est', 'presence', 'position', 'motion_index']) expect(t).toHaveProperty(k);
    expect(t.air).toHaveProperty('pm25');
    expect(t.air).toHaveProperty('co2');
    expect(t.hr_est).toBeGreaterThan(40);
    emu.world.setPresence(false);
    emu.tick(3);
    expect(lastTelemetry().hr_est).toBeNull();
    expect(lastTelemetry().rr_est).toBeNull();
  });

  it('BED_ENTER / BED_EXIT при смене присутствия', () => {
    const { emu, inbox } = setup();
    emu.world.setPresence(false);
    emu.world.setPresence(true);
    const events = inbox.filter((m) => m.type === 'EVENT').map((m) => (m as { event: string }).event);
    expect(events).toEqual(['BED_EXIT', 'BED_ENTER']);
  });
});

describe('BedEmulator: очистители', () => {
  it('включённый очиститель снижает PM2.5 и CO2', () => {
    const { emu, send, lastTelemetry } = setup();
    emu.world.setScenario('badAir');
    send('PURIFIER_SET', { side: 'left', speed: 0, mode: 'manual' });
    send('PURIFIER_SET', { side: 'right', speed: 0, mode: 'manual' });
    for (let i = 0; i < 200; i++) emu.tick(3);
    const dirty = lastTelemetry().air;
    expect(dirty.pm25).toBeGreaterThan(45);
    send('PURIFIER_SET', { side: 'left', speed: 3, mode: 'manual' });
    send('PURIFIER_SET', { side: 'right', speed: 3, mode: 'manual' });
    for (let i = 0; i < 200; i++) emu.tick(3);
    const clean = lastTelemetry().air;
    expect(clean.pm25).toBeLessThan(dirty.pm25 * 0.5);
    expect(clean.co2).toBeLessThan(dirty.co2 - 300);
  });

  it('авто-режим включается по порогу и в ночном режиме скорость не выше 1', () => {
    const { emu, send, lastTelemetry } = setup();
    send('PURIFIER_SET', { side: 'left', speed: 0, mode: 'auto' });
    send('PURIFIER_SET', { side: 'right', speed: 3, mode: 'night' });
    emu.tick(3);
    expect(lastTelemetry().devices.purifiers.left.actual_speed).toBe(0); // воздух чистый - авто выключен
    emu.world.setScenario('badAir');
    emu.tick(3);
    expect(lastTelemetry().air.pm25).toBeGreaterThan(50);
    const d = lastTelemetry().devices.purifiers;
    expect(d.left.actual_speed).toBeGreaterThanOrEqual(2);
    expect(d.right.actual_speed).toBe(1);
    // через несколько минут авто-режим очищает воздух ниже порога
    for (let i = 0; i < 80; i++) emu.tick(3);
    expect(lastTelemetry().air.pm25).toBeLessThan(35);
  });
});

describe('BedEmulator: сессия сна и устройства', () => {
  it('запись сессии и выгрузка через GET_HISTORY', () => {
    const { emu, send } = setup();
    emu.world.setTimeScale(60);
    const start = send('SESSION_START').data as { start_ts: number };
    for (let i = 0; i < 30; i++) emu.tick(1); // 30 симулированных минут
    const stop = send('SESSION_STOP').data as { end_ts: number; samples: number };
    expect(stop.samples).toBe(30);
    const hist = send('GET_HISTORY', { from_ts: start.start_ts, to_ts: stop.end_ts }).data as unknown[];
    expect(hist).toHaveLength(30);
  });

  it('таймер сна выключает звук', () => {
    const { emu, send, lastTelemetry } = setup();
    send('SPEAKER_SET', { on: true, volume: 30, track: 'rain', sleep_timer_min: 15 });
    emu.world.setTimeScale(60);
    for (let i = 0; i < 16; i++) emu.tick(1);
    expect(lastTelemetry().devices.speaker.on).toBe(false);
  });

  it('сценарий «плавное пробуждение» наращивает яркость', () => {
    const { emu, send, lastTelemetry } = setup();
    send('LIGHT_SCENE', { scene: 'wake', duration_min: 10 });
    emu.world.setTimeScale(60);
    emu.tick(1);
    const b1 = lastTelemetry().devices.light.brightness;
    for (let i = 0; i < 5; i++) emu.tick(1);
    expect(lastTelemetry().devices.light.brightness).toBeGreaterThan(b1);
  });
});
