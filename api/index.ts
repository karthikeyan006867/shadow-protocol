import { randomBytes, randomInt } from 'node:crypto';
import { extractBearerHeader, getQueryParam, verifyClerkBearer } from '../lib/serverAuth.js';
import {
  applyRoomAction,
  createInitialLiveState,
  createInitialSurveillance,
  normalizeSecurityTier,
  serializeRoomForPlayer,
  tickRoomSurveillance,
} from '../lib/roomActions.js';
import {
  acceptFriendRequest,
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
  ServerPlayer,
  ServerRoom,
  setFriendRoomInvite,
  updateProfileAppearance,
  upsertProfileOnLogin,
} from '../lib/serverDb.js';

interface ApiReq {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (data: unknown) => void;
}

const VALID_AVATARS = new Set<ServerPlayer['avatar']>(['ghost', 'cipher', 'spectre', 'warden']);
const VALID_VISIBILITIES = new Set<ServerRoom['visibility']>(['public', 'private', 'friends']);
const ID_PATTERN = /^[a-zA-Z0-9_\-:]{1,128}$/;
const GUEST_UID_PATTERN = /^guest_[a-zA-Z0-9_\-]{2,56}$/;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return out;
}

function makeRoomId(): string {
  return `room_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
}

function getPublicClerkKey(): string | null {
  const candidates = [
    process.env.VITE_CLERK_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    process.env.CLERK_PUBLISHABLE_KEY,
  ];
  for (const val of candidates) {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    if (trimmed.startsWith('pk_')) return trimmed;
  }
  return null;
}

function parseFiniteNumber(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parseBody(raw: unknown): { ok: true; data: Record<string, unknown> } | { ok: false } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, data: {} };
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ok: true, data: parsed as Record<string, unknown> };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ok: true, data: raw as Record<string, unknown> };
  }
  return { ok: false };
}

function buildQuery(req: ApiReq, parsedUrl: URL): Record<string, string | string[] | undefined> {
  const merged: Record<string, string | string[] | undefined> = {};
  for (const [k, v] of parsedUrl.searchParams.entries()) {
    const prev = merged[k];
    if (prev === undefined) merged[k] = v;
    else if (Array.isArray(prev)) prev.push(v);
    else merged[k] = [prev, v];
  }
  if (req.query) {
    for (const [k, v] of Object.entries(req.query)) {
      if (v !== undefined) merged[k] = v;
    }
  }
  return merged;
}

function resolveSubpath(
  parsedUrl: URL,
  query: Record<string, string | string[] | undefined>
): string {
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';
  // Prefer the real URL pathname when Vercel forwards it intact; fall back to
  // the rewrite parameter only when invoked at the /api or /api/index target.
  if (pathname !== '/' && pathname !== '/api' && pathname !== '/api/index') {
    const stripped = pathname.startsWith('/api/') ? pathname.slice(5) : pathname.slice(1);
    return stripped.replace(/^\/+|\/+$/g, '');
  }
  const rewritten = getQueryParam(query, '__route').trim();
  return rewritten.replace(/^\/+|\/+$/g, '');
}

function resolveRoomUid(verifiedUid: string | null, rawUid: unknown): string {
  if (verifiedUid) return verifiedUid;
  const candidate = typeof rawUid === 'string' ? rawUid.trim() : '';
  return GUEST_UID_PATTERN.test(candidate) ? candidate : '';
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export default async function handler(req: ApiReq, res: ApiRes) {
  const method = (req.method || 'GET').toUpperCase();
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const query = buildQuery(req, parsedUrl);
  const subpath = resolveSubpath(parsedUrl, query);

  try {
    // GET /api/health
    if (subpath === 'health') {
      if (method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const clerkPublishableKey = getPublicClerkKey();
      res.status(200).json({
        ok: true,
        websocket: false,
        mode: 'vercel-serverless',
        database: isNeonConfigured() ? 'neon-postgres' : 'memory',
        clerkConfigured: Boolean(process.env.CLERK_SECRET_KEY || clerkPublishableKey),
        clerkPublishableKey,
        timestamp: Date.now(),
      });
      return;
    }

    // GET /api/leaderboard
    if (subpath === 'leaderboard') {
      if (method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const mode = getQueryParam(query, 'mode') || 'global';
      const page = parseFiniteNumber(getQueryParam(query, 'page') || 0, 0);
      const limit = parseFiniteNumber(getQueryParam(query, 'limit') || 10, 10);
      const result = await getLeaderboardPage(mode, page, limit);
      res.status(200).json(result);
      return;
    }

    // POST | PATCH /api/profile
    if (subpath === 'profile') {
      if (method !== 'POST' && method !== 'PATCH') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
      if (!uid) {
        res.status(401).json({ error: 'Valid Clerk authentication required.' });
        return;
      }
      const parsed = parseBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const body = parsed.data;
      if (method === 'POST') {
        const profile = await upsertProfileOnLogin(uid, {
          username: body.username,
          email: body.email,
          settings: body.settings,
        });
        res.status(200).json({ profile });
        return;
      }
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
      res.status(200).json({ profile });
      return;
    }

    // POST /api/profile/mission
    if (subpath === 'profile/mission') {
      if (method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
      if (!uid) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const parsed = parseBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const body = parsed.data;
      const profile = await recordMissionForProfile(uid, {
        missionId: body.missionId,
        success: body.success,
        elapsedSec: parseFiniteNumber(body.elapsedSec ?? 30, 30),
        stars: parseFiniteNumber(body.stars ?? 0, 0),
        xpEarned: parseFiniteNumber(body.xpEarned ?? 0, 0),
        newAchievements: body.newAchievements,
      });
      if (!profile) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.status(200).json({ profile });
      return;
    }

    // GET /api/matches
    if (subpath === 'matches') {
      if (method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
      if (!uid) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const matches = await getMatchesForUser(uid, 20);
      res.status(200).json({ matches });
      return;
    }

    // POST /api/matches/finalize
    if (subpath === 'matches/finalize') {
      if (method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
      if (!uid) {
        res.status(401).json({ error: 'Valid Clerk authentication token required.' });
        return;
      }
      const parsed = parseBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const body = parsed.data;
      const duration = Math.max(
        1,
        Math.min(7200, Math.round(parseFiniteNumber(body.durationSec ?? 60, 60)))
      );
      const winner = body.winner === 'DECOY' ? 'DECOY' : 'OPERATIVE';
      const roomId = typeof body.roomId === 'string' ? body.roomId.slice(0, 64) : 'multiplayer';
      const verifiedXp = winner === 'OPERATIVE' ? 180 : 120;
      const saved = await saveFinalizedMatch(uid, roomId, winner, duration);
      res.status(200).json({
        verified: true,
        matchId: saved.id,
        uid,
        winner,
        duration,
        verifiedXp,
        validatedAt: saved.completedAt,
      });
      return;
    }

    // GET | POST /api/friends
    if (subpath === 'friends') {
      if (method !== 'GET' && method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
      if (!uid) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (method === 'GET') {
        const friends = await getFriendshipsForUser(uid);
        res.status(200).json({ friends });
        return;
      }
      const parsed = parseBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const body = parsed.data;
      const recipientUid = typeof body.recipientUid === 'string' ? body.recipientUid.trim() : '';
      const recipientName =
        typeof body.recipientName === 'string' ? body.recipientName.trim() : 'Operative';
      if (!recipientUid || recipientUid === uid || recipientUid.length > 128) {
        res.status(400).json({ error: 'Valid recipient Operative ID required.' });
        return;
      }
      const friend = await createFriendRequest(uid, recipientUid, recipientName);
      res.status(200).json({ friend });
      return;
    }

    // POST /api/friends/:id/accept | /api/friends/:id/invite
    if (subpath.startsWith('friends/')) {
      const parts = subpath.split('/');
      if (parts.length === 3 && (parts[2] === 'accept' || parts[2] === 'invite')) {
        if (method !== 'POST') {
          res.status(405).json({ error: 'Method not allowed' });
          return;
        }
        const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
        if (!uid) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }
        const friendshipId = decodeSegment(parts[1]);
        if (!friendshipId || !ID_PATTERN.test(friendshipId)) {
          res.status(400).json({ error: 'Valid friendship ID required.' });
          return;
        }
        if (parts[2] === 'accept') {
          const friend = await acceptFriendRequest(uid, friendshipId);
          if (!friend) {
            res.status(403).json({ error: 'Not authorized to accept this request.' });
            return;
          }
          res.status(200).json({ friend });
          return;
        }
        const parsed = parseBody(req.body);
        if (!parsed.ok) {
          res.status(400).json({ error: 'Invalid JSON request body.' });
          return;
        }
        const roomCode = typeof parsed.data.roomCode === 'string' ? parsed.data.roomCode : '';
        const friend = await setFriendRoomInvite(uid, friendshipId, roomCode);
        if (!friend) {
          res.status(403).json({ error: 'Not authorized.' });
          return;
        }
        res.status(200).json({ friend });
        return;
      }
    }

    // GET | POST /api/rooms
    if (subpath === 'rooms') {
      if (method === 'GET') {
        const publicList = (await listPublicWaitingRooms()).map((r) =>
          serializeRoomForPlayer(r, '')
        );
        res.status(200).json({ rooms: publicList });
        return;
      }
      if (method === 'POST') {
        const parsed = parseBody(req.body);
        if (!parsed.ok) {
          res.status(400).json({ error: 'Invalid JSON request body.' });
          return;
        }
        const body = parsed.data;
        const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
        const hostId = resolveRoomUid(verifiedUid, body.hostId);
        if (!hostId) {
          res.status(401).json({ error: 'Valid signed-in account or guest ID required.' });
          return;
        }
        const username = sanitizeUsername(body.username, 'Operative');
        const rawAvatar = String(body.avatar) as ServerPlayer['avatar'];
        const avatar: ServerPlayer['avatar'] = VALID_AVATARS.has(rawAvatar) ? rawAvatar : 'ghost';
        const rawVis = String(body.visibility) as ServerRoom['visibility'];
        const visibility: ServerRoom['visibility'] = VALID_VISIBILITIES.has(rawVis)
          ? rawVis
          : 'public';
        const maxPlayers = Math.min(12, Math.max(2, Math.round(parseFiniteNumber(body.maxPlayers ?? 8, 8))));
        const durationMinutes = Math.min(
          20,
          Math.max(3, Math.round(parseFiniteNumber(body.durationMinutes ?? 8, 8)))
        );

        const securityTier = normalizeSecurityTier(body.securityTier);
        const roomCode = makeRoomCode();

        const room: ServerRoom = {
          id: makeRoomId(),
          hostId,
          roomCode,
          visibility,
          maxPlayers,
          status: 'waiting',
          phase: 'lobby',
          mapId: typeof body.mapId === 'string' ? body.mapId.slice(0, 40) : 'mission-03',
          durationMinutes,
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
        await saveRoom(room);
        res.status(200).json({ room: serializeRoomForPlayer(room, hostId) });
        return;
      }
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    // POST /api/rooms/join
    if (subpath === 'rooms/join') {
      if (method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const parsed = parseBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const body = parsed.data;
      const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
      const uid = resolveRoomUid(verifiedUid, body.uid);
      if (!uid) {
        res.status(401).json({ error: 'Valid signed-in account or guest ID required.' });
        return;
      }
      const roomCode = typeof body.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';
      if (!roomCode || roomCode.length > 16) {
        res.status(400).json({ error: 'Valid room code required.' });
        return;
      }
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
        const username = sanitizeUsername(body.username, 'Operative');
        const rawAvatar = String(body.avatar) as ServerPlayer['avatar'];
        const avatar: ServerPlayer['avatar'] = VALID_AVATARS.has(rawAvatar) ? rawAvatar : 'ghost';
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
      res.status(200).json({ room: serializeRoomForPlayer(room, uid) });
      return;
    }

    // GET /api/rooms/state
    if (subpath === 'rooms/state') {
      if (method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const roomId = getQueryParam(query, 'roomId').trim();
      const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
      const uid = resolveRoomUid(verifiedUid, getQueryParam(query, 'uid'));
      if (!roomId || !ID_PATTERN.test(roomId) || !uid) {
        res.status(400).json({ error: 'Valid roomId and operative ID are required.' });
        return;
      }
      const room = await getRoomById(roomId);
      if (!room) {
        res.status(404).json({ error: 'Room closed or expired.', closed: true });
        return;
      }
      if (!room.players.some((p) => p.uid === uid)) {
        res.status(403).json({ error: 'Not a member of this room.' });
        return;
      }
      if (tickRoomSurveillance(room)) {
        await saveRoom(room);
      }
      res.status(200).json({
        room: serializeRoomForPlayer(room, uid),
        messages: room.chat.slice(-40),
      });
      return;
    }

    // POST /api/rooms/action
    if (subpath === 'rooms/action') {
      if (method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const parsed = parseBody(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      const body = parsed.data;
      const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
      const uid = resolveRoomUid(verifiedUid, body.uid);
      const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
      const type = typeof body.type === 'string' ? body.type.trim() : '';
      if (!roomId || !ID_PATTERN.test(roomId) || !uid || !type) {
        res.status(400).json({ error: 'Valid roomId, operative ID, and action type required.' });
        return;
      }
      const room = await getRoomById(roomId);
      if (!room) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      if (!room.players.some((p) => p.uid === uid)) {
        res.status(403).json({ error: 'Not a member of this room.' });
        return;
      }
      if (tickRoomSurveillance(room)) {
        await saveRoom(room);
      }
      const result = await applyRoomAction(room, uid, {
        type,
        ready: typeof body.ready === 'boolean' ? body.ready : undefined,
        targetUid: typeof body.targetUid === 'string' ? body.targetUid : undefined,
        username: body.username,
        text: typeof body.text === 'string' ? body.text : undefined,
        sabotageType: typeof body.sabotageType === 'string' ? body.sabotageType : undefined,
        taskId: typeof body.taskId === 'string' ? body.taskId : undefined,
        zoneDifficulty: typeof body.zoneDifficulty === 'string' ? body.zoneDifficulty : undefined,
        x: body.x,
        z: body.z,
        yaw: body.yaw,
        hp: body.hp,
        state: body.state,
        crouching: body.crouching,
        suitColor: body.suitColor,
        x1: body.x1,
        z1: body.z1,
        x2: body.x2,
        z2: body.z2,
        botId: typeof body.botId === 'string' ? body.botId : undefined,
        hitKind: typeof body.hitKind === 'string' ? body.hitKind : undefined,
      });
      if (result.error) {
        res.status(result.statusCode ?? 400).json({ error: result.error });
        return;
      }
      if (result.deleted) {
        res.status(200).json({ deleted: true, room: null, messages: [] });
        return;
      }
      res.status(200).json({
        room: serializeRoomForPlayer(room, uid),
        messages: room.chat.slice(-40),
      });
      return;
    }

    res.status(404).json({ error: 'API route not found.' });
  } catch (err) {
    console.error(`API error [${method} /api/${subpath}]:`, err);
    res.status(500).json({ error: 'Internal server error.' });
  }
}
