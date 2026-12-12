import { createBackgroundInterval } from '../utils/backgroundTimer';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface MqttWillOptions {
  topic: string;
  payload: Uint8Array;
  retain?: boolean;
}

export interface MiniMqttConnectOptions {
  url: string;
  clientId: string;
  keepAliveSec?: number;
  connectTimeoutMs?: number;
  will?: MqttWillOptions;
  onMessage: (topic: string, payload: Uint8Array) => void;
  onClose: (reason: string) => void;
}

function encodeVarInt(len: number): Uint8Array {
  const bytes: number[] = [];
  let value = len;
  do {
    let digit = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) digit |= 0x80;
    bytes.push(digit);
  } while (value > 0);
  return new Uint8Array(bytes);
}

function encodeUtf8String(str: string): Uint8Array {
  const bytes = textEncoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeBinaryField(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(2 + data.length);
  out[0] = (data.length >> 8) & 0xff;
  out[1] = data.length & 0xff;
  out.set(data, 2);
  return out;
}

function concatUint8(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildPacket(firstByte: number, body: Uint8Array): Uint8Array {
  const varLen = encodeVarInt(body.length);
  const out = new Uint8Array(1 + varLen.length + body.length);
  out[0] = firstByte;
  out.set(varLen, 1);
  out.set(body, 1 + varLen.length);
  return out;
}

/**
 * Client MQTT 3.1.1 minimal sur WebSocket sécurisé (WSS) pour navigateur,
 * sans aucune dépendance Node (`Buffer`) ni paquet npm supplémentaire.
 */
export class MiniMqttClient {
  private ws: WebSocket | null = null;
  private rxBuffer: Uint8Array = new Uint8Array(0);
  private nextPacketId = 1;
  private keepAliveStop: (() => void) | null = null;
  private pendingSubscribes = new Map<number, { resolve: () => void; timer: number }>();
  private closed = false;
  private manualClose = false;
  private readonly opts: MiniMqttConnectOptions;

  constructor(opts: MiniMqttConnectOptions) {
    this.opts = opts;
  }

  public isOpen(): boolean {
    return !this.closed && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public connect(): Promise<void> {
    const keepAliveSec = this.opts.keepAliveSec ?? 120;
    const connectTimeoutMs = this.opts.connectTimeoutMs ?? 5000;

    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.close(false);
        reject(new Error(message));
      };

      const timer = window.setTimeout(() => {
        fail(`Délai dépassé lors de la connexion au relais ${this.opts.url}`);
      }, connectTimeoutMs);

      let ws: WebSocket;
      try {
        ws = new WebSocket(this.opts.url, ['mqtt']);
        ws.binaryType = 'arraybuffer';
        this.ws = ws;
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Erreur ouverture WebSocket.');
        return;
      }

      ws.onopen = () => {
        let connectFlags = 0x02; // Clean session
        const payloadParts: Uint8Array[] = [encodeUtf8String(this.opts.clientId)];

        if (this.opts.will) {
          connectFlags |= 0x04;
          if (this.opts.will.retain) {
            connectFlags |= 0x20;
          }
          payloadParts.push(encodeUtf8String(this.opts.will.topic));
          payloadParts.push(encodeBinaryField(this.opts.will.payload));
        }

        const varHeader = concatUint8([
          encodeUtf8String('MQTT'),
          new Uint8Array([4, connectFlags, (keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]),
        ]);

        const connectPkt = buildPacket(0x10, concatUint8([varHeader, ...payloadParts]));
        ws.send(connectPkt);
      };

      ws.onmessage = (ev: MessageEvent) => {
        if (!(ev.data instanceof ArrayBuffer)) return;
        const incoming = new Uint8Array(ev.data);
        this.rxBuffer = concatUint8([this.rxBuffer, incoming]);

        this.drainPackets((packetType, flags, body) => {
          if (packetType === 2) {
            // CONNACK
            const returnCode = body[1] ?? 1;
            if (returnCode !== 0) {
              fail(`Connexion MQTT refusée (code ${returnCode}).`);
              return;
            }
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              this.startKeepAlive(keepAliveSec);
              resolve();
            }
          } else if (packetType === 9) {
            // SUBACK
            if (body.length >= 2) {
              const pid = (body[0] << 8) | body[1];
              const pending = this.pendingSubscribes.get(pid);
              if (pending) {
                this.pendingSubscribes.delete(pid);
                window.clearTimeout(pending.timer);
                pending.resolve();
              }
            }
          } else if (packetType === 3) {
            // PUBLISH
            if (body.length < 2) return;
            const topicLen = (body[0] << 8) | body[1];
            if (2 + topicLen > body.length) return;
            const topic = textDecoder.decode(body.subarray(2, 2 + topicLen));
            const qos = (flags >> 1) & 0x03;
            let payloadOffset = 2 + topicLen;
            if (qos > 0) {
              if (payloadOffset + 2 > body.length) return;
              const pidHi = body[payloadOffset];
              const pidLo = body[payloadOffset + 1];
              payloadOffset += 2;
              if (qos === 1 && this.isOpen()) {
                // PUBACK
                this.ws!.send(new Uint8Array([0x40, 0x02, pidHi, pidLo]));
              }
            }
            this.opts.onMessage(topic, body.subarray(payloadOffset));
          }
        });
      };

      ws.onerror = () => {
        if (!settled) {
          fail(`Erreur WebSocket sur ${this.opts.url}`);
        }
      };

      ws.onclose = () => {
        if (!settled) {
          fail(`Fermeture prématurée sur ${this.opts.url}`);
          return;
        }
        const wasManual = this.manualClose;
        this.cleanupInternal();
        if (!wasManual) {
          this.opts.onClose(`Connexion interrompue avec le relais ${this.opts.url}`);
        }
      };
    });
  }

  public subscribe(topics: string[]): Promise<void> {
    if (!this.isOpen() || topics.length === 0) {
      return Promise.resolve();
    }

    const pid = this.allocatePacketId();
    const parts: Uint8Array[] = [new Uint8Array([(pid >> 8) & 0xff, pid & 0xff])];
    for (const topic of topics) {
      parts.push(encodeUtf8String(topic));
      parts.push(new Uint8Array([0x00])); // QoS 0
    }

    const pkt = buildPacket(0x82, concatUint8(parts));
    this.ws!.send(pkt);

    return new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        this.pendingSubscribes.delete(pid);
        resolve();
      }, 3000);
      this.pendingSubscribes.set(pid, { resolve, timer });
    });
  }

  public publish(topic: string, payload: Uint8Array, retain = false): boolean {
    if (!this.isOpen()) return false;
    const body = concatUint8([encodeUtf8String(topic), payload]);
    const header = retain ? 0x31 : 0x30; // QoS 0
    this.ws!.send(buildPacket(header, body));
    return true;
  }

  public close(sendDisconnect = true): void {
    this.manualClose = true;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && sendDisconnect) {
      try {
        this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
      } catch {
        // Ignorer
      }
    }
    if (this.ws) {
      try {
        this.ws.close(1000);
      } catch {
        // Ignorer
      }
    }
    this.cleanupInternal();
  }

  private allocatePacketId(): number {
    const id = this.nextPacketId;
    this.nextPacketId = id >= 65535 ? 1 : id + 1;
    return id;
  }

  private startKeepAlive(keepAliveSec: number): void {
    if (this.keepAliveStop !== null) {
      this.keepAliveStop();
      this.keepAliveStop = null;
    }
    const intervalMs = Math.min(25000, Math.max(4000, Math.round(keepAliveSec * 550)));
    this.keepAliveStop = createBackgroundInterval(() => {
      if (this.isOpen()) {
        try {
          this.ws!.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
        } catch {
          // Ignorer
        }
      }
    }, intervalMs);
  }

  private cleanupInternal(): void {
    this.closed = true;
    if (this.keepAliveStop !== null) {
      this.keepAliveStop();
      this.keepAliveStop = null;
    }
    for (const pending of this.pendingSubscribes.values()) {
      window.clearTimeout(pending.timer);
      pending.resolve();
    }
    this.pendingSubscribes.clear();
    this.ws = null;
    this.rxBuffer = new Uint8Array(0);
  }

  private drainPackets(
    onPacket: (packetType: number, flags: number, body: Uint8Array) => void
  ): void {
    while (this.rxBuffer.length >= 2) {
      const firstByte = this.rxBuffer[0];
      const packetType = (firstByte >> 4) & 0x0f;
      const flags = firstByte & 0x0f;

      let multiplier = 1;
      let remLen = 0;
      let idx = 1;
      let headerComplete = false;

      while (idx < this.rxBuffer.length && idx <= 4) {
        const encodedByte = this.rxBuffer[idx++];
        remLen += (encodedByte & 127) * multiplier;
        multiplier *= 128;
        if ((encodedByte & 128) === 0) {
          headerComplete = true;
          break;
        }
      }

      if (!headerComplete || idx + remLen > this.rxBuffer.length) {
        break;
      }

      const body = this.rxBuffer.subarray(idx, idx + remLen);
      this.rxBuffer = this.rxBuffer.subarray(idx + remLen);
      onPacket(packetType, flags, body);
    }
  }
}
