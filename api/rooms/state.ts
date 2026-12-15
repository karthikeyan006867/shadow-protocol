import { extractBearerHeader, getQueryParam, verifyClerkBearer } from '../../lib/serverAuth.js';
import { getRoomById } from '../../lib/serverDb.js';
import { serializeRoomForPlayer } from '../../lib/roomActions.js';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (data: unknown) => void;
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const roomId = getQueryParam(req.query, 'roomId').trim();
    const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
    const uid = verifiedUid || getQueryParam(req.query, 'uid').trim();

    if (!roomId || !uid) {
      res.status(400).json({ error: 'roomId and operative ID are required.' });
      return;
    }

    const room = await getRoomById(roomId);
    if (!room) {
      res.status(404).json({ error: 'Room closed or expired.', closed: true });
      return;
    }

    res.status(200).json({
      room: serializeRoomForPlayer(room, uid),
      messages: room.chat.slice(-40),
    });
  } catch (err) {
    console.error('Room state GET error:', err);
    res.status(500).json({ error: 'Unable to fetch room state.' });
  }
}
