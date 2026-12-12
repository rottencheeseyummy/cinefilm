import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Subtitles,
  Volume2,
  VolumeX,
  PictureInPicture2,
  SkipForward,
  Server,
  RefreshCw,
  Loader2,
  EyeOff,
  Eye,
} from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';
import { fetchMovieDetail, getStreamUrlForPlayer } from '../services/lk21Client';
import { srtToVtt } from '../services/subtitle';
import type { ServerOption } from '../types/cinema';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function CinemaPlayer() {
  const { playback, stopPlayback, startPlayback, recordProgress, history, settings, showToast } = useCinema();
  const [serverIdx, setServerIdx] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [subUrl, setSubUrl] = useState<string | null>(null);
  const [subName, setSubName] = useState<string>('');
  const [controlsVisible, setControlsVisible] = useState(true);
  const [barsHidden, setBarsHidden] = useState(false);
  const [streamError, setStreamError] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const primaryPlayBtnRef = useRef<HTMLButtonElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);
  const hideTimerRef = useRef<number | null>(null);

  const servers: ServerOption[] = useMemo(() => {
    if (!playback) return [];
    if (playback.detail.servers.length > 0) return playback.detail.servers;
    if (playback.detail.iframeSrc) {
      return [
        {
          label: 'Primary Server',
          url: playback.detail.iframeSrc,
          resolvedUrl: playback.detail.iframeSrc,
          mode: 'direct-iframe',
          valid: true,
        },
      ];
    }
    return [];
  }, [playback]);

  const activeServer = servers[serverIdx] || servers[0];
  const resolved = useMemo(
    () => (activeServer ? getStreamUrlForPlayer(activeServer) : null),
    [activeServer]
  );

  const nextEpisode = useMemo(() => {
    if (!playback?.episode || !playback.detail.episodes.length) return null;
    const idx = playback.detail.episodes.findIndex((e) => e.url === playback.episode?.url);
    if (idx >= 0 && idx + 1 < playback.detail.episodes.length) {
      return playback.detail.episodes[idx + 1];
    }
    return null;
  }, [playback]);

  // Trigger a real hardware tap/click inside the embedded iframe at relative (rx, ry)
  const tapIframeAt = useCallback((rx = 0.5, ry = 0.5) => {
    const el = iframeRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = rect.left + rect.width * rx;
    const py = rect.top + rect.height * ry;

    if (window.AndroidTvBridge?.tapNormalized) {
      const nx = px / Math.max(1, window.innerWidth);
      const ny = py / Math.max(1, window.innerHeight);
      window.AndroidTvBridge.tapNormalized(nx, ny);
      return;
    }
    if (window.cinefilmDesktop?.clickAt) {
      window.cinefilmDesktop.clickAt(px, py).catch(() => {});
      return;
    }
    el.focus();
  }, []);

  const handleTogglePlayPause = useCallback(() => {
    if (resolved?.mode === 'hls') {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) {
        v.play().catch(() => {});
        setPlaying(true);
      } else {
        v.pause();
        setPlaying(false);
      }
      return;
    }
    if (resolved?.mode === 'iframe') {
      tapIframeAt(0.5, 0.5);
      setPlaying((p) => !p);
    }
  }, [resolved?.mode, tapIframeAt]);

  useEffect(() => {
    setServerIdx(0);
    setReloadNonce(0);
    setStreamError('');
    setIframeLoaded(false);
    setBarsHidden(false);
  }, [playback?.detail.finalUrl]);

  // Auto-focus primary Play/Pause button when player opens so TV Remote is never stuck in top bar
  useEffect(() => {
    if (!playback) return;
    const t = window.setTimeout(() => {
      primaryPlayBtnRef.current?.focus({ preventScroll: true });
    }, 180);
    return () => window.clearTimeout(t);
  }, [playback?.detail.finalUrl, serverIdx]);

  useEffect(() => {
    setIframeLoaded(false);
  }, [serverIdx, reloadNonce]);

  useEffect(() => {
    if (!playback) return;
    recordProgress({
      item: playback.item,
      episodeUrl: playback.episode?.url,
      episodeLabel: playback.episode?.label,
      currentTime: 0,
      duration: 0,
      updatedAt: Date.now(),
    });
  }, [playback, recordProgress]);

  useEffect(() => {
    if (!resolved || resolved.mode !== 'hls' || !videoRef.current) return;
    const video = videoRef.current;
    let hls: Hls | null = null;
    setStreamError('');

    const savedEntry = history.find(
      (h) =>
        h.item.id === playback?.item.id &&
        (!playback?.episode || h.episodeUrl === playback.episode.url)
    );

    const onReady = () => {
      if (savedEntry && savedEntry.currentTime > 15) {
        video.currentTime = savedEntry.currentTime;
      }
      video.play().catch(() => setPlaying(false));
    };

    if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 35, enableWorker: true });
      hls.loadSource(resolved.url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, onReady);
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls?.startLoad();
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls?.recoverMediaError();
        else setStreamError('Stream HLS gagal dimuat. Silakan pilih server lain di atas.');
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = resolved.url;
      video.addEventListener('loadedmetadata', onReady, { once: true });
    }

    return () => {
      hls?.destroy();
    };
  }, [resolved?.mode, resolved?.url]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (!playback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else stopPlayback();
        return;
      }
      if (barsHidden && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        setBarsHidden(false);
        return;
      }
      if (e.key === 'MediaPlayPause' || (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON')) {
        e.preventDefault();
        handleTogglePlayPause();
        return;
      }
      const v = videoRef.current;
      if (!v) return;
      if (e.key === 'MediaFastForward') {
        v.currentTime = Math.min(v.duration || 0, v.currentTime + 15);
      } else if (e.key === 'MediaRewind') {
        v.currentTime = Math.max(0, v.currentTime - 15);
      } else if (e.key.toLowerCase() === 'm') {
        v.muted = !v.muted;
        setMuted(v.muted);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playback, stopPlayback, barsHidden, handleTogglePlayPause]);

  useEffect(() => {
    return () => {
      if (subUrl) URL.revokeObjectURL(subUrl);
    };
  }, [subUrl]);

  if (!playback) return null;

  const pokeControls = () => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3600);
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      setFullscreen(false);
    } else {
      await containerRef.current.requestFullscreen().catch(() => {});
      setFullscreen(true);
    }
  };

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const vtt = srtToVtt(text);
    if (subUrl) URL.revokeObjectURL(subUrl);
    const blobUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    setSubUrl(blobUrl);
    setSubName(file.name);
    showToast(`Subtitle dimuat: ${file.name}`);
  };

  const handlePlayNext = async () => {
    if (!nextEpisode) return;
    try {
      const nextDetail = await fetchMovieDetail(nextEpisode.url);
      startPlayback(playback.item, { ...nextDetail, episodes: playback.detail.episodes }, nextEpisode);
    } catch {
      showToast('Gagal memuat episode berikutnya');
    }
  };

  const openExternal = (u: string) => {
    if (window.cinefilmDesktop?.openExternal) {
      window.cinefilmDesktop.openExternal(u);
    } else {
      window.open(u, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <motion.div
      ref={containerRef}
      data-tv-scope="player"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseMove={pokeControls}
      className="fixed inset-0 z-[70] flex flex-col bg-black text-white select-none"
    >
      {/* Top Bar: Title + Multi-Server Switcher */}
      {!barsHidden && (
        <div
          data-tv-player-bar="true"
          className={`z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-black/92 px-4 py-2.5 backdrop-blur-md transition-opacity duration-300 ${
            resolved?.mode === 'hls' && !controlsVisible ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={stopPlayback}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 transition-colors hover:bg-white/15"
              aria-label="Kembali"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="font-display truncate text-sm font-bold md:text-base">
                {playback.detail.title}
              </div>
              <div className="text-xs text-white/60">
                {playback.episode ? `${playback.episode.label} · ${playback.episode.title}` : activeServer?.label || 'Stream'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Server className="mr-1 hidden h-3.5 w-3.5 text-white/50 sm:block" />
            {servers.map((srv, idx) => (
              <button
                key={`${srv.url}-${idx}`}
                onClick={() => setServerIdx(idx)}
                className="rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: idx === serverIdx ? 'var(--accent)' : 'rgba(255,255,255,0.1)',
                  color: idx === serverIdx ? 'var(--accent-fg)' : '#ffffff',
                }}
              >
                {srv.label}
                {srv.mode === 'hls' ? ' · HLS' : ''}
              </button>
            ))}

            {resolved?.mode === 'iframe' && (
              <button
                onClick={() => setReloadNonce((n) => n + 1)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 hover:bg-white/10"
                title="Muat ulang player"
                aria-label="Muat ulang player"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            )}

            {nextEpisode && (
              <button
                onClick={handlePlayNext}
                className="inline-flex items-center gap-1 rounded-full border border-white/20 px-3 py-1 text-xs font-medium hover:bg-white/10"
              >
                <SkipForward className="h-3.5 w-3.5" />
                {nextEpisode.label}
              </button>
            )}

            {activeServer && (
              <button
                onClick={() => openExternal(activeServer.resolvedUrl || activeServer.url)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 hover:bg-white/10"
                title="Buka di Browser Eksternal"
                aria-label="Buka di Browser Eksternal"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Video Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {!resolved ? (
          <div className="text-center text-sm text-white/60">Tidak ada server stream tersedia.</div>
        ) : resolved.mode === 'external' ? (
          <div className="flex max-w-md flex-col items-center gap-4 px-6 text-center">
            <p className="text-sm text-white/75">
              Server ini membatasi pemutaran tertanam. Pilih server lain di atas atau buka langsung di browser.
            </p>
            <button
              ref={primaryPlayBtnRef}
              data-tv-player-stage="true"
              onClick={() => openExternal(resolved.url)}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              Buka Direct Player <ExternalLink className="h-4 w-4" />
            </button>
          </div>
        ) : resolved.mode === 'hls' ? (
          <>
            <video
              ref={videoRef}
              playsInline
              crossOrigin="anonymous"
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setCurrentTime(v.currentTime);
                setDuration(v.duration || 0);
                if (Math.floor(v.currentTime) % 10 === 0 && v.duration > 30) {
                  recordProgress({
                    item: playback.item,
                    episodeUrl: playback.episode?.url,
                    episodeLabel: playback.episode?.label,
                    currentTime: v.currentTime,
                    duration: v.duration,
                    updatedAt: Date.now(),
                  });
                }
              }}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                if (settings.autoPlayNext && nextEpisode) handlePlayNext();
              }}
              onClick={handleTogglePlayPause}
              className="h-full w-full object-contain"
            >
              {subUrl && (
                <track kind="subtitles" label={subName || 'Subtitle'} srcLang="id" src={subUrl} default />
              )}
            </video>

            {streamError && (
              <div className="absolute top-6 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/85 px-4 py-2 text-xs text-white/90">
                {streamError}
              </div>
            )}

            <div
              data-tv-player-controls="true"
              className={`absolute right-0 bottom-0 left-0 z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-5 pt-12 pb-5 transition-opacity duration-300 ${
                controlsVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="mb-3 flex items-center gap-3">
                <span className="tabular-nums text-xs text-white/80">{formatTime(currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    if (videoRef.current) videoRef.current.currentTime = t;
                    setCurrentTime(t);
                  }}
                  className="h-1 flex-1 cursor-pointer accent-[var(--accent)]"
                />
                <span className="tabular-nums text-xs text-white/60">{formatTime(duration)}</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    ref={primaryPlayBtnRef}
                    data-tv-player-stage="true"
                    onClick={handleTogglePlayPause}
                    className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-bold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                    <span>{playing ? 'Jeda' : 'Putar'}</span>
                  </button>
                  <button
                    onClick={() => {
                      if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                    title="-10 detik"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (videoRef.current) videoRef.current.currentTime += 10;
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                    title="+10 detik"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (!videoRef.current) return;
                      videoRef.current.muted = !videoRef.current.muted;
                      setMuted(videoRef.current.muted);
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input ref={subInputRef} type="file" accept=".srt,.vtt" onChange={handleSubtitleUpload} className="hidden" />
                  <button
                    onClick={() => subInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{subName ? 'Sub Aktif' : 'Subtitle'}</span>
                  </button>
                  <button
                    onClick={() => setSpeed((s) => (s >= 2 ? 0.75 : Number((s + 0.25).toFixed(2))))}
                    className="tabular-nums rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
                  >
                    {speed}x
                  </button>
                  {'pictureInPictureEnabled' in document && (
                    <button
                      onClick={() => {
                        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
                        else videoRef.current?.requestPictureInPicture().catch(() => {});
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                    </button>
                  )}
                  <button onClick={toggleFullscreen} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10">
                    {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="relative h-full w-full bg-black">
            {!iframeLoaded && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85">
                <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'var(--accent)' }} />
                <div className="text-xs text-white/75">
                  Memuat {activeServer?.label || 'player'}...
                </div>
                {servers.length > 1 && (
                  <div className="text-[11px] text-white/45">
                    Tekan Panah Atas untuk ganti server jika lambat
                  </div>
                )}
              </div>
            )}

            <iframe
              ref={iframeRef}
              key={`${resolved.url}-${reloadNonce}`}
              src={resolved.url}
              title={playback.detail.title}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture; accelerometer; gyroscope"
              allowFullScreen
              onLoad={() => setIframeLoaded(true)}
              className="h-full w-full border-0 bg-black"
            />
          </div>
        )}
      </div>

      {/* Bottom TV Remote Control Bar for Iframe Embed Players (never stuck in top navbar!) */}
      {resolved?.mode === 'iframe' && (
        <div
          data-tv-player-controls="true"
          className="z-20 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/92 px-4 py-2.5 backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={primaryPlayBtnRef}
              data-tv-player-stage="true"
              onClick={handleTogglePlayPause}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-transform active:scale-95"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>Putar / Jeda (OK)</span>
            </button>

            <button
              onClick={() => tapIframeAt(0.25, 0.5)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium hover:bg-white/15"
              title="Tap sisi kiri video"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Mundur</span>
            </button>

            <button
              onClick={() => tapIframeAt(0.75, 0.5)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium hover:bg-white/15"
              title="Tap sisi kanan video"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Maju</span>
            </button>

            <button
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium hover:bg-white/15"
            >
              {fullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
              <span>Layar Penuh</span>
            </button>

            <button
              onClick={() => setBarsHidden((b) => !b)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium hover:bg-white/15"
            >
              {barsHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>{barsHidden ? 'Tampilkan Atas' : 'Sembunyikan Atas'}</span>
            </button>
          </div>

          <span className="hidden text-[11px] text-white/45 md:inline">
            Panah Atas: Ganti Server · OK: Putar / Jeda · Back: Keluar
          </span>
        </div>
      )}
    </motion.div>
  );
}
