import { I18N } from './translations.js';

const state = {
  lang: localStorage.getItem('lutvi_md_lang') || 'id',
  theme: localStorage.getItem('lutvi_md_theme') || 'daylight', // 'daylight' | 'night'
  data: null,
  history: [],
  repoFilter: 'all',
  repoQuery: '',
  activePageSlug: null,
  isSyncing: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function t() {
  return I18N[state.lang] || I18N.id;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortDate(iso) {
  if (!iso) return '2026';
  try {
    return new Intl.DateTimeFormat(state.lang === 'id' ? 'id-ID' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getPageBySlug(slug) {
  return state.data?.pages?.find((p) => p.slug === slug) || null;
}

function getPageLabel(page) {
  if (!page) return '';
  const map = t().pageNames || {};
  if (map[page.slug]) return map[page.slug];
  if (state.lang === 'id' && page.titleId) return page.titleId;
  return page.navLabel || page.title;
}

function getPageCategory(page) {
  if (!page) return 'other';
  if (page.category === 'publications') return 'community';
  if (page.category === 'home' || page.category === 'about') return 'other';
  return page.category || 'projects';
}

function getPageSummary(page) {
  if (!page) return '';
  for (const sec of page.sections || []) {
    for (const p of sec.paragraphs || []) {
      if (p && p.length > 24) return p;
    }
  }
  return page.title || '';
}

function getThumbnailForSlug(slug) {
  const page = getPageBySlug(slug);
  if (!page) return '';
  if (page.images?.length) return page.images[0].src;
  const withThumb = page.embeds?.find((e) => e.thumbnailUrl);
  return withThumb?.thumbnailUrl || '';
}

/* ==========================================================================
   Data Loading & Live Auto-Sync
   ========================================================================== */
async function loadData() {
  try {
    const res = await fetch('/api/portfolio', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json?.pages?.length) {
        state.data = json;
        loadSyncHistory();
        return;
      }
    }
  } catch {
    // Fallback to static auto-synced JSON (GitHub Pages / static hosts)
  }

  const staticRes = await fetch('./data/portfolio-data.json', { cache: 'no-store' });
  if (!staticRes.ok) throw new Error('Unable to load portfolio-data.json');
  state.data = await staticRes.json();

  try {
    const hRes = await fetch('./data/sync-history.json', { cache: 'no-store' });
    if (hRes.ok) state.history = await hRes.json();
  } catch {
    state.history = [];
  }
}

async function loadSyncHistory() {
  try {
    const res = await fetch('/api/sync-status', { cache: 'no-store' });
    if (res.ok) {
      const info = await res.json();
      if (Array.isArray(info.history)) state.history = info.history;
    }
  } catch {
    // ignore
  }
}

async function triggerLiveSync() {
  if (state.isSyncing) return;
  state.isSyncing = true;
  const fb = $('#sync-feedback');
  const btn = $('#sync-trigger-btn');
  if (btn) btn.textContent = t().modal.syncRunning;
  if (fb) {
    fb.textContent = t().modal.syncRunning;
    fb.hidden = false;
  }

  try {
    let res;
    try {
      res = await fetch('/api/sync', { method: 'POST', cache: 'no-store' });
    } catch {
      res = await fetch(`/api/sync?t=${Date.now()}`, { cache: 'no-store' });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (payload?.data?.pages?.length) {
      state.data = payload.data;
      if (Array.isArray(payload.history)) state.history = payload.history;
      renderAll();
      if (fb) fb.textContent = `${t().modal.syncDone} ${payload.meta?.diff?.summary || ''}`;
    }
  } catch {
    if (fb) fb.textContent = t().modal.syncStatic;
  } finally {
    state.isSyncing = false;
    renderSyncModal();
  }
}

/* ==========================================================================
   Theme & Language Controls
   ========================================================================== */
function applyTheme(theme) {
  state.theme = theme === 'night' ? 'night' : 'daylight';
  localStorage.setItem('lutvi_md_theme', state.theme);
  const isNight = state.theme === 'night';
  if (isNight) document.documentElement.setAttribute('data-theme', 'night');
  else document.documentElement.removeAttribute('data-theme');

  const btn = $('#theme-toggle-btn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(isNight));
    btn.textContent = isNight ? t().themeToDay : t().themeToNight;
  }
}

function setLang(lang) {
  state.lang = lang === 'en' ? 'en' : 'id';
  localStorage.setItem('lutvi_md_lang', state.lang);
  document.documentElement.lang = state.lang;
  renderAll();
}

/* ==========================================================================
   Rendering Sections
   ========================================================================== */
function renderStatic() {
  const d = t();
  $('#brand-tag').textContent = d.brandTag;
  $$('[data-nav]').forEach((a) => {
    const k = a.dataset.nav;
    if (d.nav[k]) a.textContent = d.nav[k];
  });
  $('#lang-toggle-btn').textContent = d.langToggle;
  applyTheme(state.theme);

  // Hero
  $('#hero-eyebrow').textContent = d.hero.eyebrow;
  $('#hero-title').textContent = d.hero.title;
  $('#hero-subhead').textContent = d.hero.subhead;
  $('#hero-bio').textContent = d.hero.bio;
  $('#hero-cta-primary').textContent = d.hero.ctaPrimary;
  $('#hero-cta-secondary').textContent = d.hero.ctaSecondary;
  $('#hero-status-text').textContent = d.hero.status;
  $('#glance-role').textContent = d.hero.glanceRole;
  $('#kpi-years').textContent = d.hero.kpiYears;
  $('#kpi-pages').textContent = d.hero.kpiPages;
  $('#kpi-docs').textContent = d.hero.kpiDocs;
  $('#glance-note').textContent = d.hero.glanceNote;

  const meta = state.data?.meta;
  if (meta) {
    $('#kpi-pages-val').textContent = meta.totalPages;
    $('#kpi-docs-val').textContent = `${meta.totalUniqueCatalogItems}+`;
    $('#footer-sync-text').textContent = `${d.footer.syncPrefix} · ${formatShortDate(meta.lastCheckedAt || meta.syncedAt)}`;
  }

  const homePortrait = getPageBySlug('home')?.images?.[0]?.src;
  if (homePortrait) $('#hero-portrait').src = homePortrait;

  const socials = state.data?.socialLinks || [];
  $('#hero-links').innerHTML = socials
    .slice(0, 5)
    .map((s) => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label.replace(' (Beacons)', ''))}</a>`)
    .join('');

  // About
  $('#about-eyebrow').textContent = d.about.eyebrow;
  $('#about-title').textContent = d.about.title;
  $('#about-quote').textContent = d.about.quote;
  $('#about-paragraphs').innerHTML = d.about.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  $('#focus-rows').innerHTML = d.about.pillars
    .map(
      (p) => `
      <button type="button" class="focus-row" data-jump-filter="${escapeHtml(p.filter)}">
        <span class="focus-num">${escapeHtml(p.num)}</span>
        <span>
          <span class="focus-title">${escapeHtml(p.title)}</span>
          <span class="focus-sub">${escapeHtml(p.sub)}</span>
        </span>
        <span class="focus-arrow" aria-hidden="true">→</span>
      </button>`
    )
    .join('');

  // Section Titles
  $('#work-eyebrow').textContent = d.work.eyebrow;
  $('#work-title').textContent = d.work.title;
  $('#work-lead').textContent = d.work.lead;

  $('#repo-eyebrow').textContent = d.repo.eyebrow;
  $('#repo-title').textContent = d.repo.title;
  $('#repo-lead').textContent = d.repo.lead;
  $('#repo-search').placeholder = d.repo.searchPlaceholder;

  $('#cred-eyebrow').textContent = d.credentials.eyebrow;
  $('#cred-title').textContent = d.credentials.title;
  $('#edu-sub').textContent = d.credentials.eduTitle;
  $('#fellow-sub').textContent = d.credentials.fellowTitle;

  $('#edu-list').innerHTML = d.credentials.education
    .map(
      (e) => `
      <div class="line-row">
        <span class="line-key">${escapeHtml(e.key)}</span>
        <div>
          <span class="line-title">${escapeHtml(e.title)}</span>
          <span class="line-detail">${escapeHtml(e.detail)}</span>
        </div>
      </div>`
    )
    .join('');

  $('#fellow-list').innerHTML = d.credentials.fellowships
    .map(
      (f) => `
      <div class="line-row">
        <span class="line-key">${escapeHtml(f.key)}</span>
        <div>
          <span class="line-title">${escapeHtml(f.title)}</span>
          <span class="line-detail">${escapeHtml(f.detail)}</span>
        </div>
      </div>`
    )
    .join('');

  // Contact & Footer
  $('#contact-eyebrow').textContent = d.contact.eyebrow;
  $('#contact-title').textContent = d.contact.title;
  $('#contact-lead').textContent = d.contact.lead;
  $('#contact-links').innerHTML = socials
    .map((s) => `<a class="btn btn--outline btn--sm" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.label.replace(' (Beacons)', ''))} ↗</a>`)
    .join('');

  $('#footer-left').textContent = d.footer.left;
  $('#reader-close-btn').textContent = d.modal.close;
  $('#sync-close-btn').textContent = d.modal.close;
}

function renderFeaturedWork() {
  const d = t().work;
  $('#featured-stack').innerHTML = d.cases
    .map((c) => {
      const page = getPageBySlug(c.slug);
      const thumb = getThumbnailForSlug(c.slug);
      const siteUrl = page?.url || `https://sites.google.com/view/lutviabdullah/${c.slug}`;
      return `
        <article class="case-card">
          <div class="case-media">
            ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(c.title)}" loading="lazy" />` : ''}
          </div>
          <div class="case-body">
            <div>
              <span class="case-meta">${escapeHtml(c.meta)}</span>
              <h3 class="case-title">${escapeHtml(c.title)}</h3>
              <p class="case-desc">${escapeHtml(c.desc)}</p>
            </div>
            <div class="case-highlights">
              ${c.highlights
                .map(
                  (h) => `
                <div>
                  <span class="case-hl-val">${escapeHtml(h.val)}</span>
                  <span class="case-hl-lbl">${escapeHtml(h.lbl)}</span>
                </div>`
                )
                .join('')}
            </div>
            <div class="case-tags">
              ${c.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}
            </div>
            <div class="case-actions">
              <button type="button" class="btn btn--primary btn--sm" data-open-page="${escapeHtml(c.slug)}">${escapeHtml(d.readBtn)}</button>
              <a class="btn btn--outline btn--sm" href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.sourceBtn)}</a>
            </div>
          </div>
        </article>`;
    })
    .join('');
}

function renderFieldStrip() {
  const photos = [
    { src: './assets/synced/about-01.jpg', cap: state.lang === 'id' ? 'Gizi & Komunitas Desa' : 'Rural Community & Nutrition' },
    { src: './assets/synced/community-03.jpg', cap: state.lang === 'id' ? 'MINO Board Game' : 'MINO Board Game' },
    { src: './assets/synced/project-inura-nusara-01.jpg', cap: state.lang === 'id' ? 'Inura Nusara · Diet Bahari' : 'Inura Nusara · Marine Diet' },
    { src: './assets/synced/about-12.jpg', cap: state.lang === 'id' ? 'R&D Produk & Meal Design' : 'Nutrition R&D & Meal Design' },
  ];
  const el = $('#field-strip');
  if (!el) return;
  el.innerHTML = photos
    .map(
      (ph) => `
      <button type="button" class="field-photo" data-preview-img="${escapeHtml(ph.src)}" data-preview-title="${escapeHtml(ph.cap)}">
        <img src="${escapeHtml(ph.src)}" alt="${escapeHtml(ph.cap)}" loading="lazy" />
        <span class="field-photo-cap">${escapeHtml(ph.cap)}</span>
      </button>`
    )
    .join('');
}

function renderRepository() {
  const d = t().repo;
  const pages = state.data?.pages || [];

  // Count per filter category dynamically (handles newly synced Google Sites pages too!)
  const counts = { all: pages.length };
  for (const p of pages) {
    const cat = getPageCategory(p);
    counts[cat] = (counts[cat] || 0) + 1;
  }

  $('#repo-filters').innerHTML = Object.entries(d.filters)
    .filter(([k]) => k === 'all' || (counts[k] || 0) > 0)
    .map(
      ([k, lbl]) => `
      <button type="button" class="pill ${state.repoFilter === k ? 'is-active' : ''}" data-repo-filter="${k}">
        ${escapeHtml(lbl)} (${counts[k] || 0})
      </button>`
    )
    .join('');

  const q = state.repoQuery.trim().toLowerCase();
  const filtered = pages.filter((p) => {
    const catOk = state.repoFilter === 'all' || getPageCategory(p) === state.repoFilter;
    if (!catOk) return false;
    if (!q) return true;
    const hay = `${getPageLabel(p)} ${p.title} ${p.slug} ${getPageSummary(p)} ${(p.embeds || [])
      .map((e) => e.title)
      .join(' ')}`.toLowerCase();
    return hay.includes(q);
  });

  $('#repo-counter').textContent = `${filtered.length} / ${pages.length}`;

  if (!filtered.length) {
    $('#repo-grid').innerHTML = `<p style="color:var(--ink-3);grid-column:1/-1;">${escapeHtml(d.empty)}</p>`;
    return;
  }

  $('#repo-grid').innerHTML = filtered
    .map((p) => {
      const embedCount = (p.embeds || []).filter((e) => e.type !== 'map').length;
      const imgCount = (p.images || []).length;
      const countParts = [];
      if (embedCount) countParts.push(`${embedCount} ${embedCount === 1 ? 'doc' : 'docs'}`);
      if (imgCount) countParts.push(`${imgCount} img`);
      const statsStr = countParts.join(' · ') || 'editorial';
      const thumb = getThumbnailForSlug(p.slug) || './assets/editorial/pastel-weaving.jpg';

      return `
        <button type="button" class="repo-card" data-open-page="${escapeHtml(p.slug)}">
          <img class="repo-thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(getPageLabel(p))}" loading="lazy" onerror="this.src='./assets/editorial/pastel-weaving.jpg'" />
          <div class="repo-card-main">
            <div class="repo-card-top">
              <span class="repo-slug">/${escapeHtml(p.slug)}</span>
              <span class="repo-count">${escapeHtml(statsStr)}</span>
            </div>
            <h3 class="repo-title">${escapeHtml(getPageLabel(p))}</h3>
            <p class="repo-desc">${escapeHtml(getPageSummary(p))}</p>
          </div>
        </button>`;
    })
    .join('');
}

/* ==========================================================================
   Progressive-Disclosure Editorial Reader Modal
   ========================================================================== */
function openPageReader(slug) {
  const page = getPageBySlug(slug);
  if (!page) return;
  state.activePageSlug = slug;
  const d = t().modal;

  $('#reader-eyebrow').textContent = `/${page.slug}`;
  $('#reader-title').textContent = page.title || getPageLabel(page);

  const sectionsHtml = (page.sections || [])
    .map((sec) => {
      const hHtml = (sec.headings || []).map((h) => `<h4>${escapeHtml(h.text)}</h4>`).join('');
      const pHtml = (sec.paragraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('');
      const liHtml = (sec.lists || [])
        .map((ul) => `<ul style="margin:0;padding-left:18px;color:var(--ink-2);font-size:14px;">${ul.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`)
        .join('');
      const linksHtml = (sec.links || []).length
        ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">${sec.links
            .map((l) => `<a class="tag tag--accent" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} ↗</a>`)
            .join('')}</div>`
        : '';
      const embeds = (sec.embeds || []).filter((e) => e.type !== 'map');
      const embHtml = embeds.length
        ? `<div class="artifact-grid">${embeds
            .map((em) => {
              const encoded = encodeURIComponent(JSON.stringify(em));
              return `
                <button type="button" class="artifact-row" data-preview-embed="${encoded}">
                  <span class="artifact-type">${escapeHtml((em.fileType || 'doc').toUpperCase())}</span>
                  <span class="artifact-title">${escapeHtml(em.title)}</span>
                </button>`;
            })
            .join('')}</div>`
        : '';
      const imgHtml = (sec.images || []).length
        ? `<div class="reader-gallery">${sec.images
            .map(
              (img) => `
              <button type="button" class="reader-photo" data-preview-img="${escapeHtml(img.src)}" data-preview-title="${escapeHtml(img.caption || img.alt || page.title)}">
                <img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" loading="lazy" />
              </button>`
            )
            .join('')}</div>`
        : '';

      if (!hHtml && !pHtml && !liHtml && !linksHtml && !embHtml && !imgHtml) return '';
      return `<div class="reader-section">${hHtml}${pHtml}${liHtml}${linksHtml}${embHtml}${imgHtml}</div>`;
    })
    .join('');

  $('#reader-body').innerHTML = sectionsHtml || `<p style="color:var(--ink-2);">${escapeHtml(page.title)}</p>`;
  $('#reader-foot-left').innerHTML = `
    <a class="btn btn--outline btn--sm" href="${escapeHtml(page.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.openSites)}</a>`;

  $('#reader-modal').classList.add('is-open');
  document.body.style.overflow = 'hidden';
}

