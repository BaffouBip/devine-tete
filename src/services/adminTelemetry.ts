import type { AdminRoomSnapshot } from '../types/game';
import { decryptAsAdmin, encryptForAdmin } from '../utils/adminCrypto';
import { MiniMqttClient } from './miniMqttClient';
import { MQTT_WSS_BROKERS } from './mqttRelayTransport';

const ADMIN_LIVE_TOPIC = 'dt2/admin-v1/live';
const ADMIN_CMD_TOPIC = 'dt2/admin-v1/cmd';

const CHUNK_SINGLE = 0x01;
const CHUNK_PART = 0x02;
const CHUNK_SIZE = 20 * 1024;
const CHUNK_EXPIRY_MS = 15000;
const HEARTBEAT_INTERVAL_MS = 12000;
const STALE_ROOM_MS = 38000;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

type AdminEnvelope =
  | { kind: 'SNAPSHOT'; snapshot: AdminRoomSnapshot }
  | { kind: 'HEARTBEAT'; roomCode: string; ts: number }
  | { kind: 'ROOM_CLOSED'; roomCode: string };

interface AdminCmd {
  type: 'SYNC_ALL';
}

interface ChunkAccumulator {
  total: number;
  parts: Map<number, Uint8Array>;
  createdAt: number;
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function encodeSingleAdminChunk(envelope: AdminEnvelope): Promise<Uint8Array> {
  const encrypted = await encryptForAdmin(JSON.stringify(envelope));
  const out = new Uint8Array(1 + encrypted.length);
  out[0] = CHUNK_SINGLE;
  out.set(encrypted, 1);
  return out;
}

function publishEncryptedChunked(
  clients: Array<MiniMqttClient | null>,
  topic: string,
  encrypted: Uint8Array
): void {
  const openClients = clients.filter((c): c is MiniMqttClient => c !== null && c.isOpen());
  if (openClients.length === 0) return;

  if (encrypted.length <= CHUNK_SIZE) {
    const single = new Uint8Array(1 + encrypted.length);
    single[0] = CHUNK_SINGLE;
    single.set(encrypted, 1);
    for (const c of openClients) {
      c.publish(topic, single);
    }
    return;
  }

  const total = Math.ceil(encrypted.length / CHUNK_SIZE);
  const msgId = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(msgId);
  }

  for (let idx = 0; idx < total; idx++) {
    const start = idx * CHUNK_SIZE;
    const end = Math.min(encrypted.length, start + CHUNK_SIZE);
    const slice = encrypted.subarray(start, end);

    const part = new Uint8Array(13 + slice.length);
    part[0] = CHUNK_PART;
    part.set(msgId, 1);
    part[9] = (idx >> 8) & 0xff;
    part[10] = idx & 0xff;
    part[11] = (total >> 8) & 0xff;
    part[12] = total & 0xff;
    part.set(slice, 13);

    for (const c of openClients) {
      if (c.isOpen()) {
        c.publish(topic, part);
      }
    }
  }
}

/**
 * Émetteur côté Hôte : publie les instantanés de la salle chiffrés par la clé publique Admin.
 */
export class AdminTelemetryPublisher {
  private clients: Array<MiniMqttClient | null> = [];
  private roomCode = '';
  private stopped = false;
  private getLatestSnapshot: (() => AdminRoomSnapshot | null) | null = null;
  private sendQueue: Promise<void> = Promise.resolve();
  private heartbeatTimer: number | null = null;
  private unloadHandler: (() => void) | null = null;

