import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type {
  AppSettings,
  CatalogPayload,
  HomePayload,
  MirrorStatus,
  MovieDetail,
  SearchPayload,
  ServerOption,
} from '../types/cinema';
import {
  detectHtmlRedirect,
  extractArticles,
  extractEpisodesFromHtml,
  extractServersAndIframe,
  getAttr,
  hashId,
  isBlockedHtml,
  parseHomeHtml,
  resolveAbs,
  stripTags,
} from './lk21Parser';
import {
  fetchGlobalCatalog,
  fetchGlobalDetail,
  fetchGlobalHome,
  searchGlobal,
} from './globalCatalog';

const DEFAULT_MOVIE_MIRRORS = [
  'https://lk21.de',
  'https://tv13.lk21official.cc',
  'https://tv12.lk21official.cc',
  'https://tv.lk21official.dev',
];

const DEFAULT_SERIES_MIRRORS = [
  'https://dramamu.lk21.de',
  'https://tv1.nontondrama.vip',
  'https://tv.nontondrama.vip',
];

const DEFAULT_SEARCH_API = 'https://gudangvape.com';
const DEFAULT_THUMB_BASE = 'https://poster.assetsy.de/wp-content/uploads/';
const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

let cachedElectronBridge = '';
let nativeMovieProbe = { origin: '', ok: false, checkedAt: 0, html: '' };
let nativeSeriesProbe = { origin: '', ok: false, checkedAt: 0 };
let activeSettings: Partial<AppSettings> = { sourceMode: 'auto' };

const cacheMap = new Map<string, { data: unknown; expiresAt: number }>();

function getCached<T>(key: string): T | null {
  const hit = cacheMap.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cacheMap.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached(key: string, data: unknown, ttlMs: number) {
  cacheMap.set(key, { data, expiresAt: Date.now() + ttlMs });
}

export function clearApiCache() {
  cacheMap.clear();
  nativeMovieProbe = { origin: '', ok: false, checkedAt: 0, html: '' };
  nativeSeriesProbe = { origin: '', ok: false, checkedAt: 0 };
}

export async function getElectronBridgeUrl(): Promise<string> {
  if (cachedElectronBridge) return cachedElectronBridge;
  const queryBridge = new URLSearchParams(window.location.search).get('bridge');
  if (queryBridge) {
    cachedElectronBridge = queryBridge.replace(/\/+$/, '');
    return cachedElectronBridge;
  }
  if (window.cinefilmDesktop?.getBridgeUrl) {
    const u = await window.cinefilmDesktop.getBridgeUrl();
    if (u) {
      cachedElectronBridge = u.replace(/\/+$/, '');
      return cachedElectronBridge;
    }
  }
  return '';
}

export async function syncEngineSettings(settings: Partial<AppSettings>) {
  activeSettings = { ...activeSettings, ...settings };
  clearApiCache();
  const bridge = await getElectronBridgeUrl();
  if (bridge) {
    try {
      await fetch(`${bridge}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceMode: settings.sourceMode || 'auto',
          customMovieOrigin: settings.customMovieMirror?.trim() || '',
          customSeriesOrigin: settings.customSeriesMirror?.trim() || '',
          customBridgeUrl: settings.customBridgeUrl?.trim() || '',
        }),
      });
    } catch {}
  }
}

export function getProxiedImageUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (
    cachedElectronBridge &&
    /^https?:\/\//i.test(rawUrl) &&
    !/images\.metahub\.space/i.test(rawUrl)
  ) {
    return `${cachedElectronBridge}/api/image?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

export function getStreamUrlForPlayer(server: ServerOption): { mode: 'hls' | 'iframe' | 'external'; url: string } {
  if (server.mode === 'hls' && server.streamUrl) {
    if (cachedElectronBridge) {
      return {
        mode: 'hls',
        url: `${cachedElectronBridge}/api/stream?url=${encodeURIComponent(server.streamUrl)}&ref=${encodeURIComponent(
          server.referer || 'https://playcdn.de/'
        )}`,
      };
    }
    return { mode: 'hls', url: server.streamUrl };
  }
  if (server.mode === 'external') {
    return { mode: 'external', url: server.resolvedUrl || server.url };
  }
  if (cachedElectronBridge && server.mode === 'embed') {
    return {
      mode: 'iframe',
      url: `${cachedElectronBridge}/api/embed?url=${encodeURIComponent(server.resolvedUrl || server.url)}`,
    };
  }
  return { mode: 'iframe', url: server.resolvedUrl || server.url };
}

async function nativeRequest(
  url: string,
  opts: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {}
): Promise<{ status: number; url: string; text: string }> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    ...(opts.headers || {}),
  };

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method: opts.method || 'GET',
      headers,
      data: opts.body,
      connectTimeout: opts.timeoutMs || 10000,
      readTimeout: opts.timeoutMs || 10000,
      responseType: 'text',
    });
    const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    return { status: res.status, url: res.url || url, text };
  }

  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers,
    body: opts.body,
    redirect: 'follow',
    signal: AbortSignal.timeout(opts.timeoutMs || 10000),
  });
  return { status: res.status, url: res.url || url, text: await res.text() };
}

