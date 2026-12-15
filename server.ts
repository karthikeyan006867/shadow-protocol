import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyClerkBearer } from './lib/serverAuth.ts';
import {
  acceptFriendRequest,
  cleanupExpiredRooms,
  createFriendRequest,
  deleteRoom,
  getFriendshipsForUser,
  getLeaderboardPage,
  getMatchesForUser,
  getRoomByCode,
  getRoomById,
  isNeonConfigured,
  listPublicWaitingRooms,
  recordMissionForProfile,
  sanitizeUsername,
  saveFinalizedMatch,
  saveRoom,
  ServerPlayer,
  ServerRoom,
  setFriendRoomInvite,
  updateProfileAppearance,
  upsertProfileOnLogin,
} from './lib/serverDb.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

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

setInterval(() => {
  void cleanupExpiredRooms().catch(() => {});
}, 5 * 60 * 1000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const pubCandidates = [
      process.env.VITE_CLERK_PUBLISHABLE_KEY,
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
      process.env.CLERK_PUBLISHABLE_KEY,
    ];
    const clerkPublishableKey =
      pubCandidates.map((v) => (typeof v === 'string' ? v.trim() : '')).find((v) => v.startsWith('pk_')) || null;
    res.json({
      ok: true,
      websocket: true,
      database: isNeonConfigured() ? 'neon-postgres' : 'memory',
      clerkConfigured: Boolean(process.env.CLERK_SECRET_KEY || clerkPublishableKey),
      clerkPublishableKey,
      timestamp: Date.now(),
    });
  });

  // --- Clerk-Authenticated Profile & Progression Routes ---
  app.post('/api/profile', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Valid Clerk authentication required.' });
      return;
    }
    try {
      const body = req.body as Record<string, unknown>;
      const profile = await upsertProfileOnLogin(uid, {
        username: body.username,
        email: body.email,
        settings: body.settings,
      });
      res.json({ profile });
    } catch (err) {
      console.error('Profile POST error:', err);
      res.status(500).json({ error: 'Database operation failed.' });
    }
  });

  app.patch('/api/profile', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const body = req.body as Record<string, unknown>;
      const profile = await updateProfileAppearance(uid, {
        username: body.username,
        avatar: body.avatar,
        cosmeticSuit: body.cosmeticSuit,
        settings: body.settings,
      });
      if (!profile) {
        res.status(404).json({ error: 'Profile not initialized.' });
        return;
      }
      res.json({ profile });
    } catch (err) {
      console.error('Profile PATCH error:', err);
      res.status(500).json({ error: 'Database operation failed.' });
    }
  });

  app.post('/api/profile/mission', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const body = req.body as Record<string, unknown>;
      const profile = await recordMissionForProfile(uid, {
        missionId: body.missionId,
        success: body.success,
        elapsedSec: body.elapsedSec,
        stars: body.stars,
        xpEarned: body.xpEarned,
        newAchievements: body.newAchievements,
      });
      if (!profile) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.json({ profile });
    } catch (err) {
      console.error('Mission record error:', err);
      res.status(500).json({ error: 'Database operation failed.' });
    }
  });

  // Non-PII paginated leaderboard
  app.get('/api/leaderboard', async (req, res) => {
    try {
      const mode = String(req.query.mode || 'global');
      const page = Math.max(0, Number(req.query.page || 0));
      const pageSize = Math.max(1, Math.min(25, Number(req.query.limit || 10)));
      const result = await getLeaderboardPage(mode, page, pageSize);
      res.json(result);
    } catch (err) {
      console.error('Leaderboard error:', err);
      res.status(500).json({ error: 'Unable to fetch leaderboard rankings.' });
    }
  });

  app.get('/api/matches', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const matches = await getMatchesForUser(uid, 20);
      res.json({ matches });
    } catch (err) {
      console.error('Match history error:', err);
      res.status(500).json({ error: 'Unable to load match history.' });
    }
  });

  app.post('/api/matches/finalize', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const body = req.body as Record<string, unknown>;
      const duration = Math.max(1, Math.min(7200, Math.round(Number(body.durationSec ?? 60))));
      const winner = body.winner === 'DECOY' ? 'DECOY' : 'OPERATIVE';
      const roomId = typeof body.roomId === 'string' ? body.roomId.slice(0, 64) : 'multiplayer';
      const verifiedXp = winner === 'OPERATIVE' ? 180 : 120;
      const saved = await saveFinalizedMatch(uid, roomId, winner, duration);
      res.json({
        verified: true,
        matchId: saved.id,
        uid,
        winner,
        duration,
        verifiedXp,
        validatedAt: saved.completedAt,
      });
    } catch (err) {
      console.error('Finalize match error:', err);
      res.status(500).json({ error: 'Failed to finalize match.' });
    }
  });

  // --- Friends & Invites ---
  app.get('/api/friends', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const friends = await getFriendshipsForUser(uid);
      res.json({ friends });
    } catch (err) {
      console.error('Friends GET error:', err);
      res.status(500).json({ error: 'Unable to load friend connections.' });
    }
  });

  app.post('/api/friends', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const recipientUid = typeof body.recipientUid === 'string' ? body.recipientUid.trim() : '';
    const recipientName =
      typeof body.recipientName === 'string' ? body.recipientName.trim() : 'Operative';
    if (!recipientUid || recipientUid === uid) {
      res.status(400).json({ error: 'Valid recipient Operative ID required.' });
      return;
    }
    try {
      const friend = await createFriendRequest(uid, recipientUid, recipientName);
      res.json({ friend });
    } catch (err) {
      console.error('Friends POST error:', err);
      res.status(500).json({ error: 'Could not send friend request.' });
    }
  });

  app.post('/api/friends/:id/accept', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const friend = await acceptFriendRequest(uid, req.params.id);
      if (!friend) {
        res.status(403).json({ error: 'Not authorized to accept this request.' });
        return;
      }
      res.json({ friend });
    } catch (err) {
      console.error('Accept friend error:', err);
      res.status(500).json({ error: 'Could not accept friend request.' });
    }
  });

  app.post('/api/friends/:id/invite', async (req, res) => {
    const uid = await verifyClerkBearer(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const body = req.body as Record<string, unknown>;
      const roomCode = typeof body.roomCode === 'string' ? body.roomCode : '';
      const friend = await setFriendRoomInvite(uid, req.params.id, roomCode);
      if (!friend) {
        res.status(403).json({ error: 'Not authorized.' });
        return;
      }
      res.json({ friend });
    } catch (err) {
      console.error('Invite friend error:', err);
      res.status(500).json({ error: 'Could not send room invitation.' });
    }
  });

  // --- Multiplayer Rooms ---
  app.get('/api/rooms', async (_req, res) => {
    try {
      const publicList = (await listPublicWaitingRooms()).map((r) => serializeRoomForPlayer(r, ''));
      res.json({ rooms: publicList });
    } catch (err) {
      console.error('Rooms GET error:', err);
      res.status(500).json({ error: 'Unable to load rooms.' });
    }
  });

  app.post('/api/rooms', async (req, res) => {
    const verifiedUid = await verifyClerkBearer(req.headers.authorization);
    const body = req.body as Record<string, unknown>;
    const hostId = verifiedUid || (typeof body.hostId === 'string' ? body.hostId : '');
    const username = sanitizeUsername(body.username, 'Operative');
    const avatar = ['ghost', 'cipher', 'spectre', 'warden'].includes(String(body.avatar))
      ? (body.avatar as ServerPlayer['avatar'])
      : 'ghost';

    if (!hostId || !/^[a-zA-Z0-9_\-]{2,64}$/.test(hostId)) {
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

    try {
      await saveRoom(room);
      res.json({ room: serializeRoomForPlayer(room, hostId) });
    } catch (err) {
      console.error('Rooms POST error:', err);
      res.status(500).json({ error: 'Failed to create room.' });
    }
  });

  app.post('/api/rooms/join', async (req, res) => {
    const verifiedUid = await verifyClerkBearer(req.headers.authorization);
    const body = req.body as Record<string, unknown>;
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';
    const uid = verifiedUid || (typeof body.uid === 'string' ? body.uid : '');
    const username = sanitizeUsername(body.username, 'Operative');
    const avatar = ['ghost', 'cipher', 'spectre', 'warden'].includes(String(body.avatar))
      ? (body.avatar as ServerPlayer['avatar'])
      : 'ghost';

    if (!uid || !/^[a-zA-Z0-9_\-]{2,64}$/.test(uid)) {
      res.status(400).json({ error: 'Valid operative ID required.' });
      return;
    }

    try {
      const room = await getRoomByCode(roomCode);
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
        await saveRoom(room);
      }
      broadcastRoom(room);
      res.json({ room: serializeRoomForPlayer(room, uid) });
    } catch (err) {
      console.error('Rooms join error:', err);
      res.status(500).json({ error: 'Failed to join room.' });
    }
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
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let boundRoomId = '';
    let boundUid = '';

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');
        const roomId = String(msg.roomId || '');
        let uid = String(msg.uid || '');

        if (type === 'room:subscribe' && roomId && uid) {
          if (typeof msg.token === 'string' && msg.token.trim()) {
            const verified = await verifyClerkBearer(`Bearer ${msg.token.trim()}`);
            if (verified) uid = verified;
          }
          const room = await getRoomById(roomId);
          if (!room) return;
          boundRoomId = roomId;
          boundUid = uid;
          if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Map());
          roomSockets.get(roomId)!.set(uid, ws);
          const p = room.players.find((pl) => pl.uid === uid);
          if (p) p.status = 'connected';
          await saveRoom(room);
          ws.send(JSON.stringify({ type: 'room:state', room: serializeRoomForPlayer(room, uid) }));
          ws.send(JSON.stringify({ type: 'room:chat', messages: room.chat.slice(-40) }));
          broadcastRoom(room);
          return;
        }

        const effectiveUid = boundUid || uid;
        if (!roomId || !effectiveUid) return;
        const room = await getRoomById(roomId);
        if (!room) return;

        if (type === 'room:ready') {
          const p = room.players.find((pl) => pl.uid === effectiveUid);
          if (p) p.ready = Boolean(msg.ready);
          await saveRoom(room);
          broadcastRoom(room);
        } else if (type === 'room:start') {
          if (room.hostId !== effectiveUid) return;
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
          await saveRoom(room);
          broadcastRoom(room);
        } else if (type === 'match:objective') {
          if (room.phase !== 'objectives') return;
          const p = room.players.find((pl) => pl.uid === effectiveUid);
          if (p && p.status !== 'eliminated') p.objectivesDone += 1;
          const totalDone = room.players
            .filter((pl) => room.privateRoles[pl.uid] === 'OPERATIVE')
            .reduce((acc, pl) => acc + pl.objectivesDone, 0);
          if (totalDone >= Math.max(3, room.players.length * 2)) {
            room.status = 'finished';
            room.phase = 'results';
            room.winner = 'OPERATIVE';
          }
          await saveRoom(room);
          broadcastRoom(room);
        } else if (type === 'match:report') {
          if (room.phase !== 'objectives') return;
          room.status = 'voting';
          room.phase = 'discussion';
          room.players.forEach((p) => {
            p.votedFor = '';
          });
          await saveRoom(room);
          broadcastRoom(room);
        } else if (type === 'match:vote') {
          if (room.phase !== 'discussion') return;
          const p = room.players.find((pl) => pl.uid === effectiveUid);
          const targetUid = String(msg.targetUid || '');
          if (p && p.status !== 'eliminated') p.votedFor = targetUid;

          const activePlayers = room.players.filter((pl) => pl.status !== 'eliminated');
          if (activePlayers.every((pl) => pl.votedFor !== '')) {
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
          await saveRoom(room);
          broadcastRoom(room);
        } else if (type === 'room:chat') {
          const now = Date.now();
          if (now - (chatRateLimit.get(effectiveUid) ?? 0) < 1000) {
            ws.send(JSON.stringify({ type: 'error', error: 'Chat rate limit exceeded.' }));
            return;
          }
          chatRateLimit.set(effectiveUid, now);
          const clean = sanitizeChat(String(msg.text || ''));
          if (!clean) return;
          room.chat.push({
            id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: effectiveUid,
            senderName: sanitizeUsername(msg.username, 'Operative'),
            text: clean,
            createdAt: new Date().toISOString(),
          });
          await saveRoom(room);
          broadcastChat(room);
        } else if (type === 'room:leave') {
          room.players = room.players.filter((pl) => pl.uid !== effectiveUid);
          roomSockets.get(roomId)?.delete(effectiveUid);
          if (room.players.length === 0) await deleteRoom(roomId);
          else {
            await saveRoom(room);
            broadcastRoom(room);
          }
        }
      } catch {
        // Ignore invalid WS packets
      }
    });

    ws.on('close', async () => {
      if (!boundRoomId || !boundUid) return;
      roomSockets.get(boundRoomId)?.delete(boundUid);
      try {
        const room = await getRoomById(boundRoomId);
        if (room) {
          const p = room.players.find((pl) => pl.uid === boundUid);
          if (p && p.status === 'connected') p.status = 'disconnected';
          await saveRoom(room);
          broadcastRoom(room);
        }
      } catch {
        // Ignore cleanup errors
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `SHADOW PROTOCOL server running on http://0.0.0.0:${PORT} (DB: ${
        isNeonConfigured() ? 'Neon PostgreSQL' : 'In-Memory Fallback'
      })`
    );
  });
}

void startServer();