  public async start(
    roomCode: string,
    getLatestSnapshot: () => AdminRoomSnapshot | null
  ): Promise<void> {
    this.stop();
    this.stopped = false;
    this.roomCode = roomCode;
    this.getLatestSnapshot = getLatestSnapshot;
    this.clients = MQTT_WSS_BROKERS.map(() => null);
    this.registerUnloadCleanup();

    let willPayload: Uint8Array;
    try {
      willPayload = await encodeSingleAdminChunk({
        kind: 'ROOM_CLOSED',
        roomCode,
      });
    } catch {
      return;
    }

    if (this.stopped) return;

    const connectBroker = async (index: number, url: string) => {
      const client = new MiniMqttClient({
        url,
        clientId: `dtap_${randomHex(6)}`,
        keepAliveSec: 15,
        connectTimeoutMs: 6000,
        will: {
          topic: ADMIN_LIVE_TOPIC,
          payload: willPayload,
        },
        onMessage: (topic, raw) => {
          if (this.stopped || topic !== ADMIN_CMD_TOPIC) return;
          try {
            const cmd = JSON.parse(textDecoder.decode(raw)) as Partial<AdminCmd>;
            if (cmd.type === 'SYNC_ALL') {
              const snap = this.getLatestSnapshot?.();
              if (snap) {
                this.publishSnapshot(snap);
              }
            }
          } catch {
            // Ignorer
          }
        },
        onClose: () => {
          if (this.stopped) return;
          this.clients[index] = null;
          window.setTimeout(() => {
            if (!this.stopped) {
              void connectBroker(index, url);
            }
          }, 3000);
        },
      });

      try {
        await client.connect();
        if (this.stopped) {
          client.close(true);
          return;
        }
        await client.subscribe([ADMIN_CMD_TOPIC]);
        if (this.stopped) {
          client.close(true);
          return;
        }
        this.clients[index] = client;

        // Envoie immédiatement l'état courant dès connexion du broker
        const snap = this.getLatestSnapshot?.();
        if (snap) {
          this.publishSnapshot(snap);
        }
      } catch {
        // Reconnexion silencieuse si besoin
      }
    };

    void Promise.all(MQTT_WSS_BROKERS.map((url, idx) => connectBroker(idx, url)));

    this.heartbeatTimer = window.setInterval(() => {
      if (this.stopped || !this.roomCode) return;
      this.enqueueEnvelope({
        kind: 'HEARTBEAT',
        roomCode: this.roomCode,
        ts: Date.now(),
      });
    }, HEARTBEAT_INTERVAL_MS);
  }

  public publishSnapshot(snapshot: AdminRoomSnapshot): void {
    if (this.stopped) return;
    this.enqueueEnvelope({ kind: 'SNAPSHOT', snapshot });
  }

