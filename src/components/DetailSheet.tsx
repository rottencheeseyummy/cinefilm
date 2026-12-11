import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Play,
  Bookmark,
  Heart,
  Share2,
  ExternalLink,
  Star,
  Loader2,
  Tv,
  AlertCircle,
} from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';
import { fetchMovieDetail, getProxiedImageUrl } from '../services/lk21Client';
import type { EpisodeItem, MovieDetail } from '../types/cinema';
import { MovieCard } from './MovieCard';

export function DetailSheet() {
  const {
    selectedMovie,
    closeMovie,
    openMovie,
    startPlayback,
    toggleWatchlist,
    isInWatchlist,
    toggleFavorite,
    isFavorite,
    showToast,
  } = useCinema();

  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeSeason, setActiveSeason] = useState<number>(1);
  const [loadingEpisodeUrl, setLoadingEpisodeUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedMovie) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    setDetail(null);

    fetchMovieDetail(selectedMovie.targetUrl)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        if (res.episodes.length > 0) {
          setActiveSeason(res.episodes[0].season || 1);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat detail film');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMovie]);

  const seasons = useMemo(() => {
    if (!detail?.episodes.length) return [];
    return Array.from(new Set(detail.episodes.map((e) => e.season || 1))).sort((a, b) => a - b);
  }, [detail]);

  const seasonEpisodes = useMemo(() => {
    if (!detail?.episodes.length) return [];
    return detail.episodes.filter((e) => (e.season || 1) === activeSeason);
  }, [detail, activeSeason]);

  const handlePlayEpisode = async (ep: EpisodeItem) => {
    if (!selectedMovie) return;
    setLoadingEpisodeUrl(ep.url);
    try {
      const epDetail = await fetchMovieDetail(ep.url);
      startPlayback(selectedMovie, { ...epDetail, episodes: detail?.episodes || epDetail.episodes }, ep);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat episode');
    } finally {
      setLoadingEpisodeUrl(null);
    }
  };

  const handleShare = async () => {
    if (!selectedMovie) return;
    try {
      await navigator.clipboard.writeText(detail?.finalUrl || selectedMovie.targetUrl);
      showToast('Tautan LK21 disalin');
    } catch {
      showToast('Tidak dapat menyalin tautan');
    }
  };

  const openOriginalUrl = () => {
    const u = detail?.finalUrl || selectedMovie?.targetUrl;
    if (!u) return;
    if (window.cinefilmDesktop?.openExternal) {
      window.cinefilmDesktop.openExternal(u);
    } else {
      window.open(u, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <AnimatePresence>
      {selectedMovie && (
        <motion.div
          data-tv-scope="detail"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 overflow-y-auto backdrop-blur-xl"
          style={{ backgroundColor: 'var(--scrim)' }}
        >
          <motion.div
            initial={{ y: 28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="relative mx-auto min-h-full max-w-5xl px-5 pt-14 pb-20 md:px-10"
          >
            {/* Top Bar */}
            <div className="mb-8 flex items-center justify-between">
              <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                {selectedMovie.isSeries ? 'Series / Drakor' : 'Film Pilihan'}
              </span>
              <button
                onClick={closeMovie}
                aria-label="Tutup"
                className="flex h-10 w-10 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Hero Split */}
            <div className="grid grid-cols-1 gap-8 md:grid-cols-[240px_1fr]">
              <div
                className="mx-auto aspect-[2/3] w-52 overflow-hidden rounded-xl border md:mx-0 md:w-full"
                style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--surface)' }}
              >
                <img
                  src={getProxiedImageUrl(detail?.poster || selectedMovie.poster)}
                  alt={selectedMovie.title}
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="flex flex-col justify-between gap-6">
                <div>
                  <div
                    className="tabular-nums mb-3 flex flex-wrap items-center gap-3 text-sm"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {(detail?.rating || selectedMovie.rating) && (
                      <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--fg)' }}>
                        <Star className="h-3.5 w-3.5 fill-current" style={{ color: 'var(--accent)' }} />
                        {detail?.rating || selectedMovie.rating}
                      </span>
                    )}
                    {selectedMovie.year && <span>{selectedMovie.year}</span>}
                    {selectedMovie.quality && <span>{selectedMovie.quality}</span>}
                    {selectedMovie.duration && <span>{selectedMovie.duration}</span>}
                  </div>

                  <h1
                    className="font-display text-3xl leading-tight font-extrabold md:text-5xl"
                    style={{ color: 'var(--fg)' }}
                  >
                    {detail?.title || selectedMovie.title}
                  </h1>

                  {loading ? (
                    <div className="mt-6 flex items-center gap-2.5 text-sm" style={{ color: 'var(--fg-muted)' }}>
                      <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
                      Mengambil stream &amp; metadata dari LK21...
                    </div>
                  ) : error ? (
                    <div
                      className="mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm"
                      style={{
                        borderColor: 'var(--line-strong)',
                        backgroundColor: 'var(--surface)',
                        color: 'var(--fg-muted)',
                      }}
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                      <div>
                        <p style={{ color: 'var(--fg)' }}>{error}</p>
                        <button
                          onClick={openOriginalUrl}
                          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Buka halaman asli LK21 <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {detail?.synopsis && (
                        <p
                          className="mt-5 max-w-[65ch] text-sm leading-relaxed md:text-base"
                          style={{ color: 'var(--fg-muted)' }}
                        >
                          {detail.synopsis}
                        </p>
                      )}

                      {detail && detail.meta.length > 0 && (
                        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs" style={{ color: 'var(--fg-subtle)' }}>
                          {detail.meta.slice(0, 10).map((tag) => (
                            <span key={tag}>{tag}</span>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    disabled={!detail || (detail.servers.length === 0 && !detail.iframeSrc)}
                    onClick={() => detail && startPlayback(selectedMovie, detail, detail.episodes[0])}
                    className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold transition-transform active:scale-95 disabled:opacity-45"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {detail?.episodes.length ? 'Putar Episode 1' : 'Putar Film'}
                    {detail && detail.servers.length > 0 && (
                      <span className="tabular-nums opacity-75">({detail.servers.length} server)</span>
                    )}
                  </button>

                  <button
                    onClick={() => toggleWatchlist(selectedMovie)}
                    className="flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                    style={{
                      backgroundColor: isInWatchlist(selectedMovie.id) ? 'var(--surface-hover)' : 'transparent',
                      borderColor: 'var(--line)',
                      color: isInWatchlist(selectedMovie.id) ? 'var(--accent)' : 'var(--fg)',
                    }}
                    title="Tonton Nanti"
                  >
                    <Bookmark className="h-4 w-4" fill={isInWatchlist(selectedMovie.id) ? 'currentColor' : 'none'} />
                  </button>

                  <button
                    onClick={() => toggleFavorite(selectedMovie)}
                    className="flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                    style={{
                      backgroundColor: isFavorite(selectedMovie.id) ? 'var(--surface-hover)' : 'transparent',
                      borderColor: 'var(--line)',
                      color: isFavorite(selectedMovie.id) ? 'var(--accent)' : 'var(--fg)',
                    }}
                    title="Favorit"
                  >
                    <Heart className="h-4 w-4" fill={isFavorite(selectedMovie.id) ? 'currentColor' : 'none'} />
                  </button>

                  <button
                    onClick={handleShare}
                    className="flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                    style={{ borderColor: 'var(--line)', color: 'var(--fg)' }}
                    title="Salin tautan"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>

                  <button
                    onClick={openOriginalUrl}
                    className="flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:border-[var(--line-strong)]"
                    style={{ borderColor: 'var(--line)', color: 'var(--fg)' }}
                    title="Buka halaman sumber"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Series Episodes Section */}
            {detail && detail.episodes.length > 0 && (
              <div className="mt-12 border-t pt-8" style={{ borderColor: 'var(--line)' }}>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                  <h2 className="font-display flex items-center gap-2.5 text-xl font-bold" style={{ color: 'var(--fg)' }}>
                    <Tv className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                    Daftar Episode
                  </h2>
                  {seasons.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {seasons.map((s) => (
                        <button
                          key={s}
                          onClick={() => setActiveSeason(s)}
                          className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors"
                          style={{
                            backgroundColor: activeSeason === s ? 'var(--accent)' : 'var(--surface)',
                            color: activeSeason === s ? 'var(--accent-fg)' : 'var(--fg-muted)',
                          }}
                        >
                          Season {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {seasonEpisodes.map((ep) => {
                    const busy = loadingEpisodeUrl === ep.url;
                    return (
                      <button
                        key={ep.url}
                        onClick={() => handlePlayEpisode(ep)}
                        disabled={Boolean(loadingEpisodeUrl)}
                        className="group flex items-center justify-between rounded-lg border px-3.5 py-3 text-left transition-colors hover:border-[var(--accent)]"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
                      >
                        <div className="min-w-0">
                          <div className="tabular-nums text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                            {ep.label}
                          </div>
                          <div className="truncate text-xs" style={{ color: 'var(--fg-muted)' }}>
                            {ep.title}
                          </div>
                        </div>
                        {busy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Play className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:opacity-100" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Related Movies */}
            {detail && detail.related.length > 0 && (
              <div className="mt-12 border-t pt-8" style={{ borderColor: 'var(--line)' }}>
                <h2 className="font-display mb-5 text-xl font-bold" style={{ color: 'var(--fg)' }}>
                  Rekomendasi Terkait
                </h2>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
                  {detail.related.slice(0, 10).map((rel, idx) => (
                    <MovieCard key={rel.id} item={rel} onSelect={openMovie} index={idx} />
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
