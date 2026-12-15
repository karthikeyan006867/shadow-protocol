import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import { createFriendRequest, getFriendshipsForUser } from '../../lib/serverDb.js';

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
  const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    if (req.method === 'GET') {
      const friends = await getFriendshipsForUser(uid);
      res.status(200).json({ friends });
      return;
    }

    if (req.method === 'POST') {
      const body = req.body ?? {};
      const recipientUid = typeof body.recipientUid === 'string' ? body.recipientUid.trim() : '';
      const recipientName =
        typeof body.recipientName === 'string' ? body.recipientName.trim() : 'Operative';
      if (!recipientUid || recipientUid === uid) {
        res.status(400).json({ error: 'Valid recipient Operative ID required.' });
        return;
      }
      const friend = await createFriendRequest(uid, recipientUid, recipientName);
      res.status(200).json({ friend });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Friends API error:', err);
    res.status(500).json({ error: 'Unable to process friend request.' });
  }
}
