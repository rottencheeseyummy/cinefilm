import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Compass, Film, Bookmark, SlidersHorizontal, Search, Palette, Tv } from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';
import type { NavTab, SourceMode } from '../types/cinema';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Film }> = [
  { id: 'home', label: 'Beranda', icon: Film },
  { id: 'explore', label: 'Jelajah', icon: Compass },
  { id: 'library', label: 'Pustaka', icon: Bookmark },
  { id: 'settings', label: 'Pengaturan', icon: SlidersHorizontal },
];

const SOURCE_ORDER: SourceMode[] = ['auto', 'klik21', 'lk21', 'global'];
const SOURCE_SHORT: Record<SourceMode, string> = {
  auto: 'Auto',
  klik21: 'Klik21',
  lk21: 'LK21',
  global: 'Global',
};

export function Navigation() {
  const { tab, setTab, setSearchOpen, cycleTheme, settings, updateSettings, showToast } = useCinema();
  const [scrolled, setScrolled] = useState(false);
  const isElectron = Boolean(window.cinefilmDesktop?.isElectron);

  const cycleSource = () => {
    const idx = SOURCE_ORDER.indexOf(settings.sourceMode);
    const next = SOURCE_ORDER[(idx + 1) % SOURCE_ORDER.length];
    updateSettings({ sourceMode: next });
    showToast(`Sumber: ${SOURCE_SHORT[next]}`);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      {/* Desktop & Tablet Minimalist Architectural Header */}
      <header
        data-tv-header="true"
        className={`fixed left-0 right-0 z-40 transition-all duration-300 ${
          isElectron ? 'top-9' : 'top-0'
        }`}
        style={{
          backgroundColor: scrolled ? 'var(--bg-glass)' : 'transparent',
          backdropFilter: scrolled ? 'blur(18px)' : 'none',
          borderBottom: scrolled ? '1px solid var(--line)' : '1px solid transparent',
        }}
      >
        <div className="tv-header-inner mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 md:px-10">
          {/* Masthead Wordmark */}
          <button
            onClick={() => {
              setTab('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="group flex items-center gap-3 text-left focus:outline-none"
          >
            <span
              className="relative flex h-7 w-9 items-center justify-center border transition-transform duration-200 group-hover:scale-105"
              style={{ borderColor: 'var(--fg)' }}
            >
              <span
                className="ml-0.5 h-0 w-0 border-y-[4.5px] border-l-[8px] border-y-transparent"
                style={{ borderLeftColor: 'var(--accent)' }}
              />
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight" style={{ color: 'var(--fg)' }}>
              CINEFILM
            </span>
          </button>

          {/* Desktop Single-Line Pill Navigation */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  data-tv-active-nav={active ? 'true' : undefined}
                  onClick={() => setTab(item.id)}
                  className="relative px-4 py-2 text-sm font-medium transition-colors"
                  style={{ color: active ? 'var(--accent-fg)' : 'var(--fg-muted)' }}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-desktop-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 -z-10 rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Quick Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={cycleSource}
              title="Ganti Sumber (Auto / Klik21 / LK21 / Global)"
              className="hidden h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors hover:border-[var(--accent)] sm:inline-flex"
              style={{
                backgroundColor: 'var(--bg-glass)',
                borderColor: 'var(--line)',
                color: 'var(--accent)',
              }}
            >
              <span>{SOURCE_SHORT[settings.sourceMode]}</span>
            </button>

            <button
              onClick={() => {
                const next = !settings.tvMode;
                updateSettings({ tvMode: next });
                showToast(next ? 'Mode Android TV (D-Pad) Aktif' : 'Mode TV Dimatikan');
              }}
              title="Toggle Mode Android TV (D-Pad)"
              aria-label="Mode Android TV"
              className="hidden h-10 w-10 items-center justify-center rounded-full border transition-colors sm:flex"
              style={{
                backgroundColor: settings.tvMode ? 'var(--accent)' : 'var(--bg-glass)',
                borderColor: settings.tvMode ? 'var(--accent)' : 'var(--line)',
                color: settings.tvMode ? 'var(--accent-fg)' : 'var(--fg)',
              }}
            >
              <Tv className="h-4 w-4" />
            </button>

            <button
              onClick={() => setSearchOpen(true)}
              className="flex h-10 items-center gap-2.5 rounded-full border px-3.5 text-sm transition-colors hover:border-[var(--line-strong)]"
              style={{
                backgroundColor: 'var(--bg-glass)',
                borderColor: 'var(--line)',
                color: 'var(--fg-muted)',
              }}
              aria-label="Cari film"
            >
              <Search className="h-4 w-4" style={{ color: 'var(--fg)' }} />
              <span className="hidden sm:inline">Cari film atau series</span>
              <kbd
                className="hidden rounded border px-1.5 py-0.5 text-[11px] font-medium lg:inline"
                style={{ borderColor: 'var(--line-strong)', color: 'var(--fg-subtle)' }}
              >
                Ctrl K
              </kbd>
            </button>

            <button
              onClick={cycleTheme}
              title="Ganti Tema"
              aria-label="Ganti Tema"
              className="flex h-10 w-10 items-center justify-center rounded-full border transition-transform active:scale-95"
              style={{
                backgroundColor: 'var(--bg-glass)',
                borderColor: 'var(--line)',
                color: 'var(--fg)',
              }}
            >
              <Palette className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Floating Frosted Dock (Android .apk & Small Screens) */}
      <nav
        className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-md rounded-2xl border p-1.5 backdrop-blur-xl md:hidden"
        style={{
          backgroundColor: 'var(--bg-glass)',
          borderColor: 'var(--line-strong)',
          boxShadow: 'var(--shadow)',
        }}
        aria-label="Mobile Navigation"
      >
        <div className="grid grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className="relative flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-xs font-medium transition-colors"
                style={{ color: active ? 'var(--accent-fg)' : 'var(--fg-muted)' }}
              >
                {active && (
                  <motion.span
                    layoutId="nav-mobile-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-xl"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
