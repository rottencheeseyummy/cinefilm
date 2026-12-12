import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Plus, Check, ChevronLeft, ChevronRight, Star } from 'lucide-react';
import type { MovieItem } from '../types/cinema';
import { getProxiedImageUrl } from '../services/lk21Client';
import { useCinema } from '../store/useCinemaStore';

interface HeroStageProps {
  items: MovieItem[];
  onOpenDetail: (item: MovieItem) => void;
}

export function HeroStage({ items, onOpenDetail }: HeroStageProps) {
  const { toggleWatchlist, isInWatchlist } = useCinema();
  const [index, setIndex] = useState(0);
  const pool = items.slice(0, 8);
  const active = pool[index % Math.max(1, pool.length)];

  useEffect(() => {
    if (pool.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % pool.length);
    }, 7500);
    return () => clearInterval(timer);
  }, [pool.length]);

  if (!active) return null;

  const imgSrc = getProxiedImageUrl(active.poster);
  const saved = isInWatchlist(active.id);

  return (
    <section
      data-tv-section="hero"
      className="tv-hero relative flex min-h-[76vh] w-full items-end overflow-hidden pt-24 pb-12 md:min-h-[82vh] md:pb-16"
    >
      {/* Full-Bleed Ambient Backdrop */}
      <AnimatePresence mode="wait">
        <motion.div
          key={active.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute inset-0"
        >
          {imgSrc && (
            <img
              src={imgSrc}
              alt=""
              className="ken-burns h-full w-full object-cover object-center opacity-45 blur-[2px] scale-105"
            />
          )}
          {/* Layered editorial scrims for effortless contrast */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, var(--bg) 0%, transparent 24%, transparent 45%, var(--bg) 98%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, var(--bg) 0%, rgba(0,0,0,0.45) 48%, transparent 100%)',
            }}
          />
        </motion.div>
      </AnimatePresence>

      {/* Main Content Stage */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-5 md:flex-row md:items-end md:justify-between md:px-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl"
          >
            <div
              className="tabular-nums mb-3 flex flex-wrap items-center gap-3 text-sm font-medium"
              style={{ color: 'var(--fg-muted)' }}
            >
              {active.rating && (
                <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--fg)' }}>
                  <Star className="h-3.5 w-3.5 fill-current" style={{ color: 'var(--accent)' }} />
                  {active.rating}
                </span>
              )}
              {active.year && <span>{active.year}</span>}
              {active.quality && <span>{active.quality}</span>}
              {active.genre && <span>{active.genre}</span>}
            </div>

            <h1
              className="tv-hero-title font-display text-4xl leading-[0.98] font-extrabold sm:text-5xl md:text-6xl"
              style={{ color: 'var(--fg)' }}
            >
              {active.title}
            </h1>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                onClick={() => onOpenDetail(active)}
                className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold transition-transform active:scale-95 hover:opacity-95"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Play className="h-4 w-4 fill-current" />
                Tonton Sekarang
              </button>

              <button
                onClick={() => toggleWatchlist(active)}
                className="inline-flex items-center gap-2 rounded-full border px-5 py-3.5 text-sm font-medium backdrop-blur-md transition-colors hover:border-[var(--line-strong)]"
                style={{
                  backgroundColor: 'var(--bg-glass)',
                  borderColor: 'var(--line)',
                  color: 'var(--fg)',
                }}
              >
                {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {saved ? 'Di Pustaka' : 'Tonton Nanti'}
              </button>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Right Compact Poster Preview + Slide Scrubber */}
        <div className="flex items-end gap-5">
          {imgSrc && (
            <motion.button
              key={`poster-${active.id}`}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4 }}
              onClick={() => onOpenDetail(active)}
              className="hidden h-44 w-30 shrink-0 overflow-hidden rounded-lg border shadow-2xl lg:block"
              style={{ borderColor: 'var(--line-strong)' }}
            >
              <img src={imgSrc} alt={active.title} className="h-full w-full object-cover" />
            </motion.button>
          )}

          {pool.length > 1 && (
            <div className="flex flex-col items-end gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  tabIndex={-1}
                  onClick={() => setIndex((i) => (i - 1 + pool.length) % pool.length)}
                  aria-label="Sebelumnya"
                  className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                  style={{
                    backgroundColor: 'var(--bg-glass)',
                    borderColor: 'var(--line)',
                    color: 'var(--fg)',
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  tabIndex={-1}
                  onClick={() => setIndex((i) => (i + 1) % pool.length)}
                  aria-label="Berikutnya"
                  className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                  style={{
                    backgroundColor: 'var(--bg-glass)',
                    borderColor: 'var(--line)',
                    color: 'var(--fg)',
                  }}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {pool.map((item, idx) => (
                  <button
                    key={item.id}
                    tabIndex={-1}
                    onClick={() => setIndex(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className="h-1 rounded-full transition-all duration-300"
                    style={{
                      width: idx === index ? 26 : 8,
                      backgroundColor: idx === index ? 'var(--accent)' : 'var(--line-strong)',
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