function openInlinePreview({ title, previewUrl, imageSrc, openUrl, downloadUrl }) {
  const d = t().modal;
  $('#reader-eyebrow').textContent = imageSrc ? 'GALLERY' : 'PREVIEW';
  $('#reader-title').textContent = title || 'Preview';
  $('#reader-body').innerHTML = imageSrc
    ? `<img class="preview-img" src="${escapeHtml(imageSrc)}" alt="${escapeHtml(title)}" />`
    : `<iframe class="preview-box" src="${escapeHtml(previewUrl)}" title="${escapeHtml(title)}" allow="autoplay; fullscreen" allowfullscreen></iframe>`;

  const btns = [];
  if (state.activePageSlug) {
    btns.push(`<button type="button" class="btn btn--outline btn--sm" data-open-page="${escapeHtml(state.activePageSlug)}">${escapeHtml(d.backToPage)}</button>`);
  }
  if (openUrl) {
    btns.push(`<a class="btn btn--primary btn--sm" href="${escapeHtml(openUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.openOrig)}</a>`);
  }
  if (downloadUrl) {
    btns.push(`<a class="btn btn--outline btn--sm" href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.download)}</a>`);
  }
  $('#reader-foot-left').innerHTML = btns.join('');
  $('#reader-modal').classList.add('is-open');
  document.body.style.overflow = 'hidden';
}