async function fetchJsonNative(url: string): Promise<unknown> {
  const r = await nativeRequest(url, {
    headers: { Accept: 'application/json' },
    timeoutMs: 10000,
  });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(r.text);
}

async function raceNativeMirror(candidates: string[]): Promise<{ origin: string; html: string } | null> {
  const attempts = candidates.map(async (c) => {
    const origin = new URL(c).origin;
    const r = await nativeRequest(origin, { timeoutMs: 3800 });
    if (isBlockedHtml(r.status, r.url, r.text)) throw new Error(`Blocked ${r.status}`);
    return { origin: new URL(r.url || origin).origin, html: r.text };
  });
  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
}

async function resolveNativeMovieOrigin() {
  if (nativeMovieProbe.checkedAt && Date.now() - nativeMovieProbe.checkedAt < 5 * 60 * 1000) {
    return nativeMovieProbe;
  }
  const candidates = [
    ...(activeSettings.customMovieMirror?.trim() ? [activeSettings.customMovieMirror.trim()] : []),
    ...DEFAULT_MOVIE_MIRRORS,
  ];
  const hit = await raceNativeMirror(candidates);
  nativeMovieProbe = {
    origin: hit ? hit.origin : '',
    ok: Boolean(hit),
    checkedAt: Date.now(),
    html: hit ? hit.html : '',
  };
  return nativeMovieProbe;
}

async function resolveNativeSeriesOrigin() {
  if (nativeSeriesProbe.checkedAt && Date.now() - nativeSeriesProbe.checkedAt < 5 * 60 * 1000) {
    return nativeSeriesProbe;
  }
  const candidates = [
    ...(activeSettings.customSeriesMirror?.trim() ? [activeSettings.customSeriesMirror.trim()] : []),
    ...DEFAULT_SERIES_MIRRORS,
  ];
  const hit = await raceNativeMirror(candidates);
  nativeSeriesProbe = {
    origin: hit ? hit.origin : '',
    ok: Boolean(hit),
    checkedAt: Date.now(),
  };
  return nativeSeriesProbe;
}

