import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Firebase ID token verification via Google public JWKS (zero IAM/secrets required)
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

async function verifyFirebaseBearer(authHeader?: string): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const projectId = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0887538719';
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

interface ServerPlayer {
  uid: string;
  username: string;
  avatar: 'ghost' | 'cipher' | 'spectre' | 'warden';
  ready: boolean;
  objectivesDone: number;
  votedFor: string;
  status: 'connected' | 'disconnected' | 'eliminated';
}

interface ServerChat {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

interface ServerRoom {
  id: string;
  hostId: string;
  roomCode: string;
  visibility: 'public' | 'private' | 'friends';
  maxPlayers: number;
  status: 'waiting' | 'active' | 'voting' | 'finished';
  phase: 'lobby' | 'objectives' | 'discussion' | 'results';
  mapId: string;
  durationMinutes: number;
  winner: 'NONE' | 'OPERATIVE' | 'DECOY';
  players: ServerPlayer[];
  privateRoles: Record<string, 'OPERATIVE' | 'DECOY'>;
  chat: ServerChat[];
  expiresAt: number;
}

const rooms = new Map<string, ServerRoom>();
const roomSockets = new Map<string, Map<string, WebSocket>>();
const chatRateLimit = new Map<string, number>();

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function sanitizeChat(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '[link removed]')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 240);
}

function serializeRoomForPlayer(room: ServerRoom, uid: string) {
  return {
    id: room.id,
    hostId: room.hostId,
    roomCode: room.roomCode,
    visibility: room.visibility,
    playerCount: room.players.length,
    maxPlayers: room.maxPlayers,
    status: room.status,
    phase: room.phase,
    mapId: room.mapId,
    durationMinutes: room.durationMinutes,
    winner: room.winner,
    players: room.players,
    // Strictly isolate private role to ONLY the requesting player
    myRole: room.privateRoles[uid],
  };
}

function broadcastRoom(room: ServerRoom): void {
  const conns = roomSockets.get(room.id);
  if (!conns) return;
  for (const [uid, sock] of conns.entries()) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(JSON.stringify({ type: 'room:state', room: serializeRoomForPlayer(room, uid) }));
    }
  }
}

function broadcastChat(room: ServerRoom): void {
  const conns = roomSockets.get(room.id);
  if (!conns) return;
  const payload = JSON.stringify({ type: 'room:chat', messages: room.chat.slice(-40) });
  for (const sock of conns.values()) {
    if (sock.readyState === WebSocket.OPEN) sock.send(payload);
  }
}

