import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Clock, Trash2, Loader2 } from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';
import { searchMovies } from '../services/lk21Client';
import type { MovieItem } from '../types/cinema';
import { MovieCard } from './MovieCard';

export function SearchOverlay() {
  const {
    searchOpen,
    setSearchOpen,
    openMovie,
    searchHistory,
    addSearchQuery,
    clearSearchHistory,
  } = useCinema();

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<MovieItem[]>([]);
  const [searched, setSearched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [searchOpen]);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setResults([]);
      setSearched(false);
      setError('');
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const res = await searchMovies(clean, 1);
        setResults(res.results);
        setSearched(true);
        addSearchQuery(clean);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mencari di LK21');
        setResults([]);
        setSearched(true);
      } finally {
        setLoading(false);
      }
    }, 380);

    return () => clearTimeout(timer);
  }, [query, addSearchQuery]);

  const handleSelect = (item: MovieItem) => {
    setSearchOpen(false);
    openMovie(item);
  };

  return (
    <AnimatePresence>
      {searchOpen && (
        <motion.div
          data-tv-scope="search"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex flex-col backdrop-blur-xl"
          style={{ backgroundColor: 'var(--scrim)' }}
        >
          <div className="mx-auto flex h-full w-full max-w-5xl flex-col px-5 pt-14 pb-8 md:px-10">
            {/* Search Input Bar */}
            <div
              className="flex items-center gap-3 border-b pb-4"
              style={{ borderColor: 'var(--line-strong)' }}
            >
              <Search className="h-5 w-5 shrink-0" style={{ color: 'var(--accent)' }} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ketik judul film, drakor, atau series di LK21..."
                className="w-full bg-transparent text-xl font-medium outline-none md:text-2xl"
                style={{ color: 'var(--fg)' }}
              />
              {loading && <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />}
              {query && (
                <button
                  onClick={() => setQuery('')}
                  className="rounded-full p-1.5 transition-colors hover:bg-[var(--surface)]"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={() => setSearchOpen(false)}
                className="rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:border-[var(--line-strong)]"
                style={{ borderColor: 'var(--line)', color: 'var(--fg-muted)' }}
              >
                Esc
              </button>
            </div>

            {/* Body */}
            <div className="mt-6 flex-1 overflow-y-auto pr-1">
              {!query.trim() && searchHistory.length > 0 && (
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                      Pencarian terakhir
                    </span>
                    <button
                      onClick={clearSearchHistory}
                      className="inline-flex items-center gap-1 text-xs hover:text-[var(--accent)]"
                      style={{ color: 'var(--fg-subtle)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {searchHistory.map((h) => (
                      <button
                        key={h}
                        onClick={() => setQuery(h)}
                        className="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition-colors hover:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--surface)',
                          borderColor: 'var(--line)',
                          color: 'var(--fg)',
                        }}
                      >
                        <Clock className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div
                  className="rounded-xl border p-4 text-sm"
                  style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--surface)', color: 'var(--fg-muted)' }}
                >
                  {error}
                </div>
              )}

              {searched && !loading && !error && results.length === 0 && (
                <p className="py-12 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
                  Tidak ada hasil untuk &ldquo;{query}&rdquo; di LK21.
                </p>
              )}

              {results.length > 0 && (
                <div className="tv-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {results.map((item, idx) => (
                    <MovieCard key={item.id} item={item} onSelect={handleSelect} index={idx} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
