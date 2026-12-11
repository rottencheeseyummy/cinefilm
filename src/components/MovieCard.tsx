import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Star } from 'lucide-react';
import type { MovieItem } from '../types/cinema';
import { getProxiedImageUrl } from '../services/lk21Client';

interface MovieCardProps {
  item: MovieItem;
  onSelect: (item: MovieItem) => void;
  progressPercent?: number;
  subtitleNote?: string;
  index?: number;
}

export function MovieCard({
  item,
  onSelect,
  progressPercent,
  subtitleNote,
  index = 0,
}: MovieCardProps) {
  const [loaded, setLoaded] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 7,
      ry: (px - 0.5) * 7,
      gx: px * 100,
      gy: py * 100,
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const imgSrc = getProxiedImageUrl(item.poster);

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(item)}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, delay: Math.min(index * 0.03, 0.25), ease: [0.22, 1, 0.36, 1] }}
      style={{
        transform: `perspective(800px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="group relative flex w-full flex-col text-left focus:outline-none"
    >
      {/* Poster Frame */}
      <div
        className="relative aspect-[2/3] w-full overflow-hidden rounded-lg border"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--line)',
        }}
      >
        {!loaded && <div className="skeleton-shimmer absolute inset-0" />}
        {imgSrc && (
          <img
            src={imgSrc}
            alt={item.title}
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
            className={`h-full w-full object-cover transition-all duration-500 group-hover:scale-[1.045] ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Cursor-tracked subtle specular sheen */}
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.16), transparent 62%)`,
          }}
        />

        {/* Hover focus aperture play button */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 backdrop-blur-[2px] transition-opacity duration-200 group-hover:opacity-100">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition-transform duration-200 group-hover:scale-100 scale-90"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
        </div>

        {/* Continue watching progress bar */}
        {typeof progressPercent === 'number' && progressPercent > 0 && (
          <div className="absolute right-0 bottom-0 left-0 h-1 bg-black/60">
            <div
              className="h-full"
              style={{
                width: `${Math.min(100, Math.max(4, progressPercent))}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>
        )}
      </div>

      {/* Minimalist Editorial Metadata */}
      <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
        <h3
          className="line-clamp-1 text-sm font-semibold transition-colors group-hover:text-[var(--accent)]"
          style={{ color: 'var(--fg)' }}
        >
          {item.title}
        </h3>
        <div
          className="tabular-nums flex items-center gap-2 text-xs"
          style={{ color: 'var(--fg-muted)' }}
        >
          {item.rating && (
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--fg)' }}>
              <Star className="h-3 w-3 fill-current" style={{ color: 'var(--accent)' }} />
              {item.rating}
            </span>
          )}
          {item.year && <span>{item.year}</span>}
          <span className="truncate opacity-80">{subtitleNote || item.quality}</span>
        </div>
      </div>
    </motion.button>
  );
}