  public stop(): void {
    const wasStopped = this.stopped;
    this.stopped = true;
    this.unregisterUnloadCleanup();

    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    const prevClients = [...this.clients];
    const prevRoomCode = this.roomCode;
    this.clients = [];
    this.getLatestSnapshot = null;

    if (!wasStopped && prevRoomCode && prevClients.some((c) => c?.isOpen())) {
      void encodeSingleAdminChunk({ kind: 'ROOM_CLOSED', roomCode: prevRoomCode })
        .then((pkt) => {
          for (const c of prevClients) {
            if (c?.isOpen()) {
              c.publish(ADMIN_LIVE_TOPIC, pkt);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          for (const c of prevClients) {
            c?.close(true);
          }
        });
    } else {
      for (const c of prevClients) {
        c?.close(true);
      }
    }
  }

  private enqueueEnvelope(envelope: AdminEnvelope): void {
    this.sendQueue = this.sendQueue.then(async () => {
      if (this.stopped) return;
      try {
        const encrypted = await encryptForAdmin(JSON.stringify(envelope));
        if (this.stopped) return;
        publishEncryptedChunked(this.clients, ADMIN_LIVE_TOPIC, encrypted);
      } catch {
        // Ne jamais perturber la partie si l'envoi télémétrie échoue
      }
    });
  }

  private registerUnloadCleanup(): void {
    this.unregisterUnloadCleanup();
    if (typeof window === 'undefined') return;
    this.unloadHandler = () => {
      this.stop();
    };
    window.addEventListener('beforeunload', this.unloadHandler);
    window.addEventListener('pagehide', this.unloadHandler);
  }

  private unregisterUnloadCleanup(): void {
    if (typeof window === 'undefined' || !this.unloadHandler) return;
    window.removeEventListener('beforeunload', this.unloadHandler);
    window.removeEventListener('pagehide', this.unloadHandler);
    this.unloadHandler = null;
  }
}

export interface AdminSubscriberCallbacks {
  onRoomUpdate: (snapshot: AdminRoomSnapshot) => void;
  onRoomHeartbeat: (roomCode: string, ts: number) => void;
  onRoomClosed: (roomCode: string) => void;
  onConnectionStatus: (connectedCount: number, totalBrokers: number) => void;
}

/**
 * Récepteur côté Panel Admin : s'abonne au flux chiffré et déchiffre via la clé privée RSA-OAEP.
 */
export class AdminTelemetrySubscriber {
  private clients: Array<MiniMqttClient | null> = [];
  private stopped = false;
  private privateKey: CryptoKey | null = null;
  private callbacks: AdminSubscriberCallbacks | null = null;

  private chunkBuffers = new Map<string, ChunkAccumulator>();
  private lastSnapshotTs = new Map<string, number>();
  private lastAliveTs = new Map<string, number>();
  private sweeperTimer: number | null = null;
  private followUpSyncTimer: number | null = null;

  public start(privateKey: CryptoKey, callbacks: AdminSubscriberCallbacks): void {
    this.stop();
    this.stopped = false;
    this.privateKey = privateKey;
    this.callbacks = callbacks;
    this.clients = MQTT_WSS_BROKERS.map(() => null);
    this.notifyStatus();

    const connectBroker = async (index: number, url: string) => {
      const client = new MiniMqttClient({
        url,
        clientId: `dtas_${randomHex(6)}`,
        keepAliveSec: 15,
        connectTimeoutMs: 6000,
        onMessage: (topic, raw) => {
          if (this.stopped || topic !== ADMIN_LIVE_TOPIC) return;
          void this.handleIncomingFrame(index, raw);
        },
        onClose: () => {
          if (this.stopped) return;
          this.clients[index] = null;
          this.notifyStatus();
          window.setTimeout(() => {
            if (!this.stopped) {
              void connectBroker(index, url);
            }
          }, 2500);
        },
      });

      try {
        await client.connect();
        if (this.stopped) {
          client.close(true);
          return;
        }
        await client.subscribe([ADMIN_LIVE_TOPIC]);
        if (this.stopped) {
          client.close(true);
          return;
        }
        this.clients[index] = client;
        this.notifyStatus();

        // Demande immédiate de synchronisation à tous les hôtes en cours
        this.publishSyncCmd(client);
      } catch {
        this.notifyStatus();
      }
    };

    void Promise.all(MQTT_WSS_BROKERS.map((url, idx) => connectBroker(idx, url)));

    this.followUpSyncTimer = window.setTimeout(() => {
      if (!this.stopped) {
        this.requestSync();
      }
    }, 1500);

    this.sweeperTimer = window.setInterval(() => {
      const now = Date.now();
      for (const [roomCode, lastTs] of Array.from(this.lastAliveTs.entries())) {
        if (now - lastTs > STALE_ROOM_MS) {
          this.lastAliveTs.delete(roomCode);
          this.lastSnapshotTs.delete(roomCode);
          this.callbacks?.onRoomClosed(roomCode);
        }
      }
    }, 10000);
  }

  public requestSync(): void {
    if (this.stopped) return;
    for (const c of this.clients) {
      if (c?.isOpen()) {
        this.publishSyncCmd(c);
      }
    }
  }

  public stop(): void {
    this.stopped = true;
    if (this.sweeperTimer !== null) {
      window.clearInterval(this.sweeperTimer);
      this.sweeperTimer = null;
    }
    if (this.followUpSyncTimer !== null) {
      window.clearTimeout(this.followUpSyncTimer);
      this.followUpSyncTimer = null;
    }
    for (const c of this.clients) {
      c?.close(true);
    }
    this.clients = [];
    this.chunkBuffers.clear();
    this.lastSnapshotTs.clear();
    this.lastAliveTs.clear();
    this.privateKey = null;
    this.callbacks = null;
  }

  private publishSyncCmd(client: MiniMqttClient): void {
    if (!client.isOpen()) return;
    client.publish(ADMIN_CMD_TOPIC, textEncoder.encode(JSON.stringify({ type: 'SYNC_ALL' })));
  }

  private notifyStatus(): void {
    const count = this.clients.filter((c) => c !== null && c.isOpen()).length;
    this.callbacks?.onConnectionStatus(count, MQTT_WSS_BROKERS.length);
  }

  private async handleIncomingFrame(brokerIndex: number, raw: Uint8Array): Promise<void> {
    if (this.stopped || !this.privateKey || raw.length < 2) return;

    let encryptedBytes: Uint8Array | null = null;
    const kind = raw[0];

    if (kind === CHUNK_SINGLE) {
      encryptedBytes = raw.subarray(1);
    } else if (kind === CHUNK_PART) {
      if (raw.length < 14) return;
      const msgIdHex = Array.from(raw.subarray(1, 9))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const idx = (raw[9] << 8) | raw[10];
      const total = (raw[11] << 8) | raw[12];
      if (total <= 0 || total > 128 || idx >= total) return;

      const key = `${brokerIndex}:${msgIdHex}`;
      let acc = this.chunkBuffers.get(key);
      if (!acc) {
        acc = { total, parts: new Map(), createdAt: Date.now() };
        this.chunkBuffers.set(key, acc);
      }
      acc.parts.set(idx, new Uint8Array(raw.subarray(13)));

      if (acc.parts.size < acc.total) {
        this.pruneExpiredChunks();
        return;
      }

      this.chunkBuffers.delete(key);
      let totalLen = 0;
      for (let i = 0; i < acc.total; i++) {
        const p = acc.parts.get(i);
        if (!p) return;
        totalLen += p.length;
      }
      encryptedBytes = new Uint8Array(totalLen);
      let offset = 0;
      for (let i = 0; i < acc.total; i++) {
        const p = acc.parts.get(i)!;
        encryptedBytes.set(p, offset);
        offset += p.length;
      }
    } else {
      return;
    }

    const jsonText = await decryptAsAdmin(this.privateKey, encryptedBytes);
    if (!jsonText || this.stopped) return;

    let envelope: AdminEnvelope;
    try {
      envelope = JSON.parse(jsonText) as AdminEnvelope;
    } catch {
      return;
    }

    switch (envelope.kind) {
      case 'SNAPSHOT': {
        const snap = envelope.snapshot;
        const prevTs = this.lastSnapshotTs.get(snap.roomCode) ?? 0;
        this.lastAliveTs.set(snap.roomCode, Date.now());
        if (snap.updatedAt >= prevTs) {
          this.lastSnapshotTs.set(snap.roomCode, snap.updatedAt);
          this.callbacks?.onRoomUpdate(snap);
        }
        break;
      }

      case 'HEARTBEAT': {
        this.lastAliveTs.set(envelope.roomCode, Date.now());
        this.callbacks?.onRoomHeartbeat(envelope.roomCode, Date.now());
        break;
      }

      case 'ROOM_CLOSED': {
        this.lastAliveTs.delete(envelope.roomCode);
        this.lastSnapshotTs.delete(envelope.roomCode);
        this.callbacks?.onRoomClosed(envelope.roomCode);
        break;
      }
    }
  }

  private pruneExpiredChunks(): void {
    const now = Date.now();
    for (const [k, v] of this.chunkBuffers.entries()) {
      if (now - v.createdAt > CHUNK_EXPIRY_MS) {
        this.chunkBuffers.delete(k);
      }
    }
  }
}