// Cleanup expired rooms every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    if (now > room.expiresAt) {
      rooms.delete(id);
      roomSockets.delete(id);
    }
  }
}, 5 * 60 * 1000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, websocket: true, timestamp: Date.now() });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicList = Array.from(rooms.values())
      .filter((r) => r.visibility === 'public' && r.status === 'waiting')
      .map((r) => serializeRoomForPlayer(r, ''));
    res.json({ rooms: publicList });
  });

  app.post('/api/rooms', async (req, res) => {
    const verifiedUid = await verifyFirebaseBearer(req.headers.authorization);
    const body = req.body as Record<string, unknown>;
    const hostId = verifiedUid || (typeof body.hostId === 'string' ? body.hostId : '');
    const username = typeof body.username === 'string' ? body.username.slice(0, 24) : 'Operative';
    const avatar = ['ghost', 'cipher', 'spectre', 'warden'].includes(String(body.avatar))
      ? (body.avatar as ServerPlayer['avatar'])
      : 'ghost';

    if (!hostId || !/^[a-zA-Z0-9_\-]+$/.test(hostId)) {
      res.status(400).json({ error: 'Valid operative ID required.' });
      return;
    }

    const id = `room_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const room: ServerRoom = {
      id,
      hostId,
      roomCode: makeCode(),
      visibility: ['public', 'private', 'friends'].includes(String(body.visibility))
        ? (body.visibility as ServerRoom['visibility'])
        : 'public',
      maxPlayers: Math.min(8, Math.max(4, Number(body.maxPlayers || 6))),
      status: 'waiting',
      phase: 'lobby',
      mapId: typeof body.mapId === 'string' ? body.mapId.slice(0, 40) : 'mission-03',
      durationMinutes: Math.min(15, Math.max(3, Number(body.durationMinutes || 6))),
      winner: 'NONE',
      players: [
        {
          uid: hostId,
          username,
          avatar,
          ready: true,
          objectivesDone: 0,
          votedFor: '',
          status: 'connected',
        },
      ],
      privateRoles: {},
      chat: [],
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
    };

    rooms.set(id, room);
    res.json({ room: serializeRoomForPlayer(room, hostId) });
  });

  app.post('/api/rooms/join', async (req, res) => {
    const verifiedUid = await verifyFirebaseBearer(req.headers.authorization);
    const body = req.body as Record<string, unknown>;
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';
    const uid = verifiedUid || (typeof body.uid === 'string' ? body.uid : '');
    const username = typeof body.username === 'string' ? body.username.slice(0, 24) : 'Operative';
    const avatar = ['ghost', 'cipher', 'spectre', 'warden'].includes(String(body.avatar))
      ? (body.avatar as ServerPlayer['avatar'])
      : 'ghost';

    const room = Array.from(rooms.values()).find((r) => r.roomCode === roomCode);
    if (!room) {
      res.status(404).json({ error: 'Room code not found.' });
      return;
    }
    if (room.status !== 'waiting') {
      res.status(409).json({ error: 'Match already in progress.' });
      return;
    }
    if (room.players.length >= room.maxPlayers && !room.players.some((p) => p.uid === uid)) {
      res.status(409).json({ error: 'Room is full.' });
      return;
    }

    if (!room.players.some((p) => p.uid === uid)) {
      room.players.push({
        uid,
        username,
        avatar,
        ready: false,
        objectivesDone: 0,
        votedFor: '',
        status: 'connected',
      });
    }
    broadcastRoom(room);
    res.json({ room: serializeRoomForPlayer(room, uid) });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // WebSocket Server attached to the same HTTP server on port 3000
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let boundRoomId = '';
    let boundUid = '';

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');
        const roomId = String(msg.roomId || '');
        const uid = String(msg.uid || '');
        const room = rooms.get(roomId);

        if (type === 'room:subscribe' && room && uid) {
          boundRoomId = roomId;
          boundUid = uid;
          if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Map());
          roomSockets.get(roomId)!.set(uid, ws);
          const p = room.players.find((pl) => pl.uid === uid);
          if (p) p.status = 'connected';
          ws.send(JSON.stringify({ type: 'room:state', room: serializeRoomForPlayer(room, uid) }));
          ws.send(JSON.stringify({ type: 'room:chat', messages: room.chat.slice(-40) }));
          broadcastRoom(room);
          return;
        }

        if (!room || !uid) return;

        if (type === 'room:ready') {
          const p = room.players.find((pl) => pl.uid === uid);
          if (p) p.ready = Boolean(msg.ready);
          broadcastRoom(room);
        } else if (type === 'room:start') {
          if (room.hostId !== uid) return;
          if (room.players.length < 2) {
            ws.send(JSON.stringify({ type: 'error', error: 'Need at least 2 operatives to launch.' }));
            return;
          }
          const decoyIdx = Math.floor(Math.random() * room.players.length);
          room.privateRoles = {};
          room.players.forEach((p, idx) => {
            room.privateRoles[p.uid] = idx === decoyIdx ? 'DECOY' : 'OPERATIVE';
            p.objectivesDone = 0;
            p.votedFor = '';
          });
          room.status = 'active';
          room.phase = 'objectives';
          broadcastRoom(room);
        } else if (type === 'match:objective') {
          if (room.phase !== 'objectives') return;
          const p = room.players.find((pl) => pl.uid === uid);
          if (p && p.status !== 'eliminated') p.objectivesDone += 1;
          const totalDone = room.players
            .filter((pl) => room.privateRoles[pl.uid] === 'OPERATIVE')
            .reduce((acc, pl) => acc + pl.objectivesDone, 0);
          if (totalDone >= Math.max(3, room.players.length * 2)) {
            room.status = 'finished';
            room.phase = 'results';
            room.winner = 'OPERATIVE';
          }
          broadcastRoom(room);
        } else if (type === 'match:report') {
          if (room.phase !== 'objectives') return;
          room.status = 'voting';
          room.phase = 'discussion';
          room.players.forEach((p) => {
            p.votedFor = '';
          });
          broadcastRoom(room);
        } else if (type === 'match:vote') {
          if (room.phase !== 'discussion') return;
          const p = room.players.find((pl) => pl.uid === uid);
          const targetUid = String(msg.targetUid || '');
          if (p && p.status !== 'eliminated') p.votedFor = targetUid;

          const activePlayers = room.players.filter((pl) => pl.status !== 'eliminated');
          if (activePlayers.every((pl) => pl.votedFor !== '')) {
            // Tally votes server-side
            const tally = new Map<string, number>();
            activePlayers.forEach((pl) => {
              tally.set(pl.votedFor, (tally.get(pl.votedFor) ?? 0) + 1);
            });
            let topUid = '';
            let topVotes = 0;
            for (const [candidate, votes] of tally.entries()) {
              if (votes > topVotes) {
                topVotes = votes;
                topUid = candidate;
              }
            }
            const eliminated = room.players.find((pl) => pl.uid === topUid);
            if (eliminated) eliminated.status = 'eliminated';

            if (room.privateRoles[topUid] === 'DECOY') {
              room.status = 'finished';
              room.phase = 'results';
              room.winner = 'OPERATIVE';
            } else {
              const remainingOperatives = room.players.filter(
                (pl) => pl.status !== 'eliminated' && room.privateRoles[pl.uid] === 'OPERATIVE'
              ).length;
              if (remainingOperatives <= 1) {
                room.status = 'finished';
                room.phase = 'results';
                room.winner = 'DECOY';
              } else {
                room.status = 'active';
                room.phase = 'objectives';
              }
            }
          }
          broadcastRoom(room);
        } else if (type === 'room:chat') {
          const now = Date.now();
          if (now - (chatRateLimit.get(uid) ?? 0) < 1000) {
            ws.send(JSON.stringify({ type: 'error', error: 'Chat rate limit exceeded.' }));
            return;
          }
          chatRateLimit.set(uid, now);
          const clean = sanitizeChat(String(msg.text || ''));
          if (!clean) return;
          room.chat.push({
            id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: uid,
            senderName: String(msg.username || 'Operative').slice(0, 24),
            text: clean,
            createdAt: new Date().toISOString(),
          });
          broadcastChat(room);
        } else if (type === 'room:leave') {
          room.players = room.players.filter((pl) => pl.uid !== uid);
          roomSockets.get(roomId)?.delete(uid);
          if (room.players.length === 0) rooms.delete(roomId);
          else broadcastRoom(room);
        }
      } catch {
        // Ignore invalid WS messages
      }
    });

    ws.on('close', () => {
      if (!boundRoomId || !boundUid) return;
      roomSockets.get(boundRoomId)?.delete(boundUid);
      const room = rooms.get(boundRoomId);
      if (room) {
        const p = room.players.find((pl) => pl.uid === boundUid);
        if (p && p.status === 'connected') p.status = 'disconnected';
        broadcastRoom(room);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SHADOW PROTOCOL server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
