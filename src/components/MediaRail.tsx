import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MovieItem } from '../types/cinema';
import { MovieCard } from './MovieCard';

interface MediaRailProps {
  title: string;
  items: MovieItem[];
  onSelect: (item: MovieItem) => void;
  onSeeAll?: () => void;
  progressMap?: Record<string, { percent: number; label?: string }>;
}

export function MediaRail({ title, items, onSelect, onSeeAll, progressMap }: MediaRailProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (!items.length) return null;

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.75), behavior: 'smooth' });
  };

  return (
    <section className="tv-rail-section mx-auto w-full max-w-[1440px] px-5 py-6 md:px-10">
      <div className="mb-3 flex items-end justify-between gap-4 border-b pb-2.5" style={{ borderColor: 'var(--line)' }}>
        <h2 className="font-display text-lg font-bold tracking-tight md:text-xl" style={{ color: 'var(--fg)' }}>
          {title}
        </h2>

        <div className="flex items-center gap-2">
          {onSeeAll && (
            <button
              onClick={onSeeAll}
              className="mr-1 text-xs font-medium transition-colors hover:text-[var(--accent)]"
              style={{ color: 'var(--fg-muted)' }}
            >
              Lihat semua
            </button>
          )}
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              tabIndex={-1}
              onClick={() => scrollByDir(-1)}
              aria-label="Geser kiri"
              className="flex h-8 w-8 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
              style={{ borderColor: 'var(--line)', color: 'var(--fg-muted)' }}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              tabIndex={-1}
              onClick={() => scrollByDir(1)}
              aria-label="Geser kanan"
              className="flex h-8 w-8 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
              style={{ borderColor: 'var(--line)', color: 'var(--fg-muted)' }}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        data-tv-row="true"
        className="hide-scrollbar flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory"
      >
        {items.map((item, idx) => {
          const prog = progressMap?.[item.id];
          return (
            <div
              key={`${item.id}-${idx}`}
              className="tv-rail-card w-[134px] shrink-0 snap-start sm:w-[152px] md:w-[168px]"
            >
              <MovieCard
                item={item}
                onSelect={onSelect}
                index={idx}
                progressPercent={prog?.percent}
                subtitleNote={prog?.label}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