async function unwrapVideonodeNative(embedUrl: string): Promise<string> {
  try {
    const parsed = new URL(embedUrl);
    if (!parsed.hostname.includes('videonode')) return embedUrl;
    const parts = parsed.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p.startsWith('iframe'));
    if (idx === -1 || parts.length < idx + 3) return embedUrl;
    const res = await nativeRequest(`${parsed.origin}/api.php`, {
      method: 'POST',
      headers: {
        Referer: embedUrl,
        Origin: parsed.origin,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json,text/plain,*/*',
      },
      body: `host=${encodeURIComponent(parts[idx + 1])}&id=${encodeURIComponent(parts[idx + 2])}`,
      timeoutMs: 5500,
    });
    if (res.status >= 200 && res.status < 300) {
      const json = JSON.parse(res.text);
      return json.embedUrl || embedUrl;
    }
  } catch {}
  return embedUrl;
}

async function validateServerNative(srv: { label: string; url: string }): Promise<ServerOption> {
  try {
    const unwrappedUrl = await unwrapVideonodeNative(srv.url);
    const parsed = new URL(unwrappedUrl);
    const host = parsed.hostname.toLowerCase();

    if (host.includes('playcdn')) {
      const slug = parsed.pathname.split('/').filter(Boolean).pop() || '';
      if (slug) {
        const vr = await nativeRequest(`${parsed.origin}/verify/${encodeURIComponent(slug)}`, {
          headers: { Referer: unwrappedUrl, Accept: 'application/json' },
          timeoutMs: 5000,
        });
        if (vr.status >= 200 && vr.status < 300) {
          const vj = JSON.parse(vr.text);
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
    return {
      ...srv,
      resolvedUrl: srv.url,
      mode: 'direct-iframe',
      valid: true,
    };
  }
}

async function fetchBridgeOrRemote<T>(endpoint: string): Promise<T | null> {
  const custom = activeSettings.customBridgeUrl?.trim().replace(/\/+$/, '');
  if (custom) {
    const res = await nativeRequest(`${custom}${endpoint}`, {
      headers: { Accept: 'application/json' },
      timeoutMs: 18000,
    });
    if (res.status >= 200 && res.status < 300) {
      return JSON.parse(res.text) as T;
    }
    throw new Error(`Custom bridge HTTP ${res.status}`);
  }

  const electronBridge = await getElectronBridgeUrl();
  if (electronBridge) {
    const res = await fetch(`${electronBridge}${endpoint}`, {
      signal: AbortSignal.timeout(25000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `Bridge HTTP ${res.status}`);
    return data as T;
  }
  return null;
}

export async function fetchHome(): Promise<HomePayload> {
  const mode = activeSettings.sourceMode || 'auto';
  const cacheKey = `home:${mode}`;
  const cached = getCached<HomePayload>(cacheKey);
  if (cached) return cached;

  const viaBridge = await fetchBridgeOrRemote<HomePayload>('/api/home');
  if (viaBridge) {
    setCached(cacheKey, viaBridge, 8 * 60 * 1000);
    return viaBridge;
  }

  if (mode === 'global') {
    const payload = await fetchGlobalHome(fetchJsonNative);
    setCached(cacheKey, payload, 8 * 60 * 1000);
    return payload;
  }

  const probe = await resolveNativeMovieOrigin();
  if (!probe.ok) {
    if (mode === 'auto') {
      const payload = await fetchGlobalHome(fetchJsonNative);
      setCached(cacheKey, payload, 8 * 60 * 1000);
      return payload;
    }
    throw new Error('LK21.de tidak merespons di jaringan saat ini.');
  }

  const payload = parseHomeHtml(probe.html, probe.origin);
  if (payload.categories.length === 0 && mode === 'auto') {
    const fallback = await fetchGlobalHome(fetchJsonNative);
    setCached(cacheKey, fallback, 8 * 60 * 1000);
    return fallback;
  }
  setCached(cacheKey, payload, 8 * 60 * 1000);
  return payload;
}

export async function fetchCatalog(path: string, page = 1): Promise<CatalogPayload> {
  const mode = activeSettings.sourceMode || 'auto';
  const cacheKey = `catalog:${mode}:${path}:${page}`;
  const cached = getCached<CatalogPayload>(cacheKey);
  if (cached) return cached;

  const viaBridge = await fetchBridgeOrRemote<CatalogPayload>(
    `/api/catalog?path=${encodeURIComponent(path)}&page=${page}`
  );
  if (viaBridge) {
    setCached(cacheKey, viaBridge, 8 * 60 * 1000);
    return viaBridge;
  }

  if (mode === 'global') {
    const payload = await fetchGlobalCatalog(path, page, fetchJsonNative);
    setCached(cacheKey, payload, 8 * 60 * 1000);
    return payload;
  }

  let cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (/^\/(?:genre\/)?anime$/i.test(cleanPath)) cleanPath = '/genre/animation';
  if (/^\/country\/korea$/i.test(cleanPath)) cleanPath = '/country/south-korea';

  const isSeriesRoute = /^\/(nontondrama|series)/i.test(cleanPath);
  const probe = isSeriesRoute ? await resolveNativeSeriesOrigin() : await resolveNativeMovieOrigin();
  if (!probe.ok) {
    if (mode === 'auto') {
      const payload = await fetchGlobalCatalog(path, page, fetchJsonNative);
      setCached(cacheKey, payload, 8 * 60 * 1000);
      return payload;
    }
    throw new Error('Katalog LK21 tidak tersedia di jaringan ini.');
  }

  const origin = probe.origin;
  const effectivePath = isSeriesRoute ? '/latest' : cleanPath;
  const pagedPath = page > 1 ? `${effectivePath.replace(/\/+$/, '')}/page/${page}` : effectivePath;
  const targetUrl = `${origin}${pagedPath}`;

  try {
    const res = await nativeRequest(targetUrl, {
      headers: { Referer: `${origin}/` },
      timeoutMs: 10000,
    });
    if (isBlockedHtml(res.status, res.url, res.text)) throw new Error(`HTTP ${res.status}`);

    const defaultGenre = isSeriesRoute
      ? 'Series'
      : cleanPath.replace(/^\/+|\/+$/g, '').split('/').pop() || 'Film';
    const items = extractArticles(res.text, res.url || targetUrl, defaultGenre);
    const pagBlock = res.text.match(/<ul\b[^>]*class=["'][^"']*pagination[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] || '';
    const hasNextPage =
      /rel=["']next["']/i.test(res.text) ||
      new RegExp(`>(?:\\s*(?:Next|»|${page + 1})\\s*)<`, 'i').test(pagBlock);

    const payload: CatalogPayload = { path: cleanPath, page, hasNextPage, items };
    setCached(cacheKey, payload, 8 * 60 * 1000);
    return payload;
  } catch (err) {
    if (mode === 'auto') {
      const payload = await fetchGlobalCatalog(path, page, fetchJsonNative);
      setCached(cacheKey, payload, 8 * 60 * 1000);
      return payload;
    }
    throw err;
  }
}

export async function searchMovies(query: string, page = 1): Promise<SearchPayload> {
  const q = query.trim();
  if (!q) return { query: '', page: 1, totalPages: 1, hasNextPage: false, results: [] };

  const mode = activeSettings.sourceMode || 'auto';
  const cacheKey = `search:${mode}:${q.toLowerCase()}:${page}`;
  const cached = getCached<SearchPayload>(cacheKey);
  if (cached) return cached;

  const viaBridge = await fetchBridgeOrRemote<SearchPayload>(
    `/api/search?q=${encodeURIComponent(q)}&page=${page}`
  );
  if (viaBridge) {
    setCached(cacheKey, viaBridge, 5 * 60 * 1000);
    return viaBridge;
  }

  if (mode === 'global') {
    const payload = await searchGlobal(q, fetchJsonNative);
    setCached(cacheKey, payload, 5 * 60 * 1000);
    return payload;
  }

  const movieProbe = await resolveNativeMovieOrigin();
  if (!movieProbe.ok) {
    if (mode === 'auto') {
      const payload = await searchGlobal(q, fetchJsonNative);
      setCached(cacheKey, payload, 5 * 60 * 1000);
      return payload;
    }
    throw new Error('Pencarian LK21 tidak tersedia di jaringan ini.');
  }

  const seriesProbe = await resolveNativeSeriesOrigin();
  const movieOrigin = movieProbe.origin;
  const seriesOrigin = seriesProbe.origin || 'https://tv1.nontondrama.vip';
  let searchApiUrl = DEFAULT_SEARCH_API;
  let thumbBase = DEFAULT_THUMB_BASE;

  try {
    const sPage = await nativeRequest(`${movieOrigin}/search`, { timeoutMs: 5000 });
    const bodyTag = sPage.text.match(/<body\b[^>]*>/i)?.[0] || '';
    searchApiUrl = getAttr(bodyTag, 'data-search_url') || searchApiUrl;
    thumbBase = getAttr(bodyTag, 'data-thumbnail_url') || thumbBase;
  } catch {}

  const results: SearchPayload['results'] = [];
  let totalPages = 1;

  try {
    const apiUrl = `${searchApiUrl.replace(/\/+$/, '')}/search.php?s=${encodeURIComponent(q)}&page=${page}`;
    const res = await nativeRequest(apiUrl, {
      headers: { Referer: `${movieOrigin}/`, Origin: movieOrigin, Accept: 'application/json' },
      timeoutMs: 7000,
    });
    if (res.status >= 200 && res.status < 300) {
      const json = JSON.parse(res.text);
      totalPages = Number(json.totalPages || json.total_pages || 1) || 1;
      for (const row of json.data || []) {
        if (!row.slug || !row.title) continue;
        const isSeries = row.type === 'series' || Boolean(row.episode) || Boolean(row.season);
        const domain = isSeries ? seriesOrigin : movieOrigin;
        const targetUrl = `${domain}/${String(row.slug).replace(/^\/+/, '')}`;
        const poster = row.poster ? resolveAbs(thumbBase, row.poster) : '';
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
    const fallbackRes = await nativeRequest(`${movieOrigin}/search/?s=${encodeURIComponent(q)}`, {
      headers: { Referer: `${movieOrigin}/` },
      timeoutMs: 7000,
    }).catch(() => null);
    if (fallbackRes && !isBlockedHtml(fallbackRes.status, fallbackRes.url, fallbackRes.text)) {
      results.push(...extractArticles(fallbackRes.text, movieOrigin, 'Film'));
    }
  }

  if (results.length === 0 && mode === 'auto') {
    const payload = await searchGlobal(q, fetchJsonNative);
    setCached(cacheKey, payload, 5 * 60 * 1000);
    return payload;
  }

  const payload: SearchPayload = {
    query: q,
    page,
    totalPages,
    hasNextPage: page < totalPages,
    results,
  };
  setCached(cacheKey, payload, 5 * 60 * 1000);
  return payload;
}

export async function fetchMovieDetail(targetUrl: string): Promise<MovieDetail> {
  const cacheKey = `detail:${targetUrl}`;
  const cached = getCached<MovieDetail>(cacheKey);
  if (cached) return cached;

  const viaBridge = await fetchBridgeOrRemote<MovieDetail>(`/api/detail?url=${encodeURIComponent(targetUrl)}`);
  if (viaBridge) {
    setCached(cacheKey, viaBridge, 8 * 60 * 1000);
    return viaBridge;
  }

  if (targetUrl.startsWith('cinefilm://global/')) {
    const payload = await fetchGlobalDetail(targetUrl, fetchJsonNative);
    setCached(cacheKey, payload, 8 * 60 * 1000);
    return payload;
  }

  let currentUrl = targetUrl;
  let html = '';
  let finalUrl = targetUrl;
  const visited = new Set<string>();

  for (let hop = 0; hop < 4; hop++) {
    if (visited.has(currentUrl)) break;
    visited.add(currentUrl);
    const res = await nativeRequest(currentUrl, {
      headers: { Referer: `${new URL(currentUrl).origin}/` },
      timeoutMs: 11000,
    });
    if (isBlockedHtml(res.status, res.url, res.text)) {
      throw new Error(`Detail tidak dapat dimuat (${res.status})`);
    }
    html = res.text;
    finalUrl = res.url || currentUrl;
    const next = detectHtmlRedirect(html, finalUrl);
    if (next && !visited.has(next)) {
      currentUrl = next;
      continue;
    }
    break;
  }

  const ogTitle = getAttr(html.match(/<meta\b[^>]*property=["']og:title["'][^>]*>/i)?.[0] || '', 'content');
  const h1Text = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
  const title = (h1Text || ogTitle || finalUrl).replace(/\s*-\s*Layarkaca21.*$/i, '').trim();

  const ogImg = getAttr(html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0] || '', 'content');
  const poster = resolveAbs(finalUrl, ogImg);

  const synMatch = html.match(/<div[^>]*class=["'][^"']*\bsynopsis\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const metaDesc = getAttr(html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)?.[0] || '', 'content');
  const synopsis = (synMatch ? stripTags(synMatch[1]) : '') || metaDesc || '';

  const metaSet = new Set<string>();
  for (const t of html.match(/<a\b[^>]*rel=["']tag["'][^>]*>[\s\S]*?<\/a>/gi) || []) {
    const txt = stripTags(t);
    if (txt && txt.length < 80) metaSet.add(txt);
  }

  const ratingMatch = html.match(/itemprop=["']ratingValue["'][^>]*>([\s\S]*?)<\/span>/i);
  const rating = ratingMatch ? stripTags(ratingMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '' : '';

  const episodes = extractEpisodesFromHtml(html, finalUrl);
  let { list: rawServers, iframeSrc } = extractServersAndIframe(html, finalUrl);
  let serverSourceUrl = finalUrl;

  if (!iframeSrc && episodes.length > 0) {
    try {
      const epRes = await nativeRequest(episodes[0].url, {
        headers: { Referer: `${new URL(finalUrl).origin}/` },
        timeoutMs: 10000,
      });
      serverSourceUrl = epRes.url || episodes[0].url;
      const epData = extractServersAndIframe(epRes.text, serverSourceUrl);
      rawServers = epData.list;
      iframeSrc = epData.iframeSrc;
    } catch {}
  }

  const servers = await Promise.all(rawServers.map(validateServerNative));
  const related = extractArticles(html, finalUrl, 'Terkait')
    .filter((i) => i.targetUrl !== finalUrl)
    .slice(0, 14);

  const payload: MovieDetail = {
    url: targetUrl,
    finalUrl: serverSourceUrl,
    title,
    poster,
    rating,
    synopsis,
    meta: Array.from(metaSet).slice(0, 14),
    iframeSrc: servers[0]?.resolvedUrl || iframeSrc,
    servers,
    episodes,
    related,
  };
  setCached(cacheKey, payload, 8 * 60 * 1000);
  return payload;
}

export async function probeAllMirrors(): Promise<MirrorStatus[]> {
  const electronBridge = await getElectronBridgeUrl();
  if (electronBridge) {
    const res = await fetch(`${electronBridge}/api/mirrors`, { signal: AbortSignal.timeout(15000) });
    if (res.ok) {
      const data = await res.json();
      return data.mirrors || [];
    }
  }

  const candidates = Array.from(
    new Set([
      ...(activeSettings.customMovieMirror?.trim() ? [activeSettings.customMovieMirror.trim()] : []),
      ...DEFAULT_MOVIE_MIRRORS,
      ...DEFAULT_SERIES_MIRRORS,
      'https://cinemeta-catalogs.strem.io/top/catalog/movie/top.json',
    ])
  );

  return Promise.all(
    candidates.map(async (url) => {
      const start = Date.now();
      try {
        const res = await nativeRequest(url, { timeoutMs: 4500 });
        const blocked = isBlockedHtml(res.status, res.url, res.text);
        return {
          url,
          finalUrl: res.url || url,
          status: res.status,
          ok: !blocked,
          latencyMs: Date.now() - start,
          note: blocked ? 'Geo-blocked / Cloudflare / 404' : 'Aktif',
        };
      } catch (err) {
        return {
          url,
          finalUrl: url,
          status: 0,
          ok: false,
          latencyMs: Date.now() - start,
          note: err instanceof Error ? err.message : 'Timeout',
        };
      }
    })
  );
}
