import { crawlPortfolio } from '../scripts/sync-google-sites.mjs';

/**
 * Vercel Serverless Function: GET /api/portfolio
 * Live-crawls https://sites.google.com/view/lutviabdullah and caches at the Vercel CDN Edge
 * for 5 minutes (s-maxage=300) with background stale-while-revalidate, so Google Sites edits
 * appear automatically on the new portfolio URL with zero manual redeployment.
 */
export default async function handler(req, res) {
  try {
    const data = await crawlPortfolio({ autoTranslate: false });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.status(200).json(data);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: `Failed to sync from Google Sites: ${err.message}`,
    });
  }
}
