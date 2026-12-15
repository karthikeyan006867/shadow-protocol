export default function handler(_req: unknown, res: { json: (data: unknown) => void }) {
  res.json({
    ok: true,
    websocket: false,
    mode: 'vercel-serverless',
    timestamp: Date.now(),
  });
}
