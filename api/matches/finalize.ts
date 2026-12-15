import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import { saveFinalizedMatch } from '../../lib/serverDb.js';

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
    res.status(401).json({ error: 'Valid Clerk authentication token required.' });
    return;
  }

  try {
    const body = req.body ?? {};
    const duration = Math.max(1, Math.min(7200, Math.round(Number(body.durationSec ?? 60))));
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
  } catch (err) {
    console.error('Match finalize error:', err);
    res.status(500).json({ error: 'Failed to finalize match.' });
  }
}
