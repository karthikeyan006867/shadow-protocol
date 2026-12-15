import { extractBearerHeader, getQueryParam, verifyClerkBearer } from '../../../lib/serverAuth.js';
import { setFriendRoomInvite } from '../../../lib/serverDb.js';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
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

  const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const friendshipId = getQueryParam(req.query, 'id');
  if (!friendshipId) {
    res.status(400).json({ error: 'Friendship ID required.' });
    return;
  }

  try {
    const body = req.body ?? {};
    const roomCode = typeof body.roomCode === 'string' ? body.roomCode : '';
    const friend = await setFriendRoomInvite(uid, friendshipId, roomCode);
    if (!friend) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    res.status(200).json({ friend });
  } catch (err) {
    console.error('Invite friend API error:', err);
    res.status(500).json({ error: 'Could not send room invitation.' });
  }
}
