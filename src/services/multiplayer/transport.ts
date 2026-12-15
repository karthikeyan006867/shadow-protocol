import { ChatMessage, Player, Room } from '../../types/game';
import { buildAuthHeaders, getClerkBearerToken } from '../authentication/clerkSession';

export interface CreateRoomInput {
  visibility: 'public' | 'private' | 'friends';
  maxPlayers: number;
  mapId: string;
  durationMinutes: number;
}

export interface MultiplayerCallbacks {
  onRoomUpdate: (room: Room | null) => void;
  onChatMessage: (messages: ChatMessage[]) => void;
  onError: (message: string) => void;
}

export interface MultiplayerTransport {
  mode: 'websocket' | 'unavailable';
  listPublicRooms: () => Promise<Room[]>;
  createRoom: (player: Player, cfg: CreateRoomInput) => Promise<Room>;
  joinRoomByCode: (player: Player, code: string) => Promise<Room>;
  leaveRoom: (roomId: string, uid: string) => Promise<void>;
  setReady: (roomId: string, uid: string, ready: boolean) => Promise<void>;
  startMatch: (roomId: string, hostUid: string) => Promise<void>;
  completeObjective: (roomId: string, uid: string) => Promise<void>;
  callDiscussion: (roomId: string, uid: string, reason: string) => Promise<void>;
  castVote: (roomId: string, uid: string, targetUid: string) => Promise<void>;
  sendChat: (roomId: string, player: Player, text: string) => Promise<void>;
  subscribe: (roomId: string, uid: string, cb: MultiplayerCallbacks) => () => void;
}

export class WebSocketMultiplayerTransport implements MultiplayerTransport {
  public mode: 'websocket' = 'websocket';
  private ws: WebSocket | null = null;
  private lastChatSentAt = 0;

  public async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch('/api/health', { method: 'GET' });
      if (!res.ok) return false;
      const data = (await res.json()) as { websocket?: boolean };
      return Boolean(data.websocket);
    } catch {
      return false;
    }
  }

  public async listPublicRooms(): Promise<Room[]> {
    const res = await fetch('/api/rooms', { headers: await buildAuthHeaders() });
    if (!res.ok) throw new Error('Unable to load active rooms.');
    const data = (await res.json()) as { rooms: Room[] };
    return data.rooms ?? [];
  }

  public async createRoom(player: Player, cfg: CreateRoomInput): Promise<Room> {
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

  public async joinRoomByCode(player: Player, code: string): Promise<Room> {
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
          messages?: ChatMessage[];
          error?: string;
        };
        if (msg.type === 'room:state' && msg.room) {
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

class OfflineMultiplayerFallback implements MultiplayerTransport {
  public mode: 'unavailable' = 'unavailable';
  public async listPublicRooms(): Promise<Room[]> {
    return [];
  }
  public async createRoom(): Promise<Room> {
    throw new Error('Online multiplayer requires a real-time WebSocket server connection. Single-player campaign remains fully playable.');
  }
  public async joinRoomByCode(): Promise<Room> {
    throw new Error('Online multiplayer is unavailable offline.');
  }
  public async leaveRoom(): Promise<void> {}
  public async setReady(): Promise<void> {}
  public async startMatch(): Promise<void> {}
  public async completeObjective(): Promise<void> {}
  public async callDiscussion(): Promise<void> {}
  public async castVote(): Promise<void> {}
  public async sendChat(): Promise<void> {}
  public subscribe(): () => void {
    return () => {};
  }
}

export async function createMultiplayerTransport(): Promise<MultiplayerTransport> {
  const wsTransport = new WebSocketMultiplayerTransport();
  if (await wsTransport.isAvailable()) {
    return wsTransport;
  }
  return new OfflineMultiplayerFallback();
}
