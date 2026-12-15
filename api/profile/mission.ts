import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import { recordMissionForProfile } from '../../lib/serverDb.js';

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

  const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const body = req.body ?? {};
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
    res.status(200).json({ profile });
  } catch (err) {
    console.error('Mission record API error:', err);
    res.status(500).json({ error: 'Database operation failed.' });
  }
}
