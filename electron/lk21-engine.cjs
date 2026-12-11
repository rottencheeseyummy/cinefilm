const http = require('node:http');
const { URL } = require('node:url');

const DEFAULT_CONFIG = {
  entryUrl: 'https://lk21.de',
  movieMirrors: [
    'https://lk21.de',
    'https://tv13.lk21official.cc',
    'https://tv12.lk21official.cc',
    'https://tv.lk21official.dev',
  ],
  seriesMirrors: [
    'https://tv1.nontondrama.vip',
    'https://tv.nontondrama.vip',
    'https://tv9.nontondrama.my',
  ],
  searchApiUrl: 'https://gudangvape.com',
  thumbnailBaseUrl: 'https://poster.assetsy.de/wp-content/uploads/',
};

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
];

let uaCursor = 0;
let runtimeConfig = {
  customMovieOrigin: '',
  customSeriesOrigin: '',
  customBridgeUrl: '',
};
let cachedOrigins = {
  movieOrigin: '',
  seriesOrigin: '',
  resolvedAt: 0,
};
let cachedSearchMeta = {
  searchApiUrl: DEFAULT_CONFIG.searchApiUrl,
  thumbnailBaseUrl: DEFAULT_CONFIG.thumbnailBaseUrl,
  expiresAt: 0,
};

const memCache = new Map();

function setRuntimeConfig(partial = {}) {
  runtimeConfig = {
    ...runtimeConfig,
    ...partial,
  };
  cachedOrigins = { movieOrigin: '', seriesOrigin: '', resolvedAt: 0 };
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
  if (!val || val.startsWith('data:') || val.startsWith('javascript:') || val.startsWith('#')) {
    return '';
  }
  try {
    return new URL(val, base).toString();
  } catch {
    return '';
  }
}

