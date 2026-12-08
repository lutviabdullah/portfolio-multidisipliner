import { crawlPortfolio } from '../scripts/sync-google-sites.mjs';

/**
 * Vercel Serverless / Cron Endpoint: GET|POST /api/sync
 * Protected with fail-closed Bearer token (compatible with Vercel CRON_SECRET).
 */
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET || process.env.SYNC_SECRET;

  // Fail-closed: tolak semua request jika token rahasia belum dikonfigurasi di Vercel
  if (!secret) {
    return res.status(503).json({ ok: false, error: 'Sync endpoint is disabled' });
  }

  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${secret}`) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  try {
    const data = await crawlPortfolio({ autoTranslate: false });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      mode: 'vercel-live',
      meta: data.meta,
      data,
    });
  } catch (err) {
    console.error('[api/sync] Crawl failed:', err);
    res.status(500).json({ ok: false, error: 'Internal sync error' });
  }
}