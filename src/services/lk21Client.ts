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
  extractIframeFromAjaxHtml,
  extractKlik21DetailMeta,
  isKlik21Url,
  parseKlik21Articles,
} from './klik21Parser';
import {
  fetchGlobalCatalog,
  fetchGlobalDetail,
  fetchGlobalHome,
  searchGlobal,
} from './globalCatalog';

const WEBSITE_JSON_URL = 'https://raw.githubusercontent.com/Asm0d3usX/CloudX/builds/Website.json';

const DEFAULT_KLIK21_MIRRORS = [
  'https://klikxxi.app',
  'https://klikxxi.shop',
  'https://new13.savefilm21info.com',
  'https://new39.ngefilm.site',
];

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
let nativeKlik21Probe = { origin: '', ok: false, checkedAt: 0 };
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
  nativeKlik21Probe = { origin: '', ok: false, checkedAt: 0 };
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
  if (window.location.hostname === '127.0.0.1' && window.location.port) {
    cachedElectronBridge = window.location.origin;
    return cachedElectronBridge;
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
          customKlik21Origin: settings.customKlik21Mirror?.trim() || '',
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

async function fetchJsonNative(url: string, timeoutMs = 8000): Promise<unknown> {
  const r = await nativeRequest(url, { headers: { Accept: 'application/json' }, timeoutMs });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(r.text);
}

async function raceNativeMirror(candidates: string[], timeoutMs = 4500): Promise<{ origin: string; html: string } | null> {
  const attempts = candidates.map(async (c) => {
    const origin = new URL(c).origin;
    const r = await nativeRequest(origin, { timeoutMs });
    if (isBlockedHtml(r.status, r.url, r.text)) throw new Error(`Blocked ${r.status}`);
    return { origin: new URL(r.url || origin).origin, html: r.text };
  });
  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
}

async function discoverKlik21Native(): Promise<string[]> {
  const list = [
    ...(activeSettings.customKlik21Mirror?.trim() ? [activeSettings.customKlik21Mirror.trim()] : []),
    ...DEFAULT_KLIK21_MIRRORS,
  ];
  try {
    const j = (await fetchJsonNative(WEBSITE_JSON_URL, 2500)) as Record<string, string[]>;
    const dyn = [...(j.klikxxi || []), ...(j.savefilm || []), ...(j.ngefilm || [])];
    for (const d of dyn) {
      if (typeof d === 'string' && /^https?:\/\//i.test(d) && !list.includes(d)) list.push(d);
    }
  } catch {}
  return Array.from(new Set(list));
}

async function resolveNativeKlik21Origin() {
  if (nativeKlik21Probe.checkedAt && Date.now() - nativeKlik21Probe.checkedAt < 5 * 60 * 1000) {
    return nativeKlik21Probe;
  }
  const all = await discoverKlik21Native();
  const primary = all.filter((u) => /klik/i.test(u));
  const secondary = all.filter((u) => !/klik/i.test(u));
  let hit = primary.length ? await raceNativeMirror(primary, 5500) : null;
  if (!hit && secondary.length) hit = await raceNativeMirror(secondary, 4500);
  nativeKlik21Probe = { origin: hit ? hit.origin : '', ok: Boolean(hit), checkedAt: Date.now() };
  return nativeKlik21Probe;
}

async function resolveNativeMovieOrigin() {
  if (nativeMovieProbe.checkedAt && Date.now() - nativeMovieProbe.checkedAt < 5 * 60 * 1000) {
    return nativeMovieProbe;
  }
  const candidates = [
    ...(activeSettings.customMovieMirror?.trim() ? [activeSettings.customMovieMirror.trim()] : []),
    ...DEFAULT_MOVIE_MIRRORS,
  ];
  const hit = await raceNativeMirror(candidates, 3500);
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
  const hit = await raceNativeMirror(candidates, 3500);
  nativeSeriesProbe = { origin: hit ? hit.origin : '', ok: Boolean(hit), checkedAt: Date.now() };
  return nativeSeriesProbe;
}

// ===================== NATIVE KLIK21 HANDLERS (ANDROID / WEB) =====================
async function fetchKlik21HomeNative(): Promise<HomePayload> {
  const probe = await resolveNativeKlik21Origin();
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
      const r = await nativeRequest(`${origin}${s.path}`, { headers: { Referer: `${origin}/` }, timeoutMs: 8500 });
      if (isBlockedHtml(r.status, r.url, r.text)) throw new Error(`HTTP ${r.status}`);
      return { title: s.title, items: parseKlik21Articles(r.text, r.url || `${origin}${s.path}`, s.title) };
    })
  );

  const categories = settled
    .filter((r): r is PromiseFulfilledResult<{ title: string; items: HomePayload['heroPool'] }> =>
      r.status === 'fulfilled' && r.value.items.length > 0
    )
    .map((r) => r.value);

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

