import { useCallback, useEffect, useState } from 'react';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import { fetchCatalog } from '../services/lk21Client';
import type { MovieItem } from '../types/cinema';
import { useCinema } from '../store/useCinemaStore';
import { MovieCard } from '../components/MovieCard';
import { MirrorBanner } from '../components/MirrorBanner';

const QUICK_ROUTES = [
  { label: 'Terbaru', path: '/latest' },
  { label: 'Populer', path: '/populer' },
  { label: 'Rating Tertinggi', path: '/rating' },
  { label: 'Rilis Baru', path: '/release' },
  { label: 'Series & Drakor', path: '/series' },
];

const GENRES = [
  'action',
  'adventure',
  'animation',
  'comedy',
  'crime',
  'documentary',
  'drama',
  'family',
  'fantasy',
  'horror',
  'mystery',
  'romance',
  'sci-fi',
  'thriller',
  'war',
];

const COUNTRIES = [
  { label: 'Indonesia', slug: 'indonesia' },
  { label: 'Korea Selatan', slug: 'south-korea' },
  { label: 'Jepang', slug: 'japan' },
  { label: 'Amerika Serikat', slug: 'usa' },
  { label: 'Inggris', slug: 'uk' },
  { label: 'Thailand', slug: 'thailand' },
  { label: 'Tiongkok', slug: 'china' },
  { label: 'India', slug: 'india' },
];

const YEARS = Array.from({ length: 12 }, (_, i) => String(2026 - i));

export function ExplorePage({ initialPath }: { initialPath?: string }) {
  const { openMovie } = useCinema();
  const [activePath, setActivePath] = useState(initialPath || '/latest');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<MovieItem[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialPath) setActivePath(initialPath);
  }, [initialPath]);

  const loadPage = useCallback(async (targetPath: string, pageNum: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const res = await fetchCatalog(targetPath, pageNum);
      setHasNextPage(res.hasNextPage);
      setItems((prev) => {
        if (!append) return res.items;
        const seen = new Set(prev.map((m) => m.targetUrl));
        return [...prev, ...res.items.filter((m) => !seen.has(m.targetUrl))];
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat katalog LK21');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    setPage(1);
    loadPage(activePath, 1, false);
  }, [activePath, loadPage]);

  const handleLoadMore = () => {
    const next = page + 1;
    setPage(next);
    loadPage(activePath, next, true);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-5 pt-28 pb-28 md:px-10 md:pb-16">
      <div className="mb-8 flex flex-col gap-5 border-b pb-6 md:flex-row md:items-end md:justify-between" style={{ borderColor: 'var(--line)' }}>
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl" style={{ color: 'var(--fg)' }}>
            Jelajah Katalog
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--fg-muted)' }}>
            Filter langsung dari arsip film &amp; serial LK21 berdasarkan genre, negara, dan tahun rilis.
          </p>
        </div>

        {/* Select Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="mr-1 hidden h-4 w-4 sm:block" style={{ color: 'var(--fg-muted)' }} />

          <select
            aria-label="Pilih Genre"
            value={activePath.startsWith('/genre/') ? activePath : ''}
            onChange={(e) => e.target.value && setActivePath(e.target.value)}
            className="rounded-full border px-3.5 py-2 text-xs font-medium outline-none"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
          >
            <option value="">Genre</option>
            {GENRES.map((g) => (
              <option key={g} value={`/genre/${g}`}>
                {g.charAt(0).toUpperCase() + g.slice(1)}
              </option>
            ))}
          </select>

          <select
            aria-label="Pilih Negara"
            value={activePath.startsWith('/country/') ? activePath : ''}
            onChange={(e) => e.target.value && setActivePath(e.target.value)}
            className="rounded-full border px-3.5 py-2 text-xs font-medium outline-none"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
          >
            <option value="">Negara</option>
            {COUNTRIES.map((c) => (
              <option key={c.slug} value={`/country/${c.slug}`}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Pilih Tahun"
            value={activePath.startsWith('/year/') ? activePath : ''}
            onChange={(e) => e.target.value && setActivePath(e.target.value)}
            className="tabular-nums rounded-full border px-3.5 py-2 text-xs font-medium outline-none"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
          >
            <option value="">Tahun</option>
            {YEARS.map((y) => (
              <option key={y} value={`/year/${y}`}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Connected Segmented Quick Routes */}
      <div className="mb-8 flex flex-wrap gap-2">
        {QUICK_ROUTES.map((r) => {
          const active = activePath === r.path;
          return (
            <button
              key={r.path}
              onClick={() => setActivePath(r.path)}
              className="rounded-full px-4 py-2 text-sm font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'var(--surface)',
                color: active ? 'var(--accent-fg)' : 'var(--fg-muted)',
              }}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="skeleton-shimmer aspect-[2/3] w-full rounded-lg" />
              <div className="skeleton-shimmer h-3.5 w-3/4 rounded" />
            </div>
          ))}
        </div>
      ) : error && items.length === 0 ? (
        <MirrorBanner message={error} onRetry={() => loadPage(activePath, 1, false)} />
      ) : (
        <>
          <div className="tv-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
            {items.map((item, idx) => (
              <MovieCard key={`${item.id}-${idx}`} item={item} onSelect={openMovie} index={idx % 12} />
            ))}
          </div>

          {items.length === 0 && (
            <p className="py-16 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
              Belum ada film pada filter ini.
            </p>
          )}

          {hasNextPage && (
            <div className="mt-12 flex justify-center">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm font-medium transition-colors hover:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--line-strong)',
                  color: 'var(--fg)',
                }}
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />}
                {loadingMore ? 'Memuat halaman berikutnya...' : 'Muat Lebih Banyak'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
