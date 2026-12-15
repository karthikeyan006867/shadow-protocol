import { createRemoteJWKSet, jwtVerify } from 'jose';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface Req {
  method?: string;
  headers: Record<string, string | undefined>;
  body?: Record<string, unknown>;
}

interface Res {
  status: (code: number) => Res;
  json: (data: unknown) => void;
}

export default async function handler(req: Req, res: Res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0887538719';
  try {
    const token = authHeader.slice(7).trim();
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    const uid = payload.sub;
    const body = req.body ?? {};
    const duration = Math.max(1, Math.min(7200, Number(body.durationSec ?? 60)));
    const winner = body.winner === 'DECOY' ? 'DECOY' : 'OPERATIVE';
    const verifiedXp = winner === 'OPERATIVE' ? 180 : 120;

    res.status(200).json({
      verified: true,
      uid,
      winner,
      duration,
      verifiedXp,
      validatedAt: new Date().toISOString(),
    });
  } catch {
    res.status(403).json({ error: 'Invalid Firebase ID token.' });
  }
}
