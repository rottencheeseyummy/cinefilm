import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Bookmark, Heart, History, Download, Upload, Trash2 } from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';
import { exportBackupJson } from '../services/storage';
import { MovieCard } from '../components/MovieCard';

type LibSubTab = 'watchlist' | 'favorites' | 'history';

export function LibraryPage() {
  const {
    watchlist,
    favorites,
    history,
    openMovie,
    clearHistory,
    restoreBackup,
    showToast,
  } = useCinema();

  const [subTab, setSubTab] = useState<LibSubTab>('watchlist');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleExport = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinefilm-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup pustaka diekspor');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      restoreBackup(text);
    } catch {
      showToast('File backup tidak valid');
    }
    e.target.value = '';
  };

  const tabs: Array<{ id: LibSubTab; label: string; count: number; icon: typeof Bookmark }> = [
    { id: 'watchlist', label: 'Tonton Nanti', count: watchlist.length, icon: Bookmark },
    { id: 'favorites', label: 'Favorit', count: favorites.length, icon: Heart },
    { id: 'history', label: 'Riwayat', count: history.length, icon: History },
  ];

  return (
    <div className="mx-auto max-w-[1440px] px-5 pt-28 pb-28 md:px-10 md:pb-16">
      <div
        className="mb-8 flex flex-col gap-5 border-b pb-6 md:flex-row md:items-end md:justify-between"
        style={{ borderColor: 'var(--line)' }}
      >
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl" style={{ color: 'var(--fg)' }}>
            Pustaka Pribadi
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--fg-muted)' }}>
            Simpan daftar tontonan, favorit, dan riwayat lokal. Dapat dicadangkan lintas Windows dan Android.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors hover:border-[var(--line-strong)]"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
          >
            <Download className="h-3.5 w-3.5" />
            Ekspor JSON
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors hover:border-[var(--line-strong)]"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
          >
            <Upload className="h-3.5 w-3.5" />
            Impor JSON
          </button>
          {subTab === 'history' && history.length > 0 && (
            <button
              onClick={clearHistory}
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors hover:border-[#e5484d] hover:text-[#e5484d]"
              style={{ borderColor: 'var(--line)', color: 'var(--fg-muted)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan Riwayat
            </button>
          )}
        </div>
      </div>

      {/* Connected Segmented Tabs */}
      <div
        className="mb-8 inline-flex rounded-full border p-1"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className="relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:text-sm"
              style={{ color: active ? 'var(--accent-fg)' : 'var(--fg-muted)' }}
            >
              {active && (
                <motion.span
                  layoutId="library-tab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              <span className="tabular-nums opacity-75">{t.count}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'watchlist' &&
        (watchlist.length === 0 ? (
          <EmptyState text="Daftar Tonton Nanti masih kosong. Tambahkan film dari halaman detail." />
        ) : (
          <div className="tv-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
            {watchlist.map((item, idx) => (
              <MovieCard key={item.id} item={item} onSelect={openMovie} index={idx} />
            ))}
          </div>
        ))}

      {subTab === 'favorites' &&
        (favorites.length === 0 ? (
          <EmptyState text="Belum ada film favorit yang disimpan." />
        ) : (
          <div className="tv-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
            {favorites.map((item, idx) => (
              <MovieCard key={item.id} item={item} onSelect={openMovie} index={idx} />
            ))}
          </div>
        ))}

      {subTab === 'history' &&
        (history.length === 0 ? (
          <EmptyState text="Riwayat tontonan masih kosong. Mulai putar film atau series untuk mencatat progres." />
        ) : (
          <div className="tv-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
            {history.map((entry, idx) => {
              const pct = entry.duration > 0 ? Math.round((entry.currentTime / entry.duration) * 100) : 12;
              return (
                <MovieCard
                  key={`${entry.item.id}-${entry.updatedAt}`}
                  item={entry.item}
                  onSelect={openMovie}
                  progressPercent={pct}
                  subtitleNote={entry.episodeLabel || `${pct}% selesai`}
                  index={idx}
                />
              );
            })}
          </div>
        ))}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div
      className="rounded-2xl border py-20 px-6 text-center text-sm"
      style={{ borderColor: 'var(--line)', backgroundColor: 'var(--bg-elevated)', color: 'var(--fg-muted)' }}
    >
      {text}
    </div>
  );
}
