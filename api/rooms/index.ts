import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import {
  listPublicWaitingRooms,
  sanitizeUsername,
  saveRoom,
  ServerPlayer,
  ServerRoom,
} from '../../lib/serverDb.js';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: Record<string, unknown>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (data: unknown) => void;
}

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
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

export default async function handler(req: ApiReq, res: ApiRes) {
  try {
    if (req.method === 'GET') {
      const publicList = (await listPublicWaitingRooms()).map((r) => serializeRoomForPlayer(r, ''));
      res.status(200).json({ rooms: publicList });
      return;
    }

    if (req.method === 'POST') {
      const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
      const body = req.body ?? {};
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

      await saveRoom(room);
      res.status(200).json({ room: serializeRoomForPlayer(room, hostId) });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Rooms API error:', err);
    res.status(500).json({ error: 'Room operation failed.' });
  }
}
