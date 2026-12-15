import { getQueryParam } from '../lib/serverAuth.js';
import { getLeaderboardPage } from '../lib/serverDb.js';

interface ApiReq {
  method?: string;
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
    const mode = getQueryParam(req.query, 'mode') || 'global';
    const page = Number(getQueryParam(req.query, 'page') || 0);
    const limit = Number(getQueryParam(req.query, 'limit') || 10);
    const result = await getLeaderboardPage(mode, page, limit);
    res.status(200).json(result);
  } catch (err) {
    console.error('Leaderboard API error:', err);
    res.status(500).json({ error: 'Unable to fetch leaderboard rankings.' });
  }
}
