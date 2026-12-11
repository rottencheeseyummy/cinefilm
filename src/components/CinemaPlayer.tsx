import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [subUrl, setSubUrl] = useState<string | null>(null);
  const [subName, setSubName] = useState<string>('');
  const [controlsVisible, setControlsVisible] = useState(true);
  const [streamError, setStreamError] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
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

  // Next episode finder for Series
  const nextEpisode = useMemo(() => {
    if (!playback?.episode || !playback.detail.episodes.length) return null;
    const idx = playback.detail.episodes.findIndex((e) => e.url === playback.episode?.url);
    if (idx >= 0 && idx + 1 < playback.detail.episodes.length) {
      return playback.detail.episodes[idx + 1];
    }
    return null;
  }, [playback]);

  // Reset server index on media change
  useEffect(() => {
    setServerIdx(0);
    setStreamError('');
  }, [playback?.detail.finalUrl]);

  // Record entry in Watch History immediately upon starting playback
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

  // Initialize HLS.js when active server is direct HLS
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
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls?.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls?.recoverMediaError();
        } else {
          setStreamError('Stream HLS gagal dimuat. Coba pilih server lain di atas.');
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = resolved.url;
      video.addEventListener('loadedmetadata', onReady, { once: true });
    }

    return () => {
      hls?.destroy();
    };
  }, [resolved?.mode, resolved?.url]);

  // Sync playback rate
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  // Keyboard shortcuts for HLS player
  useEffect(() => {
    if (!playback) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          stopPlayback();
        }
        return;
      }
      const v = videoRef.current;
      if (!v) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (v.paused) {
          v.play().catch(() => {});
          setPlaying(true);
        } else {
          v.pause();
          setPlaying(false);
        }
      } else if (e.key === 'ArrowRight') {
        v.currentTime = Math.min(v.duration || 0, v.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        v.currentTime = Math.max(0, v.currentTime - 10);
      } else if (e.key.toLowerCase() === 'm') {
        v.muted = !v.muted;
        setMuted(v.muted);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playback, stopPlayback]);

  // Clean up subtitle object URL
  useEffect(() => {
    return () => {
      if (subUrl) URL.revokeObjectURL(subUrl);
    };
  }, [subUrl]);

  if (!playback) return null;

  const pokeControls = () => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3200);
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
      startPlayback(
        playback.item,
        { ...nextDetail, episodes: playback.detail.episodes },
        nextEpisode
      );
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
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseMove={pokeControls}
      className="fixed inset-0 z-[70] flex flex-col bg-black text-white select-none"
    >
      {/* Top Bar: Title + Server Switcher */}
      <div
        className={`z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/85 px-4 py-3 backdrop-blur-md transition-opacity duration-300 ${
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
              {playback.episode ? `${playback.episode.label} · ${playback.episode.title}` : 'LK21 Stream'}
            </div>
          </div>
        </div>

        {/* Server Switcher */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Server className="mr-1 hidden h-3.5 w-3.5 text-white/50 sm:block" />
          {servers.map((srv, idx) => (
            <button
              key={`${srv.url}-${idx}`}
              onClick={() => setServerIdx(idx)}
              className="rounded-full px-3 py-1 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: idx === serverIdx ? 'var(--accent)' : 'rgba(255,255,255,0.08)',
                color: idx === serverIdx ? 'var(--accent-fg)' : '#ffffff',
              }}
            >
              {srv.label}
              {srv.mode === 'hls' ? ' · HLS' : ''}
            </button>
          ))}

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
              title="Buka Player Eksternal"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Video Stage */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {!resolved ? (
          <div className="text-center text-sm text-white/60">Tidak ada server stream tersedia.</div>
        ) : resolved.mode === 'external' ? (
          <div className="flex max-w-md flex-col items-center gap-4 px-6 text-center">
            <p className="text-sm text-white/75">
              Server ini membatasi pemutaran tertanam. Gunakan server lain di atas atau buka langsung di browser.
            </p>
            <button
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
              onClick={() => {
                const v = videoRef.current;
                if (!v) return;
                if (v.paused) v.play().catch(() => {});
                else v.pause();
              }}
              className="h-full w-full object-contain"
            >
              {subUrl && (
                <track kind="subtitles" label={subName || 'Subtitle'} srcLang="id" src={subUrl} default />
              )}
            </video>

            {streamError && (
              <div className="absolute top-6 left-1/2 -translate-x-1/2 rounded-full bg-black/85 px-4 py-2 text-xs text-white/90 border border-white/15">
                {streamError}
              </div>
            )}

            {/* Custom Minimalist HLS Controls */}
            <div
              className={`absolute right-0 bottom-0 left-0 z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-5 pt-12 pb-5 transition-opacity duration-300 ${
                controlsVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {/* Scrubber */}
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
                    onClick={() => {
                      const v = videoRef.current;
                      if (!v) return;
                      if (v.paused) v.play().catch(() => {});
                      else v.pause();
                    }}
                    className="flex h-10 w-10 items-center justify-center rounded-full"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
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
                  <input
                    ref={subInputRef}
                    type="file"
                    accept=".srt,.vtt"
                    onChange={handleSubtitleUpload}
                    className="hidden"
                  />
                  <button
                    onClick={() => subInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
                    title="Muat subtitle .srt / .vtt"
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
                        if (document.pictureInPictureElement) {
                          document.exitPictureInPicture().catch(() => {});
                        } else {
                          videoRef.current?.requestPictureInPicture().catch(() => {});
                        }
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                      title="Picture-in-Picture"
                    >
                      <PictureInPicture2 className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    onClick={toggleFullscreen}
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"
                    title="Layar Penuh"
                  >
                    {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <iframe
            key={resolved.url}
            src={resolved.url}
            title={playback.detail.title}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="no-referrer"
            className="h-full w-full border-0 bg-black"
          />
        )}
      </div>
    </motion.div>
  );
}
