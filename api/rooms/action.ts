import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import { getRoomById } from '../../lib/serverDb.js';
import { applyRoomAction, serializeRoomForPlayer } from '../../lib/roomActions.js';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: Record<string, unknown>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (data: unknown) => void;
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const verifiedUid = await verifyClerkBearer(extractBearerHeader(req.headers));
    const body = req.body ?? {};
    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    const uid = verifiedUid || (typeof body.uid === 'string' ? body.uid.trim() : '');
    const type = typeof body.type === 'string' ? body.type.trim() : '';

    if (!roomId || !uid || !type) {
      res.status(400).json({ error: 'roomId, operative ID, and action type required.' });
      return;
    }

    const room = await getRoomById(roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }

    const result = await applyRoomAction(room, uid, {
      type,
      ready: typeof body.ready === 'boolean' ? body.ready : undefined,
      targetUid: typeof body.targetUid === 'string' ? body.targetUid : undefined,
      username: body.username,
      text: typeof body.text === 'string' ? body.text : undefined,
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
  } catch (err) {
    console.error('Room action POST error:', err);
    res.status(500).json({ error: 'Room action failed.' });
  }
}
