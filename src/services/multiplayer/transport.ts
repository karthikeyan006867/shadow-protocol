import {
  ChatMessage,
  LivePlayerPose,
  Player,
  Room,
  SabotageType,
  SecurityTier,
  ZoneDifficulty,
} from '../../types/game';
import { buildAuthHeaders, getClerkBearerToken } from '../authentication/clerkSession';

export interface CreateRoomInput {
  visibility: 'public' | 'private' | 'friends';
  maxPlayers: number;
  mapId: string;
  durationMinutes: number;
  securityTier?: SecurityTier;
}

export interface PlayerPosePayload {
  x: number;
  z: number;
  yaw: number;
  hp: number;
  state: 'idle' | 'walk' | 'run' | 'hide' | 'hack' | 'caught';
  crouching: boolean;
  username?: string;
  suitColor?: string;
}

export interface PulseFirePayload {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  botId?: string;
  targetUid?: string;
  hitKind: 'none' | 'bot' | 'player';
}

export interface MultiplayerCallbacks {
  onRoomUpdate: (room: Room | null) => void;
  onChatMessage: (messages: ChatMessage[]) => void;
  onError: (message: string) => void;
  onWorldPlayers?: (players: Record<string, LivePlayerPose>, zoneRadiusFactor: number) => void;
}

export interface MultiplayerTransport {
  mode: 'websocket' | 'serverless' | 'unavailable';
  listPublicRooms: () => Promise<Room[]>;
  createRoom: (player: Player, cfg: CreateRoomInput) => Promise<Room>;
  joinRoomByCode: (player: Player, code: string) => Promise<Room>;
  leaveRoom: (roomId: string, uid: string) => Promise<void>;
  setReady: (roomId: string, uid: string, ready: boolean) => Promise<void>;
  startMatch: (roomId: string, hostUid: string) => Promise<void>;
  completeObjective: (roomId: string, uid: string) => Promise<void>;
  completeSharedTask: (
    roomId: string,
    uid: string,
    taskId: string,
    zoneDifficulty?: ZoneDifficulty
  ) => Promise<void>;
  sendPlayerPose: (roomId: string, uid: string, pose: PlayerPosePayload) => void;
  firePulse: (roomId: string, uid: string, shot: PulseFirePayload) => Promise<void>;
  jamCameras: (roomId: string, uid: string) => Promise<void>;
  clearSabotage: (roomId: string, uid: string) => Promise<void>;
  triggerSabotage: (roomId: string, uid: string, sabotageType: Exclude<SabotageType, 'NONE'>) => Promise<void>;
  callDiscussion: (roomId: string, uid: string, reason: string) => Promise<void>;
  castVote: (roomId: string, uid: string, targetUid: string) => Promise<void>;
  sendChat: (roomId: string, player: Player, text: string) => Promise<void>;
  subscribe: (roomId: string, uid: string, cb: MultiplayerCallbacks) => () => void;
}

async function httpListPublicRooms(): Promise<Room[]> {
  const res = await fetch('/api/rooms', { headers: await buildAuthHeaders() });
  if (!res.ok) throw new Error('Unable to load active rooms.');
  const data = (await res.json()) as { rooms: Room[] };
  return data.rooms ?? [];
}

async function httpCreateRoom(player: Player, cfg: CreateRoomInput): Promise<Room> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: await buildAuthHeaders(),
    body: JSON.stringify({
      hostId: player.uid,
      username: player.username,
      avatar: player.avatar,
      ...cfg,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not create multiplayer room.');
  }
  const data = (await res.json()) as { room: Room };
  return data.room;
}

