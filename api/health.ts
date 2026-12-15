import { isNeonConfigured } from '../lib/serverDb.js';

interface ApiRes {
  json: (data: unknown) => void;
}

function getPublicClerkKey(): string | null {
  const candidates = [
    process.env.VITE_CLERK_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    process.env.CLERK_PUBLISHABLE_KEY,
  ];
  for (const val of candidates) {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    if (trimmed.startsWith('pk_')) return trimmed;
  }
  return null;
}

export default function handler(_req: unknown, res: ApiRes) {
  const clerkPublishableKey = getPublicClerkKey();
  res.json({
    ok: true,
    websocket: false,
    mode: 'vercel-serverless',
    database: isNeonConfigured() ? 'neon-postgres' : 'memory',
    clerkConfigured: Boolean(process.env.CLERK_SECRET_KEY || clerkPublishableKey),
    clerkPublishableKey,
    timestamp: Date.now(),
  });
}
