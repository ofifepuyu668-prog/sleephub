/*
 * Слой транспорта между приложением и кроватью.
 *
 * Приложение знает только интерфейс BedTransport: «отправить строку JSON» и
 * «получать строки JSON». Что стоит по ту сторону - решает конкретная реализация:
 *
 *   версия 1: EmulatorTransport  -> BedEmulator в этой же вкладке браузера;
 *   версия 2: BleTransport       -> ESP32 по Web Bluetooth / flutter_blue_plus
 *             (Write в характеристику 0000FE96, Notify из 0000FE97);
 *             MqttTransport      -> ESP32 по Wi-Fi через MQTT over TLS.
 *
 * Чтобы перейти на настоящую кровать, достаточно написать новый класс,
 * реализующий BedTransport, и передать его в BedClient (src/bed/client.ts).
 * Остальной код приложения менять не нужно.
 */
import type { BedEmulator } from './BedEmulator';

export interface BedTransport {
  /** Короткое имя для интерфейса: «эмулятор», «BLE», «Wi-Fi». */
  readonly label: string;
  connect(): Promise<void>;
  disconnect(): void;
  /** Отправить одно сообщение протокола (JSON-строка UTF-8). */
  send(raw: string): void;
  /** Подписка на входящие сообщения (ACK, TELEMETRY, EVENT). Возвращает функцию отписки. */
  onMessage(cb: (raw: string) => void): () => void;
}

/**
 * Транспорт к эмулятору. Сообщения сериализуются в строку и доставляются
 * асинхронно с небольшой задержкой - как по радиоканалу.
 */
export class EmulatorTransport implements BedTransport {
  readonly label = 'эмулятор';
  private listeners = new Set<(raw: string) => void>();
  private connected = false;

  constructor(private emulator: BedEmulator, private latencyMs = 120) {
    emulator.attach((raw) => {
      if (!this.connected) return;
      setTimeout(() => this.listeners.forEach((l) => l(raw)), this.latencyMs);
    });
  }

  async connect(): Promise<void> {
    this.connected = true;
    this.emulator.powerOn();
  }

  disconnect(): void {
    this.connected = false;
    this.emulator.powerOff();
  }

  send(raw: string): void {
    if (!this.connected) throw new Error('Нет связи с кроватью');
    setTimeout(() => this.emulator.receive(raw), this.latencyMs);
  }

  onMessage(cb: (raw: string) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
