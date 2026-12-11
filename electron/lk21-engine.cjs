const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const WEBSITE_JSON_URL = 'https://raw.githubusercontent.com/Asm0d3usX/CloudX/builds/Website.json';

const DEFAULT_CONFIG = {
  klik21Mirrors: [
    'https://klikxxi.app',
    'https://klikxxi.shop',
    'https://new13.savefilm21info.com',
    'https://new39.ngefilm.site',
  ],
  movieMirrors: [
    'https://lk21.de',
    'https://tv13.lk21official.cc',
    'https://tv12.lk21official.cc',
    'https://tv.lk21official.dev',
  ],
  seriesMirrors: [
    'https://dramamu.lk21.de',
    'https://tv1.nontondrama.vip',
    'https://tv.nontondrama.vip',
  ],
  searchApiUrl: 'https://gudangvape.com',
  thumbnailBaseUrl: 'https://poster.assetsy.de/wp-content/uploads/',
};

const CINEMETA_CATALOG = 'https://cinemeta-catalogs.strem.io';
const CINEMETA_META = 'https://v3-cinemeta.strem.io';

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
];

let uaCursor = 0;
let runtimeConfig = {
  sourceMode: 'auto', // 'auto' | 'klik21' | 'lk21' | 'global'
  customKlik21Origin: '',
  customMovieOrigin: '',
  customSeriesOrigin: '',
  customBridgeUrl: '',
};

let klik21OriginCache = { origin: '', ok: false, checkedAt: 0 };
let lk21MovieCache = { origin: '', ok: false, checkedAt: 0, initialHtml: '' };
let lk21SeriesCache = { origin: '', ok: false, checkedAt: 0 };
let cachedSearchMeta = {
  searchApiUrl: DEFAULT_CONFIG.searchApiUrl,
  thumbnailBaseUrl: DEFAULT_CONFIG.thumbnailBaseUrl,
  expiresAt: 0,
};

const memCache = new Map();

function setRuntimeConfig(partial = {}) {
  runtimeConfig = { ...runtimeConfig, ...partial };
  klik21OriginCache = { origin: '', ok: false, checkedAt: 0 };
  lk21MovieCache = { origin: '', ok: false, checkedAt: 0, initialHtml: '' };
  lk21SeriesCache = { origin: '', ok: false, checkedAt: 0 };
  memCache.clear();
}

