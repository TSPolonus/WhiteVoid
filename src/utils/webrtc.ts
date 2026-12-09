import mqtt from 'mqtt';
import type { MqttClient } from 'mqtt';
import type {
  CanvasElement,
  BoardSettings,
  NetworkMessage,
  LaserPoint,
  RemoteCursor,
} from '../types';

export async function hashPassword(password: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const LOBBY_INACTIVITY_TTL_MS = 12 * 60 * 60 * 1000;

export interface NetworkCallbacks {
  onElementAdd: (el: CanvasElement) => void;
  onElementUpdate: (el: CanvasElement) => void;
  onElementDelete: (id: string) => void;
  onBoardSync: (elements: CanvasElement[], settings: BoardSettings) => void;
  onLaserStroke: (points: LaserPoint[]) => void;
  onCursorMove: (cursor: RemoteCursor) => void;
  onPeerJoin: (peerId: string, name: string) => void;
  onPeerLeave: (peerId: string) => void;
  onPasswordRequired: () => void;
  onPasswordError: (msg: string) => void;
  onConnectionStatusChange: (status: 'disconnected' | 'connecting' | 'connected' | 'host') => void;
  onForceRefreshImages?: () => void;
  onForceRefreshAll?: (elements: CanvasElement[], settings: BoardSettings, isRequested?: boolean) => void;
  onBoardSettingsUpdate?: (settings: Partial<BoardSettings>) => void;
  onNetworkError?: () => void;
  onLobbyExpired?: (reason: string) => void;
  onLobbyNotFound?: (roomCode: string) => void;
}

interface WireEnvelope {
  senderId: string;
  senderName: string;
  msg: NetworkMessage;
}

// Globalne, bezpieczne brokery WebSocket WSS o najniższym opóźnieniu w Europie
export function getBrokersList(): string[] {
  return [
    'wss://broker.hivemq.com:8884/mqtt', // Frankfurt / Central Europe (~44ms RTT)
    'wss://test.mosquitto.org:8081',     // Eclipse Mosquitto (~51ms RTT)
    'wss://broker.emqx.io:8084/mqtt',    // EMQX Global Backup (~207ms RTT)
  ];
}

export class BoardNetworkManager {
  private client: MqttClient | null = null;
  private currentBrokerIndex: number = 0;
  private isHost: boolean = false;
  private isCreator: boolean = false;
  private myUserId: string = '';
  private myUserName: string = 'Użytkownik';
  private callbacks: NetworkCallbacks;
  private currentBoardProvider: () => { elements: CanvasElement[]; settings: BoardSettings };
  private roomCode: string = '';
  private knownPeers: Map<string, { name: string; lastSeen: number }> = new Map();
  private pendingQueue: NetworkMessage[] = [];
  private heartbeatTimer: number | null = null;
  private cleanupTimer: number | null = null;
  private joinAckTimer: number | null = null;
  private passwordAttempt?: string;
  private hasReceivedJoinAck: boolean = false;
  private hasConnectedOnce: boolean = false;
  private hasEverJoined: boolean = false;
  private lastActivityTime: number = Date.now();
  private lastMetaPublishTime: number = 0;
  private expiryCheckTimer: number | null = null;
  private joinRetryTimer: number | null = null;
  private brokerFallbackTimer: number | null = null;
  private passwordCheckTimer: number | null = null;
  private isDeactivated: boolean = false;

  constructor(
    callbacks: NetworkCallbacks,
    currentBoardProvider: () => { elements: CanvasElement[]; settings: BoardSettings }
  ) {
    this.callbacks = callbacks;
    this.currentBoardProvider = currentBoardProvider;
    this.myUserId = 'u_' + Math.random().toString(36).substring(2, 9);
  }

  public getUserId(): string {
    return this.myUserId;
  }

  public getIsHost(): boolean {
    return this.isHost;
  }

  public setUserName(name: string) {
    this.myUserName = name.trim() || 'Użytkownik';
  }

  public requestSync() {
    this.broadcast({ type: 'request_sync', requesterId: this.myUserId });
  }

  public isActiveForRoom(roomCode: string): boolean {
    const clean = (roomCode || '').toUpperCase().trim();
    return Boolean(
      this.client &&
        this.client.connected &&
        this.roomCode === clean &&
        !this.isDeactivated
    );
  }

  public submitPassword(password: string) {
    this.passwordAttempt = password;
    if (this.client && this.client.connected && this.roomCode) {
      const cleanCode = this.roomCode.replace(/[^A-Z0-9]/g, '');
      const broadcastTopic = `infdraw/v4/${cleanCode}/broadcast`;
      if (this.passwordCheckTimer) clearTimeout(this.passwordCheckTimer);
      this.publishToTopic(broadcastTopic, {
        type: 'join',
        userId: this.myUserId,
        userName: this.myUserName,
        password,
      });
      this.passwordCheckTimer = window.setTimeout(() => {
        if (!this.hasEverJoined && !this.isDeactivated) {
          this.callbacks.onPasswordError('Brak odpowiedzi od hosta. Spróbuj ponownie.');
        }
      }, 4500);
    } else if (this.roomCode) {
      this.connect(this.roomCode, password, false);
    }
  }

  public connect(roomCode: string, passwordAttempt?: string, isCreator: boolean = false) {
    this.roomCode = roomCode.toUpperCase().trim();
    this.passwordAttempt = passwordAttempt;
    this.isCreator = isCreator;
    this.isHost = isCreator;
    this.hasConnectedOnce = false;
    this.hasEverJoined = isCreator;
    this.isDeactivated = false;
    this.lastActivityTime = Date.now();
    this.lastMetaPublishTime = 0;
    this.disconnect(true);
    this.callbacks.onConnectionStatusChange('connecting');

    const cleanCode = this.roomCode.replace(/[^A-Z0-9]/g, '');
    this.currentBrokerIndex = 0;
    this.initMqttConnection(cleanCode, 0);
  }

  private initMqttConnection(cleanCode: string, brokerIdx: number) {
    const brokers = getBrokersList();
    const brokerUrl = brokers[brokerIdx % brokers.length];
    this.hasReceivedJoinAck = false;

    try {
      const client = mqtt.connect(brokerUrl, {
        clientId: `inf4_${cleanCode}_${this.myUserId}_${Math.random().toString(36).substring(2, 6)}`,
        clean: true,
        connectTimeout: 4500,
        reconnectPeriod: 2500,
        keepalive: 30,
      });

      this.client = client;

      if (this.brokerFallbackTimer) clearTimeout(this.brokerFallbackTimer);
      this.brokerFallbackTimer = window.setTimeout(() => {
        if (this.client === client && !client.connected && !this.isDeactivated) {
          if (brokerIdx < brokers.length - 1 && this.currentBrokerIndex === brokerIdx) {
            const nextIdx = brokerIdx + 1;
            this.currentBrokerIndex = nextIdx;
            try {
              client.end(true);
            } catch (e) {}
            this.initMqttConnection(cleanCode, nextIdx);
          } else {
            this.disconnect(false);
            this.callbacks.onNetworkError?.();
          }
        }
      }, 4500);

      const broadcastTopic = `infdraw/v4/${cleanCode}/broadcast`;
      const directTopic = `infdraw/v4/${cleanCode}/direct/${this.myUserId}`;
      const metaTopic = `infdraw/v4/${cleanCode}/meta`;

      client.on('connect', () => {
        if (this.brokerFallbackTimer) {
          clearTimeout(this.brokerFallbackTimer);
          this.brokerFallbackTimer = null;
        }
        // Subskrybuj kanał wspólny pokoju, wiadomości bezpośrednie oraz metadane aktywności z QoS 1
        client.subscribe([broadcastTopic, directTopic, metaTopic], { qos: 1 }, (err) => {
          if (err) {
            console.warn('Błąd subskrypcji kanałów MQTT:', err);
            return;
          }

          if (this.isCreator) {
            this.isHost = true;
            this.hasReceivedJoinAck = true;
            this.hasEverJoined = true;
            this.hasConnectedOnce = true;
            this.callbacks.onConnectionStatusChange('host');
            this.publishRoomMeta(true, true);
          } else {
            const shouldRequestJoin = !this.hasConnectedOnce || (!this.hasReceivedJoinAck && !this.isHost);
            this.hasConnectedOnce = true;

            if (shouldRequestJoin) {
              // Wyślij powitanie i zgłoszenie chęci dołączenia (Join request)
              this.publishToTopic(broadcastTopic, {
                type: 'join',
                userId: this.myUserId,
                userName: this.myUserName,
                password: this.passwordAttempt,
              });

              if (!this.hasEverJoined) {
                if (this.joinRetryTimer) clearTimeout(this.joinRetryTimer);
                this.joinRetryTimer = window.setTimeout(() => {
                  if (!this.hasReceivedJoinAck && !this.isDeactivated && this.client?.connected) {
                    this.publishToTopic(broadcastTopic, {
                      type: 'join',
                      userId: this.myUserId,
                      userName: this.myUserName,
                      password: this.passwordAttempt,
                    });
                  }
                }, 1100);

                // Jeśli brak jakiejkolwiek odpowiedzi z pokoju po 3.0s -> lobby nie istnieje
                if (this.joinAckTimer) clearTimeout(this.joinAckTimer);
                this.joinAckTimer = window.setTimeout(() => {
                  if (
                    !this.hasReceivedJoinAck &&
                    !this.hasEverJoined &&
                    this.knownPeers.size === 0 &&
                    !this.isDeactivated
                  ) {
                    const failedCode = this.roomCode;
                    this.disconnect(true);
                    this.callbacks.onLobbyNotFound?.(failedCode);
                  }
                }, 3000);
              }
            }
          }

          this.startHeartbeat();
          this.flushPendingQueue();
        });
      });

      client.on('message', (topic: string, payload: Uint8Array) => {
        try {
          const rawStr = new TextDecoder('utf-8').decode(payload);

          if (topic.endsWith('/meta')) {
            const meta = JSON.parse(rawStr) as { lastActive?: number; active?: boolean };
            const isExpired =
              meta.active === false ||
              (typeof meta.lastActive === 'number' &&
                Date.now() - meta.lastActive > LOBBY_INACTIVITY_TTL_MS);
            if (isExpired && !this.isDeactivated) {
              if (this.expiryCheckTimer) clearTimeout(this.expiryCheckTimer);
              this.expiryCheckTimer = window.setTimeout(() => {
                if (this.knownPeers.size === 0 && !this.hasReceivedJoinAck && !this.isDeactivated) {
                  this.lastActivityTime = meta.lastActive || Date.now();
                  this.publishRoomMeta(false, true);
                  this.isDeactivated = true;
                  this.disconnect();
                  this.callbacks.onLobbyExpired?.(
                    'Lobby wygasło po 12 godzinach braku aktywności i zostało dezaktywowane.'
                  );
                }
              }, 900);
            }
            return;
          }

          const envelope: WireEnvelope = JSON.parse(rawStr);

          // Ignoruj echo własnych wiadomości
          if (envelope.senderId === this.myUserId) {
            return;
          }

          this.lastActivityTime = Date.now();
          if (this.expiryCheckTimer) {
            clearTimeout(this.expiryCheckTimer);
            this.expiryCheckTimer = null;
          }

          // Zaktualizuj obecność nadawcy w lobby
          this.updatePeerPresence(envelope.senderId, envelope.senderName);

          // Przetwórz treść komunikatu
          this.handleNetworkMessage(envelope.msg, envelope.senderId);
        } catch (e) {
          console.warn('Błąd parsowania wiadomości sieciowej:', e);
        }
      });

      client.on('error', (err) => {
        console.warn(`MQTT błąd brokera [${brokerUrl}]:`, err);
        const brokers = getBrokersList();
        if (brokerIdx < brokers.length - 1 && this.currentBrokerIndex === brokerIdx) {
          const nextIdx = brokerIdx + 1;
          this.currentBrokerIndex = nextIdx;
          try {
            client.end(true);
          } catch (e) {}
          this.initMqttConnection(cleanCode, nextIdx);
        }
      });

      client.on('close', () => {
        // Połączenie chwilowo zamknięte (np. minimalizacja karty na tablecie)
      });

      client.on('reconnect', () => {
        // Wznowiono połączenie po wyjściu z aparatu/galerii
        this.flushPendingQueue();
      });
    } catch (err) {
      console.error('Nieudana inicjalizacja klienta MQTT:', err);
    }
  }

  private updatePeerPresence(peerId: string, peerName: string) {
    const isNew = !this.knownPeers.has(peerId);
    this.knownPeers.set(peerId, { name: peerName || 'Uczestnik', lastSeen: Date.now() });

    if (isNew) {
      this.callbacks.onPeerJoin(peerId, peerName || 'Uczestnik');
      this.callbacks.onConnectionStatusChange(this.isHost ? 'host' : 'connected');
    }
  }

  private publishRoomMeta(active: boolean, force = false) {
    if (!this.client || !this.client.connected || !this.roomCode) return;
    if (this.isDeactivated && active) return;
    const now = Date.now();
    if (!force && active && now - this.lastMetaPublishTime < 30000) return;
    this.lastMetaPublishTime = now;
    const cleanCode = this.roomCode.replace(/[^A-Z0-9]/g, '');
    const metaTopic = `infdraw/v4/${cleanCode}/meta`;
    try {
      this.client.publish(
        metaTopic,
        JSON.stringify({ lastActive: this.lastActivityTime, active }),
        { qos: 1, retain: true }
      );
    } catch {}
  }

  private startHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);

    const cleanCode = this.roomCode.replace(/[^A-Z0-9]/g, '');
    const broadcastTopic = `infdraw/v4/${cleanCode}/broadcast`;

    // 1. Regularny Heartbeat co 4 sekundy
    this.heartbeatTimer = window.setInterval(() => {
      this.publishToTopic(broadcastTopic, { type: 'ping' });
      if (this.knownPeers.size > 0) {
        this.lastActivityTime = Date.now();
      }
      if (!this.isDeactivated && Date.now() - this.lastMetaPublishTime >= 300000) {
        this.publishRoomMeta(true, true);
      }
    }, 4000);

    // 2. Czyszczenie nieaktywnych uczestników co 2 sekundy (timeout 14s) + dezaktywacja pustego lobby po 12h
    this.cleanupTimer = window.setInterval(() => {
      const now = Date.now();
      for (const [peerId, info] of this.knownPeers) {
        if (now - info.lastSeen > 14000) {
          this.knownPeers.delete(peerId);
          this.callbacks.onPeerLeave(peerId);
        }
      }

      if (this.knownPeers.size > 0) {
        this.lastActivityTime = now;
      }

      if (
        this.knownPeers.size === 0 &&
        !this.isDeactivated &&
        now - this.lastActivityTime >= LOBBY_INACTIVITY_TTL_MS
      ) {
        this.publishRoomMeta(false, true);
        this.isDeactivated = true;
        this.disconnect();
        this.callbacks.onLobbyExpired?.(
          'Lobby wygasło po 12 godzinach braku aktywności i zostało dezaktywowane.'
        );
      }
    }, 2000);
  }

  private async handleNetworkMessage(msg: NetworkMessage, senderId: string) {
    const cleanCode = this.roomCode.replace(/[^A-Z0-9]/g, '');

    // Nowy uczestnik prosi o dołączenie do lobby
    if (msg.type === 'join') {
      const activePeers = Array.from(this.knownPeers.keys());
      const allIds = [this.myUserId, ...activePeers].sort();

      // Odpowiada Host lub uczestnik z najmniejszym ID, aby uniknąć zdublowanych odpowiedzi
      if (this.isHost || allIds[0] === this.myUserId) {
        const { settings, elements } = this.currentBoardProvider();
        const directTargetTopic = `infdraw/v4/${cleanCode}/direct/${senderId}`;

        // Weryfikacja hasła pokoju
        if (settings.isPasswordProtected && settings.passwordHash) {
          if (!msg.password) {
            this.publishToTopic(directTargetTopic, {
              type: 'join_ack',
              success: false,
              error: 'PASSWORD_REQUIRED',
            });
            return;
          }

          const inputHash = await hashPassword(msg.password);
          if (inputHash !== settings.passwordHash) {
            this.publishToTopic(directTargetTopic, {
              type: 'join_ack',
              success: false,
              error: 'INVALID_PASSWORD',
            });
            return;
          }
        }

        // Pomyślna autoryzacja: odeślij potwierdzenie natychmiast (osobno od dużych obrazów dla szybkiego wejścia)
        const hasHeavyBoard =
          elements.length > 40 || elements.some((el) => el.type === 'image');
        if (hasHeavyBoard) {
          this.publishToTopic(directTargetTopic, {
            type: 'join_ack',
            success: true,
          });
          this.publishToTopic(directTargetTopic, {
            type: 'board_sync',
            elements,
            settings,
          });
        } else {
          this.publishToTopic(directTargetTopic, {
            type: 'join_ack',
            success: true,
            board: { elements, settings },
          });
        }
      }
      return;
    }

    switch (msg.type) {
      case 'join_ack': {
        this.hasReceivedJoinAck = true;
        if (this.joinAckTimer) {
          clearTimeout(this.joinAckTimer);
          this.joinAckTimer = null;
        }
        if (this.joinRetryTimer) {
          clearTimeout(this.joinRetryTimer);
          this.joinRetryTimer = null;
        }
        if (this.passwordCheckTimer) {
          clearTimeout(this.passwordCheckTimer);
          this.passwordCheckTimer = null;
        }

        if (!msg.success) {
          if (msg.error === 'PASSWORD_REQUIRED') {
            this.callbacks.onPasswordRequired();
          } else if (msg.error === 'INVALID_PASSWORD') {
            this.callbacks.onPasswordError('Błędne hasło do lobby!');
          }
          return;
        }

        this.hasEverJoined = true;
        this.isHost = false;
        this.callbacks.onConnectionStatusChange('connected');

        if (msg.board) {
          this.callbacks.onBoardSync(msg.board.elements, msg.board.settings);
        }
        this.flushPendingQueue();
        break;
      }

      case 'element_add':
        this.callbacks.onElementAdd(msg.element);
        break;

      case 'element_update':
        this.callbacks.onElementUpdate(msg.element);
        break;

      case 'element_delete':
        this.callbacks.onElementDelete(msg.id);
        break;

      case 'board_sync':
        this.callbacks.onBoardSync(msg.elements, msg.settings);
        break;

      case 'laser_stroke': {
        const now = Date.now();
        const lastTs = msg.points.length > 0 ? msg.points[msg.points.length - 1].timestamp : now;
        const adjustedPoints = msg.points.map((p) => ({
          ...p,
          userId: p.userId || senderId,
          receivedAt: now - Math.min(200, Math.max(0, lastTs - p.timestamp)),
        }));
        this.callbacks.onLaserStroke(adjustedPoints);
        break;
      }

      case 'cursor_move':
        this.callbacks.onCursorMove(msg.cursor);
        break;

      case 'force_refresh_images':
        this.callbacks.onForceRefreshImages?.();
        break;

      case 'force_refresh_all':
        this.callbacks.onForceRefreshAll?.(msg.elements, msg.settings, msg.isRequested);
        break;

      case 'request_sync': {
        const activePeers = Array.from(this.knownPeers.keys());
        const allIds = [this.myUserId, ...activePeers].sort();
        if (this.isHost || allIds[0] === this.myUserId) {
          const { settings, elements } = this.currentBoardProvider();
          const directTargetTopic = `infdraw/v4/${cleanCode}/direct/${msg.requesterId}`;
          this.publishToTopic(directTargetTopic, {
            type: 'force_refresh_all',
            elements,
            settings,
            isRequested: true,
          });
        }
        break;
      }

      case 'ping':
      case 'pong':
        break;

      case 'board_settings_update':
        this.callbacks.onBoardSettingsUpdate?.(msg.settings);
        break;
    }
  }

  private publishToTopic(topic: string, msg: NetworkMessage) {
    const isDurable =
      msg.type === 'element_add' ||
      msg.type === 'element_update' ||
      msg.type === 'element_delete' ||
      msg.type === 'board_sync' ||
      msg.type === 'force_refresh_all' ||
      msg.type === 'request_sync' ||
      msg.type === 'board_settings_update' ||
      msg.type === 'join' ||
      msg.type === 'join_ack';

    if (!this.client || !this.client.connected) {
      if (
        msg.type === 'element_add' ||
        msg.type === 'element_update' ||
        msg.type === 'element_delete' ||
        msg.type === 'board_sync'
      ) {
        this.pendingQueue.push(msg);
      }
      return;
    }

    const envelope: WireEnvelope = {
      senderId: this.myUserId,
      senderName: this.myUserName,
      msg,
    };

    try {
      const payloadStr = JSON.stringify(envelope);
      this.client.publish(topic, payloadStr, { qos: isDurable ? 1 : 0 });
    } catch (err) {
      console.warn('Błąd publikacji wiadomości MQTT:', err);
    }
  }

  public broadcast(msg: NetworkMessage) {
    if (
      msg.type === 'element_add' ||
      msg.type === 'element_update' ||
      msg.type === 'element_delete' ||
      msg.type === 'board_sync'
    ) {
      this.lastActivityTime = Date.now();
      this.publishRoomMeta(true);
    }
    const cleanCode = this.roomCode.replace(/[^A-Z0-9]/g, '');
    const broadcastTopic = `infdraw/v4/${cleanCode}/broadcast`;
    this.publishToTopic(broadcastTopic, msg);
  }

  private flushPendingQueue() {
    if (this.pendingQueue.length === 0 || !this.client || !this.client.connected) return;
    const queued = [...this.pendingQueue];
    this.pendingQueue = [];
    for (const m of queued) {
      this.broadcast(m);
    }
  }

  public ensureConnection(roomCode: string) {
    const cleanCode = (roomCode || this.roomCode).replace(/[^A-Z0-9]/g, '');
    if (!this.client) {
      this.connect(cleanCode, this.passwordAttempt, this.isCreator);
      return;
    }
    if (this.client.disconnected) {
      this.client.reconnect();
    }
    this.flushPendingQueue();
  }

  public getConnectedCount(): number {
    return this.knownPeers.size + 1;
  }

  public disconnect(silent: boolean = false) {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.joinAckTimer) {
      clearTimeout(this.joinAckTimer);
      this.joinAckTimer = null;
    }
    if (this.joinRetryTimer) {
      clearTimeout(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
    if (this.brokerFallbackTimer) {
      clearTimeout(this.brokerFallbackTimer);
      this.brokerFallbackTimer = null;
    }
    if (this.passwordCheckTimer) {
      clearTimeout(this.passwordCheckTimer);
      this.passwordCheckTimer = null;
    }
    if (this.expiryCheckTimer) {
      clearTimeout(this.expiryCheckTimer);
      this.expiryCheckTimer = null;
    }

    this.knownPeers.clear();
    this.pendingQueue = [];

    if (this.client) {
      try {
        this.client.end(true);
      } catch (e) {}
      this.client = null;
    }

    if (!silent) {
      this.callbacks.onConnectionStatusChange('disconnected');
    }
  }
}