async function httpJoinRoomByCode(player: Player, code: string): Promise<Room> {
  const res = await fetch('/api/rooms/join', {
    method: 'POST',
    headers: await buildAuthHeaders(),
    body: JSON.stringify({
      roomCode: code.trim().toUpperCase(),
      uid: player.uid,
      username: player.username,
      avatar: player.avatar,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Room code not found or full.');
  }
  const data = (await res.json()) as { room: Room };
  return data.room;
}

export class WebSocketMultiplayerTransport implements MultiplayerTransport {
  public mode: 'websocket' = 'websocket';
  private ws: WebSocket | null = null;
  private lastChatSentAt = 0;

  public listPublicRooms = httpListPublicRooms;
  public createRoom = httpCreateRoom;
  public joinRoomByCode = httpJoinRoomByCode;

  private emitWs(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public async leaveRoom(roomId: string, uid: string): Promise<void> {
    this.emitWs({ type: 'room:leave', roomId, uid });
    this.ws?.close();
    this.ws = null;
  }

  public async setReady(roomId: string, uid: string, ready: boolean): Promise<void> {
    this.emitWs({ type: 'room:ready', roomId, uid, ready });
  }

  public async startMatch(roomId: string, hostUid: string): Promise<void> {
    this.emitWs({ type: 'room:start', roomId, uid: hostUid });
  }

  public async completeObjective(roomId: string, uid: string): Promise<void> {
    this.emitWs({ type: 'match:objective', roomId, uid });
  }

  public async completeSharedTask(
    roomId: string,
    uid: string,
    taskId: string,
    zoneDifficulty?: ZoneDifficulty
  ): Promise<void> {
    this.emitWs({ type: 'match:objective', roomId, uid, taskId, zoneDifficulty });
  }

  public sendPlayerPose(roomId: string, uid: string, pose: PlayerPosePayload): void {
    this.emitWs({ type: 'player:state', roomId, uid, ...pose });
  }

  public async firePulse(roomId: string, uid: string, shot: PulseFirePayload): Promise<void> {
    this.emitWs({ type: 'player:fire', roomId, uid, ...shot });
  }

  public async jamCameras(roomId: string, uid: string): Promise<void> {
    this.emitWs({ type: 'match:jam_cameras', roomId, uid });
  }

  public async clearSabotage(roomId: string, uid: string): Promise<void> {
    this.emitWs({ type: 'match:clear_sabotage', roomId, uid });
  }

  public async triggerSabotage(
    roomId: string,
    uid: string,
    sabotageType: Exclude<SabotageType, 'NONE'>
  ): Promise<void> {
    this.emitWs({ type: 'match:sabotage', roomId, uid, sabotageType });
  }

  public async callDiscussion(roomId: string, uid: string, reason: string): Promise<void> {
    this.emitWs({ type: 'match:report', roomId, uid, reason });
  }

  public async castVote(roomId: string, uid: string, targetUid: string): Promise<void> {
    this.emitWs({ type: 'match:vote', roomId, uid, targetUid });
  }

  public async sendChat(roomId: string, player: Player, text: string): Promise<void> {
    const now = Date.now();
    if (now - this.lastChatSentAt < 1200) {
      throw new Error('Slow down — chat rate limit is 1 message per second.');
    }
    this.lastChatSentAt = now;
    this.emitWs({ type: 'room:chat', roomId, uid: player.uid, username: player.username, text });
  }

  public subscribe(roomId: string, uid: string, cb: MultiplayerCallbacks): () => void {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = async () => {
      const token = await getClerkBearerToken();
      ws.send(JSON.stringify({ type: 'room:subscribe', roomId, uid, token: token ?? '' }));
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data as string) as {
          type: string;
          room?: Room;
          players?: Record<string, LivePlayerPose>;
          zoneRadiusFactor?: number;
          messages?: ChatMessage[];
          error?: string;
        };
        if (msg.type === 'world:players' && msg.players) {
          cb.onWorldPlayers?.(msg.players, msg.zoneRadiusFactor ?? 1);
        } else if (msg.type === 'room:state' && msg.room) {
          cb.onRoomUpdate(msg.room);
        } else if (msg.type === 'room:chat' && msg.messages) {
          cb.onChatMessage(msg.messages);
        } else if (msg.type === 'error' && msg.error) {
          cb.onError(msg.error);
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onerror = () => {
      cb.onError('Real-time connection interrupted. Attempting recovery...');
    };

    return () => {
      ws.close();
      if (this.ws === ws) this.ws = null;
    };
  }
}

/**
 * HTTP + Neon PostgreSQL Serverless Sync transport for Vercel deployments.
 */
export class ServerlessMultiplayerTransport implements MultiplayerTransport {
  public mode: 'serverless' = 'serverless';
  private lastChatSentAt = 0;
  private lastPoseSentAt = 0;
  private activeCb: MultiplayerCallbacks | null = null;

  public listPublicRooms = httpListPublicRooms;
  public createRoom = httpCreateRoom;
  public joinRoomByCode = httpJoinRoomByCode;

  private async postAction(payload: Record<string, unknown>, silent = false): Promise<void> {
    const res = await fetch('/api/rooms/action', {
      method: 'POST',
      headers: await buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      room?: Room | null;
      messages?: ChatMessage[];
    };
    if (!res.ok) {
      if (!silent) throw new Error(data.error || 'Action failed.');
      return;
    }
    if (this.activeCb) {
      if (data.room !== undefined) this.activeCb.onRoomUpdate(data.room);
      if (data.messages) this.activeCb.onChatMessage(data.messages);
      if (data.room?.liveState?.players) {
        this.activeCb.onWorldPlayers?.(
          data.room.liveState.players,
          data.room.liveState.zoneRadiusFactor ?? 1
        );
      }
    }
  }

  public async leaveRoom(roomId: string, uid: string): Promise<void> {
    await this.postAction({ type: 'room:leave', roomId, uid }).catch(() => {});
  }

  public async setReady(roomId: string, uid: string, ready: boolean): Promise<void> {
    await this.postAction({ type: 'room:ready', roomId, uid, ready });
  }

  public async startMatch(roomId: string, hostUid: string): Promise<void> {
    await this.postAction({ type: 'room:start', roomId, uid: hostUid });
  }

  public async completeObjective(roomId: string, uid: string): Promise<void> {
    await this.postAction({ type: 'match:objective', roomId, uid });
  }

  public async completeSharedTask(
    roomId: string,
    uid: string,
    taskId: string,
    zoneDifficulty?: ZoneDifficulty
  ): Promise<void> {
    await this.postAction({ type: 'match:objective', roomId, uid, taskId, zoneDifficulty });
  }

  public sendPlayerPose(roomId: string, uid: string, pose: PlayerPosePayload): void {
    const now = Date.now();
    // Throttle serverless HTTP pose sync to ~2.5Hz to keep Vercel/Neon responsive
    if (now - this.lastPoseSentAt < 400) return;
    this.lastPoseSentAt = now;
    void this.postAction({ type: 'player:sync', roomId, uid, ...pose }, true).catch(() => {});
  }

  public async firePulse(roomId: string, uid: string, shot: PulseFirePayload): Promise<void> {
    await this.postAction({ type: 'player:fire', roomId, uid, ...shot });
  }

  public async jamCameras(roomId: string, uid: string): Promise<void> {
    await this.postAction({ type: 'match:jam_cameras', roomId, uid });
  }

  public async clearSabotage(roomId: string, uid: string): Promise<void> {
    await this.postAction({ type: 'match:clear_sabotage', roomId, uid });
  }

  public async triggerSabotage(
    roomId: string,
    uid: string,
    sabotageType: Exclude<SabotageType, 'NONE'>
  ): Promise<void> {
    await this.postAction({ type: 'match:sabotage', roomId, uid, sabotageType });
  }

  public async callDiscussion(roomId: string, uid: string, reason: string): Promise<void> {
    await this.postAction({ type: 'match:report', roomId, uid, reason });
  }

  public async castVote(roomId: string, uid: string, targetUid: string): Promise<void> {
    await this.postAction({ type: 'match:vote', roomId, uid, targetUid });
  }

  public async sendChat(roomId: string, player: Player, text: string): Promise<void> {
    const now = Date.now();
    if (now - this.lastChatSentAt < 1200) {
      throw new Error('Slow down — chat rate limit is 1 message per second.');
    }
    this.lastChatSentAt = now;
    await this.postAction({
      type: 'room:chat',
      roomId,
      uid: player.uid,
      username: player.username,
      text,
    });
  }

  public subscribe(roomId: string, uid: string, cb: MultiplayerCallbacks): () => void {
    this.activeCb = cb;
    let active = true;

    const poll = async () => {
      if (!active) return;
      try {
        const res = await fetch(
          `/api/rooms/state?roomId=${encodeURIComponent(roomId)}&uid=${encodeURIComponent(uid)}`,
          { headers: await buildAuthHeaders() }
        );
        if (!active) return;
        if (res.status === 404) {
          cb.onRoomUpdate(null);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { room?: Room; messages?: ChatMessage[] };
          if (data.room) {
            cb.onRoomUpdate(data.room);
            if (data.room.liveState?.players) {
              cb.onWorldPlayers?.(
                data.room.liveState.players,
                data.room.liveState.zoneRadiusFactor ?? 1
              );
            }
          }
          if (data.messages) cb.onChatMessage(data.messages);
        }
      } catch {
        // Ignore transient network hiccups during polling
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 1100);

    return () => {
      active = false;
      window.clearInterval(timer);
      if (this.activeCb === cb) this.activeCb = null;
    };
  }
}

class OfflineMultiplayerFallback implements MultiplayerTransport {
  public mode: 'unavailable' = 'unavailable';
  public async listPublicRooms(): Promise<Room[]> {
    return [];
  }
  public async createRoom(): Promise<Room> {
    throw new Error(
      'Online multiplayer requires a live server connection. Single-player campaign remains fully playable.'
    );
  }
  public async joinRoomByCode(): Promise<Room> {
    throw new Error('Online multiplayer is unavailable offline.');
  }
  public async leaveRoom(): Promise<void> {}
  public async setReady(): Promise<void> {}
  public async startMatch(): Promise<void> {}
  public async completeObjective(): Promise<void> {}
  public async completeSharedTask(): Promise<void> {}
  public sendPlayerPose(): void {}
  public async firePulse(): Promise<void> {}
  public async jamCameras(): Promise<void> {}
  public async clearSabotage(): Promise<void> {}
  public async triggerSabotage(): Promise<void> {}
  public async callDiscussion(): Promise<void> {}
  public async castVote(): Promise<void> {}
  public async sendChat(): Promise<void> {}
  public subscribe(): () => void {
    return () => {};
  }
}

export async function createMultiplayerTransport(): Promise<MultiplayerTransport> {
  try {
    const res = await fetch('/api/health', { method: 'GET' });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; websocket?: boolean };
      if (data.websocket) return new WebSocketMultiplayerTransport();
      if (data.ok) return new ServerlessMultiplayerTransport();
    }
  } catch {
    // Offline fallback
  }
  return new OfflineMultiplayerFallback();
}
