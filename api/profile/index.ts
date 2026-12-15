import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import { updateProfileAppearance, upsertProfileOnLogin } from '../../lib/serverDb.js';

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
    res.status(401).json({ error: 'Valid Clerk authentication required.' });
    return;
  }

  const body = req.body ?? {};

  try {
    if (req.method === 'POST') {
      const profile = await upsertProfileOnLogin(uid, {
        username: body.username,
        email: body.email,
        settings: body.settings,
      });
      res.status(200).json({ profile });
      return;
    }

    if (req.method === 'PATCH') {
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

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Profile API error:', err);
    res.status(500).json({ error: 'Database operation failed.' });
  }
}
