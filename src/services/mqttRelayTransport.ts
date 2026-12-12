import type { ClientToHostMessage, HostToClientMessage } from '../types/game';
import { createBackgroundInterval } from '../utils/backgroundTimer';
import {
  decryptFrame,
  deriveRoomSecurity,
  encryptFrame,
  type RoomSecurityContext,
} from '../utils/roomCrypto';
import { MiniMqttClient } from './miniMqttClient';
import type {
  ClientTransportHandlers,
  HostTransportHandlers,
  INetworkTransport,
} from './networkTypes';

export const MQTT_WSS_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
] as const;

const CHUNK_SINGLE = 0x01;
const CHUNK_PART = 0x02;
const CHUNK_SIZE = 20 * 1024;
const CHUNK_EXPIRY_MS = 15000;
const HEARTBEAT_INTERVAL_MS = 20000;
const STALE_CLIENT_MS = 180000; // 3 minutes de tolérance pour onglets en arrière-plan / mobile

type RelayEnvelope =
  | { kind: 'PROBE'; replyTopic: string; nonce: string }
  | { kind: 'PROBE_ALIVE'; nonce: string }
  | { kind: 'HELLO'; connId: string; replyTopic: string }
  | { kind: 'HELLO_ACK'; connId: string }
  | { kind: 'APP'; connId: string; payload: ClientToHostMessage | HostToClientMessage }
  | { kind: 'HEARTBEAT'; connId: string }
  | { kind: 'CLIENT_BYE'; connId: string }
  | { kind: 'HOST_BYE'; reason: string };

interface ChunkAccumulator {
  total: number;
  parts: Map<number, Uint8Array>;
  createdAt: number;
}

interface HostClientRecord {
  connId: string;
  brokerIndex: number;
  lastSeen: number;
  sendQueue: Promise<void>;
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

/**
 * Transport relais chiffré AES-GCM sur WebSockets sécurisés (WSS port 8884/8084 via MQTT).
 * Permet aux joueurs derrière un NAT symétrique, 4G/5G ou box restrictive de jouer
 * ensemble même lorsque WebRTC P2P direct ne passe pas.
 */
export class MqttRelayNetworkService implements INetworkTransport {
  private role: 'host' | 'client' | null = null;
  private isDisconnecting = false;
  private security: RoomSecurityContext | null = null;
  private baseTopic = '';

  // État Hôte
  private hostClients: Array<MiniMqttClient | null> = [];
  private hostHandlers: HostTransportHandlers | null = null;
  private connectedClients = new Map<string, HostClientRecord>();
  private staleSweeperStop: (() => void) | null = null;

  // État Client
  private clientId = '';
  private clientConnId = '';
  private activeClientMqtt: MiniMqttClient | null = null;
  private activeBrokerIndex = 0;
  private clientHandlers: ClientTransportHandlers | null = null;
  private clientSendQueue: Promise<void> = Promise.resolve();
  private heartbeatStop: (() => void) | null = null;
  private hostClosedSignaled = false;
  private isSilentReconnecting = false;
  private pendingReconnectAck: (() => void) | null = null;

  // Réassemblage des paquets fragmentés
  private chunkBuffers = new Map<string, ChunkAccumulator>();
  private unloadHandler: ((ev: Event) => void) | null = null;
  private visibilityHandler: (() => void) | null = null;

  public isConnected(): boolean {
    if (this.isDisconnecting) return false;
    if (this.role === 'host') {
      return this.hostClients.some((c) => c !== null && c.isOpen());
    }
    if (this.role === 'client') {
      return this.activeClientMqtt !== null && this.activeClientMqtt.isOpen();
    }
    return false;
  }

