import type { AppSettings, MovieItem, WatchProgressItem } from '../types/cinema';

const KEYS = {
  watchlist: 'cinefilm.v1.watchlist',
  favorites: 'cinefilm.v1.favorites',
  history: 'cinefilm.v1.history',
  searches: 'cinefilm.v1.searches',
  settings: 'cinefilm.v1.settings',
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'volt',
  filmGrain: true,
  reducedMotion: false,
  autoPlayNext: true,
  tvMode: false,
  sourceMode: 'auto',
  customKlik21Mirror: '',
  customMovieMirror: '',
  customSeriesMirror: '',
  customBridgeUrl: '',
  subtitleSize: 'md',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function loadWatchlist(): MovieItem[] {
  return readJson<MovieItem[]>(KEYS.watchlist, []);
}
export function saveWatchlist(items: MovieItem[]) {
  writeJson(KEYS.watchlist, items);
}

export function loadFavorites(): MovieItem[] {
  return readJson<MovieItem[]>(KEYS.favorites, []);
}
export function saveFavorites(items: MovieItem[]) {
  writeJson(KEYS.favorites, items);
}

export function loadHistory(): WatchProgressItem[] {
  return readJson<WatchProgressItem[]>(KEYS.history, []);
}
export function saveHistory(items: WatchProgressItem[]) {
  writeJson(KEYS.history, items.slice(0, 60));
}

export function loadSearchHistory(): string[] {
  return readJson<string[]>(KEYS.searches, []);
}
export function saveSearchHistory(queries: string[]) {
  writeJson(KEYS.searches, queries.slice(0, 12));
}

export function loadSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(KEYS.settings, {}) };
}
export function saveSettings(settings: AppSettings) {
  writeJson(KEYS.settings, settings);
}

export function exportBackupJson(): string {
  return JSON.stringify(
    {
      app: 'Cinefilm',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      watchlist: loadWatchlist(),
      favorites: loadFavorites(),
      history: loadHistory(),
      searches: loadSearchHistory(),
      settings: loadSettings(),
    },
    null,
    2
  );
}

export function importBackupJson(raw: string): {
  watchlist: MovieItem[];
  favorites: MovieItem[];
  history: WatchProgressItem[];
  searches: string[];
  settings: AppSettings;
} {
  const parsed = JSON.parse(raw);
  const watchlist = Array.isArray(parsed.watchlist) ? parsed.watchlist : [];
  const favorites = Array.isArray(parsed.favorites) ? parsed.favorites : [];
  const history = Array.isArray(parsed.history) ? parsed.history : [];
  const searches = Array.isArray(parsed.searches) ? parsed.searches : [];
  const settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };

  saveWatchlist(watchlist);
  saveFavorites(favorites);
  saveHistory(history);
  saveSearchHistory(searches);
  saveSettings(settings);

  return { watchlist, favorites, history, searches, settings };
}
