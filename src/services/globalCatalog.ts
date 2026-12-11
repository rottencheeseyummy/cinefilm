import type {
  CatalogPayload,
  EpisodeItem,
  HomePayload,
  MovieDetail,
  MovieItem,
  SearchPayload,
  ServerOption,
} from '../types/cinema';

const CATALOG_HOST = 'https://cinemeta-catalogs.strem.io';
const META_HOST = 'https://v3-cinemeta.strem.io';

interface CinemetaItem {
  id?: string;
  imdb_id?: string;
  type?: string;
  name?: string;
  poster?: string;
  background?: string;
  imdbRating?: string;
  releaseInfo?: string;
  released?: string;
  runtime?: string;
  genres?: string[];
  genre?: string[];
  description?: string;
  cast?: string[];
  director?: string[];
  country?: string;
  videos?: Array<{
    id?: string;
    title?: string;
    name?: string;
    season?: number;
    episode?: number;
    number?: number;
  }>;
}

type FetchJsonFn = (url: string, timeoutMs?: number) => Promise<unknown>;

function toMovieItem(m: CinemetaItem, defaultType: 'movie' | 'series'): MovieItem | null {
  const imdbId = m.imdb_id || m.id || '';
  if (!imdbId || !m.name) return null;
  const isSeries = (m.type || defaultType) === 'series';
  const yearRaw = m.releaseInfo || (m.released ? m.released.slice(0, 4) : '');
  const year = String(yearRaw).match(/\d{4}/)?.[0] || '';
  const genres = m.genres || m.genre || [];
  const poster =
    m.poster || `https://images.metahub.space/poster/medium/${encodeURIComponent(imdbId)}/img`;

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

export function buildGlobalServers(
  imdbId: string,
  isSeries: boolean,
  season = 1,
  episode = 1
): ServerOption[] {
  if (isSeries) {
    return [
      {
        label: 'NontonGo (Sub Indo)',
        url: `https://www.NontonGo.win/embed/tv/${imdbId}/${season}/${episode}`,
        resolvedUrl: `https://www.NontonGo.win/embed/tv/${imdbId}/${season}/${episode}`,
        mode: 'direct-iframe',
        valid: true,
      },
      {
        label: 'VidSrc NL',
        url: `https://vidsrc.nl/embed/tv/${imdbId}/${season}/${episode}`,
        resolvedUrl: `https://vidsrc.nl/embed/tv/${imdbId}/${season}/${episode}`,
        mode: 'direct-iframe',
        valid: true,
      },
      {
        label: 'Embed.su',
        url: `https://embed.su/embed/tv/${imdbId}/${season}/${episode}`,
        resolvedUrl: `https://embed.su/embed/tv/${imdbId}/${season}/${episode}`,
        mode: 'direct-iframe',
        valid: true,
      },
      {
        label: 'VidSrc To',
        url: `https://vidsrc.to/embed/tv/${imdbId}/${season}/${episode}`,
        resolvedUrl: `https://vidsrc.to/embed/tv/${imdbId}/${season}/${episode}`,
        mode: 'direct-iframe',
        valid: true,
      },
      {
        label: '2Embed',
        url: `https://www.2embed.cc/embedtv/${imdbId}&s=${season}&e=${episode}`,
        resolvedUrl: `https://www.2embed.cc/embedtv/${imdbId}&s=${season}&e=${episode}`,
        mode: 'direct-iframe',
        valid: true,
      },
      {
        label: 'VidSrc Net',
        url: `https://vidsrc.net/embed/tv/${imdbId}/${season}/${episode}`,
        resolvedUrl: `https://vidsrc.net/embed/tv/${imdbId}/${season}/${episode}`,
        mode: 'direct-iframe',
        valid: true,
      },
    ];
  }

  return [
    {
      label: 'NontonGo (Sub Indo)',
      url: `https://www.NontonGo.win/embed/movie/${imdbId}`,
      resolvedUrl: `https://www.NontonGo.win/embed/movie/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'VidSrc NL',
      url: `https://vidsrc.nl/embed/movie/${imdbId}`,
      resolvedUrl: `https://vidsrc.nl/embed/movie/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'Embed.su',
      url: `https://embed.su/embed/movie/${imdbId}`,
      resolvedUrl: `https://embed.su/embed/movie/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'VidSrc To',
      url: `https://vidsrc.to/embed/movie/${imdbId}`,
      resolvedUrl: `https://vidsrc.to/embed/movie/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: '2Embed',
      url: `https://www.2embed.cc/embed/${imdbId}`,
      resolvedUrl: `https://www.2embed.cc/embed/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
    {
      label: 'VidSrc Net',
      url: `https://vidsrc.net/embed/movie/${imdbId}`,
      resolvedUrl: `https://vidsrc.net/embed/movie/${imdbId}`,
      mode: 'direct-iframe',
      valid: true,
    },
  ];
}

export async function fetchGlobalHome(fetchJson: FetchJsonFn): Promise<HomePayload> {
  const [topMovies, ratedMovies, topSeries, actionMovies, horrorMovies] = await Promise.all([
    fetchJson(`${CATALOG_HOST}/top/catalog/movie/top.json`).catch(() => ({ metas: [] })),
    fetchJson(`${CATALOG_HOST}/imdbRating/catalog/movie/imdbRating.json`).catch(() => ({ metas: [] })),
    fetchJson(`${CATALOG_HOST}/top/catalog/series/top.json`).catch(() => ({ metas: [] })),
    fetchJson(`${CATALOG_HOST}/top/catalog/movie/top/genre=Action.json`).catch(() => ({ metas: [] })),
    fetchJson(`${CATALOG_HOST}/top/catalog/movie/top/genre=Horror.json`).catch(() => ({ metas: [] })),
  ]);

  const mapList = (res: unknown, type: 'movie' | 'series', limit = 20) => {
    const metas = ((res as { metas?: CinemetaItem[] })?.metas || []).slice(0, limit);
    return metas.map((m) => toMovieItem(m, type)).filter((x): x is MovieItem => Boolean(x));
  };

  const trending = mapList(topMovies, 'movie', 24);
  const topRated = mapList(ratedMovies, 'movie', 20);
  const series = mapList(topSeries, 'series', 20);
  const action = mapList(actionMovies, 'movie', 20);
  const horror = mapList(horrorMovies, 'movie', 20);

  const categories = [
    { title: 'Populer Sekarang', items: trending },
    { title: 'Rating Tertinggi', items: topRated },
    { title: 'Series & Drama Populer', items: series },
    { title: 'Aksi Pilihan', items: action },
    { title: 'Horor & Thriller', items: horror },
  ].filter((c) => c.items.length > 0);

  const heroPool = trending.slice(0, 10);

  return {
    targetUrl: 'Global Cinema Failover (LK21 dibatasi di jaringan ini)',
    scrapedAt: new Date().toISOString(),
    heroFeatured: heroPool[0] || null,
    heroPool,
    categories,
  };
}

const GENRE_MAP: Record<string, string> = {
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

export async function fetchGlobalCatalog(
  rawPath: string,
  page: number,
  fetchJson: FetchJsonFn
): Promise<CatalogPayload> {
  const clean = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const isSeries = /^\/(series|nontondrama)/i.test(clean);
  const type: 'movie' | 'series' = isSeries ? 'series' : 'movie';

  let url = `${CATALOG_HOST}/top/catalog/${type}/top.json`;
  if (/^\/rating/i.test(clean)) {
    url = `${CATALOG_HOST}/imdbRating/catalog/movie/imdbRating.json`;
  } else if (/^\/genre\/([^/]+)/i.test(clean)) {
    const slug = clean.match(/^\/genre\/([^/]+)/i)?.[1]?.toLowerCase() || '';
    const gName = GENRE_MAP[slug] || 'Action';
    url = `${CATALOG_HOST}/top/catalog/movie/top/genre=${encodeURIComponent(gName)}.json`;
  }

  const data = (await fetchJson(url)) as { metas?: CinemetaItem[] };
  let all = (data.metas || [])
    .map((m) => toMovieItem(m, type))
    .filter((x): x is MovieItem => Boolean(x));

  if (/^\/year\/(\d{4})/i.test(clean)) {
    const targetYear = clean.match(/^\/year\/(\d{4})/i)?.[1];
    const filtered = all.filter((m) => m.year === targetYear);
    if (filtered.length > 0) all = filtered;
  }

  const pageSize = 24;
  const start = (page - 1) * pageSize;
  const slice = all.slice(start, start + pageSize);

  return {
    path: clean,
    page,
    hasNextPage: start + pageSize < all.length,
    items: slice,
  };
}

export async function searchGlobal(query: string, fetchJson: FetchJsonFn): Promise<SearchPayload> {
  const q = encodeURIComponent(query.trim());
  const [mRes, sRes] = await Promise.all([
    fetchJson(`${META_HOST}/catalog/movie/top/search=${q}.json`).catch(() => ({ metas: [] })),
    fetchJson(`${META_HOST}/catalog/series/top/search=${q}.json`).catch(() => ({ metas: [] })),
  ]);

  const movies = ((mRes as { metas?: CinemetaItem[] })?.metas || [])
    .map((m) => toMovieItem(m, 'movie'))
    .filter((x): x is MovieItem => Boolean(x));
  const series = ((sRes as { metas?: CinemetaItem[] })?.metas || [])
    .map((m) => toMovieItem(m, 'series'))
    .filter((x): x is MovieItem => Boolean(x));

  return {
    query,
    page: 1,
    totalPages: 1,
    hasNextPage: false,
    results: [...movies.slice(0, 18), ...series.slice(0, 12)],
  };
}

export async function fetchGlobalDetail(
  targetUrl: string,
  fetchJson: FetchJsonFn
): Promise<MovieDetail> {
  const m = targetUrl.match(/^cinefilm:\/\/global\/(movie|series)\/([^/]+)(?:\/(\d+)\/(\d+))?/i);
  if (!m) throw new Error('Invalid global media URL');

  const type = m[1] === 'series' ? 'series' : 'movie';
  const imdbId = m[2];
  const reqSeason = Number(m[3] || 1);
  const reqEpisode = Number(m[4] || 1);

  let meta: CinemetaItem = {};
  try {
    const data = (await fetchJson(`${META_HOST}/meta/${type}/${encodeURIComponent(imdbId)}.json`, 4500)) as {
      meta?: CinemetaItem;
    };
    meta = data.meta || {};
  } catch {}
  const isSeries = type === 'series';

  const episodes: EpisodeItem[] = [];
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

  const tags: string[] = [
    ...(meta.genres || meta.genre || []),
    ...(meta.country ? [meta.country] : []),
    ...(meta.director || []).slice(0, 2),
    ...(meta.cast || []).slice(0, 4),
  ];

  let related: MovieItem[] = [];
  const primaryGenre = (meta.genres || meta.genre || [])[0];
  if (primaryGenre) {
    try {
      const relRes = (await fetchJson(
        `${CATALOG_HOST}/top/catalog/${type}/top/genre=${encodeURIComponent(primaryGenre)}.json`,
        2200
      )) as { metas?: CinemetaItem[] };
      related = (relRes.metas || [])
        .map((x) => toMovieItem(x, type))
        .filter((x): x is MovieItem => x !== null && x.id !== imdbId)
        .slice(0, 10);
    } catch {}
  }

  return {
    url: targetUrl,
    finalUrl: `https://www.imdb.com/title/${imdbId}/`,
    title: meta.name || imdbId,
    poster: meta.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
    rating: meta.imdbRating ? String(meta.imdbRating) : '',
    synopsis: meta.description || 'Tidak ada sinopsis tersedia.',
    meta: tags.slice(0, 12),
    iframeSrc: servers[0]?.resolvedUrl || '',
    servers,
    episodes: episodes.slice(0, 200),
    related,
  };
}
