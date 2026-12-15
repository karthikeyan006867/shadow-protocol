import { extractBearerHeader, verifyClerkBearer } from '../../lib/serverAuth.js';
import { getMatchesForUser } from '../../lib/serverDb.js';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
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

  const uid = await verifyClerkBearer(extractBearerHeader(req.headers));
  if (!uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const matches = await getMatchesForUser(uid, 20);
    res.status(200).json({ matches });
  } catch (err) {
    console.error('Match history API error:', err);
    res.status(500).json({ error: 'Unable to load match history.' });
  }
}