function renderSyncModal() {
  const d = t().modal;
  const meta = state.data?.meta || {};
  $('#sync-modal-title').textContent = d.syncTitle;
  $('#sync-trigger-btn').textContent = state.isSyncing ? d.syncRunning : d.syncTrigger;

  $('#sync-body').innerHTML = `
    <div class="sync-grid">
      <div class="sync-cell">
        <span class="sync-cell-lbl">${escapeHtml(d.syncSource)}</span>
        <span class="sync-cell-val">sites.google.com/view/lutviabdullah</span>
      </div>
      <div class="sync-cell">
        <span class="sync-cell-lbl">${escapeHtml(d.syncUpdated)}</span>
        <span class="sync-cell-val">${escapeHtml(formatShortDate(meta.lastCheckedAt || meta.syncedAt))}</span>
      </div>
      <div class="sync-cell">
        <span class="sync-cell-lbl">${escapeHtml(d.syncHash)}</span>
        <span class="sync-cell-val">${escapeHtml(meta.syncHash || '—')}</span>
      </div>
      <div class="sync-cell">
        <span class="sync-cell-lbl">${escapeHtml(d.syncCoverage)}</span>
        <span class="sync-cell-val">${meta.totalPages || 0} pages · ${meta.totalUniqueCatalogItems || 0} docs · ${meta.totalImages || 0} img</span>
      </div>
    </div>`;
}

