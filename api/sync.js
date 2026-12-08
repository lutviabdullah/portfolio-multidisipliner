import { crawlPortfolio } from '../scripts/sync-google-sites.mjs';

/**
 * Vercel Serverless / Cron Endpoint: GET|POST /api/sync
 * Performs an immediate uncached crawl of Google Sites and returns the fresh JSON + metadata.
 */
export default async function handler(req, res) {
  const secret = process.env.SYNC_SECRET;
  if (secret) {
    const auth = req.headers.authorization || '';
    const provided = req.query?.secret || auth.replace(/^Bearer\s+/i, '');
    if (provided !== secret) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }

  try {
    const data = await crawlPortfolio({ autoTranslate: false });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(200).json({
      ok: true,
      mode: 'vercel-live',
      meta: data.meta,
      data,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
}
