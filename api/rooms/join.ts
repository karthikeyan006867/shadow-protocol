import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import {
  getRoomByCode,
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
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
    const body = req.body ?? {};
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

    res.status(200).json({ room: serializeRoomForPlayer(room, uid) });
  } catch (err) {
    console.error('Join room API error:', err);
    res.status(500).json({ error: 'Failed to join room.' });
  }
}
