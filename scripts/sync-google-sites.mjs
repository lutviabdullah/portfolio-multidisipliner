#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const ASSETS_DIR = path.join(PUBLIC_DIR, 'assets', 'synced');
const OUTPUT_FILE = path.join(DATA_DIR, 'portfolio-data.json');
const HISTORY_FILE = path.join(DATA_DIR, 'sync-history.json');

export const SOURCE_BASE = process.env.GOOGLE_SITES_URL || 'https://sites.google.com/view/lutviabdullah';
const BASE_PATH = new URL(SOURCE_BASE).pathname.replace(/\/$/, '');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function cleanText(str = '') {
  return str
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sha256(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

function classifyPage(slug, title = '') {
  const s = `${slug} ${title}`.toLowerCase();
  if (slug === 'home' || slug === '') return 'home';
  if (slug === 'about') return 'about';
  if (slug.startsWith('project/') || slug === 'project') return 'projects';
  if (s.includes('policy') || s.includes('esg') || s.includes('curriculum')) return 'policy-esg';
  if (s.includes('data-science') || s.includes('business-ai') || s.includes('analytics')) return 'data-ai';
  if (s.includes('internet-of-things') || s.includes('robotic') || s.includes('iot')) return 'iot-tech';
  if (s.includes('public-health') || s.includes('nutrition') || s.includes('research')) return 'nutrition-health';
  if (s.includes('community') || s.includes('fellow')) return 'community';
  if (s.includes('publication')) return 'publications';
  return 'projects';
}

function detectFileType(label = '', url = '') {
  const lower = `${label} ${url}`.toLowerCase();
  if (url.includes('youtube.com/embed')) return 'youtube';
  if (url.includes('docs.google.com/presentation')) return 'slides';
  if (url.includes('maps-api-ssl.google.com') || url.includes('google.com/maps')) return 'map';
  if (lower.endsWith('.pdf') || lower.includes('.pdf')) return 'pdf';
  if (lower.endsWith('.mp4') || lower.includes('.mp4') || lower.includes('.mov')) return 'video';
  if (lower.endsWith('.pptx') || lower.includes('.pptx') || lower.includes('.ppt')) return 'pptx';
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.includes('.png')) return 'image';
  if (url.includes('drive.google.com/file/d/')) return 'pdf';
  return 'embed';
}

function humanizeSlug(slug) {
  const part = slug.split('/').pop() || 'Home';
  return part
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function cleanEmbedTitle(raw = '', fallback = 'Document') {
  return (
    cleanText(
      raw
        .replace(/^Drive,\s*/i, '')
        .replace(/^YouTube Video,\s*/i, '')
        .replace(/^Presentation,\s*/i, '')
        .replace(/^Google Docs,\s*/i, '')
        .replace(/^Google Sheets,\s*/i, '')
        .replace(/\.(pdf|png|jpg|jpeg|mp4|pptx)$/i, '')
        .replace(/_/g, ' ')
    ) || fallback
  );
}

function unwrapGoogleRedirect(href = '') {
  if (!href) return '';
  try {
    const parsed = new URL(href, 'https://sites.google.com');
    if (parsed.hostname === 'www.google.com' && parsed.pathname === '/url') {
      return parsed.searchParams.get('q') || href;
    }
    return parsed.href;
  } catch {
    return href;
  }
}

function isIgnoredChromeImage(src = '') {
  const s = src.toLowerCase();
  return (
    !s ||
    s.startsWith('data:') ||
    s.includes('sociallinks/') ||
    s.includes('docsubipk/') ||
    s.includes('favicon') ||
    s.includes('gstatic.com/images/icons/') ||
    s.includes('drive_2026_32dp') ||
    s.includes('icon_') ||
    s.includes('_28dp.png') ||
    s.includes('_32dp.png')
  );
}

async function fetchHtmlWithCookie(url, existingCookie = '') {
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'text/html,application/xhtml+xml',
  };
  if (existingCookie) headers.Cookie = existingCookie;

  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const newCookie = setCookies.map((c) => c.split(';')[0]).join('; ');
  const cookie = newCookie || existingCookie;
  const html = await res.text();
  return { html, cookie };
}

function extractNavFromHtml(html) {
  const $ = cheerio.load(html);
  const seen = new Map();

  $('nav a[href], header a[href], [role="navigation"] a[href], a[href*="/view/lutviabdullah"]').each((_, el) => {
    const rawHref = $(el).attr('href') || '';
    if (!rawHref.includes(BASE_PATH)) return;
    let pathname;
    try {
      pathname = new URL(rawHref, 'https://sites.google.com').pathname.replace(/\/$/, '');
    } catch {
      return;
    }
    if (!pathname.startsWith(BASE_PATH)) return;
    let slug = pathname.slice(BASE_PATH.length).replace(/^\//, '');
    if (!slug) slug = 'home';
    const label = cleanText($(el).text());
    if (!seen.has(slug)) {
      seen.set(slug, {
        slug,
        label: label || humanizeSlug(slug),
        url: `${SOURCE_BASE}/${slug}`,
        parentSlug: slug.includes('/') ? slug.split('/')[0] : null,
      });
    } else if (label && label !== 'Portfolio' && seen.get(slug).label === 'Portfolio') {
      seen.get(slug).label = label;
    }
  });

  const regex = new RegExp(`${BASE_PATH.replace(/\//g, '\\/')}\\/([a-zA-Z0-9/_-]+)`, 'g');
  for (const match of html.matchAll(regex)) {
    const slug = match[1].replace(/\/$/, '');
    if (!slug || seen.has(slug)) continue;
    seen.set(slug, {
      slug,
      label: humanizeSlug(slug),
      url: `${SOURCE_BASE}/${slug}`,
      parentSlug: slug.includes('/') ? slug.split('/')[0] : null,
    });
  }

  if (!seen.has('home')) {
    seen.set('home', { slug: 'home', label: 'Home', url: `${SOURCE_BASE}/home`, parentSlug: null });
  } else if (seen.get('home').label === 'Portfolio') {
    seen.get('home').label = 'Home';
  }

  const list = [...seen.values()];
  list.sort((a, b) => {
    if (a.slug === 'home') return -1;
    if (b.slug === 'home') return 1;
    return 0;
  });
  return list;
}

function parsePage(slug, navLabel, url, html) {
  const $ = cheerio.load(html);

  let heroImage = '';
  const heroBgMatch = html.match(/background-image:\s*url\((?:&quot;|"|')?(https:\/\/[^)"'&]+)(?:&quot;|"|')?\)/i);
  if (heroBgMatch && !isIgnoredChromeImage(heroBgMatch[1])) {
    heroImage = heroBgMatch[1];
  }

  const rawTitle = cleanText($('title').text()).replace(/^Portfolio\s*-\s*/i, '') || navLabel;
  $('header, nav, [role="navigation"], script, style, noscript').remove();

  const sections = $('section').filter((_, el) => {
    const txt = cleanText($(el).text());
    return txt !== 'Follow My Github! - GitHub' && $(el).closest('footer').length === 0;
  });
  const sectionNodes = sections.length ? sections.toArray() : [$('body').get(0)];

  let heroTitle = '';
  const parsedSections = [];
  const allEmbeds = [];
  const allImages = [];
  const allLinks = [];
  const seenEmbedKeys = new Set();
  const seenImageSrcs = new Set();
  const seenLinkUrls = new Set();
  const seenTextSet = new Set();

  sectionNodes.forEach((secEl, secIdx) => {
    const $sec = $(secEl);

    if (secIdx === 0 && !heroImage) {
      const styleEl = $sec.find('[style*="background-image"]').first();
      if (styleEl.length) {
        const m = (styleEl.attr('style') || '').match(/url\(["']?(https:\/\/[^"')]+)["']?\)/i);
        if (m && !isIgnoredChromeImage(m[1])) heroImage = m[1];
      }
    }

    const headings = [];
    const paragraphs = [];
    const lists = [];
    const buttons = [];
    const embeds = [];
    const images = [];

    $sec.find('h1, h2, h3').each((_, h) => {
      const text = cleanText($(h).text());
      if (!text || text === 'Portfolio' || text === 'Follow My Github! - GitHub') return;
      if (secIdx === 0 && !heroTitle && h.tagName === 'h1') {
        heroTitle = text;
        return;
      }
      if (!seenTextSet.has(`h:${text}`)) {
        seenTextSet.add(`h:${text}`);
        headings.push({ level: Number(h.tagName.slice(1)), text });
      }
    });

    $sec.find('p').each((_, p) => {
      const text = cleanText($(p).text());
      if (!text || text.length < 2) return;
      if (
        text === 'Follow My Github! - GitHub' ||
        text === 'Report abuse' ||
        text === 'Page details' ||
        text === 'Page updated'
      ) {
        return;
      }
      if (!seenTextSet.has(`p:${text}`)) {
        seenTextSet.add(`p:${text}`);
        paragraphs.push(text);
      }
    });

    $sec.find('ul, ol').each((_, ul) => {
      if ($(ul).closest('nav, [role="navigation"]').length) return;
      const items = [];
      $(ul)
        .find('li')
        .each((__, li) => {
          const t = cleanText($(li).text());
          if (t && !seenTextSet.has(`li:${t}`)) {
            seenTextSet.add(`li:${t}`);
            items.push(t);
          }
        });
      if (items.length) lists.push(items);
    });

    // Drive / Slides / Docs embeds
    $sec.find('[data-embed-doc-id]').each((_, el) => {
      const $el = $(el);
      const id = $el.attr('data-embed-doc-id');
      if (!id || seenEmbedKeys.has(`doc:${id}`)) return;
      seenEmbedKeys.add(`doc:${id}`);

      const openUrl = unwrapGoogleRedirect(
        $el.attr('data-embed-open-url') || `https://drive.google.com/file/d/${id}/view`
      );
      const thumbnailUrl = `https://drive.google.com/thumbnail?id=${id}&sz=w900`;
      const downloadUrl =
        $el.attr('data-embed-download-url') || `https://drive.google.com/uc?id=${id}&export=download`;
      const iframe = $el.find('iframe').first();
      const ariaLabel = iframe.attr('aria-label') || $el.find('a[aria-label]').attr('aria-label') || '';
      const rawSrc = iframe.attr('data-src') || iframe.attr('src') || '';
      const isSlides = openUrl.includes('docs.google.com/presentation');
      const previewUrl = isSlides
        ? `https://docs.google.com/presentation/d/${id}/embed?start=false&loop=false&delayms=5000`
        : rawSrc || `https://drive.google.com/file/d/${id}/preview`;

      const fileType = detectFileType(ariaLabel, isSlides ? openUrl : previewUrl);
      const embedItem = {
        type: isSlides ? 'slides' : 'drive',
        id,
        title: cleanEmbedTitle(ariaLabel, isSlides ? 'Slide Presentation' : 'Google Drive Document'),
        rawLabel: ariaLabel,
        fileType,
        previewUrl,
        openUrl,
        thumbnailUrl,
        downloadUrl,
        pageSlug: slug,
        pageTitle: navLabel,
      };
      embeds.push(embedItem);
      allEmbeds.push(embedItem);
    });

    // YouTube & Map iframes
    $sec.find('iframe').each((_, iframe) => {
      const $if = $(iframe);
      if ($if.closest('[data-embed-doc-id]').length) return;
      const src = $if.attr('src') || $if.attr('data-src') || '';
      const ariaLabel = $if.attr('aria-label') || '';
      if (!src) return;

      const ytMatch = src.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]+)/);
      if (ytMatch) {
        const ytId = ytMatch[1];
        if (seenEmbedKeys.has(`yt:${ytId}`)) return;
        seenEmbedKeys.add(`yt:${ytId}`);
        const embedItem = {
          type: 'youtube',
          id: ytId,
          title: cleanEmbedTitle(ariaLabel, 'YouTube Video'),
          rawLabel: ariaLabel,
          fileType: 'youtube',
          previewUrl: `https://www.youtube.com/embed/${ytId}`,
          openUrl: `https://www.youtube.com/watch?v=${ytId}`,
          thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
          downloadUrl: null,
          pageSlug: slug,
          pageTitle: navLabel,
        };
        embeds.push(embedItem);
        allEmbeds.push(embedItem);
        return;
      }

      if (src.includes('maps-api-ssl.google.com/maps')) {
        if (seenEmbedKeys.has('map:main')) return;
        seenEmbedKeys.add('map:main');
        const embedItem = {
          type: 'map',
          id: 'yonsei-map',
          title: 'Location Map (Yonsei University, Seoul)',
          rawLabel: ariaLabel,
          fileType: 'map',
          previewUrl: src,
          openUrl: 'https://maps.google.com/?q=37.566394,126.938707',
          thumbnailUrl: null,
          downloadUrl: null,
          pageSlug: slug,
          pageTitle: navLabel,
        };
        embeds.push(embedItem);
        allEmbeds.push(embedItem);
      }
    });

    // Real photography / infographics (strictly excluding Drive chrome icons & favicons)
    $sec.find('img').each((_, img) => {
      const $img = $(img);
      if ($img.closest('[data-embed-doc-id]').length) return;
      const src = $img.attr('src') || '';
      if (isIgnoredChromeImage(src)) return;
      if (seenImageSrcs.has(src)) return;
      seenImageSrcs.add(src);
      const alt = cleanText($img.attr('alt') || '');
      const containerText = cleanText($img.closest('.jXK9ad, .hJDwNd').find('p').first().text());
      const imgObj = {
        src,
        originalSrc: src,
        alt: alt || containerText || `${navLabel} visual`,
        caption: containerText && containerText.length <= 160 ? containerText : '',
      };
      images.push(imgObj);
      allImages.push(imgObj);
    });

    // External Links / Buttons
    $sec.find('a[href]').each((_, a) => {
      const $a = $(a);
      const rawHref = $a.attr('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
      const href = unwrapGoogleRedirect(rawHref);
      if (href.includes('sites.google.com/view/lutviabdullah')) return;
      if (href.includes('google.com/sites') || href.includes('support.google.com')) return;
      const label = cleanText($a.text()) || cleanText($a.attr('aria-label') || '');
      if (!label) return;
      const key = `${href}|${label}`;
      if (seenLinkUrls.has(key)) return;
      seenLinkUrls.add(key);

      let domain = '';
      try {
        domain = new URL(href).hostname.replace(/^www\./, '');
      } catch {
        domain = 'external';
      }

      const linkObj = {
        label,
        url: href,
        domain,
        pageSlug: slug,
        pageTitle: navLabel,
      };
      buttons.push(linkObj);
      allLinks.push(linkObj);
    });

    if (
      headings.length ||
      paragraphs.length ||
      lists.length ||
      embeds.length ||
      images.length ||
      buttons.length
    ) {
      parsedSections.push({
        index: secIdx,
        headings,
        paragraphs,
        lists,
        embeds,
        images,
        links: buttons,
      });
    }
  });

  const pageObj = {
    slug,
    navLabel,
    title: heroTitle || rawTitle || navLabel,
    url,
    parentSlug: slug.includes('/') ? slug.split('/')[0] : null,
    category: classifyPage(slug, heroTitle || navLabel),
    heroImage,
    sections: parsedSections,
    embeds: allEmbeds,
    images: allImages,
    links: allLinks,
    stats: {
      sections: parsedSections.length,
      embeds: allEmbeds.length,
      images: allImages.length,
      links: allLinks.length,
    },
  };

  pageObj.pageHash = sha256({
    title: pageObj.title,
    sections: pageObj.sections.map((s) => ({
      headings: s.headings,
      paragraphs: s.paragraphs,
      lists: s.lists,
      embedIds: s.embeds.map((e) => e.id),
      linkUrls: s.links.map((l) => l.url),
      imageCount: s.images.length,
    })),
  });

  return pageObj;
}