function getCache(key) {
  const entry = memCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    memCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache(key, value, ttlMs) {
  memCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function nextUa(offset = 0) {
  return USER_AGENTS[(uaCursor++ + offset) % USER_AGENTS.length];
}

function hashId(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function decodeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html) {
  return decodeHtml(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function getAttr(tagHtml, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = String(tagHtml || '').match(re);
  return decodeHtml(m ? m[1] ?? m[2] ?? m[3] ?? '' : '');
}

function resolveAbs(base, raw) {
  if (!raw) return '';
  const val = raw.trim();
  if (!val || val.startsWith('data:') || val.startsWith('javascript:') || val.startsWith('#')) return '';
  const fixed = val.startsWith('//') ? `https:${val}` : val;
  try {
    return new URL(fixed, base).toString();
  } catch {
    return '';
  }
}

function buildHeaders(targetUrl, referer, offset = 0, mode = 'document') {
  const headers = {
    'user-agent': nextUa(offset),
    'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    accept:
      mode === 'document'
        ? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        : 'application/json,text/plain,*/*',
  };
  if (referer) {
    headers['referer'] = referer;
    try {
      const refOrigin = new URL(referer).origin;
      const tgtOrigin = new URL(targetUrl).origin;
      if (mode === 'cors' || refOrigin === tgtOrigin) headers['origin'] = refOrigin;
    } catch {}
  }
  return headers;
}

async function fetchSmart(targetUrl, opts = {}) {
  const attempts = opts.attempts ?? 1;
  const timeoutMs = opts.timeoutMs ?? 8000;
  let lastRes = null;
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    const headers = {
      ...buildHeaders(targetUrl, opts.referer, i, opts.mode || 'document'),
      ...(opts.headers || {}),
    };
    try {
      const res = await fetch(targetUrl, {
        method: opts.method || 'GET',
        body: opts.body,
        redirect: 'follow',
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status !== 403 && res.status !== 429) return res;
      lastRes = res;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastRes) return lastRes;
  throw lastErr || new Error(`Upstream failed: ${targetUrl}`);
}

function isBlockedOr404(res, html) {
  if (!res || !res.ok) return true;
  if (/\/404\.html/i.test(res.url || '')) return true;
  if (/Attention Required! \| Cloudflare|Just a moment\.\.\.|Sorry, you have been blocked/i.test(html || '')) {
    return true;
  }
  return false;
}

async function raceWorkingMirror(candidates, timeoutMs = 4500) {
  const checks = candidates.map(async (raw) => {
    const origin = new URL(raw).origin;
    const res = await fetchSmart(origin, { timeoutMs, attempts: 1 });
    const html = await res.text();
    if (isBlockedOr404(res, html)) throw new Error(`Blocked ${res.status}`);
    if (!/<article\b/i.test(html) && !/klikxxi|gmr-|muvipro|lk21|nontondrama/i.test(html)) {
      throw new Error('Not a movie catalog page');
    }
    return { origin: new URL(res.url || origin).origin, html };
  });
  try {
    return await Promise.any(checks);
  } catch {
    return null;
  }
}

// ===================== KLIK21 / KLIKXXI ENGINE =====================
async function discoverKlik21Domains() {
  const list = [
    ...(runtimeConfig.customKlik21Origin ? [runtimeConfig.customKlik21Origin] : []),
    ...DEFAULT_CONFIG.klik21Mirrors,
  ];
  try {
    const r = await fetch(WEBSITE_JSON_URL, { signal: AbortSignal.timeout(2500) });
    if (r.ok) {
      const j = await r.json();
      const dynamic = [...(j.klikxxi || []), ...(j.savefilm || []), ...(j.ngefilm || [])];
      for (const d of dynamic) {
        if (typeof d === 'string' && /^https?:\/\//i.test(d) && !list.includes(d)) list.push(d);
      }
    }
  } catch {}
  return Array.from(new Set(list));
}

async function resolveKlik21Origin() {
  if (klik21OriginCache.checkedAt && Date.now() - klik21OriginCache.checkedAt < 5 * 60 * 1000) {
    return klik21OriginCache;
  }
  const candidates = await discoverKlik21Domains();
  // Prefer actual klikxxi first in a quick race, then GMR mirrors
  const primary = candidates.filter((u) => /klik/i.test(u));
  const secondary = candidates.filter((u) => !/klik/i.test(u));
  let hit = primary.length ? await raceWorkingMirror(primary, 5500) : null;
  if (!hit && secondary.length) hit = await raceWorkingMirror(secondary, 4500);
  klik21OriginCache = {
    origin: hit ? hit.origin : '',
    ok: Boolean(hit),
    checkedAt: Date.now(),
  };
  return klik21OriginCache;
}

function extractKlik21BestImage(imgTag, baseUrl) {
  const firstFromSet = (s) => (s || '').split(',')[0]?.trim().split(/\s+/)[0] || '';
  const raw =
    firstFromSet(getAttr(imgTag, 'data-lazy-srcset')) ||
    getAttr(imgTag, 'data-lazy-src') ||
    firstFromSet(getAttr(imgTag, 'data-srcset')) ||
    getAttr(imgTag, 'data-src') ||
    firstFromSet(getAttr(imgTag, 'srcset')) ||
    ((src) => (src && !src.startsWith('data:') ? src : ''))(getAttr(imgTag, 'src'));
  return resolveAbs(baseUrl, raw);
}

function parseKlik21Articles(html, baseUrl, defaultGenre = 'Film') {
  const items = [];
  const seen = new Set();
  const blocks = html.match(/<article\b[\s\S]*?<\/article>/gi) || [];

  for (const block of blocks) {
    const thumbArea =
      block.match(/<div[^>]*class=["'][^"']*content-thumbnail[^"']*["'][^>]*>[\s\S]*?<\/div>/i)?.[0] || block;
    const linkTag = thumbArea.match(/<a\b[^>]*href=["'][^"']+["'][^>]*>/i)?.[0] || '';
    const targetUrl = resolveAbs(baseUrl, getAttr(linkTag, 'href'));
    if (!targetUrl || seen.has(targetUrl)) continue;

    const h2Match = block.match(/<h2[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i);
    const titleFromLink = getAttr(linkTag, 'title').replace(/^Permalink to:\s*/i, '').trim();
    const title = (h2Match ? stripTags(h2Match[1]) : '') || titleFromLink;
    if (!title) continue;

    const imgTag = thumbArea.match(/<img\b[^>]*>/i)?.[0] || block.match(/<img\b[^>]*>/i)?.[0] || '';
    const poster = extractKlik21BestImage(imgTag, baseUrl);
    if (!poster) continue;

    const qMatch = block.match(/<div[^>]*class=["'][^"']*gmr-quality-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const qualityRaw = qMatch ? stripTags(qMatch[1]).replace(/^-+|-+$/g, '').trim() : '';

    const epMatch = block.match(/<div[^>]*class=["'][^"']*gmr-numbeps[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const epsText = epMatch ? stripTags(epMatch[1]).replace(/\s+/g, ' ').trim() : '';

    const rMatch = block.match(/<div[^>]*class=["'][^"']*gmr-rating-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const ratingNum = rMatch ? stripTags(rMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '' : '';

    const dMatch = block.match(/<div[^>]*class=["'][^"']*gmr-duration-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const duration = dMatch ? stripTags(dMatch[1]) : '';

    const yearMatch = title.match(/\b(19\d{2}|20\d{2})\b/);
    const isSeries =
      Boolean(epsText) || /\/tv\//i.test(targetUrl) || defaultGenre.toLowerCase().includes('series');

    seen.add(targetUrl);
    items.push({
      id: hashId(targetUrl),
      title: title.replace(/\s*\(\d{4}\)\s*$/, '').trim(),
      poster,
      rating: ratingNum,
      quality: qualityRaw || (epsText ? `EPS ${epsText}` : isSeries ? 'SERIES' : 'HD'),
      year: yearMatch ? yearMatch[1] : '',
      genre: defaultGenre,
      duration: duration || undefined,
      targetUrl,
      isSeries,
    });
  }
  return items;
}

async function handleKlik21Home() {
  const probe = await resolveKlik21Origin();
  if (!probe.ok) throw new Error('Klik21 tidak merespons di jaringan ini.');
  const origin = probe.origin;

  const sections = [
    { title: 'Rilis Terbaru 2026', path: '/year/2026/page/1/' },
    { title: 'TV Series & Drakor', path: '/tv/page/1/' },
    { title: 'Aksi Pilihan', path: '/category/action/page/1/' },
    { title: 'Horor & Thriller', path: '/category/horror/page/1/' },
    { title: 'Drama & Romansa', path: '/category/drama/page/1/' },
  ];

  const settled = await Promise.allSettled(
    sections.map(async (s) => {
      const res = await fetchSmart(`${origin}${s.path}`, { referer: `${origin}/`, timeoutMs: 8000 });
      const html = await res.text();
      if (isBlockedOr404(res, html)) throw new Error(`HTTP ${res.status}`);
      const items = parseKlik21Articles(html, res.url || `${origin}${s.path}`, s.title);
      return { title: s.title, items };
    })
  );

  const categories = settled
    .filter((r) => r.status === 'fulfilled' && r.value.items.length > 0)
    .map((r) => r.value);

  if (categories.length === 0) {
    const rootRes = await fetchSmart(origin, { timeoutMs: 8000 });
    const rootHtml = await rootRes.text();
    const fallbackItems = parseKlik21Articles(rootHtml, origin, 'Terbaru');
    if (fallbackItems.length > 0) categories.push({ title: 'Terbaru di Klik21', items: fallbackItems });
  }

  if (categories.length === 0) throw new Error('Katalog Klik21 kosong');

  const heroPool = categories
    .flatMap((c) => c.items)
    .filter((i, idx, arr) => arr.findIndex((x) => x.targetUrl === i.targetUrl) === idx)
    .slice(0, 10);

  return {
    targetUrl: `${origin} (Klik21 Live)`,
    scrapedAt: new Date().toISOString(),
    heroFeatured: heroPool[0] || null,
    heroPool,
    categories,
  };
}

const KLIK21_GENRE_MAP = {
  action: 'action',
  adventure: 'adventure',
  animation: 'cartoon',
  comedy: 'comedy',
  crime: 'crime',
  documentary: 'documentary',
  drama: 'drama',
  family: 'family',
  fantasy: 'fantasy',
  horror: 'horror',
  mystery: 'mystery',
  romance: 'roman',
  'sci-fi': 'science-fiction',
  thriller: 'thriller',
  war: 'war',
};

async function handleKlik21Catalog(rawPath, page = 1) {
  const probe = await resolveKlik21Origin();
  if (!probe.ok) throw new Error('Klik21 tidak merespons di jaringan ini.');
  const origin = probe.origin;
  const clean = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

  let route = `/year/2026/page/${page}/`;
  let label = 'Terbaru';
  if (/^\/(series|nontondrama|tv)/i.test(clean)) {
    route = `/tv/page/${page}/`;
    label = 'TV Series';
  } else if (/^\/populer/i.test(clean) || /^\/rating/i.test(clean)) {
    route = `/best-rating/page/${page}/`;
    label = 'Rating Tertinggi';
  } else if (/^\/release/i.test(clean) || /^\/latest/i.test(clean)) {
    route = `/year/2026/page/${page}/`;
    label = 'Terbaru';
  } else if (/^\/year\/(\d{4})/i.test(clean)) {
    const yr = clean.match(/^\/year\/(\d{4})/i)[1];
    route = `/year/${yr}/page/${page}/`;
    label = `Tahun ${yr}`;
  } else if (/^\/country\/([^/]+)/i.test(clean)) {
    const c = clean.match(/^\/country\/([^/]+)/i)[1];
    route = `/country/${c}/page/${page}/`;
    label = c;
  } else if (/^\/genre\/([^/]+)/i.test(clean)) {
    const g = clean.match(/^\/genre\/([^/]+)/i)[1].toLowerCase();
    const mapped = KLIK21_GENRE_MAP[g] || g;
    route = `/category/${mapped}/page/${page}/`;
    label = g;
  }

  let res = await fetchSmart(`${origin}${route}`, { referer: `${origin}/`, timeoutMs: 8500 });
  let html = await res.text();
  if (isBlockedOr404(res, html) && route.startsWith('/best-rating')) {
    res = await fetchSmart(`${origin}/page/${page}/`, { referer: `${origin}/`, timeoutMs: 8500 });
    html = await res.text();
  }
  if (isBlockedOr404(res, html)) throw new Error(`Klik21 catalog HTTP ${res.status}`);

  const items = parseKlik21Articles(html, res.url || `${origin}${route}`, label);
  const hasNextPage = /class=["'][^"']*next\b[^"']*["']/i.test(html) || items.length >= 16;
  return { path: clean, page, hasNextPage, items };
}

async function handleKlik21Search(query) {
  const probe = await resolveKlik21Origin();
  if (!probe.ok) throw new Error('Klik21 tidak merespons di jaringan ini.');
  const origin = probe.origin;
  const searchUrl = `${origin}/?s=${encodeURIComponent(query)}&post_type[]=post&post_type[]=tv`;
  const res = await fetchSmart(searchUrl, { referer: `${origin}/`, timeoutMs: 8500 });
  const html = await res.text();
  if (isBlockedOr404(res, html)) throw new Error(`Klik21 search HTTP ${res.status}`);
  const results = parseKlik21Articles(html, res.url || searchUrl, 'Klik21');
  return { query, page: 1, totalPages: 1, hasNextPage: false, results };
}

function classifyKlik21ServerName(url, fallbackLabel) {
  const u = url.toLowerCase();
  if (u.includes('streamasia')) return 'StreamAsia (Clean HD)';
  if (u.includes('hexload')) return 'Hexload HD';
  if (u.includes('voe.')) return 'Voe HD';
  if (u.includes('luplay')) return 'LuPlay HD';
  if (u.includes('filemoon')) return 'Filemoon';
  if (u.includes('turbovip') || u.includes('emturbovid')) return 'TurboVIP';
  if (u.includes('hydrax') || u.includes('abyss')) return 'HydraX';
  return fallbackLabel;
}

async function extractKlik21ServersFromHtml(html, finalUrl) {
  const origin = new URL(finalUrl).origin;
  const postId = html.match(/id=["']muvipro_player_content_id["'][^>]*data-id=["'](\d+)["']/i)?.[1] || '';
  const tabIds = Array.from(
    new Set(
      [...html.matchAll(/<div[^>]*class=["'][^"']*tab-content-ajax[^"']*["'][^>]*>/gi)]
        .map((m) => getAttr(m[0], 'id'))
        .filter(Boolean)
    )
  );

  const tabLabels = {};
  const tabListHtml = html.match(/<ul[^>]*muvipro-player-tabs[^>]*>[\s\S]*?<\/ul>/i)?.[0] || '';
  for (const a of tabListHtml.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
    const href = getAttr(a, 'href').replace(/^#/, '');
    const lbl = stripTags(a);
    if (href && lbl) tabLabels[href] = lbl;
  }

  const servers = [];
  const seen = new Set();

  if (postId && tabIds.length > 0) {
    const settled = await Promise.allSettled(
      tabIds.slice(0, 6).map(async (tab, idx) => {
        const ar = await fetchSmart(`${origin}/wp-admin/admin-ajax.php`, {
          method: 'POST',
          referer: finalUrl,
          mode: 'cors',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: `action=muvipro_player_content&tab=${encodeURIComponent(tab)}&post_id=${encodeURIComponent(postId)}`,
          timeoutMs: 6000,
        });
        if (!ar.ok) return null;
        const txt = await ar.text();
        const iframeTag = txt.match(/<iframe\b[^>]*>/i)?.[0] || '';
        if (!iframeTag) return null;
        const raw =
          getAttr(iframeTag, 'data-litespeed-src') ||
          getAttr(iframeTag, 'data-src') ||
          getAttr(iframeTag, 'src');
        const url = resolveAbs(finalUrl, raw);
        if (!url || /youtube\.com|youtu\.be/i.test(url)) return null;
        return {
          label: classifyKlik21ServerName(url, tabLabels[tab] || `Server ${idx + 1}`),
          url,
          resolvedUrl: url,
          mode: 'direct-iframe',
          valid: true,
        };
      })
    );
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value && !seen.has(r.value.url)) {
        seen.add(r.value.url);
        servers.push(r.value);
      }
    }
  }

  // Inline iframe fallback
  if (servers.length === 0) {
    for (const m of html.matchAll(/<iframe\b[^>]*>/gi)) {
      const raw = getAttr(m[0], 'data-litespeed-src') || getAttr(m[0], 'data-src') || getAttr(m[0], 'src');
      const url = resolveAbs(finalUrl, raw);
      if (url && !seen.has(url) && !/youtube\.com|youtu\.be|facebook|disqus/i.test(url)) {
        seen.add(url);
        servers.push({
          label: classifyKlik21ServerName(url, `Server ${servers.length + 1}`),
          url,
          resolvedUrl: url,
          mode: 'direct-iframe',
          valid: true,
        });
      }
    }
  }

  // Prioritize StreamAsia Clean HD first!
  const rank = (s) =>
    /streamasia/i.test(s.url) ? 0 : /hexload/i.test(s.url) ? 1 : /voe\./i.test(s.url) ? 2 : 3;
  servers.sort((a, b) => rank(a) - rank(b));
  return servers;
}

async function handleKlik21Detail(targetUrl) {
  const res = await fetchSmart(targetUrl, {
    referer: `${new URL(targetUrl).origin}/`,
    timeoutMs: 10000,
  });
  const html = await res.text();
  const finalUrl = res.url || targetUrl;
  if (isBlockedOr404(res, html)) throw new Error(`Klik21 detail HTTP ${res.status}`);

  const h1Match = html.match(/<h1[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);
  const title = h1Match
    ? stripTags(h1Match[1])
    : stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || finalUrl);

  const postImg = html.match(/<img\b[^>]*wp-post-image[^>]*>/i)?.[0] || '';
  const ogImg = getAttr(html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0] || '', 'content');
  const poster = (extractKlik21BestImage(postImg, finalUrl) || resolveAbs(finalUrl, ogImg)).replace(
    /-\d+x\d+(?=\.[a-z0-9]+(\?|$))/i,
    ''
  );

  const synBlock = html.match(
    /<div[^>]*class=["'][^"']*entry-content-single[^"']*["'][^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i
  );
  const metaDesc = getAttr(html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)?.[0] || '', 'content');
  const synopsis = (synBlock ? stripTags(synBlock[1]) : '') || metaDesc || '';

  const rMatch = html.match(/<div[^>]*class=["'][^"']*gmr-rating-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const rating = rMatch ? stripTags(rMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '' : '';

  const tags = [];
  const tagBlock = html.match(/<div[^>]*class=["'][^"']*gmr-movie-on[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  for (const a of tagBlock.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
    const txt = stripTags(a);
    if (txt && !tags.includes(txt)) tags.push(txt);
  }

  const episodes = [];
  const seenEp = new Set();
  const seasonChunks = html.split(/<div[^>]*class=["'][^"']*gmr-season-block[^"']*["'][^>]*>/i).slice(1);
  for (let idx = 0; idx < seasonChunks.length; idx++) {
    const chunk = seasonChunks[idx];
    const sTitle = chunk.match(/class=["'][^"']*season-title[^"']*["'][^>]*>([\s\S]*?)<\//i)?.[1] || '';
    const seasonNum = Number((stripTags(sTitle).match(/\d+/) || [idx + 1])[0]) || idx + 1;
    const epArea =
      chunk.match(/<div[^>]*class=["'][^"']*gmr-season-episodes[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || chunk;

    for (const a of epArea.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
      const txt = stripTags(a);
      if (/batch/i.test(txt)) continue;
      const href = resolveAbs(finalUrl, getAttr(a, 'href'));
      if (!href || seenEp.has(href)) continue;
      seenEp.add(href);
      const rawTitle = getAttr(a, 'title') || txt;
      const epNum =
        Number((rawTitle.match(/(?:Episode|Eps?)\s*(\d+)/i) || txt.match(/\b(\d+)\b/) || [0, episodes.length + 1])[1]) ||
        episodes.length + 1;
      episodes.push({
        label: `S${seasonNum} E${epNum}`,
        title: `Episode ${epNum}`,
        url: href,
        season: seasonNum,
        episode: epNum,
      });
    }
  }

  let servers = await extractKlik21ServersFromHtml(html, finalUrl);
  let serverSourceUrl = finalUrl;
  if (servers.length === 0 && episodes.length > 0) {
    try {
      const ep1Res = await fetchSmart(episodes[0].url, { referer: finalUrl, timeoutMs: 8000 });
      const ep1Html = await ep1Res.text();
      serverSourceUrl = ep1Res.url || episodes[0].url;
      servers = await extractKlik21ServersFromHtml(ep1Html, serverSourceUrl);
    } catch {}
  }

  const related = parseKlik21Articles(html, finalUrl, 'Terkait')
    .filter((i) => i.targetUrl !== finalUrl)
    .slice(0, 12);

  return {
    url: targetUrl,
    finalUrl: serverSourceUrl,
    title,
    poster,
    rating,
    synopsis,
    meta: tags.slice(0, 12),
    iframeSrc: servers[0]?.resolvedUrl || '',
    servers,
    episodes: episodes.slice(0, 150),
    related,
  };
}

// ===================== LK21.DE ENGINE =====================
async function resolveLk21MovieOrigin() {
  if (lk21MovieCache.checkedAt && Date.now() - lk21MovieCache.checkedAt < 5 * 60 * 1000) {
    return lk21MovieCache;
  }
  const candidates = [
    ...(runtimeConfig.customMovieOrigin ? [runtimeConfig.customMovieOrigin] : []),
    ...DEFAULT_CONFIG.movieMirrors,
  ];
  const hit = await raceWorkingMirror(candidates, 3500);
  lk21MovieCache = {
    origin: hit ? hit.origin : '',
    ok: Boolean(hit),
    checkedAt: Date.now(),
    initialHtml: hit ? hit.html : '',
  };
  return lk21MovieCache;
}

async function resolveLk21SeriesOrigin() {
  if (lk21SeriesCache.checkedAt && Date.now() - lk21SeriesCache.checkedAt < 5 * 60 * 1000) {
    return lk21SeriesCache;
  }
  const candidates = [
    ...(runtimeConfig.customSeriesOrigin ? [runtimeConfig.customSeriesOrigin] : []),
    ...DEFAULT_CONFIG.seriesMirrors,
  ];
  const hit = await raceWorkingMirror(candidates, 3500);
  lk21SeriesCache = { origin: hit ? hit.origin : '', ok: Boolean(hit), checkedAt: Date.now() };
  return lk21SeriesCache;
}

function parseLk21ArticleCard(artHtml, baseUrl, defaultGenre) {
  const linkTag = artHtml.match(/<a\b[^>]*href\s*=\s*["'][^"']+["'][^>]*>/i)?.[0] || '';
  const rawHref = getAttr(linkTag, 'href');
  const targetUrl = resolveAbs(baseUrl, rawHref);
  if (!targetUrl) return null;
  try {
    const u = new URL(targetUrl);
    if (
      u.pathname === '/' ||
      /^\/(genre|country|year|director|actor|tag|page|search|contact|dmca|privacy|sitemap)/i.test(u.pathname)
    ) {
      return null;
    }
  } catch {
    return null;
  }

  const imgTag = artHtml.match(/<img\b[^>]*>/i)?.[0] || '';
  const sourceTags = artHtml.match(/<source\b[^>]*>/gi) || [];
  const lastSource = sourceTags[sourceTags.length - 1] || '';
  const srcset = getAttr(lastSource, 'data-srcset') || getAttr(lastSource, 'srcset');
  const imgSrc = getAttr(imgTag, 'src');
  const posterRaw =
    getAttr(imgTag, 'data-original') ||
    getAttr(imgTag, 'data-src') ||
    getAttr(imgTag, 'data-lazy-src') ||
    (imgSrc && !imgSrc.startsWith('data:') ? imgSrc : '') ||
    srcset.split(',')[0]?.trim().split(/\s+/)[0] ||
    '';
  const poster = resolveAbs(baseUrl, posterRaw);
  if (!poster) return null;

  const h3Match = artHtml.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
  const titleAttr = getAttr(imgTag, 'alt').replace(/\s*\(\d{4}\)\s*$/, '').trim();
  const title = (h3Match ? stripTags(h3Match[1]) : '') || titleAttr;
  if (!title) return null;

  const year = (artHtml.match(/<span[^>]*class=["'][^"']*\byear\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] &&
    stripTags(artHtml.match(/<span[^>]*class=["'][^"']*\byear\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)[1])) || '';
  const ratingValMatch =
    artHtml.match(/itemprop=["']ratingValue["'][^>]*>([\s\S]*?)<\/span>/i) ||
    artHtml.match(/<span[^>]*class=["'][^"']*\brating\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const ratingNum = ratingValMatch ? stripTags(ratingValMatch[1]).match(/\d+(?:\.\d+)?/) : null;
  const epMatch = artHtml.match(/<span[^>]*class=["'][^"']*\bepisode\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const epText = epMatch ? stripTags(epMatch[1]).replace(/\s+/g, '') : '';
  const labelMatch = artHtml.match(
    /<span[^>]*class=["'][^"']*\b(?:label|quality)\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
  );
  const labelText = labelMatch ? stripTags(labelMatch[1]) : '';
  const durMatch = artHtml.match(/<span[^>]*class=["'][^"']*\bduration\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const duration = durMatch ? stripTags(durMatch[1]) : '';
  const genreTag = artHtml.match(/<meta\b[^>]*itemprop=["']genre["'][^>]*>/i)?.[0] || '';
  const genre = getAttr(genreTag, 'content') || defaultGenre;
  const quality = labelText || epText || 'HD';
  const isSeries =
    Boolean(epText) || /nontondrama|series|drakor/i.test(rawHref + baseUrl) || /^S\.\d+/i.test(duration);

  return {
    id: hashId(targetUrl),
    title,
    poster,
    rating: ratingNum ? ratingNum[0] : '',
    quality,
    year,
    genre,
    duration: duration || undefined,
    targetUrl,
    isSeries,
  };
}

function extractLk21Articles(html, baseUrl, defaultGenre) {
  const items = [];
  const seen = new Set();
  for (const block of html.match(/<article\b[\s\S]*?<\/article>/gi) || []) {
    const item = parseLk21ArticleCard(block, baseUrl, defaultGenre);
    if (item && !seen.has(item.targetUrl)) {
      seen.add(item.targetUrl);
      items.push(item);
    }
  }
  return items;
}

async function handleLk21Home() {
  const probe = await resolveLk21MovieOrigin();
  if (!probe.ok) throw new Error('LK21.de tidak merespons di jaringan ini.');
  const finalOrigin = probe.origin;
  let html = probe.initialHtml;
  if (!html) {
    const res = await fetchSmart(finalOrigin, { referer: `${finalOrigin}/`, timeoutMs: 8500 });
    html = await res.text();
    if (isBlockedOr404(res, html)) throw new Error(`LK21 HTTP ${res.status}`);
  }

  const categories = [];
  const seenTitles = new Set();
  const widgetChunks = html.split(/<div\b[^>]*class=["'][^"']*\bwidget\b[^"']*["'][^>]*>/i).slice(1);
  for (const chunk of widgetChunks) {
    const headMatch = chunk.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
    const title = headMatch ? stripTags(headMatch[1]) : '';
    if (!title || seenTitles.has(title)) continue;
    const items = extractLk21Articles(chunk, finalOrigin, title);
    if (items.length > 0) {
      seenTitles.add(title);
      categories.push({ title, items });
    }
  }
  const firstSection = html.match(/<section\b[\s\S]*?<\/section>/i)?.[0] || '';
  const spotlight = extractLk21Articles(firstSection, finalOrigin, 'Pilihan Unggulan');
  if (spotlight.length > 1) categories.unshift({ title: 'Pilihan Unggulan', items: spotlight });
  if (categories.length === 0) {
    const all = extractLk21Articles(html, finalOrigin, 'Terbaru');
    if (all.length > 0) categories.push({ title: 'Film Terbaru', items: all });
  }
  if (categories.length === 0) throw new Error('LK21 kosong');

  const heroPool = categories
    .flatMap((c) => c.items)
    .filter((i, idx, arr) => arr.findIndex((x) => x.targetUrl === i.targetUrl) === idx)
    .slice(0, 10);

  return {
    targetUrl: `${finalOrigin} (LK21.de Live)`,
    scrapedAt: new Date().toISOString(),
    heroFeatured: spotlight[0] || heroPool[0] || null,
    heroPool,
    categories,
  };
}

async function handleLk21Catalog(rawPath, page = 1) {
  let cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (/^\/(?:genre\/)?anime$/i.test(cleanPath)) cleanPath = '/genre/animation';
  if (/^\/country\/korea$/i.test(cleanPath)) cleanPath = '/country/south-korea';
  const isSeriesRoute = /^\/(nontondrama|series)/i.test(cleanPath);
  const probe = isSeriesRoute ? await resolveLk21SeriesOrigin() : await resolveLk21MovieOrigin();
  if (!probe.ok) throw new Error('Mirror LK21 tidak merespons.');

  const origin = probe.origin;
  const effectivePath = isSeriesRoute ? '/latest' : cleanPath;
  const pagedPath = page > 1 ? `${effectivePath.replace(/\/+$/, '')}/page/${page}` : effectivePath;
  const targetUrl = `${origin}${pagedPath}`;
  const res = await fetchSmart(targetUrl, { referer: `${origin}/`, timeoutMs: 8500 });
  const html = await res.text();
  if (isBlockedOr404(res, html)) throw new Error(`LK21 catalog HTTP ${res.status}`);

  const defaultGenre = isSeriesRoute ? 'Series' : cleanPath.replace(/^\/+|\/+$/g, '').split('/').pop() || 'Film';
  const items = extractLk21Articles(html, res.url || targetUrl, defaultGenre);
  const pagBlock = html.match(/<ul\b[^>]*class=["'][^"']*pagination[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] || '';
  const hasNextPage =
    /rel=["']next["']/i.test(html) ||
    new RegExp(`>(?:\\s*(?:Next|»|${page + 1})\\s*)<`, 'i').test(pagBlock);
  return { path: cleanPath, page, hasNextPage, items };
}

async function handleLk21Search(query, page = 1) {
  const movieProbe = await resolveLk21MovieOrigin();
  if (!movieProbe.ok) throw new Error('LK21 search tidak tersedia.');
  const seriesProbe = await resolveLk21SeriesOrigin();
  const movieOrigin = movieProbe.origin;
  const seriesOrigin = seriesProbe.origin || 'https://tv1.nontondrama.vip';

  if (cachedSearchMeta.expiresAt <= Date.now()) {
    try {
      const sRes = await fetchSmart(`${movieOrigin}/search`, { timeoutMs: 4000 });
      if (sRes.ok) {
        const sHtml = await sRes.text();
        const bodyTag = sHtml.match(/<body\b[^>]*>/i)?.[0] || '';
        cachedSearchMeta = {
          searchApiUrl: getAttr(bodyTag, 'data-search_url') || cachedSearchMeta.searchApiUrl,
          thumbnailBaseUrl: getAttr(bodyTag, 'data-thumbnail_url') || cachedSearchMeta.thumbnailBaseUrl,
          expiresAt: Date.now() + 900000,
        };
      }
    } catch {}
  }

  const results = [];
  let totalPages = 1;
  try {
    const apiUrl = `${cachedSearchMeta.searchApiUrl.replace(/\/+$/, '')}/search.php?s=${encodeURIComponent(query)}&page=${page}`;
    const res = await fetchSmart(apiUrl, { referer: `${movieOrigin}/`, mode: 'cors', timeoutMs: 6000 });
    if (res.ok) {
      const json = await res.json();
      totalPages = Number(json.totalPages || json.total_pages || 1) || 1;
      for (const row of json.data || []) {
        if (!row.slug || !row.title) continue;
        const isSeries = row.type === 'series' || Boolean(row.episode) || Boolean(row.season);
        const domain = isSeries ? seriesOrigin : movieOrigin;
        const targetUrl = `${domain}/${String(row.slug).replace(/^\/+/, '')}`;
        const poster = row.poster ? resolveAbs(cachedSearchMeta.thumbnailBaseUrl, row.poster) : '';
        if (!poster) continue;
        results.push({
          id: hashId(targetUrl),
          title: String(row.title).replace(/\s*-\s*Series$/i, '').replace(/\s*\(\d{4}\)\s*$/, '').trim(),
          poster,
          rating: row.rating ? String(row.rating) : '',
          quality: row.quality ? String(row.quality) : row.episode ? `EPS${row.episode}` : 'HD',
          year: row.year ? String(row.year) : '',
          genre: isSeries ? 'Series' : 'Film',
          duration: row.season ? `S.${row.season}` : row.runtime || undefined,
          targetUrl,
          isSeries,
        });
      }
    }
  } catch {}

  if (results.length === 0) {
    const mRes = await fetchSmart(`${movieOrigin}/search/?s=${encodeURIComponent(query)}`, {
      referer: `${movieOrigin}/`,
      timeoutMs: 6500,
    }).catch(() => null);
    if (mRes && mRes.ok) {
      const html = await mRes.text();
      if (!isBlockedOr404(mRes, html)) results.push(...extractLk21Articles(html, movieOrigin, 'Film'));
    }
  }
  return { query, page, totalPages, hasNextPage: page < totalPages, results };
}

async function unwrapVideonode(embedUrl) {
  try {
    const parsed = new URL(embedUrl);
    if (!parsed.hostname.includes('videonode')) return embedUrl;
    const parts = parsed.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p.startsWith('iframe'));
    if (idx === -1 || parts.length < idx + 3) return embedUrl;
    const res = await fetchSmart(`${parsed.origin}/api.php`, {
      method: 'POST',
      referer: embedUrl,
      mode: 'cors',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `host=${encodeURIComponent(parts[idx + 1])}&id=${encodeURIComponent(parts[idx + 2])}`,
      timeoutMs: 4500,
    });
    if (!res.ok) return embedUrl;
    const json = await res.json();
    return json.embedUrl || embedUrl;
  } catch {
    return embedUrl;
  }
}

async function validateLk21Server(srv) {
  try {
    const unwrappedUrl = await unwrapVideonode(srv.url);
    const parsed = new URL(unwrappedUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('playcdn')) {
      const slug = parsed.pathname.split('/').filter(Boolean).pop() || '';
      if (slug) {
        const vr = await fetchSmart(`${parsed.origin}/verify/${encodeURIComponent(slug)}`, {
          referer: unwrappedUrl,
          mode: 'cors',
          timeoutMs: 4000,
        });
        if (vr.ok) {
          const vj = await vr.json();
          if (vj.status === 'success' && vj.fileUrl) {
            return {
              ...srv,
              resolvedUrl: unwrappedUrl,
              streamUrl: vj.fileUrl,
              referer: `${parsed.origin}/`,
              mode: 'hls',
              valid: true,
            };
          }
        }
      }
    }
    return {
      ...srv,
      resolvedUrl: unwrappedUrl,
      mode: host.includes('mfw09') ? 'external' : 'direct-iframe',
      valid: true,
    };
  } catch {
    return { ...srv, resolvedUrl: srv.url, mode: 'direct-iframe', valid: true };
  }
}

async function handleLk21Detail(targetUrl) {
  const res = await fetchSmart(targetUrl, { referer: `${new URL(targetUrl).origin}/`, timeoutMs: 9000 });
  const html = await res.text();
  const finalUrl = res.url || targetUrl;
  if (isBlockedOr404(res, html)) throw new Error(`LK21 detail HTTP ${res.status}`);

  const ogTitle = getAttr(html.match(/<meta\b[^>]*property=["']og:title["'][^>]*>/i)?.[0] || '', 'content');
  const h1Text = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
  const title = (h1Text || ogTitle || finalUrl).replace(/\s*-\s*Layarkaca21.*$/i, '').trim();
  const ogImg = getAttr(html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0] || '', 'content');
  const poster = resolveAbs(finalUrl, ogImg);
  const synMatch = html.match(/<div[^>]*class=["'][^"']*\bsynopsis\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const metaDesc = getAttr(html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)?.[0] || '', 'content');
  const synopsis = (synMatch ? stripTags(synMatch[1]) : '') || metaDesc || '';
  const ratingMatch = html.match(/itemprop=["']ratingValue["'][^>]*>([\s\S]*?)<\/span>/i);
  const rating = ratingMatch ? stripTags(ratingMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '' : '';

  const metaSet = new Set();
  for (const t of html.match(/<a\b[^>]*rel=["']tag["'][^>]*>[\s\S]*?<\/a>/gi) || []) {
    const txt = stripTags(t);
    if (txt && txt.length < 80) metaSet.add(txt);
  }

  const episodes = [];
  const seenEp = new Set();
  const seasonJson = html.match(/<script\b[^>]*id=["']season-data["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (seasonJson) {
    try {
      const parsed = JSON.parse(seasonJson);
      for (const list of Object.values(parsed)) {
        if (!Array.isArray(list)) continue;
        for (const ep of list) {
          if (!ep.slug) continue;
          const epUrl = resolveAbs(finalUrl, `/${String(ep.slug).replace(/^\/+/, '')}`);
          if (!epUrl || seenEp.has(epUrl)) continue;
          seenEp.add(epUrl);
          episodes.push({
            label: `S${ep.s ?? 1} E${ep.episode_no ?? episodes.length + 1}`,
            title: ep.title || `Episode ${ep.episode_no ?? episodes.length + 1}`,
            url: epUrl,
            season: Number(ep.s ?? 1),
            episode: Number(ep.episode_no ?? episodes.length + 1),
          });
        }
      }
    } catch {}
  }

  const rawServers = [];
  const seenSrv = new Set();
  for (const tag of html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
    if (!/\b(?:data-url|data-iframe|data-player|target=["']iframe["'])/i.test(tag)) continue;
    const raw =
      getAttr(tag, 'data-url') || getAttr(tag, 'data-iframe') || getAttr(tag, 'data-player') || getAttr(tag, 'href');
    const url = resolveAbs(finalUrl, raw);
    if (!url || seenSrv.has(url)) continue;
    seenSrv.add(url);
    rawServers.push({ label: stripTags(tag) || `Server ${rawServers.length + 1}`, url });
  }

  const servers = (await Promise.all(rawServers.slice(0, 6).map(validateLk21Server))).filter((s) => s.valid);
  const related = extractLk21Articles(html, finalUrl, 'Terkait')
    .filter((i) => i.targetUrl !== finalUrl)
    .slice(0, 12);

  return {
    url: targetUrl,
    finalUrl,
    title,
    poster,
    rating,
    synopsis,
    meta: Array.from(metaSet).slice(0, 12),
    iframeSrc: servers[0]?.resolvedUrl || '',
    servers,
    episodes: episodes.slice(0, 150),
    related,
  };
}

// ===================== GLOBAL CINEMA ENGINE (ZERO-TIMEOUT FALLBACK) =====================
async function fetchJsonFast(url, timeoutMs = 6000) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'user-agent': nextUa(), accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function mapCinemetaItem(m, defaultType) {
  const imdbId = m.imdb_id || m.id || '';
  if (!imdbId || !m.name) return null;
  const isSeries = (m.type || defaultType) === 'series';
  const yearRaw = m.releaseInfo || (m.released ? String(m.released).slice(0, 4) : '');
  const year = (String(yearRaw).match(/\d{4}/) || [''])[0];
  const genres = m.genres || m.genre || [];
  const poster = m.poster || `https://images.metahub.space/poster/medium/${encodeURIComponent(imdbId)}/img`;
  return {
    id: imdbId,
    title: m.name,
    poster,
    rating: m.imdbRating ? String(m.imdbRating) : '',
    quality: isSeries ? 'SERIES HD' : 'HD 1080p',
    year,
    genre: genres[0] || (isSeries ? 'Series' : 'Film'),
    duration: m.runtime || undefined,
    targetUrl: `cinefilm://global/${isSeries ? 'series' : 'movie'}/${imdbId}`,
    isSeries,
  };
}

function buildGlobalServers(imdbId, isSeries, season = 1, episode = 1) {
  const s = isSeries ? `tv/${imdbId}/${season}/${episode}` : `movie/${imdbId}`;
  return [
    {
      label: 'VidSrc NL (Cepat)',
      url: `https://vidsrc.nl/embed/${s}`,
      resolvedUrl: `https://vidsrc.nl/embed/${s}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'NontonGo (Sub Indo)',
      url: `https://www.NontonGo.win/embed/${s}`,
      resolvedUrl: `https://www.NontonGo.win/embed/${s}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'Embed.su',
      url: `https://embed.su/embed/${s}`,
      resolvedUrl: `https://embed.su/embed/${s}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'VidSrc To',
      url: `https://vidsrc.to/embed/${s}`,
      resolvedUrl: `https://vidsrc.to/embed/${s}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: '2Embed',
      url: isSeries
        ? `https://www.2embed.cc/embedtv/${imdbId}&s=${season}&e=${episode}`
        : `https://www.2embed.cc/embed/${imdbId}`,
      resolvedUrl: isSeries
        ? `https://www.2embed.cc/embedtv/${imdbId}&s=${season}&e=${episode}`
        : `https://www.2embed.cc/embed/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'VidSrc Net',
      url: `https://vidsrc.net/embed/${s}`,
      resolvedUrl: `https://vidsrc.net/embed/${s}`,
      mode: 'direct-iframe',
      valid: true,
    },
  ];
}

async function handleGlobalHome() {
  const [topMovies, ratedMovies, topSeries, actionMovies, horrorMovies] = await Promise.all([
    fetchJsonFast(`${CINEMETA_CATALOG}/top/catalog/movie/top.json`).catch(() => ({ metas: [] })),
    fetchJsonFast(`${CINEMETA_CATALOG}/imdbRating/catalog/movie/imdbRating.json`).catch(() => ({ metas: [] })),
    fetchJsonFast(`${CINEMETA_CATALOG}/top/catalog/series/top.json`).catch(() => ({ metas: [] })),
    fetchJsonFast(`${CINEMETA_CATALOG}/top/catalog/movie/top/genre=Action.json`).catch(() => ({ metas: [] })),
    fetchJsonFast(`${CINEMETA_CATALOG}/top/catalog/movie/top/genre=Horror.json`).catch(() => ({ metas: [] })),
  ]);
  const toList = (res, type, limit = 20) =>
    (res?.metas || []).slice(0, limit).map((m) => mapCinemetaItem(m, type)).filter(Boolean);
  const trending = toList(topMovies, 'movie', 24);
  const categories = [
    { title: 'Populer Sekarang', items: trending },
    { title: 'Rating Tertinggi', items: toList(ratedMovies, 'movie', 20) },
    { title: 'Series & Drama Populer', items: toList(topSeries, 'series', 20) },
    { title: 'Aksi Pilihan', items: toList(actionMovies, 'movie', 20) },
    { title: 'Horor & Thriller', items: toList(horrorMovies, 'movie', 20) },
  ].filter((c) => c.items.length > 0);
  const heroPool = trending.slice(0, 10);
  return {
    targetUrl: 'Global Cinema (Cinemeta Live)',
    scrapedAt: new Date().toISOString(),
    heroFeatured: heroPool[0] || null,
    heroPool,
    categories,
  };
}

const GLOBAL_GENRE_MAP = {
  action: 'Action',
  adventure: 'Adventure',
  animation: 'Animation',
  comedy: 'Comedy',
  crime: 'Crime',
  documentary: 'Documentary',
  drama: 'Drama',
  family: 'Family',
  fantasy: 'Fantasy',
  horror: 'Horror',
  mystery: 'Mystery',
  romance: 'Romance',
  'sci-fi': 'Sci-Fi',
  thriller: 'Thriller',
  war: 'War',
};

async function handleGlobalCatalog(rawPath, page = 1) {
  const clean = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const isSeries = /^\/(series|nontondrama)/i.test(clean);
  const type = isSeries ? 'series' : 'movie';
  let url = `${CINEMETA_CATALOG}/top/catalog/${type}/top.json`;
  if (/^\/rating/i.test(clean)) url = `${CINEMETA_CATALOG}/imdbRating/catalog/movie/imdbRating.json`;
  else if (/^\/genre\/([^/]+)/i.test(clean)) {
    const slug = (clean.match(/^\/genre\/([^/]+)/i)?.[1] || '').toLowerCase();
    url = `${CINEMETA_CATALOG}/top/catalog/movie/top/genre=${encodeURIComponent(GLOBAL_GENRE_MAP[slug] || 'Action')}.json`;
  }
  const data = await fetchJsonFast(url);
  let all = (data.metas || []).map((m) => mapCinemetaItem(m, type)).filter(Boolean);
  if (/^\/year\/(\d{4})/i.test(clean)) {
    const yr = clean.match(/^\/year\/(\d{4})/i)?.[1];
    const filtered = all.filter((m) => m.year === yr);
    if (filtered.length > 0) all = filtered;
  }
  const pageSize = 24;
  const start = (page - 1) * pageSize;
  return { path: clean, page, hasNextPage: start + pageSize < all.length, items: all.slice(start, start + pageSize) };
}

async function handleGlobalSearch(query) {
  const q = encodeURIComponent(query.trim());
  const [mRes, sRes] = await Promise.all([
    fetchJsonFast(`${CINEMETA_META}/catalog/movie/top/search=${q}.json`).catch(() => ({ metas: [] })),
    fetchJsonFast(`${CINEMETA_META}/catalog/series/top/search=${q}.json`).catch(() => ({ metas: [] })),
  ]);
  const movies = (mRes?.metas || []).map((m) => mapCinemetaItem(m, 'movie')).filter(Boolean);
  const series = (sRes?.metas || []).map((m) => mapCinemetaItem(m, 'series')).filter(Boolean);
  return { query, page: 1, totalPages: 1, hasNextPage: false, results: [...movies.slice(0, 18), ...series.slice(0, 12)] };
}

async function handleGlobalDetail(targetUrl) {
  const m = targetUrl.match(/^cinefilm:\/\/global\/(movie|series)\/([^/]+)(?:\/(\d+)\/(\d+))?/i);
  if (!m) throw new Error('Invalid global target URL');
  const type = m[1] === 'series' ? 'series' : 'movie';
  const imdbId = m[2];
  const reqSeason = Number(m[3] || 1);
  const reqEpisode = Number(m[4] || 1);
  const isSeries = type === 'series';

  // Never fail or hang detail if Cinemeta metadata is slow — always build playable servers!
  let meta = {};
  try {
    const data = await fetchJsonFast(`${CINEMETA_META}/meta/${type}/${encodeURIComponent(imdbId)}.json`, 4500);
    meta = data.meta || {};
  } catch {}

  const episodes = [];
  if (isSeries && Array.isArray(meta.videos)) {
    for (const v of meta.videos) {
      const s = Number(v.season ?? 1);
      const e = Number(v.episode ?? v.number ?? 1);
      if (s <= 0) continue;
      episodes.push({
        label: `S${s} E${e}`,
        title: v.name || v.title || `Episode ${e}`,
        url: `cinefilm://global/series/${imdbId}/${s}/${e}`,
        season: s,
        episode: e,
      });
    }
  }

  const activeSeason = isSeries ? (m[3] ? reqSeason : episodes[0]?.season || 1) : 1;
  const activeEpisode = isSeries ? (m[4] ? reqEpisode : episodes[0]?.episode || 1) : 1;
  const servers = buildGlobalServers(imdbId, isSeries, activeSeason, activeEpisode);
  const tags = [
    ...(meta.genres || meta.genre || []),
    ...(meta.country ? [meta.country] : []),
    ...(meta.director || []).slice(0, 2),
    ...(meta.cast || []).slice(0, 4),
  ];

  // Fast non-blocking related with strict 2.2s budget
  let related = [];
  const primaryGenre = (meta.genres || meta.genre || [])[0];
  if (primaryGenre) {
    try {
      const relRes = await fetchJsonFast(
        `${CINEMETA_CATALOG}/top/catalog/${type}/top/genre=${encodeURIComponent(primaryGenre)}.json`,
        2200
      );
      related = (relRes.metas || [])
        .map((x) => mapCinemetaItem(x, type))
        .filter((x) => x && x.id !== imdbId)
        .slice(0, 10);
    } catch {}
  }

  return {
    url: targetUrl,
    finalUrl: `https://www.imdb.com/title/${imdbId}/`,
    title: meta.name || imdbId,
    poster: meta.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
    rating: meta.imdbRating ? String(meta.imdbRating) : '',
    synopsis: meta.description || 'Langsung tekan tombol Putar untuk memilih server streaming.',
    meta: tags.slice(0, 12),
    iframeSrc: servers[0]?.resolvedUrl || '',
    servers,
    episodes: episodes.slice(0, 200),
    related,
  };
}

// ===================== UNIFIED ROUTERS =====================
async function handleHome() {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(`${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/home`, {
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) return r.json();
  }
  const mode = runtimeConfig.sourceMode || 'auto';
  const cacheKey = `home:${mode}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let payload;
  if (mode === 'klik21') payload = await handleKlik21Home();
  else if (mode === 'lk21') payload = await handleLk21Home();
  else if (mode === 'global') payload = await handleGlobalHome();
  else {
    // Auto chain: Klik21 (fastest + daily 2026 updates + clean players) -> LK21.de -> Global Cinema
    try {
      payload = await handleKlik21Home();
    } catch {
      try {
        payload = await handleLk21Home();
      } catch {
        payload = await handleGlobalHome();
      }
    }
  }
  setCache(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}

async function handleCatalog(rawPath, page = 1) {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(
      `${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/catalog?path=${encodeURIComponent(rawPath)}&page=${page}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (r.ok) return r.json();
  }
  const mode = runtimeConfig.sourceMode || 'auto';
  const cacheKey = `catalog:${mode}:${rawPath}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let payload;
  if (mode === 'klik21') payload = await handleKlik21Catalog(rawPath, page);
  else if (mode === 'lk21') payload = await handleLk21Catalog(rawPath, page);
  else if (mode === 'global') payload = await handleGlobalCatalog(rawPath, page);
  else {
    try {
      payload = await handleKlik21Catalog(rawPath, page);
    } catch {
      try {
        payload = await handleLk21Catalog(rawPath, page);
      } catch {
        payload = await handleGlobalCatalog(rawPath, page);
      }
    }
  }
  setCache(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}

async function handleSearch(query, page = 1) {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(
      `${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/search?q=${encodeURIComponent(query)}&page=${page}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (r.ok) return r.json();
  }
  const mode = runtimeConfig.sourceMode || 'auto';
  const cacheKey = `search:${mode}:${query.toLowerCase()}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let payload;
  if (mode === 'klik21') payload = await handleKlik21Search(query);
  else if (mode === 'lk21') payload = await handleLk21Search(query, page);
  else if (mode === 'global') payload = await handleGlobalSearch(query);
  else {
    // Auto search merges Klik21 + Global if Klik21 has few results
    try {
      payload = await handleKlik21Search(query);
      if (payload.results.length === 0) payload = await handleGlobalSearch(query);
    } catch {
      try {
        payload = await handleLk21Search(query, page);
        if (payload.results.length === 0) payload = await handleGlobalSearch(query);
      } catch {
        payload = await handleGlobalSearch(query);
      }
    }
  }
  setCache(cacheKey, payload, 5 * 60 * 1000);
  return payload;
}

async function handleDetail(targetUrl) {
  const cacheKey = `detail:${targetUrl}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let payload;
  if (targetUrl.startsWith('cinefilm://global/')) {
    payload = await handleGlobalDetail(targetUrl);
  } else if (/klikxxi|klik21|savefilm21|ngefilm|pusatfilm21|kawanfilm21|nomat\.world/i.test(targetUrl)) {
    payload = await handleKlik21Detail(targetUrl);
  } else if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(
      `${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/detail?url=${encodeURIComponent(targetUrl)}`,
      { signal: AbortSignal.timeout(12000) }
    );
    if (!r.ok) throw new Error(`Bridge HTTP ${r.status}`);
    payload = await r.json();
  } else {
    payload = await handleLk21Detail(targetUrl);
  }
  setCache(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}

async function probeMirrors() {
  const klikUrls = await discoverKlik21Domains();
  const urls = Array.from(
    new Set([
      ...klikUrls.slice(0, 4),
      ...(runtimeConfig.customMovieOrigin ? [runtimeConfig.customMovieOrigin] : []),
      ...DEFAULT_CONFIG.movieMirrors.slice(0, 3),
      `${CINEMETA_CATALOG}/top/catalog/movie/top.json`,
    ])
  );
  const checks = await Promise.all(
    urls.map(async (url) => {
      const started = Date.now();
      try {
        const res = await fetchSmart(url, { timeoutMs: 4500 });
        const body = await res.text();
        const blocked = isBlockedOr404(res, body);
        return {
          url,
          finalUrl: res.url || url,
          status: res.status,
          ok: !blocked,
          latencyMs: Date.now() - started,
          note: blocked ? 'Geo-blocked / Cloudflare / 404' : 'Aktif',
        };
      } catch (err) {
        return {
          url,
          finalUrl: url,
          status: 0,
          ok: false,
          latencyMs: Date.now() - started,
          note: err.message || 'Timeout',
        };
      }
    })
  );
  return { mirrors: checks, checkedAt: new Date().toISOString() };
}

async function proxyStream(targetUrl, ref, localOrigin, res) {
  const referer = ref || 'https://playcdn.de/';
  const upstream = await fetchSmart(targetUrl, { referer, timeoutMs: 20000 });
  const ct = (upstream.headers.get('content-type') || 'application/octet-stream').toLowerCase();
  if (ct.includes('mpegurl') || /\.m3u8(\?|$)/i.test(targetUrl)) {
    const text = await upstream.text();
    const refParam = `&ref=${encodeURIComponent(referer)}`;
    const rewritten = text
      .split(/\r?\n/)
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) return line;
        const abs = resolveAbs(upstream.url || targetUrl, trimmed);
        return abs ? `${localOrigin}/api/stream?url=${encodeURIComponent(abs)}${refParam}` : line;
      })
      .join('\n');
    res.writeHead(upstream.status, {
      'Content-Type': 'application/vnd.apple.mpegurl',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(rewritten);
    return;
  }
  const outCt = /\.pict(\?|$)/i.test(targetUrl) || ct.includes('image/x-pict') ? 'video/mp2t' : ct;
  const buf = Buffer.from(await upstream.arrayBuffer());
  res.writeHead(upstream.status, { 'Content-Type': outCt, 'Access-Control-Allow-Origin': '*' });
  res.end(buf);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function serveStaticDist(distDir, pathname, res) {
  if (!distDir || !fs.existsSync(distDir)) return false;
  const safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(distDir, safePath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  if (!fs.existsSync(filePath)) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function startLocalBridgeServer(distDir = '') {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const origin = `http://127.0.0.1:${server.address().port}`;
      const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      };

      if (req.method === 'OPTIONS') {
        res.writeHead(204, cors);
        res.end();
        return;
      }

      const url = new URL(req.url, origin);
      const sendJson = (data, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify(data));
      };

      if (!url.pathname.startsWith('/api/')) {
        if (serveStaticDist(distDir, url.pathname, res)) return;
        return sendJson({ error: 'Not found' }, 404);
      }

      try {
        if (url.pathname === '/api/health') {
          return sendJson({
            ok: true,
            engine: 'cinefilm-desktop-bridge-v2',
            sourceMode: runtimeConfig.sourceMode,
            klik21Available: klik21OriginCache.ok,
            lk21Available: lk21MovieCache.ok,
          });
        }
        if (url.pathname === '/api/config' && req.method === 'POST') {
          let body = '';
          for await (const chunk of req) body += chunk;
          setRuntimeConfig(JSON.parse(body || '{}'));
          return sendJson({ ok: true, config: runtimeConfig });
        }
        if (url.pathname === '/api/mirrors') return sendJson(await probeMirrors());
        if (url.pathname === '/api/home') return sendJson(await handleHome());
        if (url.pathname === '/api/catalog') {
          const p = url.searchParams.get('path') || '/latest';
          const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
          return sendJson(await handleCatalog(p, page));
        }
        if (url.pathname === '/api/search') {
          const q = (url.searchParams.get('q') || '').trim();
          const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
          if (!q) return sendJson({ query: '', page: 1, totalPages: 1, hasNextPage: false, results: [] });
          return sendJson(await handleSearch(q, page));
        }
        if (url.pathname === '/api/detail') {
          const targetUrl = (url.searchParams.get('url') || '').trim();
          if (!targetUrl) return sendJson({ error: 'Missing url' }, 400);
          return sendJson(await handleDetail(targetUrl));
        }
        if (url.pathname === '/api/stream') {
          const targetUrl = (url.searchParams.get('url') || '').trim();
          const ref = (url.searchParams.get('ref') || '').trim();
          if (!targetUrl) return sendJson({ error: 'Missing url' }, 400);
          await proxyStream(targetUrl, ref, origin, res);
          return;
        }
        if (url.pathname === '/api/image') {
          const imgUrl = (url.searchParams.get('url') || '').trim();
          if (!imgUrl) return sendJson({ error: 'Missing url' }, 400);
          const refOrigin = new URL(imgUrl).origin + '/';
          const upstream = await fetchSmart(imgUrl, { referer: refOrigin, timeoutMs: 10000 });
          const ct = upstream.headers.get('content-type') || 'image/jpeg';
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.writeHead(upstream.status, {
            'Content-Type': ct,
            'Cache-Control': 'public, max-age=86400',
            ...cors,
          });
          res.end(buf);
          return;
        }

        sendJson({ error: 'Not found' }, 404);
      } catch (err) {
        sendJson({ error: err?.message || 'Internal bridge error' }, 502);
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

module.exports = { startLocalBridgeServer, setRuntimeConfig };
