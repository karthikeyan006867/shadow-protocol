import { isNeonConfigured } from '../lib/serverDb.js';

interface ApiRes {
  json: (data: unknown) => void;
}

export default function handler(_req: unknown, res: ApiRes) {
  res.json({
    ok: true,
    websocket: false,
    mode: 'vercel-serverless',
    database: isNeonConfigured() ? 'neon-postgres' : 'memory',
    clerkConfigured: Boolean(process.env.CLERK_SECRET_KEY),
    timestamp: Date.now(),
  });
}