async function mirrorImagesLocally(pages, pageCookies) {
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  const tasks = [];
  for (const page of pages) {
    const cookie = pageCookies.get(page.slug) || '';
    const safeSlug = page.slug.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

    page.images.forEach((img, idx) => {
      if (!img.originalSrc || !img.originalSrc.includes('sites.google.com/sitesv-images-rt/')) return;
      tasks.push(async () => {
        try {
          const res = await fetch(img.originalSrc, {
            headers: {
              Cookie: cookie,
              Referer: page.url,
              'User-Agent': USER_AGENT,
            },
          });
          if (!res.ok) return;
          const ct = (res.headers.get('content-type') || 'image/jpeg').toLowerCase();
          if (!ct.startsWith('image/')) return;
          const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length < 400) return;

          const filename = `${safeSlug}-${String(idx + 1).padStart(2, '0')}.${ext}`;
          await fs.writeFile(path.join(ASSETS_DIR, filename), buf);
          const localUrl = `./assets/synced/${filename}`;
          img.src = localUrl;
        } catch {
          // keep original URL on transient error
        }
      });
    });
  }

  // Download with gentle concurrency (6 at a time)
  const batchSize = 6;
  for (let i = 0; i < tasks.length; i += batchSize) {
    await Promise.all(tasks.slice(i, i + batchSize).map((fn) => fn()));
  }
}

