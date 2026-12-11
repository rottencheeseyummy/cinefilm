import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchHome } from '../services/lk21Client';
import type { HomePayload } from '../types/cinema';
import { useCinema } from '../store/useCinemaStore';
import { HeroStage } from '../components/HeroStage';
import { MediaRail } from '../components/MediaRail';
import { MirrorBanner } from '../components/MirrorBanner';

interface HomePageProps {
  onJumpToCatalog: (path: string) => void;
}

export function HomePage({ onJumpToCatalog }: HomePageProps) {
  const { openMovie, history, settings } = useCinema();
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchHome();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat beranda');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, settings.sourceMode, settings.customKlik21Mirror, settings.customMovieMirror]);

  const progressMap = useMemo(() => {
    const map: Record<string, { percent: number; label?: string }> = {};
    for (const h of history) {
      const pct = h.duration > 0 ? Math.round((h.currentTime / h.duration) * 100) : 12;
      map[h.item.id] = { percent: pct, label: h.episodeLabel || 'Lanjutkan' };
    }
    return map;
  }, [history]);

  const continueWatchingItems = useMemo(() => history.slice(0, 12).map((h) => h.item), [history]);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1440px] px-5 pt-28 pb-24 md:px-10">
        <div className="skeleton-shimmer h-[54vh] w-full rounded-2xl" />
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="skeleton-shimmer aspect-[2/3] w-full rounded-lg" />
              <div className="skeleton-shimmer h-3.5 w-3/4 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pb-28 md:pb-16">
      {data && data.heroPool.length > 0 && (
        <HeroStage items={data.heroPool} onOpenDetail={openMovie} />
      )}

      {continueWatchingItems.length > 0 && (
        <MediaRail
          title="Lanjutkan Menonton"
          items={continueWatchingItems}
          onSelect={openMovie}
          progressMap={progressMap}
        />
      )}

      {error && !data && (
        <div className="px-5 pt-28">
          <MirrorBanner message={error} onRetry={load} />
        </div>
      )}

      {data && (
        <>
          {data.categories.map((cat) => (
            <MediaRail
              key={cat.title}
              title={cat.title}
              items={cat.items}
              onSelect={openMovie}
              onSeeAll={() => {
                const lower = cat.title.toLowerCase();
                if (lower.includes('series') || lower.includes('drama')) onJumpToCatalog('/series');
                else if (lower.includes('populer')) onJumpToCatalog('/populer');
                else if (lower.includes('rating')) onJumpToCatalog('/rating');
                else onJumpToCatalog('/latest');
              }}
            />
          ))}

          {/* Source Footer Line */}
          <div className="mx-auto mt-6 flex max-w-[1440px] items-center justify-between border-t px-5 pt-5 text-xs md:px-10" style={{ borderColor: 'var(--line)', color: 'var(--fg-subtle)' }}>
            <span>Sumber aktif: {data.targetUrl}</span>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--accent)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Segarkan Katalog
            </button>
          </div>
        </>
      )}
    </div>
  );
}
