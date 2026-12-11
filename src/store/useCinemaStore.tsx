import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppSettings,
  EpisodeItem,
  MovieDetail,
  MovieItem,
  NavTab,
  ThemeId,
  WatchProgressItem,
} from '../types/cinema';
import {
  DEFAULT_SETTINGS,
  importBackupJson,
  loadFavorites,
  loadHistory,
  loadSearchHistory,
  loadSettings,
  loadWatchlist,
  saveFavorites,
  saveHistory,
  saveSearchHistory,
  saveSettings,
  saveWatchlist,
} from '../services/storage';
import { syncEngineSettings } from '../services/lk21Client';

interface ActivePlayback {
  item: MovieItem;
  detail: MovieDetail;
  episode?: EpisodeItem;
}

interface CinemaContextValue {
  tab: NavTab;
  setTab: (tab: NavTab) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  selectedMovie: MovieItem | null;
  openMovie: (item: MovieItem) => void;
  closeMovie: () => void;
  playback: ActivePlayback | null;
  startPlayback: (item: MovieItem, detail: MovieDetail, episode?: EpisodeItem) => void;
  stopPlayback: () => void;

  watchlist: MovieItem[];
  toggleWatchlist: (item: MovieItem) => void;
  isInWatchlist: (id: string) => boolean;

  favorites: MovieItem[];
  toggleFavorite: (item: MovieItem) => void;
  isFavorite: (id: string) => boolean;

  history: WatchProgressItem[];
  recordProgress: (entry: WatchProgressItem) => void;
  removeHistoryItem: (id: string) => void;
  clearHistory: () => void;

  searchHistory: string[];
  addSearchQuery: (q: string) => void;
  clearSearchHistory: () => void;

  settings: AppSettings;
  updateSettings: (partial: Partial<AppSettings>) => void;
  cycleTheme: () => void;
  restoreBackup: (json: string) => void;

  toast: string | null;
  showToast: (msg: string) => void;
}

const CinemaContext = createContext<CinemaContextValue | null>(null);

const THEME_ORDER: ThemeId[] = ['volt', 'paper', 'cobalt'];

export function CinemaProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTab] = useState<NavTab>('home');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState<MovieItem | null>(null);
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);

  const [watchlist, setWatchlist] = useState<MovieItem[]>(() => loadWatchlist());
  const [favorites, setFavorites] = useState<MovieItem[]>(() => loadFavorites());
  const [history, setHistory] = useState<WatchProgressItem[]>(() => loadHistory());
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadSearchHistory());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply theme & film grain classes to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'paper' ? '#F5F2EB' : settings.theme === 'cobalt' ? '#060A12' : '#070908'
      );
    }
    if (settings.filmGrain) {
      document.body.classList.add('film-grain');
    } else {
      document.body.classList.remove('film-grain');
    }
  }, [settings.theme, settings.filmGrain]);

  // Sync mirror/bridge/sourceMode config to Electron/Native engine on boot & update
  useEffect(() => {
    syncEngineSettings(settings);
  }, [
    settings.sourceMode,
    settings.customKlik21Mirror,
    settings.customMovieMirror,
    settings.customSeriesMirror,
    settings.customBridgeUrl,
  ]);

  const toggleWatchlist = useCallback(
    (item: MovieItem) => {
      setWatchlist((prev) => {
        const exists = prev.some((m) => m.id === item.id || m.targetUrl === item.targetUrl);
        const next = exists
          ? prev.filter((m) => m.id !== item.id && m.targetUrl !== item.targetUrl)
          : [item, ...prev];
        saveWatchlist(next);
        showToast(exists ? 'Dihapus dari Tonton Nanti' : 'Ditambahkan ke Tonton Nanti');
        return next;
      });
    },
    [showToast]
  );

  const isInWatchlist = useCallback(
    (id: string) => watchlist.some((m) => m.id === id),
    [watchlist]
  );

  const toggleFavorite = useCallback(
    (item: MovieItem) => {
      setFavorites((prev) => {
        const exists = prev.some((m) => m.id === item.id || m.targetUrl === item.targetUrl);
        const next = exists
          ? prev.filter((m) => m.id !== item.id && m.targetUrl !== item.targetUrl)
          : [item, ...prev];
        saveFavorites(next);
        showToast(exists ? 'Dihapus dari Favorit' : 'Ditambahkan ke Favorit');
        return next;
      });
    },
    [showToast]
  );

  const isFavorite = useCallback(
    (id: string) => favorites.some((m) => m.id === id),
    [favorites]
  );

  const recordProgress = useCallback((entry: WatchProgressItem) => {
    setHistory((prev) => {
      const filtered = prev.filter(
        (h) => h.item.id !== entry.item.id && h.item.targetUrl !== entry.item.targetUrl
      );
      const next = [entry, ...filtered].slice(0, 60);
      saveHistory(next);
      return next;
    });
  }, []);

  const removeHistoryItem = useCallback((id: string) => {
    setHistory((prev) => {
      const next = prev.filter((h) => h.item.id !== id);
      saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    saveHistory([]);
    showToast('Riwayat tontonan dibersihkan');
  }, [showToast]);

  const addSearchQuery = useCallback((q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
      saveSearchHistory(next);
      return next;
    });
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    saveSearchHistory([]);
  }, []);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...DEFAULT_SETTINGS, ...prev, ...partial };
      saveSettings(next);
      return next;
    });
  }, []);

  const cycleTheme = useCallback(() => {
    setSettings((prev) => {
      const idx = THEME_ORDER.indexOf(prev.theme);
      const nextTheme = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
      const next = { ...prev, theme: nextTheme };
      saveSettings(next);
      const names: Record<ThemeId, string> = {
        volt: 'Tema: A24 Volt',
        paper: 'Tema: Criterion Paper',
        cobalt: 'Tema: Midnight Cobalt',
      };
      showToast(names[nextTheme]);
      return next;
    });
  }, [showToast]);

  const restoreBackup = useCallback(
    (json: string) => {
      const data = importBackupJson(json);
      setWatchlist(data.watchlist);
      setFavorites(data.favorites);
      setHistory(data.history);
      setSearchHistory(data.searches);
      setSettings(data.settings);
      showToast('Backup berhasil dipulihkan');
    },
    [showToast]
  );

  const openMovie = useCallback((item: MovieItem) => {
    setSelectedMovie(item);
  }, []);

  const closeMovie = useCallback(() => {
    setSelectedMovie(null);
  }, []);

  const startPlayback = useCallback((item: MovieItem, detail: MovieDetail, episode?: EpisodeItem) => {
    setPlayback({ item, detail, episode });
  }, []);

  const stopPlayback = useCallback(() => {
    setPlayback(null);
  }, []);

  return (
    <CinemaContext.Provider
      value={{
        tab,
        setTab,
        searchOpen,
        setSearchOpen,
        selectedMovie,
        openMovie,
        closeMovie,
        playback,
        startPlayback,
        stopPlayback,
        watchlist,
        toggleWatchlist,
        isInWatchlist,
        favorites,
        toggleFavorite,
        isFavorite,
        history,
        recordProgress,
        removeHistoryItem,
        clearHistory,
        searchHistory,
        addSearchQuery,
        clearSearchHistory,
        settings,
        updateSettings,
        cycleTheme,
        restoreBackup,
        toast,
        showToast,
      }}
    >
      {children}
    </CinemaContext.Provider>
  );
}

export function useCinema() {
  const ctx = useContext(CinemaContext);
  if (!ctx) throw new Error('useCinema must be used inside CinemaProvider');
  return ctx;
}
