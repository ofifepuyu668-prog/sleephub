/*
 * BedClient - сторона приложения в протоколе раздела 5.
 * Формирует команды CMD с уникальным id, ждёт ACK, раздаёт TELEMETRY и EVENT.
 * Работает поверх любого BedTransport: эмулятор сейчас, BLE/MQTT в версии 2.
 */
import type {
  AckMessage,
  BedToAppMessage,
  CommandMessage,
  CommandName,
  EventMessage,
  TelemetryMessage,
} from '../emulator/protocol';
import type { BedTransport } from '../emulator/transport';

export class BedClient {
  private seq = 0;
  private pending = new Map<string, { resolve: (a: AckMessage) => void; timer: ReturnType<typeof setTimeout> }>();
  private telemetryCbs = new Set<(t: TelemetryMessage) => void>();
  private eventCbs = new Set<(e: EventMessage) => void>();
  connected = false;

  constructor(readonly transport: BedTransport, private ackTimeoutMs = 3000) {
    transport.onMessage((raw) => this.dispatch(raw));
  }

  async connect() {
    await this.transport.connect();
    this.connected = true;
  }

  disconnect() {
    this.transport.disconnect();
    this.connected = false;
  }

  /** Отправить команду и дождаться ACK (или ошибки по таймауту). */
  send(cmd: CommandName, payload?: unknown): Promise<AckMessage> {
    const id = `msg-${++this.seq}`;
    const msg: CommandMessage = { id, type: 'CMD', cmd, ts: Math.floor(Date.now() / 1000), ...(payload !== undefined ? { payload } : {}) };
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ id, type: 'ACK', ok: false, err: 'TIMEOUT' });
      }, this.ackTimeoutMs);
      this.pending.set(id, { resolve, timer });
      try {
        this.transport.send(JSON.stringify(msg));
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ id, type: 'ACK', ok: false, err: e instanceof Error ? e.message : 'SEND_FAILED' });
      }
    });
  }

  onTelemetry(cb: (t: TelemetryMessage) => void) {
    this.telemetryCbs.add(cb);
    return () => this.telemetryCbs.delete(cb);
  }

  onEvent(cb: (e: EventMessage) => void) {
    this.eventCbs.add(cb);
    return () => this.eventCbs.delete(cb);
  }

  private dispatch(raw: string) {
    let msg: BedToAppMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === 'ACK') {
      const p = this.pending.get(msg.id);
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(msg.id);
        p.resolve(msg);
      }
    } else if (msg.type === 'TELEMETRY') this.telemetryCbs.forEach((cb) => cb(msg as TelemetryMessage));
    else if (msg.type === 'EVENT') this.eventCbs.forEach((cb) => cb(msg as EventMessage));
  }
}
