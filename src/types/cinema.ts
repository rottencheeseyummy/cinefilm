export type ThemeId = 'volt' | 'paper' | 'cobalt';

export type NavTab = 'home' | 'explore' | 'library' | 'settings';

export interface MovieItem {
  id: string;
  title: string;
  poster: string;
  rating: string;
  quality: string;
  year: string;
  genre: string;
  duration?: string;
  targetUrl: string;
  isSeries: boolean;
}

export interface CategoryRow {
  title: string;
  items: MovieItem[];
}

export interface HomePayload {
  targetUrl: string;
  scrapedAt: string;
  heroFeatured: MovieItem | null;
  heroPool: MovieItem[];
  categories: CategoryRow[];
}

export interface CatalogPayload {
  path: string;
  page: number;
  hasNextPage: boolean;
  items: MovieItem[];
}

export interface SearchPayload {
  query: string;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
  results: MovieItem[];
}

export interface EpisodeItem {
  label: string;
  title: string;
  url: string;
  season: number;
  episode: number;
}

export interface ServerOption {
  label: string;
  url: string;
  resolvedUrl: string;
  streamUrl?: string;
  referer?: string;
  mode: 'hls' | 'direct-iframe' | 'embed' | 'external';
  valid: boolean;
  reason?: string;
}

export interface MovieDetail {
  url: string;
  finalUrl: string;
  title: string;
  poster: string;
  rating?: string;
  synopsis: string;
  meta: string[];
  iframeSrc: string;
  servers: ServerOption[];
  episodes: EpisodeItem[];
  related: MovieItem[];
}

export interface MirrorStatus {
  url: string;
  finalUrl: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  note: string;
}

export interface WatchProgressItem {
  item: MovieItem;
  episodeUrl?: string;
  episodeLabel?: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export type SourceMode = 'auto' | 'klik21' | 'lk21' | 'global';

export interface AppSettings {
  theme: ThemeId;
  filmGrain: boolean;
  reducedMotion: boolean;
  autoPlayNext: boolean;
  tvMode: boolean;
  sourceMode: SourceMode;
  customKlik21Mirror: string;
  customMovieMirror: string;
  customSeriesMirror: string;
  customBridgeUrl: string;
  subtitleSize: 'sm' | 'md' | 'lg';
}

declare global {
  interface Window {
    AndroidTvBridge?: {
      isTvDevice: () => boolean;
      tapNormalized: (xRatio: number, yRatio: number) => void;
    };
    cinefilmDesktop?: {
      isElectron: boolean;
      platform: string;
      getBridgeUrl: () => Promise<string>;
      minimize: () => Promise<void>;
      toggleMaximize: () => Promise<boolean>;
      close: () => Promise<void>;
      isMaximized: () => Promise<boolean>;
      openExternal: (url: string) => Promise<void>;
      clickAt: (x: number, y: number) => Promise<void>;
      onMaximizeChange: (cb: (isMax: boolean) => void) => () => void;
    };
  }
}