const KLIK21_GENRE_MAP: Record<string, string> = {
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

async function fetchKlik21CatalogNative(rawPath: string, page: number): Promise<CatalogPayload> {
  const probe = await resolveNativeKlik21Origin();
  if (!probe.ok) throw new Error('Klik21 tidak merespons.');
  const origin = probe.origin;
  const clean = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

  let route = `/year/2026/page/${page}/`;
  let label = 'Terbaru';
  if (/^\/(series|nontondrama|tv)/i.test(clean)) {
    route = `/tv/page/${page}/`;
    label = 'TV Series';
  } else if (/^\/populer|^\/rating/i.test(clean)) {
    route = `/best-rating/page/${page}/`;
    label = 'Rating Tertinggi';
  } else if (/^\/year\/(\d{4})/i.test(clean)) {
    const yr = clean.match(/^\/year\/(\d{4})/i)?.[1] || '2026';
    route = `/year/${yr}/page/${page}/`;
    label = `Tahun ${yr}`;
  } else if (/^\/country\/([^/]+)/i.test(clean)) {
    const c = clean.match(/^\/country\/([^/]+)/i)?.[1] || 'indonesia';
    route = `/country/${c}/page/${page}/`;
    label = c;
  } else if (/^\/genre\/([^/]+)/i.test(clean)) {
    const g = (clean.match(/^\/genre\/([^/]+)/i)?.[1] || 'action').toLowerCase();
    route = `/category/${KLIK21_GENRE_MAP[g] || g}/page/${page}/`;
    label = g;
  }

  let r = await nativeRequest(`${origin}${route}`, { headers: { Referer: `${origin}/` }, timeoutMs: 8500 });
  if (isBlockedHtml(r.status, r.url, r.text) && route.startsWith('/best-rating')) {
    r = await nativeRequest(`${origin}/page/${page}/`, { headers: { Referer: `${origin}/` }, timeoutMs: 8500 });
  }
  if (isBlockedHtml(r.status, r.url, r.text)) throw new Error(`HTTP ${r.status}`);

  const items = parseKlik21Articles(r.text, r.url || `${origin}${route}`, label);
  const hasNextPage = /class=["'][^"']*next\b[^"']*["']/i.test(r.text) || items.length >= 16;
  return { path: clean, page, hasNextPage, items };
}

async function searchKlik21Native(query: string): Promise<SearchPayload> {
  const probe = await resolveNativeKlik21Origin();
  if (!probe.ok) throw new Error('Klik21 tidak merespons.');
  const origin = probe.origin;
  const url = `${origin}/?s=${encodeURIComponent(query)}&post_type[]=post&post_type[]=tv`;
  const r = await nativeRequest(url, { headers: { Referer: `${origin}/` }, timeoutMs: 8500 });
  if (isBlockedHtml(r.status, r.url, r.text)) throw new Error(`HTTP ${r.status}`);
  return {
    query,
    page: 1,
    totalPages: 1,
    hasNextPage: false,
    results: parseKlik21Articles(r.text, r.url || url, 'Klik21'),
  };
}

function labelKlik21Server(url: string, fallback: string): string {
  const u = url.toLowerCase();
  if (u.includes('streamasia')) return 'StreamAsia (Clean HD)';
  if (u.includes('hexload')) return 'Hexload HD';
  if (u.includes('voe.')) return 'Voe HD';
  if (u.includes('luplay')) return 'LuPlay HD';
  if (u.includes('filemoon')) return 'Filemoon';
  return fallback;
}

async function fetchKlik21DetailNative(targetUrl: string): Promise<MovieDetail> {
  const r = await nativeRequest(targetUrl, {
    headers: { Referer: `${new URL(targetUrl).origin}/` },
    timeoutMs: 10000,
  });
  if (isBlockedHtml(r.status, r.url, r.text)) throw new Error(`Klik21 detail HTTP ${r.status}`);
  const finalUrl = r.url || targetUrl;
  const parsed = extractKlik21DetailMeta(r.text, finalUrl);

  const loadServers = async (
    pageUrl: string,
    postId: string,
    tabIds: string[],
    tabLabels: Record<string, string>,
    inlineIframes: string[]
  ): Promise<ServerOption[]> => {
    const origin = new URL(pageUrl).origin;
    const servers: ServerOption[] = [];
    const seen = new Set<string>();

    if (postId && tabIds.length > 0) {
      const settled = await Promise.allSettled(
        tabIds.slice(0, 6).map(async (tab, idx) => {
          const ar = await nativeRequest(`${origin}/wp-admin/admin-ajax.php`, {
            method: 'POST',
            headers: {
              Referer: pageUrl,
              Origin: origin,
              'Content-Type': 'application/x-www-form-urlencoded',
              Accept: 'text/html,*/*',
            },
            body: `action=muvipro_player_content&tab=${encodeURIComponent(tab)}&post_id=${encodeURIComponent(postId)}`,
            timeoutMs: 6000,
          });
          if (ar.status < 200 || ar.status >= 300) return null;
          const u = extractIframeFromAjaxHtml(ar.text, pageUrl);
          if (!u || /youtube\.com|youtu\.be/i.test(u)) return null;
          return {
            label: labelKlik21Server(u, tabLabels[tab] || `Server ${idx + 1}`),
            url: u,
            resolvedUrl: u,
            mode: 'direct-iframe' as const,
            valid: true,
          };
        })
      );
      for (const item of settled) {
        if (item.status === 'fulfilled' && item.value && !seen.has(item.value.url)) {
          seen.add(item.value.url);
          servers.push(item.value);
        }
      }
    }

    if (servers.length === 0) {
      for (const u of inlineIframes) {
        if (!seen.has(u)) {
          seen.add(u);
          servers.push({
            label: labelKlik21Server(u, `Server ${servers.length + 1}`),
            url: u,
            resolvedUrl: u,
            mode: 'direct-iframe',
            valid: true,
          });
        }
      }
    }

    const rank = (s: ServerOption) =>
      /streamasia/i.test(s.url) ? 0 : /hexload/i.test(s.url) ? 1 : /voe\./i.test(s.url) ? 2 : 3;
    return servers.sort((a, b) => rank(a) - rank(b));
  };

  let servers = await loadServers(
    finalUrl,
    parsed.postId,
    parsed.tabIds,
    parsed.tabLabels,
    parsed.inlineIframes
  );
  let serverSourceUrl = finalUrl;

  if (servers.length === 0 && parsed.episodes.length > 0) {
    try {
      const ep1 = await nativeRequest(parsed.episodes[0].url, {
        headers: { Referer: finalUrl },
        timeoutMs: 8500,
      });
      serverSourceUrl = ep1.url || parsed.episodes[0].url;
      const epParsed = extractKlik21DetailMeta(ep1.text, serverSourceUrl);
      servers = await loadServers(
        serverSourceUrl,
        epParsed.postId,
        epParsed.tabIds,
        epParsed.tabLabels,
        epParsed.inlineIframes
      );
    } catch {}
  }

  return {
    url: targetUrl,
    finalUrl: serverSourceUrl,
    title: parsed.title,
    poster: parsed.poster,
    rating: parsed.rating,
    synopsis: parsed.synopsis,
    meta: parsed.tags.slice(0, 12),
    iframeSrc: servers[0]?.resolvedUrl || '',
    servers,
    episodes: parsed.episodes.slice(0, 150),
    related: parsed.related,
  };
}

// ===================== NATIVE LK21 HELPERS =====================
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
      timeoutMs: 5000,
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
          timeoutMs: 4500,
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
    return { ...srv, resolvedUrl: srv.url, mode: 'direct-iframe', valid: true };
  }
}

