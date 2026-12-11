import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CinemaProvider, useCinema } from './store/useCinemaStore';
import { useTvNavigation } from './hooks/useTvNavigation';
import { TitleBar } from './components/TitleBar';
import { Navigation } from './components/Navigation';
import { CurtainSplash } from './components/CurtainSplash';
import { SearchOverlay } from './components/SearchOverlay';
import { DetailSheet } from './components/DetailSheet';
import { CinemaPlayer } from './components/CinemaPlayer';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { LibraryPage } from './pages/LibraryPage';
import { SettingsPage } from './pages/SettingsPage';

function CinefilmShell() {
  const {
    tab,
    setTab,
    searchOpen,
    setSearchOpen,
    selectedMovie,
    closeMovie,
    playback,
    stopPlayback,
    settings,
    toast,
  } = useCinema();

  const [splashVisible, setSplashVisible] = useState(true);
  const [explorePath, setExplorePath] = useState<string>('/latest');

  const handleBackNavigation = useCallback(() => {
    if (playback) stopPlayback();
    else if (searchOpen) setSearchOpen(false);
    else if (selectedMovie) closeMovie();
    else if (tab !== 'home') setTab('home');
  }, [playback, searchOpen, selectedMovie, tab, stopPlayback, setSearchOpen, closeMovie, setTab]);

  useTvNavigation(settings.tvMode, handleBackNavigation);

  useEffect(() => {
    const t = setTimeout(() => setSplashVisible(false), 680);
    return () => clearTimeout(t);
  }, []);

  // Desktop keyboard shortcuts (Ctrl+K / Cmd+K / '/' / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        else if (playback) stopPlayback();
        else if (selectedMovie) closeMovie();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, playback, selectedMovie, setSearchOpen, stopPlayback, closeMovie]);

  // Native Android hardware back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapApp.addListener('backButton', () => {
      if (playback) stopPlayback();
      else if (searchOpen) setSearchOpen(false);
      else if (selectedMovie) closeMovie();
      else if (tab !== 'home') setTab('home');
      else CapApp.exitApp();
    });
    return () => {
      listener.then((h) => h.remove()).catch(() => {});
    };
  }, [playback, searchOpen, selectedMovie, tab, stopPlayback, setSearchOpen, closeMovie, setTab]);

  const handleJumpToCatalog = (path: string) => {
    setExplorePath(path);
    setTab('explore');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen w-full" style={{ backgroundColor: 'var(--bg)', color: 'var(--fg)' }}>
      <CurtainSplash visible={splashVisible} />
      <TitleBar />
      <Navigation />

      <main className="relative z-10 min-h-screen">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {tab === 'home' && <HomePage onJumpToCatalog={handleJumpToCatalog} />}
            {tab === 'explore' && <ExplorePage initialPath={explorePath} />}
            {tab === 'library' && <LibraryPage />}
            {tab === 'settings' && <SettingsPage />}
          </motion.div>
        </AnimatePresence>
      </main>

      <SearchOverlay />
      <DetailSheet />
      <CinemaPlayer />

      {/* Minimalist Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-24 left-1/2 z-[95] -translate-x-1/2 rounded-full border px-5 py-2.5 text-xs font-semibold shadow-xl md:bottom-8"
            style={{
              backgroundColor: 'var(--fg)',
              color: 'var(--bg)',
              borderColor: 'var(--line-strong)',
            }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <CinemaProvider>
      <CinefilmShell />
    </CinemaProvider>
  );
}
