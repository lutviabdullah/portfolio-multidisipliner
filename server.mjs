#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSyncAndSave, SOURCE_BASE } from './scripts/sync-google-sites.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(PUBLIC_DIR, 'data', 'portfolio-data.json');
const HISTORY_FILE = path.join(PUBLIC_DIR, 'data', 'sync-history.json');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const SYNC_INTERVAL_MINUTES = Math.max(1, Number(process.env.SYNC_INTERVAL_MINUTES || 15));
const SYNC_SECRET = process.env.SYNC_SECRET || '';
const AUTO_TRANSLATE = process.env.AUTO_TRANSLATE === 'true';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let isSyncing = false;
let lastError = null;
let nextSyncAt = new Date(Date.now() + SYNC_INTERVAL_MINUTES * 60_000).toISOString();

async function performSync(reason = 'scheduled') {
  if (isSyncing) {
    return { skipped: true, reason: 'Sync already in progress' };
  }
  isSyncing = true;
  lastError = null;
  try {
    console.log(`[server] Running Google Sites sync (${reason})...`);
    const data = await runSyncAndSave({ autoTranslate: AUTO_TRANSLATE });
    nextSyncAt = new Date(Date.now() + SYNC_INTERVAL_MINUTES * 60_000).toISOString();
    console.log(
      `[server] Sync finished in ${data.meta.durationMs}ms — ${data.meta.diff.summary}`
    );
    return { skipped: false, data };
  } catch (err) {
    lastError = err.message;
    console.error('[server] Sync failed:', err.message);
    throw err;
  } finally {
    isSyncing = false;
  }
}

async function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  // API: Health check
  if (pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      sourceUrl: SOURCE_BASE,
      isSyncing,
      syncIntervalMinutes: SYNC_INTERVAL_MINUTES,
      nextSyncAt,
      lastError,
    });
  }

  // API: Get portfolio data (auto-synced)
  if (pathname === '/api/portfolio' && req.method === 'GET') {
    let data = await readJsonSafe(DATA_FILE);
    if (!data) {
      const result = await performSync('initial-boot');
      data = result.data || (await readJsonSafe(DATA_FILE));
    }
    return sendJson(res, 200, data);
  }

  // API: Sync status & history
  if (pathname === '/api/sync-status' && req.method === 'GET') {
    const data = await readJsonSafe(DATA_FILE);
    const history = await readJsonSafe(HISTORY_FILE, []);
    return sendJson(res, 200, {
      mode: 'live-server',
      sourceUrl: SOURCE_BASE,
      isSyncing,
      syncIntervalMinutes: SYNC_INTERVAL_MINUTES,
      nextSyncAt,
      lastError,
      meta: data?.meta || null,
      history: history.slice(0, 15),
    });
  }

  // API: Trigger immediate live sync
  if (pathname === '/api/sync' && (req.method === 'POST' || req.method === 'GET')) {
    if (SYNC_SECRET) {
      const auth = req.headers.authorization || '';
      const token = reqUrl.searchParams.get('secret') || auth.replace(/^Bearer\s+/i, '');
      if (token !== SYNC_SECRET) {
        return sendJson(res, 401, { ok: false, error: 'Invalid sync secret' });
      }
    }
    try {
      const result = await performSync('manual-trigger');
      const data = result.data || (await readJsonSafe(DATA_FILE));
      const history = await readJsonSafe(HISTORY_FILE, []);
      return sendJson(res, 200, {
        ok: true,
        skipped: Boolean(result.skipped),
        meta: data?.meta || null,
        data,
        history: history.slice(0, 15),
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  // Static files under public/
  const safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.json' ? 'no-cache' : 'public, max-age=300',
    });
    res.end(content);
  } catch {
    // SPA fallback to index.html
    try {
      const indexHtml = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(indexHtml);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    }
  }
});

// Start automatic background polling
setInterval(() => {
  performSync('interval-poller').catch(() => {});
}, SYNC_INTERVAL_MINUTES * 60_000);

server.listen(PORT, HOST, () => {
  console.log(`[server] Lutvi Abdullah Portfolio running at http://${HOST}:${PORT}`);
  console.log(`[server] Auto-syncing ${SOURCE_BASE} every ${SYNC_INTERVAL_MINUTES} minute(s)`);
});
