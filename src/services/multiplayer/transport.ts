import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ChatMessage, Player, RoleType, Room, RoomPlayer } from '../../types/game';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';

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
  mode: 'websocket' | 'firestore';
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

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * WebSocket real-time transport for Node/Express servers (AI Studio preview or custom Node host).
 * Never reveals hidden roles of other players to any client.
 */
export class WebSocketMultiplayerTransport implements MultiplayerTransport {
  public mode: 'websocket' = 'websocket';
  private ws: WebSocket | null = null;
  private lastChatSentAt = 0;

  private async getAuthHeaders(): Promise<Record<string, string>> {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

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
    const res = await fetch('/api/rooms', { headers: await this.getAuthHeaders() });
    if (!res.ok) throw new Error('Unable to load active rooms.');
    const data = (await res.json()) as { rooms: Room[] };
    return data.rooms ?? [];
  }

  public async createRoom(player: Player, cfg: CreateRoomInput): Promise<Room> {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: await this.getAuthHeaders(),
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
      headers: await this.getAuthHeaders(),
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
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      ws.send(JSON.stringify({ type: 'room:subscribe', roomId, uid, token }));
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

/**
 * Serverless-compatible phase-based Firestore transport (for Vercel static deployments).
 * Private roles live in /rooms/{roomId}/privateRoles/{uid} readable ONLY by that player.
 */
export class FirestoreMultiplayerTransport implements MultiplayerTransport {
  public mode: 'firestore' = 'firestore';
  private lastChatSentAt = 0;

  public async listPublicRooms(): Promise<Room[]> {
    const path = 'rooms';
    try {
      const q = query(
        collection(db, path),
        where('visibility', '==', 'public'),
        where('status', '==', 'waiting'),
        limit(12)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          hostId: String(data.hostId ?? ''),
          roomCode: String(data.roomCode ?? ''),
          visibility: 'public',
          playerCount: Number(data.playerCount ?? 1),
          maxPlayers: Number(data.maxPlayers ?? 6),
          status: (data.status as Room['status']) ?? 'waiting',
          phase: (data.phase as Room['phase']) ?? 'lobby',
          mapId: String(data.mapId ?? 'mission-03'),
          durationMinutes: Number(data.durationMinutes ?? 6),
          winner: (data.winner as Room['winner']) ?? 'NONE',
          players: [],
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  public async createRoom(player: Player, cfg: CreateRoomInput): Promise<Room> {
    if (player.isGuest) throw new Error('Sign in with an account to host online multiplayer rooms.');
    const roomCode = generateRoomCode();
    const expiresAt = Timestamp.fromMillis(Date.now() + 2 * 60 * 60 * 1000);
    const roomDoc = {
      hostId: player.uid,
      roomCode,
      visibility: cfg.visibility,
      playerCount: 1,
      maxPlayers: Math.min(8, Math.max(4, cfg.maxPlayers)),
      status: 'waiting',
      phase: 'lobby',
      mapId: cfg.mapId,
      durationMinutes: cfg.durationMinutes,
      winner: 'NONE',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAt,
    };
    const ref = await addDoc(collection(db, 'rooms'), roomDoc);
    await setDoc(doc(db, 'rooms', ref.id, 'players', player.uid), {
      uid: player.uid,
      username: player.username,
      avatar: player.avatar,
      ready: true,
      objectivesDone: 0,
      votedFor: '',
      status: 'connected',
      joinedAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      ...roomDoc,
      visibility: cfg.visibility,
      status: 'waiting',
      phase: 'lobby',
      winner: 'NONE',
      players: [
        {
          uid: player.uid,
          username: player.username,
          avatar: player.avatar,
          ready: true,
          objectivesDone: 0,
          votedFor: '',
          status: 'connected',
        },
      ],
    };
  }

  public async joinRoomByCode(player: Player, code: string): Promise<Room> {
    if (player.isGuest) throw new Error('Sign in with an account to join online multiplayer rooms.');
    const q = query(
      collection(db, 'rooms'),
      where('roomCode', '==', code.trim().toUpperCase()),
      where('visibility', '==', 'public'),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) throw new Error('Room not found or private.');
    const d = snap.docs[0];
    const data = d.data();
    if (data.status !== 'waiting') throw new Error('Match already in progress.');
    if (Number(data.playerCount) >= Number(data.maxPlayers)) throw new Error('Room is full.');

    await setDoc(doc(db, 'rooms', d.id, 'players', player.uid), {
      uid: player.uid,
      username: player.username,
      avatar: player.avatar,
      ready: false,
      objectivesDone: 0,
      votedFor: '',
      status: 'connected',
      joinedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'rooms', d.id), {
      playerCount: Number(data.playerCount) + 1,
      updatedAt: serverTimestamp(),
    });
    return {
      id: d.id,
      hostId: String(data.hostId),
      roomCode: String(data.roomCode),
      visibility: data.visibility,
      playerCount: Number(data.playerCount) + 1,
      maxPlayers: Number(data.maxPlayers),
      status: 'waiting',
      phase: 'lobby',
      mapId: String(data.mapId),
      durationMinutes: Number(data.durationMinutes),
      winner: 'NONE',
      players: [],
    };
  }

  public async leaveRoom(roomId: string, uid: string): Promise<void> {
    await deleteDoc(doc(db, 'rooms', roomId, 'players', uid));
    const roomSnap = await getDoc(doc(db, 'rooms', roomId));
    if (roomSnap.exists()) {
      const count = Math.max(1, Number(roomSnap.data().playerCount ?? 1) - 1);
      await updateDoc(doc(db, 'rooms', roomId), { playerCount: count, updatedAt: serverTimestamp() });
    }
  }

  public async setReady(roomId: string, uid: string, ready: boolean): Promise<void> {
    await updateDoc(doc(db, 'rooms', roomId, 'players', uid), { ready });
  }

  public async startMatch(roomId: string, _hostUid: string): Promise<void> {
    const playersSnap = await getDocs(query(collection(db, 'rooms', roomId, 'players'), limit(8)));
    const uids = playersSnap.docs.map((p) => p.id);
    if (uids.length < 2) throw new Error('Need at least 2 players (4–8 recommended) to start.');
    const decoyIdx = Math.floor(Math.random() * uids.length);
    await Promise.all(
      uids.map((uid, idx) =>
        setDoc(doc(db, 'rooms', roomId, 'privateRoles', uid), {
          uid,
          role: idx === decoyIdx ? 'DECOY' : 'OPERATIVE',
          assignedAt: serverTimestamp(),
        })
      )
    );
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'active',
      phase: 'objectives',
      updatedAt: serverTimestamp(),
    });
  }

  public async completeObjective(roomId: string, uid: string): Promise<void> {
    const pRef = doc(db, 'rooms', roomId, 'players', uid);
    const snap = await getDoc(pRef);
    const cur = snap.exists() ? Number(snap.data().objectivesDone ?? 0) : 0;
    await updateDoc(pRef, { objectivesDone: cur + 1 });
  }

  public async callDiscussion(roomId: string, _uid: string, _reason: string): Promise<void> {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'voting',
      phase: 'discussion',
      updatedAt: serverTimestamp(),
    });
  }

  public async castVote(roomId: string, uid: string, targetUid: string): Promise<void> {
    await updateDoc(doc(db, 'rooms', roomId, 'players', uid), { votedFor: targetUid });
  }

  public async sendChat(roomId: string, player: Player, text: string): Promise<void> {
    const now = Date.now();
    if (now - this.lastChatSentAt < 1200) {
      throw new Error('Slow down — chat rate limit is 1 message per second.');
    }
    this.lastChatSentAt = now;
    const clean = text.trim().slice(0, 240);
    if (!clean) return;
    await addDoc(collection(db, 'rooms', roomId, 'chat'), {
      senderId: player.uid,
      senderName: player.username,
      text: clean,
      createdAt: serverTimestamp(),
    });
  }

  public subscribe(roomId: string, uid: string, cb: MultiplayerCallbacks): () => void {
    let latestRoom: Room | null = null;
    let latestPlayers: RoomPlayer[] = [];
    let myRole: RoleType | undefined;

    const emit = () => {
      if (!latestRoom) {
        cb.onRoomUpdate(null);
        return;
      }
      cb.onRoomUpdate({ ...latestRoom, players: latestPlayers, myRole });
    };

    const unsubRoom = onSnapshot(
      doc(db, 'rooms', roomId),
      (snap) => {
        if (!snap.exists()) {
          latestRoom = null;
          emit();
          return;
        }
        const d = snap.data();
        latestRoom = {
          id: snap.id,
          hostId: String(d.hostId ?? ''),
          roomCode: String(d.roomCode ?? ''),
          visibility: d.visibility ?? 'public',
          playerCount: Number(d.playerCount ?? 1),
          maxPlayers: Number(d.maxPlayers ?? 6),
          status: d.status ?? 'waiting',
          phase: d.phase ?? 'lobby',
          mapId: String(d.mapId ?? 'mission-03'),
          durationMinutes: Number(d.durationMinutes ?? 6),
          winner: d.winner ?? 'NONE',
          players: latestPlayers,
          myRole,
        };
        emit();
      },
      (err) => cb.onError(err.message)
    );

    const unsubPlayers = onSnapshot(
      query(collection(db, 'rooms', roomId, 'players'), limit(8)),
      (snap) => {
        latestPlayers = snap.docs.map((p) => {
          const d = p.data();
          return {
            uid: String(d.uid ?? p.id),
            username: String(d.username ?? 'Operative'),
            avatar: d.avatar ?? 'ghost',
            ready: Boolean(d.ready),
            objectivesDone: Number(d.objectivesDone ?? 0),
            votedFor: String(d.votedFor ?? ''),
            status: d.status ?? 'connected',
          };
        });
        emit();
      },
      (err) => cb.onError(err.message)
    );

    const unsubRole = onSnapshot(
      doc(db, 'rooms', roomId, 'privateRoles', uid),
      (snap) => {
        if (snap.exists()) {
          myRole = snap.data().role as RoleType;
          emit();
        }
      },
      () => {
        // Role doc doesn't exist until match starts
      }
    );

    const unsubChat = onSnapshot(
      query(collection(db, 'rooms', roomId, 'chat'), orderBy('createdAt', 'asc'), limit(40)),
      (snap) => {
        const msgs: ChatMessage[] = snap.docs.map((m) => {
          const d = m.data();
          return {
            id: m.id,
            senderId: String(d.senderId ?? ''),
            senderName: String(d.senderName ?? 'Operative'),
            text: String(d.text ?? ''),
            createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
          };
        });
        cb.onChatMessage(msgs);
      },
      () => {
        // Ignore chat error if leaving room
      }
    );

    return () => {
      unsubRoom();
      unsubPlayers();
      unsubRole();
      unsubChat();
    };
  }
}

export async function createMultiplayerTransport(): Promise<MultiplayerTransport> {
  const wsTransport = new WebSocketMultiplayerTransport();
  if (await wsTransport.isAvailable()) {
    return wsTransport;
  }
  return new FirestoreMultiplayerTransport();
}