function buildHeaders(targetUrl, referer, offset = 0, mode = 'document') {
  const headers = {
    'user-agent': nextUa(offset),
    'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  };
  if (mode === 'document') {
    headers['accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  } else {
    headers['accept'] = 'application/json,text/plain,*/*';
  }
  if (referer) {
    headers['referer'] = referer;
    try {
      const refOrigin = new URL(referer).origin;
      const tgtOrigin = new URL(targetUrl).origin;
      if (mode === 'cors' || refOrigin === tgtOrigin) {
        headers['origin'] = refOrigin;
      }
    } catch {}
  }
  return headers;
}

async function fetchSmart(targetUrl, opts = {}) {
  const attempts = opts.attempts ?? 2;
  const timeoutMs = opts.timeoutMs ?? 12000;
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

async function resolveOrigins() {
  if (cachedOrigins.movieOrigin && Date.now() - cachedOrigins.resolvedAt < 10 * 60 * 1000) {
    return cachedOrigins;
  }

  const movieCandidates = [
    ...(runtimeConfig.customMovieOrigin ? [runtimeConfig.customMovieOrigin] : []),
    ...DEFAULT_CONFIG.movieMirrors,
  ];
  const seriesCandidates = [
    ...(runtimeConfig.customSeriesOrigin ? [runtimeConfig.customSeriesOrigin] : []),
    ...DEFAULT_CONFIG.seriesMirrors,
  ];

  let movieOrigin = movieCandidates[0];
  for (const raw of movieCandidates) {
    try {
      const origin = new URL(raw).origin;
      const res = await fetchSmart(origin, { timeoutMs: 6000, attempts: 1 });
      const html = await res.text();
      if (!isBlockedOr404(res, html)) {
        movieOrigin = new URL(res.url || origin).origin;
        break;
      }
    } catch {}
  }

  let seriesOrigin = seriesCandidates[0];
  for (const raw of seriesCandidates) {
    try {
      const origin = new URL(raw).origin;
      const res = await fetchSmart(origin, { timeoutMs: 6000, attempts: 1 });
      const html = await res.text();
      if (!isBlockedOr404(res, html)) {
        seriesOrigin = new URL(res.url || origin).origin;
        break;
      }
    } catch {}
  }

  cachedOrigins = { movieOrigin, seriesOrigin, resolvedAt: Date.now() };
  return cachedOrigins;
}

async function getSearchMeta(mainOrigin) {
  if (cachedSearchMeta.expiresAt > Date.now()) return cachedSearchMeta;
  try {
    const res = await fetchSmart(`${mainOrigin}/search`, { timeoutMs: 6000, attempts: 1 });
    if (res.ok) {
      const html = await res.text();
      const bodyTag = html.match(/<body\b[^>]*>/i)?.[0] || '';
      const searchApiUrl = getAttr(bodyTag, 'data-search_url') || cachedSearchMeta.searchApiUrl;
      const thumbnailBaseUrl = getAttr(bodyTag, 'data-thumbnail_url') || cachedSearchMeta.thumbnailBaseUrl;
      cachedSearchMeta = { searchApiUrl, thumbnailBaseUrl, expiresAt: Date.now() + 900000 };
    }
  } catch {}
  return cachedSearchMeta;
}

function parseArticleCard(artHtml, baseUrl, defaultGenre) {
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

  const yearMatch = artHtml.match(/<span[^>]*class=["'][^"']*\byear\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const year = yearMatch ? stripTags(yearMatch[1]) : '';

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

function extractArticles(html, baseUrl, defaultGenre) {
  const items = [];
  const seen = new Set();
  const blocks = html.match(/<article\b[\s\S]*?<\/article>/gi) || [];
  for (const block of blocks) {
    const item = parseArticleCard(block, baseUrl, defaultGenre);
    if (item && !seen.has(item.targetUrl)) {
      seen.add(item.targetUrl);
      items.push(item);
    }
  }
  return items;
}

function detectHtmlRedirect(html, currentUrl) {
  const metaTag = html.match(/<meta\b[^>]*http-equiv=["']refresh["'][^>]*>/i)?.[0] || '';
  const metaContent = getAttr(metaTag, 'content');
  const metaMatch = metaContent.match(/url\s*=\s*['"]?([^'";\s]+)/i);
  if (metaMatch?.[1]) {
    const next = resolveAbs(currentUrl, metaMatch[1]);
    if (next && next !== currentUrl) return next;
  }

  const titleText = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').toLowerCase();
  const h1Text = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '').toLowerCase();
  const openNowTag = html.match(/<a\b[^>]*id=["']openNow["'][^>]*>/i)?.[0] || '';

  if (titleText.includes('mengalihkan') || h1Text.includes('dialihkan') || openNowTag) {
    if (openNowTag) {
      const next = resolveAbs(currentUrl, getAttr(openNowTag, 'href'));
      if (next && next !== currentUrl) return next;
    }
    const bodyTag = html.match(/<body\b[^>]*>/i)?.[0] || '';
    const pagePath = getAttr(bodyTag, 'data-page').replace(/^\/+/, '');
    const domainsMatch = html.match(/domains\s*=\s*\[\s*['"]([^'"]+)['"]/i);
    if (domainsMatch?.[1] && pagePath) return `https://${domainsMatch[1]}/${pagePath}`;

    const locMatch = html.match(/(?:window\.)?location(?:\.href)?\s*=\s*['"](https?:\/\/[^'"]+)['"]/i);
    if (locMatch?.[1]) return locMatch[1];
  }
  return null;
}

async function fetchFollowingRedirects(startUrl) {
  let currentUrl = startUrl;
  const visited = new Set();
  for (let hop = 0; hop < 5; hop++) {
    if (visited.has(currentUrl)) break;
    visited.add(currentUrl);
    const res = await fetchSmart(currentUrl, {
      referer: `${new URL(currentUrl).origin}/`,
      timeoutMs: 12000,
    });
    const html = await res.text();
    const finalUrl = res.url || currentUrl;
    if (isBlockedOr404(res, html)) {
      throw new Error(`LK21 mirror blocked or unavailable (${res.status}) at ${finalUrl}`);
    }
    const next = detectHtmlRedirect(html, finalUrl);
    if (next && !visited.has(next)) {
      currentUrl = next;
      continue;
    }
    return { html, finalUrl };
  }
  throw new Error('Redirect loop exceeded max hops');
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
      timeoutMs: 6000,
      attempts: 2,
    });
    if (!res.ok) return embedUrl;
    const json = await res.json();
    return json.embedUrl || embedUrl;
  } catch {
    return embedUrl;
  }
}

async function validateServer(srv) {
  try {
    const unwrappedUrl = await unwrapVideonode(srv.url);
    const parsed = new URL(unwrappedUrl);
    const host = parsed.hostname.toLowerCase();

    if (host.includes('playcdn')) {
      const slug = parsed.pathname.split('/').filter(Boolean).pop() || '';
      if (!slug) {
        return { ...srv, resolvedUrl: unwrappedUrl, mode: 'hls', valid: false, reason: 'Missing slug' };
      }
      const vr = await fetchSmart(`${parsed.origin}/verify/${encodeURIComponent(slug)}`, {
        referer: unwrappedUrl,
        mode: 'cors',
        timeoutMs: 5000,
        attempts: 2,
      });
      if (!vr.ok) {
        return { ...srv, resolvedUrl: unwrappedUrl, mode: 'hls', valid: false, reason: `HTTP ${vr.status}` };
      }
      const vj = await vr.json();
      const ok = vj.status === 'success' && Boolean(vj.fileUrl);
      return {
        ...srv,
        resolvedUrl: unwrappedUrl,
        streamUrl: vj.fileUrl || '',
        referer: `${parsed.origin}/`,
        mode: 'hls',
        valid: ok,
        reason: ok ? undefined : 'Empty stream',
      };
    }

    if (host.includes('mfw09')) {
      return {
        ...srv,
        resolvedUrl: unwrappedUrl,
        mode: 'external',
        valid: true,
        reason: 'External player recommended',
      };
    }

    return {
      ...srv,
      resolvedUrl: unwrappedUrl,
      mode: host.includes('abyss') ? 'direct-iframe' : 'embed',
      valid: true,
    };
  } catch (err) {
    return {
      ...srv,
      resolvedUrl: srv.url,
      mode: 'embed',
      valid: true,
      reason: err.message || 'Unverified server',
    };
  }
}

function extractServersAndIframe(html, baseUrl) {
  const list = [];
  const seen = new Set();
  const anchorTags = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
  for (const tag of anchorTags) {
    if (!/\b(?:data-url|data-iframe|data-player|target=["']iframe["'])/i.test(tag)) continue;
    const raw =
      getAttr(tag, 'data-url') ||
      getAttr(tag, 'data-iframe') ||
      getAttr(tag, 'data-player') ||
      getAttr(tag, 'href');
    const url = resolveAbs(baseUrl, raw);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    list.push({ label: stripTags(tag) || `Server ${list.length + 1}`, url });
  }

  let iframeSrc = '';
  const iframeTags = html.match(/<iframe\b[^>]*>/gi) || [];
  for (const tag of iframeTags) {
    if (iframeSrc) break;
    const url = resolveAbs(baseUrl, getAttr(tag, 'src') || getAttr(tag, 'data-src'));
    if (url && !/youtube\.com|youtu\.be|disqus|facebook|twitter|doubleclick/i.test(url)) {
      iframeSrc = url;
    }
  }
  if (!iframeSrc && list.length > 0) iframeSrc = list[0].url;
  return { list, iframeSrc };
}

async function handleHome() {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(`${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/home`, {
      signal: AbortSignal.timeout(12000),
    });
    if (r.ok) return r.json();
  }

  const cached = getCache('home');
  if (cached) return cached;

  const { movieOrigin } = await resolveOrigins();
  const res = await fetchSmart(movieOrigin, { referer: `${movieOrigin}/`, timeoutMs: 14000 });
  const html = await res.text();
  if (isBlockedOr404(res, html)) {
    throw new Error(`LK21 tidak dapat diakses dari jaringan saat ini (${res.status} @ ${res.url || movieOrigin})`);
  }

  const finalOrigin = new URL(res.url || movieOrigin).origin;
  const categories = [];
  const seenTitles = new Set();
  const widgetChunks = html.split(/<div\b[^>]*class=["'][^"']*\bwidget\b[^"']*["'][^>]*>/i).slice(1);

  for (const chunk of widgetChunks) {
    const headMatch = chunk.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
    const title = headMatch ? stripTags(headMatch[1]) : '';
    if (!title || seenTitles.has(title)) continue;
    const items = extractArticles(chunk, finalOrigin, title);
    if (items.length > 0) {
      seenTitles.add(title);
      categories.push({ title, items });
    }
  }

  const firstSection = html.match(/<section\b[\s\S]*?<\/section>/i)?.[0] || '';
  const spotlight = extractArticles(firstSection, finalOrigin, 'Pilihan Unggulan');
  if (spotlight.length > 1) {
    categories.unshift({ title: 'Pilihan Unggulan', items: spotlight });
  }

  if (categories.length === 0) {
    const allItems = extractArticles(html, finalOrigin, 'Terbaru');
    if (allItems.length > 0) {
      categories.push({ title: 'Film Terbaru', items: allItems });
    }
  }

  const heroPool = categories
    .flatMap((c) => c.items)
    .filter((i, idx, arr) => arr.findIndex((x) => x.targetUrl === i.targetUrl) === idx)
    .slice(0, 10);

  const payload = {
    targetUrl: finalOrigin,
    scrapedAt: new Date().toISOString(),
    heroFeatured: spotlight[0] || heroPool[0] || null,
    heroPool,
    categories,
  };
  setCache('home', payload, 10 * 60 * 1000);
  return payload;
}

async function handleCatalog(rawPath, page = 1) {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(
      `${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/catalog?path=${encodeURIComponent(rawPath)}&page=${page}`,
      { signal: AbortSignal.timeout(12000) }
    );
    if (r.ok) return r.json();
  }

  const cacheKey = `catalog:${rawPath}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const { movieOrigin, seriesOrigin } = await resolveOrigins();
  let cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (/^\/(?:genre\/)?anime$/i.test(cleanPath)) cleanPath = '/genre/animation';
  if (/^\/country\/korea$/i.test(cleanPath)) cleanPath = '/country/south-korea';
  if (/^\/terpopuler$/i.test(cleanPath)) cleanPath = '/populer';
  if (/^\/rating-tertinggi$/i.test(cleanPath)) cleanPath = '/rating';

  const isSeriesRoute = /^\/(nontondrama|series)/i.test(cleanPath);
  const origin = isSeriesRoute ? seriesOrigin : movieOrigin;
  const effectivePath = isSeriesRoute ? '/latest' : cleanPath;
  const pagedPath = page > 1 ? `${effectivePath.replace(/\/+$/, '')}/page/${page}` : effectivePath;
  const targetUrl = `${origin}${pagedPath}`;

  const res = await fetchSmart(targetUrl, { referer: `${origin}/`, timeoutMs: 12000 });
  const html = await res.text();
  if (isBlockedOr404(res, html)) {
    throw new Error(`Catalog HTTP ${res.status} (${res.url || targetUrl})`);
  }

  const defaultGenre = isSeriesRoute
    ? 'Series'
    : cleanPath.replace(/^\/+|\/+$/g, '').split('/').pop() || 'Film';
  const items = extractArticles(html, res.url || targetUrl, defaultGenre);
  const pagBlock = html.match(/<ul\b[^>]*class=["'][^"']*pagination[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] || '';
  const hasNextPage =
    /rel=["']next["']/i.test(html) ||
    new RegExp(`>(?:\\s*(?:Next|»|${page + 1})\\s*)<`, 'i').test(pagBlock);

  const payload = { path: cleanPath, page, hasNextPage, items };
  setCache(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}

async function handleSearch(query, page = 1) {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(
      `${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/search?q=${encodeURIComponent(query)}&page=${page}`,
      { signal: AbortSignal.timeout(12000) }
    );
    if (r.ok) return r.json();
  }

  const cacheKey = `search:${query.toLowerCase()}:${page}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const { movieOrigin, seriesOrigin } = await resolveOrigins();
  const meta = await getSearchMeta(movieOrigin);

  const apiUrl = `${meta.searchApiUrl.replace(/\/+$/, '')}/search.php?s=${encodeURIComponent(query)}&page=${page}`;
  const results = [];
  let totalPages = 1;

  try {
    const res = await fetchSmart(apiUrl, { referer: `${movieOrigin}/`, mode: 'cors', timeoutMs: 9000 });
    if (res.ok) {
      const json = await res.json();
      totalPages = Number(json.totalPages || json.total_pages || 1) || 1;
      for (const row of json.data || []) {
        if (!row.slug || !row.title) continue;
        const isSeries = row.type === 'series' || Boolean(row.episode) || Boolean(row.season);
        const domain = isSeries ? seriesOrigin : movieOrigin;
        const targetUrl = `${domain}/${String(row.slug).replace(/^\/+/, '')}`;
        const poster = row.poster ? resolveAbs(meta.thumbnailBaseUrl, row.poster) : '';
        if (!poster) continue;

        results.push({
          id: hashId(targetUrl),
          title: String(row.title)
            .replace(/\s*-\s*Series$/i, '')
            .replace(/\s*\(\d{4}\)\s*$/, '')
            .trim(),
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
    const [mRes, sRes] = await Promise.all([
      fetchSmart(`${movieOrigin}/search/?s=${encodeURIComponent(query)}`, {
        referer: `${movieOrigin}/`,
        timeoutMs: 8000,
      }).catch(() => null),
      fetchSmart(`${seriesOrigin}/search/?s=${encodeURIComponent(query)}`, {
        referer: `${seriesOrigin}/`,
        timeoutMs: 8000,
      }).catch(() => null),
    ]);
    const seen = new Set();
    for (const [resp, base, g] of [
      [mRes, movieOrigin, 'Film'],
      [sRes, seriesOrigin, 'Series'],
    ]) {
      if (resp && resp.ok) {
        const html = await resp.text();
        if (!isBlockedOr404(resp, html)) {
          for (const item of extractArticles(html, base, g)) {
            if (!seen.has(item.targetUrl)) {
              seen.add(item.targetUrl);
              results.push(item);
            }
          }
        }
      }
    }
  }

  const payload = { query, page, totalPages, hasNextPage: page < totalPages, results };
  setCache(cacheKey, payload, 5 * 60 * 1000);
  return payload;
}

async function handleDetail(targetUrl) {
  if (runtimeConfig.customBridgeUrl) {
    const r = await fetch(
      `${runtimeConfig.customBridgeUrl.replace(/\/+$/, '')}/api/detail?url=${encodeURIComponent(targetUrl)}`,
      { signal: AbortSignal.timeout(15000) }
    );
    if (r.ok) return r.json();
  }

  const cacheKey = `detail:${targetUrl}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const { html, finalUrl } = await fetchFollowingRedirects(targetUrl);

  const ogTitle = getAttr(html.match(/<meta\b[^>]*property=["']og:title["'][^>]*>/i)?.[0] || '', 'content');
  const h1Text = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
  const titleTag = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const title = (h1Text || ogTitle || titleTag || finalUrl).replace(/\s*-\s*Layarkaca21.*$/i, '').trim();

  const ogImg = getAttr(html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0] || '', 'content');
  const fallbackImgTag =
    html.match(/<img\b[^>]*class=["'][^"']*poster[^"']*["'][^>]*>/i)?.[0] ||
    html.match(/<picture\b[\s\S]*?<img\b[^>]*>/i)?.[0] ||
    '';
  const poster = resolveAbs(
    finalUrl,
    ogImg || getAttr(fallbackImgTag, 'data-src') || getAttr(fallbackImgTag, 'src')
  );

  const synMatch = html.match(/<div[^>]*class=["'][^"']*\bsynopsis\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const metaDesc = getAttr(html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)?.[0] || '', 'content');
  const synopsis = (synMatch ? stripTags(synMatch[1]) : '') || metaDesc || '';

  const metaSet = new Set();
  const tagMatches = html.match(/<a\b[^>]*rel=["']tag["'][^>]*>[\s\S]*?<\/a>/gi) || [];
  for (const t of tagMatches) {
    const txt = stripTags(t);
    if (txt && txt.length < 80) metaSet.add(txt);
  }

  const ratingMatch = html.match(/itemprop=["']ratingValue["'][^>]*>([\s\S]*?)<\/span>/i);
  const rating = ratingMatch ? (stripTags(ratingMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '') : '';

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

  let { list: rawServers, iframeSrc } = extractServersAndIframe(html, finalUrl);
  let serverSourceUrl = finalUrl;
  if (!iframeSrc && episodes.length > 0) {
    try {
      const ep1 = await fetchFollowingRedirects(episodes[0].url);
      serverSourceUrl = ep1.finalUrl;
      const epData = extractServersAndIframe(ep1.html, serverSourceUrl);
      rawServers = epData.list;
      iframeSrc = epData.iframeSrc;
    } catch {}
  }

  const checked = await Promise.all(rawServers.map(validateServer));
  const priority = (s) =>
    s.mode === 'hls' || /p2p/i.test(s.label) ? 0 : /hydrax|abyss/i.test(s.label + s.resolvedUrl) ? 1 : 2;
  const validServers = checked.filter((s) => s.valid).sort((a, b) => priority(a) - priority(b));
  const related = extractArticles(html, finalUrl, 'Terkait')
    .filter((i) => i.targetUrl !== finalUrl)
    .slice(0, 14);

  const payload = {
    url: targetUrl,
    finalUrl: serverSourceUrl,
    title,
    poster,
    rating,
    synopsis,
    meta: Array.from(metaSet).slice(0, 14),
    iframeSrc: validServers[0]?.resolvedUrl || iframeSrc,
    servers: validServers,
    episodes: episodes.slice(0, 150),
    related,
  };
  setCache(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}

async function probeMirrors() {
  const urls = [
    ...(runtimeConfig.customMovieOrigin ? [runtimeConfig.customMovieOrigin] : []),
    ...DEFAULT_CONFIG.movieMirrors,
    ...DEFAULT_CONFIG.seriesMirrors,
  ];
  const unique = Array.from(new Set(urls));
  const checks = await Promise.all(
    unique.map(async (url) => {
      const started = Date.now();
      try {
        const res = await fetchSmart(url, { timeoutMs: 6000, attempts: 1 });
        const html = await res.text();
        const blocked = isBlockedOr404(res, html);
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
  const upstream = await fetchSmart(targetUrl, { referer, timeoutMs: 20000, attempts: 1 });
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
  res.writeHead(upstream.status, {
    'Content-Type': outCt,
    'Access-Control-Allow-Origin': '*',
  });
  res.end(buf);
}

async function proxyEmbed(embedUrl, res) {
  const unwrapped = await unwrapVideonode(embedUrl);
  const parsed = new URL(unwrapped);
  const upstream = await fetchSmart(unwrapped, {
    referer: `${cachedOrigins.movieOrigin || 'https://tv13.lk21official.cc'}/`,
    timeoutMs: 12000,
    attempts: 1,
  });
  let html = await upstream.text();
  const baseDir = unwrapped.endsWith('/')
    ? unwrapped
    : `${parsed.origin}${parsed.pathname.replace(/[^/]*$/, '')}`;
  html = html
    .replace(/<a\b[^>]*id=["']uyeouyeo["'][^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?(?:yellowishgather|popads|popcash|exoclick)[\s\S]*?<\/script>/gi, '')
    .replace(/<head\b[^>]*>/i, (m) => `${m}<base href="${baseDir}">`);

  res.writeHead(upstream.status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(html);
}

function startLocalBridgeServer() {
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

      try {
        if (url.pathname === '/api/health') {
          return sendJson({ ok: true, engine: 'cinefilm-desktop-bridge', origins: cachedOrigins });
        }
        if (url.pathname === '/api/config' && req.method === 'POST') {
          let body = '';
          for await (const chunk of req) body += chunk;
          const parsed = JSON.parse(body || '{}');
          setRuntimeConfig(parsed);
          return sendJson({ ok: true, config: runtimeConfig });
        }
        if (url.pathname === '/api/mirrors') {
          return sendJson(await probeMirrors());
        }
        if (url.pathname === '/api/home') {
          return sendJson(await handleHome());
        }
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
        if (url.pathname === '/api/embed') {
          const targetUrl = (url.searchParams.get('url') || '').trim();
          if (!targetUrl) return sendJson({ error: 'Missing url' }, 400);
          await proxyEmbed(targetUrl, res);
          return;
        }
        if (url.pathname === '/api/image') {
          const imgUrl = (url.searchParams.get('url') || '').trim();
          if (!imgUrl) return sendJson({ error: 'Missing url' }, 400);
          const upstream = await fetchSmart(imgUrl, {
            referer: `${cachedOrigins.movieOrigin || 'https://tv13.lk21official.cc'}/`,
            timeoutMs: 10000,
            attempts: 1,
          });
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

module.exports = {
  startLocalBridgeServer,
  setRuntimeConfig,
};