function closeModals() {
  $$('.modal-backdrop').forEach((m) => m.classList.remove('is-open'));
  $('#reader-body').innerHTML = '';
  state.activePageSlug = null;
  document.body.style.overflow = '';
}

function renderAll() {
  renderStatic();
  renderFieldStrip();
  renderFeaturedWork();
  renderRepository();
}

function bindEvents() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('#lang-toggle-btn')) {
      setLang(state.lang === 'id' ? 'en' : 'id');
      return;
    }

    if (e.target.closest('#theme-toggle-btn')) {
      applyTheme(state.theme === 'night' ? 'daylight' : 'night');
      return;
    }

    if (e.target.closest('#menu-toggle-btn')) {
      $('#mobile-nav').classList.toggle('is-open');
      return;
    }

    if (e.target.closest('.mobile-nav a')) {
      $('#mobile-nav').classList.remove('is-open');
      return;
    }

    const jumpFilter = e.target.closest('[data-jump-filter]');
    if (jumpFilter) {
      state.repoFilter = jumpFilter.dataset.jumpFilter;
      renderRepository();
      $('#repository').scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const repoFilter = e.target.closest('[data-repo-filter]');
    if (repoFilter) {
      state.repoFilter = repoFilter.dataset.repoFilter;
      renderRepository();
      return;
    }

    const openPage = e.target.closest('[data-open-page]');
    if (openPage) {
      openPageReader(openPage.dataset.openPage);
      return;
    }

    const previewEmbed = e.target.closest('[data-preview-embed]');
    if (previewEmbed) {
      try {
        const em = JSON.parse(decodeURIComponent(previewEmbed.dataset.previewEmbed));
        openInlinePreview({
          title: em.title,
          previewUrl: em.previewUrl,
          openUrl: em.openUrl,
          downloadUrl: em.downloadUrl,
        });
      } catch {
        // ignore
      }
      return;
    }

    const previewImg = e.target.closest('[data-preview-img]');
    if (previewImg) {
      openInlinePreview({
        title: previewImg.dataset.previewTitle,
        imageSrc: previewImg.dataset.previewImg,
        openUrl: previewImg.dataset.previewImg,
      });
      return;
    }

    if (e.target.closest('#footer-sync-btn')) {
      renderSyncModal();
      $('#sync-modal').classList.add('is-open');
      document.body.style.overflow = 'hidden';
      return;
    }

    if (e.target.closest('#sync-trigger-btn')) {
      triggerLiveSync();
      return;
    }

    if (e.target.closest('[data-close-modal]') || e.target.classList.contains('modal-backdrop')) {
      closeModals();
    }
  });

  $('#repo-search').addEventListener('input', (e) => {
    state.repoQuery = e.target.value;
    renderRepository();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModals();
  });
}

async function init() {
  document.documentElement.lang = state.lang;
  applyTheme(state.theme);
  bindEvents();
  try {
    await loadData();
    renderAll();
  } catch (err) {
    $('#repo-grid').innerHTML = `<p style="color:var(--ink-3);">Failed to load portfolio data: ${escapeHtml(err.message)}</p>`;
  }
}

init();