  public async hostRoom(roomCode: string, handlers: HostTransportHandlers): Promise<void> {
    this.disconnect();
    this.isDisconnecting = false;
    this.role = 'host';
    this.hostHandlers = handlers;

    const security = await deriveRoomSecurity(roomCode);
    this.security = security;
    this.baseTopic = `dt2/${security.topicNamespace}`;
    const hostInbox = `${this.baseTopic}/h`;
    const broadcastTopic = `${this.baseTopic}/b`;
    const probeReplyTopic = `${this.baseTopic}/probe_${randomHex(6)}`;
    const probeNonce = randomHex(6);

    const willPayload = await this.encodeSingleChunkEnvelope(security, {
      kind: 'HOST_BYE',
      reason: "La connexion avec l'hôte de la salle a été interrompue.",
    });

    this.hostClients = MQTT_WSS_BROKERS.map(() => null);
    this.registerUnloadCleanup();

    let probeConflict = false;
    let resolveProbe: (() => void) | null = null;
    const probeWaiter = new Promise<void>((resolve) => {
      resolveProbe = resolve;
    });

    const connectOneHostBroker = async (index: number, url: string): Promise<boolean> => {
      const client = new MiniMqttClient({
        url,
        clientId: `dth_${randomHex(6)}`,
        keepAliveSec: 120,
        connectTimeoutMs: 6000,
        will: {
          topic: broadcastTopic,
          payload: willPayload,
        },
        onMessage: (topic, rawPayload) => {
          void this.handleHostIncoming(index, topic, rawPayload, probeReplyTopic, probeNonce, () => {
            probeConflict = true;
            resolveProbe?.();
          });
        },
        onClose: () => {
          if (this.isDisconnecting || this.role !== 'host') return;
          this.hostClients[index] = null;
          // Reconnexion silencieuse si la salle est toujours active
          window.setTimeout(() => {
            if (!this.isDisconnecting && this.role === 'host') {
              void connectOneHostBroker(index, url);
            }
          }, 2000);
        },
      });

      try {
        await client.connect();
        if (this.isDisconnecting || this.role !== 'host') {
          client.close(false);
          return false;
        }
        await client.subscribe([hostInbox, probeReplyTopic]);
        this.hostClients[index] = client;
        return true;
      } catch {
        return false;
      }
    };

    const brokerPromises = MQTT_WSS_BROKERS.map((url, idx) => connectOneHostBroker(idx, url));
    const firstConnected = await Promise.race([
      Promise.all(brokerPromises).then((arr) => arr.some(Boolean)),
      new Promise<boolean>((resolve) => {
        let settled = false;
        let finishedCount = 0;
        let anyOk = false;
        brokerPromises.forEach((p) => {
          void p.then((ok) => {
            finishedCount += 1;
            if (ok) anyOk = true;
            if (!settled && anyOk) {
              // Laisse 250ms au second broker pour finir s'il est presque prêt
              window.setTimeout(() => {
                if (!settled) {
                  settled = true;
                  resolve(true);
                }
              }, 250);
            } else if (!settled && finishedCount === brokerPromises.length) {
              settled = true;
              resolve(anyOk);
            }
          });
        });
      }),
    ]);

    if (!firstConnected) {
      this.disconnect();
      throw new Error('Impossible de joindre les serveurs relais WSS.');
    }

    // Vérification rapide qu'aucun autre hôte actif n'occupe déjà ce code de salle
    await this.publishEncryptedToAllHostBrokers({
      kind: 'PROBE',
      replyTopic: probeReplyTopic,
      nonce: probeNonce,
    });

    const probeTimeout = window.setTimeout(() => {
      resolveProbe?.();
    }, 380);
    await probeWaiter;
    window.clearTimeout(probeTimeout);

    if (probeConflict) {
      this.disconnect();
      throw new Error(
        'Ce code de salle est déjà utilisé. Choisissez un autre code ou générez-en un nouveau.'
      );
    }

    this.staleSweeperStop = createBackgroundInterval(() => {
      this.sweepStaleClients();
    }, 15000);
  }

