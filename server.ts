import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyClerkBearer } from './lib/serverAuth.ts';
import {
  applyRoomAction,
  createInitialLiveState,
  createInitialSurveillance,
  ensureLiveState,
  normalizeSecurityTier,
  serializeRoomForPlayer,
  tickRoomSurveillance,
} from './lib/roomActions.ts';
import {
  acceptFriendRequest,
  cleanupExpiredRooms,
  createFriendRequest,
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
  ServerLivePlayer,
  ServerPlayer,
  ServerRoom,
  setFriendRoomInvite,
  updateProfileAppearance,
  upsertProfileOnLogin,
} from './lib/serverDb.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const roomSockets = new Map<string, Map<string, WebSocket>>();
const roomLivePoses = new Map<string, Map<string, ServerLivePlayer>>();
const roomZoneFactor = new Map<string, number>();
const chatRateLimit = new Map<string, number>();

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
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

// Live surveillance tick for active WebSocket rooms (sweeps, passive alert, lockdown)
setInterval(async () => {
  const activeIds = Array.from(roomSockets.keys());
  for (const roomId of activeIds) {
    const conns = roomSockets.get(roomId);
    if (!conns || conns.size === 0) {
      roomSockets.delete(roomId);
      roomLivePoses.delete(roomId);
      roomZoneFactor.delete(roomId);
      continue;
    }
    try {
      const room = await getRoomById(roomId);
      if (!room) continue;
      if (room.phase === 'objectives' && tickRoomSurveillance(room)) {
        roomZoneFactor.set(roomId, ensureLiveState(room).zoneRadiusFactor);
        await saveRoom(room);
        broadcastRoom(room);
      }
    } catch {
      // Ignore transient tick errors
    }
  }
}, 2000);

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
    const maxPlayers = Math.min(12, Math.max(2, Number(body.maxPlayers || 8)));
    const securityTier = normalizeSecurityTier(body.securityTier);
    const roomCode = makeCode();
    const room: ServerRoom = {
      id,
      hostId,
      roomCode,
      visibility: ['public', 'private', 'friends'].includes(String(body.visibility))
        ? (body.visibility as ServerRoom['visibility'])
        : 'public',
      maxPlayers,
      status: 'waiting',
      phase: 'lobby',
      mapId: typeof body.mapId === 'string' ? body.mapId.slice(0, 40) : 'mission-03',
      durationMinutes: Math.min(20, Math.max(3, Number(body.durationMinutes || 8))),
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
      surveillance: createInitialSurveillance(securityTier, 1),
      liveState: createInitialLiveState(roomCode),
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
        if (room.surveillance) {
          room.surveillance.tasksRequired = Math.max(5, room.players.length * 5);
        }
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
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl || '/@vite/client');
        if (!result) return next();
        const code = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* Vite HMR WebSocket disabled in Express middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'text/javascript');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(code);
      } catch (err) {
        next(err);
      }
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

        // Fast-path real-time player movement streaming (~15Hz) over WebSocket — pure in-memory cache (no per-frame DB query)
        if (type === 'player:state' || type === 'player:sync') {
          const x = Number(msg.x);
          const z = Number(msg.z);
          if (!Number.isFinite(x) || !Number.isFinite(z)) return;
          const now = Date.now();
          let poses = roomLivePoses.get(roomId);
          if (!poses) {
            poses = new Map<string, ServerLivePlayer>();
            roomLivePoses.set(roomId, poses);
          }
          const prev = poses.get(effectiveUid);
          const rawState = String(msg.state || 'IDLE').toUpperCase();
          const safeState: ServerLivePlayer['state'] =
            rawState === 'WALK' || rawState === 'WALKING'
              ? 'WALKING'
              : rawState === 'RUN' || rawState === 'RUNNING'
              ? 'RUNNING'
              : rawState === 'HACK' || rawState === 'INTERACTING'
              ? 'INTERACTING'
              : rawState === 'CAUGHT' || rawState === 'DETECTED'
              ? 'DETECTED'
              : rawState === 'DISABLED'
              ? 'DISABLED'
              : rawState === 'COMPLETED'
              ? 'COMPLETED'
              : 'IDLE';
          const suitOptions: ServerLivePlayer['suitColor'][] = ['cyan', 'cobalt', 'violet', 'amber'];
          let h = 0;
          for (let i = 0; i < effectiveUid.length; i++) h = (h * 31 + effectiveUid.charCodeAt(i)) >>> 0;
          const fallbackSuit = suitOptions[h % suitOptions.length];
          const rawSuit = String(msg.suitColor || '');
          const suitColor: ServerLivePlayer['suitColor'] =
            rawSuit === 'cyan' || rawSuit === 'cobalt' || rawSuit === 'violet' || rawSuit === 'amber'
              ? rawSuit
              : prev?.suitColor || fallbackSuit;
          const rawAvatar = String(msg.avatar || '');
          const avatar: ServerLivePlayer['avatar'] =
            rawAvatar === 'ghost' || rawAvatar === 'cipher' || rawAvatar === 'spectre' || rawAvatar === 'warden'
              ? rawAvatar
              : prev?.avatar || 'ghost';
          const pose: ServerLivePlayer = {
            uid: effectiveUid,
            username: sanitizeUsername(msg.username || prev?.username || 'Operative', 'Operative'),
            avatar,
            suitColor,
            x: Math.max(-10, Math.min(240, x)),
            z: Math.max(-10, Math.min(240, z)),
            yaw: Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : prev?.yaw ?? 0,
            hp: Math.max(0, Math.min(100, Number.isFinite(Number(msg.hp)) ? Number(msg.hp) : prev?.hp ?? 100)),
            state: safeState,
            crouching: Boolean(msg.crouching),
            updatedAt: now,
          };
          poses.set(effectiveUid, pose);
          // Prune stale sockets > 18s
          const serialized: Record<string, ServerLivePlayer> = {};
          for (const [pUid, pPose] of poses.entries()) {
            if (now - pPose.updatedAt > 18000) {
              poses.delete(pUid);
            } else {
              serialized[pUid] = pPose;
            }
          }
          const conns = roomSockets.get(roomId);
          if (conns) {
            const payload = JSON.stringify({
              type: 'world:players',
              players: serialized,
              zoneRadiusFactor: roomZoneFactor.get(roomId) ?? 1,
            });
            for (const sock of conns.values()) {
              if (sock.readyState === WebSocket.OPEN) sock.send(payload);
            }
          }
          return;
        }

        const room = await getRoomById(roomId);
        if (!room) return;

        if (type === 'room:chat') {
          const now = Date.now();
          if (now - (chatRateLimit.get(effectiveUid) ?? 0) < 1000) {
            ws.send(JSON.stringify({ type: 'error', error: 'Chat rate limit exceeded.' }));
            return;
          }
          chatRateLimit.set(effectiveUid, now);
        }

        if (tickRoomSurveillance(room)) {
          await saveRoom(room);
        }

        const result = await applyRoomAction(room, effectiveUid, {
          type,
          ready: typeof msg.ready === 'boolean' ? msg.ready : undefined,
          targetUid: typeof msg.targetUid === 'string' ? msg.targetUid : undefined,
          username: msg.username,
          text: typeof msg.text === 'string' ? msg.text : undefined,
          sabotageType: typeof msg.sabotageType === 'string' ? msg.sabotageType : undefined,
          taskId: typeof msg.taskId === 'string' ? msg.taskId : undefined,
          zoneDifficulty: typeof msg.zoneDifficulty === 'string' ? msg.zoneDifficulty : undefined,
          x: msg.x,
          z: msg.z,
          yaw: msg.yaw,
          hp: msg.hp,
          state: msg.state,
          crouching: msg.crouching,
          suitColor: msg.suitColor,
          x1: msg.x1,
          z1: msg.z1,
          x2: msg.x2,
          z2: msg.z2,
          botId: typeof msg.botId === 'string' ? msg.botId : undefined,
          hitKind: typeof msg.hitKind === 'string' ? msg.hitKind : undefined,
        });

        if (result.error) {
          ws.send(JSON.stringify({ type: 'error', error: result.error }));
          return;
        }
        if (type === 'room:start' && !result.error) {
          roomLivePoses.delete(roomId);
          roomZoneFactor.set(roomId, 1);
        }
        if (type === 'room:leave') {
          roomSockets.get(roomId)?.delete(effectiveUid);
          roomLivePoses.get(roomId)?.delete(effectiveUid);
        }
        if (result.deleted) {
          roomSockets.delete(roomId);
          roomLivePoses.delete(roomId);
          roomZoneFactor.delete(roomId);
          return;
        }
        if (room.liveState) {
          roomZoneFactor.set(roomId, room.liveState.zoneRadiusFactor);
          const poses = roomLivePoses.get(roomId);
          if (poses) {
            for (const [pUid, lp] of Object.entries(room.liveState.players)) {
              const cached = poses.get(pUid);
              if (cached) {
                cached.hp = lp.hp;
              }
            }
          }
        }
        if (result.chatUpdated) broadcastChat(room);
        if (result.stateUpdated) broadcastRoom(room);
      } catch {
        // Ignore invalid WS packets
      }
    });

    ws.on('close', async () => {
      if (!boundRoomId || !boundUid) return;
      roomSockets.get(boundRoomId)?.delete(boundUid);
      roomLivePoses.get(boundRoomId)?.delete(boundUid);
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