async function fetchBridgeOrRemote<T>(endpoint: string): Promise<T | null> {
  const custom = activeSettings.customBridgeUrl?.trim().replace(/\/+$/, '');
  if (custom) {
    const res = await nativeRequest(`${custom}${endpoint}`, {
      headers: { Accept: 'application/json' },
      timeoutMs: 18000,
    });
    if (res.status >= 200 && res.status < 300) return JSON.parse(res.text) as T;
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

// ===================== PUBLIC API =====================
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

  let payload: HomePayload;
  if (mode === 'klik21') {
    payload = await fetchKlik21HomeNative();
  } else if (mode === 'global') {
    payload = await fetchGlobalHome(fetchJsonNative);
  } else if (mode === 'lk21') {
    const probe = await resolveNativeMovieOrigin();
    if (!probe.ok) throw new Error('LK21.de tidak merespons di jaringan ini.');
    payload = parseHomeHtml(probe.html, probe.origin);
  } else {
    try {
      payload = await fetchKlik21HomeNative();
    } catch {
      const lkProbe = await resolveNativeMovieOrigin();
      if (lkProbe.ok) {
        const parsed = parseHomeHtml(lkProbe.html, lkProbe.origin);
        payload = parsed.categories.length > 0 ? parsed : await fetchGlobalHome(fetchJsonNative);
      } else {
        payload = await fetchGlobalHome(fetchJsonNative);
      }
    }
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

  const fetchLk21Cat = async (): Promise<CatalogPayload> => {
    let cleanPath = path.startsWith('/') ? path : `/${path}`;
    if (/^\/(?:genre\/)?anime$/i.test(cleanPath)) cleanPath = '/genre/animation';
    if (/^\/country\/korea$/i.test(cleanPath)) cleanPath = '/country/south-korea';
    const isSeriesRoute = /^\/(nontondrama|series)/i.test(cleanPath);
    const probe = isSeriesRoute ? await resolveNativeSeriesOrigin() : await resolveNativeMovieOrigin();
    if (!probe.ok) throw new Error('Katalog LK21 tidak tersedia.');
    const origin = probe.origin;
    const effectivePath = isSeriesRoute ? '/latest' : cleanPath;
    const pagedPath = page > 1 ? `${effectivePath.replace(/\/+$/, '')}/page/${page}` : effectivePath;
    const targetUrl = `${origin}${pagedPath}`;
    const res = await nativeRequest(targetUrl, { headers: { Referer: `${origin}/` }, timeoutMs: 9000 });
    if (isBlockedHtml(res.status, res.url, res.text)) throw new Error(`HTTP ${res.status}`);
    const defaultGenre = isSeriesRoute ? 'Series' : cleanPath.replace(/^\/+|\/+$/g, '').split('/').pop() || 'Film';
    const items = extractArticles(res.text, res.url || targetUrl, defaultGenre);
    const pagBlock = res.text.match(/<ul\b[^>]*class=["'][^"']*pagination[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] || '';
    const hasNextPage =
      /rel=["']next["']/i.test(res.text) ||
      new RegExp(`>(?:\\s*(?:Next|»|${page + 1})\\s*)<`, 'i').test(pagBlock);
    return { path: cleanPath, page, hasNextPage, items };
  };

  let payload: CatalogPayload;
  if (mode === 'klik21') payload = await fetchKlik21CatalogNative(path, page);
  else if (mode === 'lk21') payload = await fetchLk21Cat();
  else if (mode === 'global') payload = await fetchGlobalCatalog(path, page, fetchJsonNative);
  else {
    try {
      payload = await fetchKlik21CatalogNative(path, page);
    } catch {
      try {
        payload = await fetchLk21Cat();
      } catch {
        payload = await fetchGlobalCatalog(path, page, fetchJsonNative);
      }
    }
  }

  setCached(cacheKey, payload, 8 * 60 * 1000);
  return payload;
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

  const searchLk21 = async (): Promise<SearchPayload> => {
    const movieProbe = await resolveNativeMovieOrigin();
    if (!movieProbe.ok) throw new Error('LK21 search tidak tersedia.');
    const seriesProbe = await resolveNativeSeriesOrigin();
    const movieOrigin = movieProbe.origin;
    const seriesOrigin = seriesProbe.origin || 'https://tv1.nontondrama.vip';
    let searchApiUrl = DEFAULT_SEARCH_API;
    let thumbBase = DEFAULT_THUMB_BASE;
    try {
      const sPage = await nativeRequest(`${movieOrigin}/search`, { timeoutMs: 4500 });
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
        timeoutMs: 6500,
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
    return { query: q, page, totalPages, hasNextPage: page < totalPages, results };
  };

  let payload: SearchPayload;
  if (mode === 'klik21') payload = await searchKlik21Native(q);
  else if (mode === 'lk21') payload = await searchLk21();
  else if (mode === 'global') payload = await searchGlobal(q, fetchJsonNative);
  else {
    try {
      payload = await searchKlik21Native(q);
      if (payload.results.length === 0) payload = await searchGlobal(q, fetchJsonNative);
    } catch {
      try {
        payload = await searchLk21();
        if (payload.results.length === 0) payload = await searchGlobal(q, fetchJsonNative);
      } catch {
        payload = await searchGlobal(q, fetchJsonNative);
      }
    }
  }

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

  if (isKlik21Url(targetUrl)) {
    const payload = await fetchKlik21DetailNative(targetUrl);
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
      timeoutMs: 9500,
    });
    if (isBlockedHtml(res.status, res.url, res.text)) throw new Error(`Detail tidak dapat dimuat (${res.status})`);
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
        timeoutMs: 8500,
      });
      serverSourceUrl = epRes.url || episodes[0].url;
      const epData = extractServersAndIframe(epRes.text, serverSourceUrl);
      rawServers = epData.list;
      iframeSrc = epData.iframeSrc;
    } catch {}
  }

  const servers = await Promise.all(rawServers.slice(0, 6).map(validateServerNative));
  const related = extractArticles(html, finalUrl, 'Terkait')
    .filter((i) => i.targetUrl !== finalUrl)
    .slice(0, 12);

  const payload: MovieDetail = {
    url: targetUrl,
    finalUrl: serverSourceUrl,
    title,
    poster,
    rating,
    synopsis,
    meta: Array.from(metaSet).slice(0, 12),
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

  const klikUrls = await discoverKlik21Native();
  const candidates = Array.from(
    new Set([
      ...klikUrls.slice(0, 4),
      ...(activeSettings.customMovieMirror?.trim() ? [activeSettings.customMovieMirror.trim()] : []),
      ...DEFAULT_MOVIE_MIRRORS.slice(0, 3),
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