  public async joinRoom(
    roomCode: string,
    handlers: ClientTransportHandlers,
    timeoutMs = 15000
  ): Promise<void> {
    this.disconnect();
    this.isDisconnecting = false;
    this.role = 'client';
    this.clientHandlers = handlers;
    this.hostClosedSignaled = false;

    const security = await deriveRoomSecurity(roomCode);
    this.security = security;
    this.baseTopic = `dt2/${security.topicNamespace}`;
    const baseConnId = `c_${randomHex(6)}`;
    this.clientId = `dtc_${randomHex(6)}`;

    const hostInbox = `${this.baseTopic}/h`;
    const broadcastTopic = `${this.baseTopic}/b`;

    this.registerUnloadCleanup();

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const raceClients: Array<MiniMqttClient | null> = MQTT_WSS_BROKERS.map(() => null);
      const raceConnIds = MQTT_WSS_BROKERS.map((_, i) => `${baseConnId}_${i}`);
      const retryTimers: number[] = [];
      let brokerFailedCount = 0;

      const clearRaceTimers = () => {
        for (const t of retryTimers) window.clearInterval(t);
        retryTimers.length = 0;
      };

      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(overallTimer);
        clearRaceTimers();
        for (const c of raceClients) c?.close(true);
        this.disconnect();
        reject(new Error(message));
      };

      const overallTimer = window.setTimeout(() => {
        fail(
          `Délai de connexion dépassé (${Math.round(timeoutMs / 1000)}s). Vérifiez le code « ${roomCode} » ou votre connexion réseau.`
        );
      }, timeoutMs);

      const handleAckFromBroker = (winnerIndex: number) => {
        if (settled || this.isDisconnecting) return;
        settled = true;
        window.clearTimeout(overallTimer);
        clearRaceTimers();

        const winningConnId = raceConnIds[winnerIndex];
        this.clientConnId = winningConnId;
        this.activeBrokerIndex = winnerIndex;
        this.activeClientMqtt = raceClients[winnerIndex];

        for (let i = 0; i < raceClients.length; i++) {
          const c = raceClients[i];
          if (i !== winnerIndex && c) {
            if (c.isOpen()) {
              void this.publishEncryptedEnvelope(c, hostInbox, {
                kind: 'CLIENT_BYE',
                connId: raceConnIds[i],
              }).finally(() => c.close(true));
            } else {
              c.close(true);
            }
          }
        }

        this.heartbeatStop = createBackgroundInterval(() => {
          if (this.activeClientMqtt?.isOpen()) {
            void this.enqueueClientEnvelope({ kind: 'HEARTBEAT', connId: winningConnId });
          }
        }, HEARTBEAT_INTERVAL_MS);

        resolve();
      };