async function autoTranslateText(text, targetLang = 'id') {
  if (!text || text.length < 3) return text;
  try {
    const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(
      text.slice(0, 1200)
    )}`;
    const res = await fetch(endpoint, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) return text;
    const data = await res.json();
    return Array.isArray(data?.[0]) ? data[0].map((part) => part[0]).join('') : text;
  } catch {
    return text;
  }
}

export async function crawlPortfolio({ autoTranslate = false, mirrorImages = false, previousData = null } = {}) {
  const startedAt = Date.now();
  const rootFetch = await fetchHtmlWithCookie(SOURCE_BASE);
  const discoveredNav = extractNavFromHtml(rootFetch.html);

  const visited = new Map();
  const pageCookies = new Map();
  const queue = [...discoveredNav];

  while (queue.length > 0) {
    const item = queue.shift();
    if (visited.has(item.slug)) continue;

    try {
      const { html, cookie } =
        item.slug === 'home'
          ? rootFetch
          : await fetchHtmlWithCookie(item.url, rootFetch.cookie);

      pageCookies.set(item.slug, cookie);

      const extraRoutes = extractNavFromHtml(html);
      for (const extra of extraRoutes) {
        if (!visited.has(extra.slug) && !queue.some((q) => q.slug === extra.slug)) {
          queue.push(extra);
        }
      }

      const pageData = parsePage(item.slug, item.label, item.url, html);

      if (autoTranslate) {
        pageData.titleId = await autoTranslateText(pageData.title, 'id');
      }

      visited.set(item.slug, pageData);
    } catch (err) {
      console.warn(`[sync] Failed to fetch ${item.url}: ${err.message}`);
    }
  }

  const orderedPages = [];
  for (const navItem of discoveredNav) {
    if (visited.has(navItem.slug)) {
      orderedPages.push(visited.get(navItem.slug));
    }
  }
  for (const [slug, page] of visited.entries()) {
    if (!orderedPages.some((p) => p.slug === slug)) {
      orderedPages.push(page);
    }
  }

  // Mirror referrer-protected Google Sites images into public/assets/synced/
  if (mirrorImages) {
    await mirrorImagesLocally(orderedPages, pageCookies);
  } else if (previousData?.pages) {
    // Reuse already-mirrored local paths in serverless read-only environments
    const prevBySlug = new Map(previousData.pages.map((p) => [p.slug, p]));
    for (const page of orderedPages) {
      const prev = prevBySlug.get(page.slug);
      if (!prev) continue;
      page.images.forEach((img, idx) => {
        if (prev.images?.[idx]?.src?.startsWith('./assets/synced/')) {
          img.src = prev.images[idx].src;
        }
      });
    }
  }

  const socialLinks = [
    { id: 'beacons', label: 'Professional Portfolio (Beacons)', url: 'https://website.beacons.ai/lutviabdullah' },
    { id: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/lutviabdullah/' },
    { id: 'github', label: 'GitHub', url: 'https://github.com/lutviabdullah' },
    { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/lutviabd' },
    { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com/channel/UCHom8mJ-iDsGdnfCaMiKkxA/videos' },
    { id: 'medium', label: 'Medium', url: 'https://lutviabdullah.medium.com/' },
    { id: 'scholar', label: 'Google Scholar', url: 'https://scholar.google.com/citations?user=Sfmie5YAAAAJ&hl=id' },
    { id: 'researchgate', label: 'ResearchGate', url: 'https://www.researchgate.net/profile/Lutvi-Abdullah?ev=hdr_xprf' },
  ];

  const catalog = [];
  const seenCatalogIds = new Set();
  for (const page of orderedPages) {
    for (const embed of page.embeds) {
      if (embed.type === 'map') continue;
      const key = `${embed.type}:${embed.id}:${page.slug}`;
      if (seenCatalogIds.has(key)) continue;
      seenCatalogIds.add(key);
      catalog.push({
        ...embed,
        category: page.category,
      });
    }
  }

  const totalEmbeds = orderedPages.reduce((sum, p) => sum + p.embeds.length, 0);
  const totalImages = orderedPages.reduce((sum, p) => sum + p.images.length, 0);
  const totalLinks = orderedPages.reduce((sum, p) => sum + p.links.length, 0);

  const syncHash = sha256(orderedPages.map((p) => ({ slug: p.slug, pageHash: p.pageHash })));

  const diff = {
    changed: true,
    addedPages: [],
    removedPages: [],
    updatedPages: [],
    summary: 'Initial sync completed',
  };

  if (previousData && Array.isArray(previousData.pages)) {
    const prevMap = new Map(previousData.pages.map((p) => [p.slug, p.pageHash]));
    const currMap = new Map(orderedPages.map((p) => [p.slug, p.pageHash]));

    for (const [slug, hash] of currMap.entries()) {
      if (!prevMap.has(slug)) diff.addedPages.push(slug);
      else if (prevMap.get(slug) !== hash) diff.updatedPages.push(slug);
    }
    for (const slug of prevMap.keys()) {
      if (!currMap.has(slug)) diff.removedPages.push(slug);
    }

    diff.changed =
      diff.addedPages.length > 0 ||
      diff.removedPages.length > 0 ||
      diff.updatedPages.length > 0 ||
      previousData.meta?.syncHash !== syncHash;

    if (!diff.changed) {
      diff.summary = 'Up to date — no changes detected on Google Sites';
    } else {
      const parts = [];
      if (diff.addedPages.length) parts.push(`+${diff.addedPages.length} new page(s)`);
      if (diff.updatedPages.length) parts.push(`~${diff.updatedPages.length} updated page(s)`);
      if (diff.removedPages.length) parts.push(`-${diff.removedPages.length} removed page(s)`);
      diff.summary = `Synced changes: ${parts.join(', ')}`;
    }
  }

  return {
    meta: {
      sourceUrl: SOURCE_BASE,
      syncedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      syncHash,
      totalPages: orderedPages.length,
      totalEmbeds,
      totalUniqueCatalogItems: catalog.length,
      totalImages,
      totalLinks,
      diff,
    },
    socialLinks,
    navigation: orderedPages.map((p) => ({
      slug: p.slug,
      label: p.navLabel,
      title: p.title,
      parentSlug: p.parentSlug,
      category: p.category,
      url: p.url,
      embedCount: p.embeds.length,
      imageCount: p.images.length,
    })),
    catalog,
    pages: orderedPages,
  };
}

export async function runSyncAndSave({ autoTranslate = false, mirrorImages = true } = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });

  let previousData = null;
  try {
    previousData = JSON.parse(await fs.readFile(OUTPUT_FILE, 'utf8'));
  } catch {
    previousData = null;
  }

  const data = await crawlPortfolio({ autoTranslate, mirrorImages, previousData });

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(data, null, 2), 'utf8');

  let history = [];
  try {
    history = JSON.parse(await fs.readFile(HISTORY_FILE, 'utf8'));
    if (!Array.isArray(history)) history = [];
  } catch {
    history = [];
  }

  history.unshift({
    timestamp: data.meta.syncedAt,
    syncHash: data.meta.syncHash,
    totalPages: data.meta.totalPages,
    totalEmbeds: data.meta.totalEmbeds,
    totalImages: data.meta.totalImages,
    changed: data.meta.diff.changed,
    summary: data.meta.diff.summary,
    addedPages: data.meta.diff.addedPages,
    updatedPages: data.meta.diff.updatedPages,
    removedPages: data.meta.diff.removedPages,
    durationMs: data.meta.durationMs,
  });

  await fs.writeFile(HISTORY_FILE, JSON.stringify(history.slice(0, 50), null, 2), 'utf8');
  return data;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const autoTranslate = process.env.AUTO_TRANSLATE === 'true' || process.argv.includes('--translate');
  console.log(`[sync] Crawling & mirroring images from ${SOURCE_BASE} ...`);
  runSyncAndSave({ autoTranslate, mirrorImages: true })
    .then((data) => {
      console.log(
        `[sync] Done in ${data.meta.durationMs}ms | Pages: ${data.meta.totalPages} | Embeds: ${data.meta.totalEmbeds} | Mirrored Photos: ${data.meta.totalImages} | Hash: ${data.meta.syncHash}`
      );
      console.log(`[sync] Status: ${data.meta.diff.summary}`);
    })
    .catch((err) => {
      console.error('[sync] Fatal error:', err);
      process.exit(1);
    });
}