      MQTT_WSS_BROKERS.forEach(async (url, index) => {
        const connId = raceConnIds[index];
        const clientInbox = `${this.baseTopic}/c/${connId}`;
        const willPayload = await this.encodeSingleChunkEnvelope(security, {
          kind: 'CLIENT_BYE',
          connId,
        });

        if (settled || this.isDisconnecting) return;

        const mqtt = new MiniMqttClient({
          url,
          clientId: `${this.clientId}_${index}`,
          keepAliveSec: 120,
          connectTimeoutMs: Math.min(6000, timeoutMs),
          will: {
            topic: hostInbox,
            payload: willPayload,
          },
          onMessage: (topic, rawPayload) => {
            void this.handleClientIncoming(
              index,
              topic,
              rawPayload,
              connId,
              () => handleAckFromBroker(index)
            );
          },
          onClose: (reason) => {
            if (!settled) {
              brokerFailedCount += 1;
              if (brokerFailedCount >= MQTT_WSS_BROKERS.length) {
                fail('Impossible de joindre les serveurs relais WSS.');
              }
              return;
            }
            if (!this.isDisconnecting && this.activeClientMqtt === mqtt && !this.hostClosedSignaled) {
              this.activeClientMqtt = null;
              void this.attemptSilentReconnect(reason);
            }
          },
        });

        raceClients[index] = mqtt;

        try {
          await mqtt.connect();
          if (settled || this.isDisconnecting) {
            mqtt.close(true);
            return;
          }
          await mqtt.subscribe([clientInbox, broadcastTopic]);
          if (settled || this.isDisconnecting) {
            mqtt.close(true);
            return;
          }

          const sendHello = async () => {
            if (settled || this.isDisconnecting || !mqtt.isOpen()) return;
            await this.publishEncryptedEnvelope(mqtt, hostInbox, {
              kind: 'HELLO',
              connId,
              replyTopic: clientInbox,
            });
          };

          await sendHello();
          const retryId = window.setInterval(() => {
            void sendHello();
          }, 1300);
          retryTimers.push(retryId);
        } catch {
          if (!settled) {
            brokerFailedCount += 1;
            if (brokerFailedCount >= MQTT_WSS_BROKERS.length) {
              fail('Impossible de se connecter aux serveurs relais WSS.');
            }
          }
        }
      });
    });
  }

  public sendToClient(connectionId: string, message: HostToClientMessage): void {
    const rec = this.connectedClients.get(connectionId);
    if (!rec) return;

    rec.sendQueue = rec.sendQueue.then(async () => {
      if (this.isDisconnecting) return;
      const broker = this.hostClients[rec.brokerIndex] ?? this.hostClients.find((b) => b?.isOpen());
      if (!broker || !broker.isOpen()) return;
      await this.publishEncryptedEnvelope(broker, `${this.baseTopic}/c/${connectionId}`, {
        kind: 'APP',
        connId: connectionId,
        payload: message,
      });
    });
  }

  public sendToHost(message: ClientToHostMessage): void {
    if (!this.activeClientMqtt || !this.activeClientMqtt.isOpen()) return;
    void this.enqueueClientEnvelope({
      kind: 'APP',
      connId: this.clientConnId,
      payload: message,
    });
  }

  public disconnect(): void {
    const prevRole = this.role;
    const prevConnId = this.clientConnId;
    const prevBaseTopic = this.baseTopic;
    const prevSecurity = this.security;
    const prevClientMqtt = this.activeClientMqtt;
    const prevHostClients = [...this.hostClients];

    this.isDisconnecting = true;
    this.isSilentReconnecting = false;
    this.pendingReconnectAck = null;
    this.unregisterUnloadCleanup();

    if (this.staleSweeperStop !== null) {
      this.staleSweeperStop();
      this.staleSweeperStop = null;
    }
    if (this.heartbeatStop !== null) {
      this.heartbeatStop();
      this.heartbeatStop = null;
    }

    // Notification propre immédiate avant fermeture WS si encore ouvert
    if (prevSecurity && prevBaseTopic) {
      if (prevRole === 'client' && prevClientMqtt?.isOpen()) {
        void this.publishEncryptedEnvelope(prevClientMqtt, `${prevBaseTopic}/h`, {
          kind: 'CLIENT_BYE',
          connId: prevConnId,
        }).finally(() => prevClientMqtt.close(true));
      } else {
        prevClientMqtt?.close(true);
      }

      if (prevRole === 'host') {
        for (const hc of prevHostClients) {
          if (hc?.isOpen()) {
            void this.publishEncryptedEnvelope(hc, `${prevBaseTopic}/b`, {
              kind: 'HOST_BYE',
              reason: "L'hôte a fermé la salle de jeu.",
            }).finally(() => hc.close(true));
          } else {
            hc?.close(true);
          }
        }
      }
    } else {
      prevClientMqtt?.close(true);
      for (const hc of prevHostClients) hc?.close(true);
    }

    this.hostClients = [];
    this.connectedClients.clear();
    this.activeClientMqtt = null;
    this.hostHandlers = null;
    this.clientHandlers = null;
    this.chunkBuffers.clear();
    this.role = null;
  }

  private enqueueClientEnvelope(envelope: RelayEnvelope): Promise<void> {
    this.clientSendQueue = this.clientSendQueue.then(async () => {
      if (this.isDisconnecting || !this.activeClientMqtt?.isOpen()) return;
      await this.publishEncryptedEnvelope(this.activeClientMqtt, `${this.baseTopic}/h`, envelope);
    });
    return this.clientSendQueue;
  }

  private async publishEncryptedToAllHostBrokers(envelope: RelayEnvelope): Promise<void> {
    const hostInbox = `${this.baseTopic}/h`;
    await Promise.all(
      this.hostClients.map((client) =>
        client?.isOpen()
          ? this.publishEncryptedEnvelope(client, hostInbox, envelope)
          : Promise.resolve()
      )
    );
  }

  private async encodeSingleChunkEnvelope(
    security: RoomSecurityContext,
    envelope: RelayEnvelope
  ): Promise<Uint8Array> {
    const encrypted = await encryptFrame(security, JSON.stringify(envelope));
    const packet = new Uint8Array(1 + encrypted.length);
    packet[0] = CHUNK_SINGLE;
    packet.set(encrypted, 1);
    return packet;
  }

  private async publishEncryptedEnvelope(
    mqtt: MiniMqttClient,
    topic: string,
    envelope: RelayEnvelope
  ): Promise<void> {
    if (!this.security || !mqtt.isOpen()) return;
    const encrypted = await encryptFrame(this.security, JSON.stringify(envelope));

    if (encrypted.length <= CHUNK_SIZE) {
      const single = new Uint8Array(1 + encrypted.length);
      single[0] = CHUNK_SINGLE;
      single.set(encrypted, 1);
      mqtt.publish(topic, single);
      return;
    }

    const total = Math.ceil(encrypted.length / CHUNK_SIZE);
    const msgId = new Uint8Array(8);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(msgId);
    }

    for (let idx = 0; idx < total; idx++) {
      if (!mqtt.isOpen()) break;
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

      mqtt.publish(topic, part);
    }
  }

  private async decodeEnvelopeFromPayload(
    scopeKey: string,
    rawPayload: Uint8Array
  ): Promise<RelayEnvelope | null> {
    if (!this.security || rawPayload.length < 2) return null;

    let encryptedBytes: Uint8Array | null = null;
    const kind = rawPayload[0];

    if (kind === CHUNK_SINGLE) {
      encryptedBytes = rawPayload.subarray(1);
    } else if (kind === CHUNK_PART) {
      if (rawPayload.length < 14) return null;
      const msgIdHex = Array.from(rawPayload.subarray(1, 9))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const idx = (rawPayload[9] << 8) | rawPayload[10];
      const total = (rawPayload[11] << 8) | rawPayload[12];
      if (total <= 0 || total > 128 || idx >= total) return null;

      const key = `${scopeKey}:${msgIdHex}`;
      let acc = this.chunkBuffers.get(key);
      if (!acc) {
        acc = { total, parts: new Map(), createdAt: Date.now() };
        this.chunkBuffers.set(key, acc);
      }
      acc.parts.set(idx, new Uint8Array(rawPayload.subarray(13)));

      if (acc.parts.size < acc.total) {
        this.pruneExpiredChunks();
        return null;
      }

      this.chunkBuffers.delete(key);
      let totalLen = 0;
      for (let i = 0; i < acc.total; i++) {
        const p = acc.parts.get(i);
        if (!p) return null;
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
      return null;
    }

    const jsonText = await decryptFrame(this.security, encryptedBytes);
    if (!jsonText) return null;

    try {
      const parsed = JSON.parse(jsonText) as RelayEnvelope;
      if (parsed && typeof parsed.kind === 'string') {
        return parsed;
      }
      return null;
    } catch {
      return null;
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

  private async handleHostIncoming(
    brokerIndex: number,
    topic: string,
    rawPayload: Uint8Array,
    ownProbeReplyTopic: string,
    ownProbeNonce: string,
    onOtherHostAlive: () => void
  ): Promise<void> {
    if (this.isDisconnecting || this.role !== 'host') return;
    const envelope = await this.decodeEnvelopeFromPayload(`h_${brokerIndex}_${topic}`, rawPayload);
    if (!envelope || this.isDisconnecting || this.role !== 'host') return;

    switch (envelope.kind) {
      case 'PROBE': {
        if (envelope.nonce === ownProbeNonce) return;
        const broker = this.hostClients[brokerIndex];
        if (broker?.isOpen()) {
          await this.publishEncryptedEnvelope(broker, envelope.replyTopic, {
            kind: 'PROBE_ALIVE',
            nonce: envelope.nonce,
          });
        }
        break;
      }

      case 'PROBE_ALIVE': {
        if (topic === ownProbeReplyTopic && envelope.nonce === ownProbeNonce) {
          onOtherHostAlive();
        }
        break;
      }

      case 'HELLO': {
        let rec = this.connectedClients.get(envelope.connId);
        const isNew = !rec;
        if (!rec) {
          rec = {
            connId: envelope.connId,
            brokerIndex,
            lastSeen: Date.now(),
            sendQueue: Promise.resolve(),
          };
          this.connectedClients.set(envelope.connId, rec);
        } else {
          rec.brokerIndex = brokerIndex;
          rec.lastSeen = Date.now();
        }

        rec.sendQueue = rec.sendQueue.then(async () => {
          const broker = this.hostClients[brokerIndex];
          if (!broker?.isOpen() || this.isDisconnecting) return;
          await this.publishEncryptedEnvelope(broker, envelope.replyTopic, {
            kind: 'HELLO_ACK',
            connId: envelope.connId,
          });
        });

        if (isNew) {
          this.hostHandlers?.onClientConnected(envelope.connId);
        }
        break;
      }

      case 'HEARTBEAT': {
        const rec = this.connectedClients.get(envelope.connId);
        if (rec) {
          rec.lastSeen = Date.now();
          rec.brokerIndex = brokerIndex;
        }
        break;
      }

      case 'APP': {
        const rec = this.connectedClients.get(envelope.connId);
        if (!rec) return;
        rec.lastSeen = Date.now();
        rec.brokerIndex = brokerIndex;
        if (isClientToHostPayload(envelope.payload)) {
          this.hostHandlers?.onClientMessage(envelope.connId, envelope.payload);
        }
        break;
      }

      case 'CLIENT_BYE': {
        if (this.connectedClients.delete(envelope.connId)) {
          this.hostHandlers?.onClientDisconnected(envelope.connId);
        }
        break;
      }
    }
  }

  private async handleClientIncoming(
    brokerIndex: number,
    topic: string,
    rawPayload: Uint8Array,
    ownConnId: string,
    onHelloAck: () => void
  ): Promise<void> {
    if (this.isDisconnecting || this.role !== 'client') return;
    const envelope = await this.decodeEnvelopeFromPayload(`c_${brokerIndex}_${topic}`, rawPayload);
    if (!envelope || this.isDisconnecting || this.role !== 'client') return;

    switch (envelope.kind) {
      case 'HELLO_ACK': {
        if (envelope.connId === ownConnId) {
          onHelloAck();
        }
        break;
      }

      case 'APP': {
        if (envelope.connId === ownConnId && isHostToClientPayload(envelope.payload)) {
          this.clientHandlers?.onHostMessage(envelope.payload);
        }
        break;
      }

      case 'HOST_BYE': {
        if (!this.hostClosedSignaled) {
          this.hostClosedSignaled = true;
          this.clientHandlers?.onHostDisconnected(envelope.reason);
        }
        break;
      }
    }
  }

  private sweepStaleClients(): void {
    const now = Date.now();
    for (const [connId, rec] of Array.from(this.connectedClients.entries())) {
      if (now - rec.lastSeen > STALE_CLIENT_MS) {
        this.connectedClients.delete(connId);
        this.hostHandlers?.onClientDisconnected(connId);
      }
    }
  }

  private async attemptSilentReconnect(lastReason: string): Promise<void> {
    if (
      this.isSilentReconnecting ||
      this.isDisconnecting ||
      this.hostClosedSignaled ||
      this.role !== 'client' ||
      !this.security ||
      !this.baseTopic ||
      !this.clientConnId
    ) {
      return;
    }

    this.isSilentReconnecting = true;
    const connId = this.clientConnId;
    const hostInbox = `${this.baseTopic}/h`;
    const clientInbox = `${this.baseTopic}/c/${connId}`;
    const broadcastTopic = `${this.baseTopic}/b`;
    const delays = [1000, 2200, 4000, 6000];

    for (let attempt = 0; attempt < delays.length; attempt++) {
      if (this.isDisconnecting || this.hostClosedSignaled || this.role !== 'client') {
        this.isSilentReconnecting = false;
        return;
      }

      const brokerIdx = (this.activeBrokerIndex + attempt) % MQTT_WSS_BROKERS.length;
      const url = MQTT_WSS_BROKERS[brokerIdx];

      try {
        const willPayload = await this.encodeSingleChunkEnvelope(this.security, {
          kind: 'CLIENT_BYE',
          connId,
        });

        let acked = false;
        const ackPromise = new Promise<boolean>((resolve) => {
          const timer = window.setTimeout(() => {
            this.pendingReconnectAck = null;
            resolve(false);
          }, 3500);
          this.pendingReconnectAck = () => {
            window.clearTimeout(timer);
            this.pendingReconnectAck = null;
            acked = true;
            resolve(true);
          };
        });

        const mqtt = new MiniMqttClient({
          url,
          clientId: `${this.clientId}_r${attempt}_${randomHex(3)}`,
          keepAliveSec: 120,
          connectTimeoutMs: 5000,
          will: {
            topic: hostInbox,
            payload: willPayload,
          },
          onMessage: (topic, rawPayload) => {
            void this.handleClientIncoming(brokerIdx, topic, rawPayload, connId, () => {
              this.pendingReconnectAck?.();
            });
          },
          onClose: (reason) => {
            if (!this.isDisconnecting && this.activeClientMqtt === mqtt && !this.hostClosedSignaled) {
              this.activeClientMqtt = null;
              void this.attemptSilentReconnect(reason);
            }
          },
        });

        await mqtt.connect();
        if (this.isDisconnecting || this.hostClosedSignaled) {
          mqtt.close(true);
          this.isSilentReconnecting = false;
          return;
        }
        await mqtt.subscribe([clientInbox, broadcastTopic]);
        await this.publishEncryptedEnvelope(mqtt, hostInbox, {
          kind: 'HELLO',
          connId,
          replyTopic: clientInbox,
        });

        const gotAck = await ackPromise;
        if (gotAck && !this.isDisconnecting && !this.hostClosedSignaled && mqtt.isOpen()) {
          this.activeBrokerIndex = brokerIdx;
          this.activeClientMqtt = mqtt;
          this.isSilentReconnecting = false;
          return;
        }
        if (!acked) {
          mqtt.close(true);
        }
      } catch {
        // Tentative suivante
      }

      if (attempt < delays.length - 1) {
        await new Promise((r) => window.setTimeout(r, delays[attempt]));
      }
    }

    this.isSilentReconnecting = false;
    if (!this.isDisconnecting && !this.hostClosedSignaled) {
      this.hostClosedSignaled = true;
      this.clientHandlers?.onHostDisconnected(lastReason);
    }
  }

  private registerUnloadCleanup(): void {
    this.unregisterUnloadCleanup();
    if (typeof window === 'undefined') return;

    this.unloadHandler = (ev: Event) => {
      if (ev.type === 'pagehide' && (ev as PageTransitionEvent).persisted) {
        return;
      }
      if (!this.isDisconnecting) {
        this.disconnect();
      }
    };

    this.visibilityHandler = () => {
      if (this.isDisconnecting || this.hostClosedSignaled || this.role !== 'client') return;
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (this.activeClientMqtt?.isOpen()) {
          void this.enqueueClientEnvelope({ kind: 'HEARTBEAT', connId: this.clientConnId });
        } else if (!this.isSilentReconnecting) {
          void this.attemptSilentReconnect('Connexion perdue en arrière-plan.');
        }
      }
    };

    window.addEventListener('beforeunload', this.unloadHandler);
    window.addEventListener('pagehide', this.unloadHandler);
    document.addEventListener('visibilitychange', this.visibilityHandler);
    window.addEventListener('online', this.visibilityHandler);
  }

  private unregisterUnloadCleanup(): void {
    if (typeof window === 'undefined') return;
    if (this.unloadHandler) {
      window.removeEventListener('beforeunload', this.unloadHandler);
      window.removeEventListener('pagehide', this.unloadHandler);
      this.unloadHandler = null;
    }
    if (this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      window.removeEventListener('online', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }
}

function isClientToHostPayload(payload: unknown): payload is ClientToHostMessage {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'type' in payload &&
    typeof (payload as { type: unknown }).type === 'string'
  );
}

function isHostToClientPayload(payload: unknown): payload is HostToClientMessage {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'type' in payload &&
    typeof (payload as { type: unknown }).type === 'string'
  );
}
