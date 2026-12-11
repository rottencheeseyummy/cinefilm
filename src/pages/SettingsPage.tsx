import { useState } from 'react';
import { Activity, Check, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';
import { clearApiCache, probeAllMirrors } from '../services/lk21Client';
import type { MirrorStatus, ThemeId } from '../types/cinema';

const THEMES: Array<{
  id: ThemeId;
  name: string;
  desc: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'volt',
    name: 'A24 Volt',
    desc: 'Obsidian gelap pekat dengan aksen chartreuse elektrik dan garis arsitektural.',
    swatches: ['#070908', '#F3F0E8', '#D4FF3F'],
  },
  {
    id: 'paper',
    name: 'Criterion Paper',
    desc: 'Mode terang editorial bergaya monograf galeri film dengan aksen vermilion.',
    swatches: ['#F5F2EB', '#111211', '#D9381E'],
  },
  {
    id: 'cobalt',
    name: 'Midnight Cobalt',
    desc: 'Biru laut dalam ruang proyektor dengan cahaya tungsten keemasan.',
    swatches: ['#060A12', '#EEF2F7', '#F2B84B'],
  },
];

export function SettingsPage() {
  const { settings, updateSettings, showToast } = useCinema();
  const [movieMirror, setMovieMirror] = useState(settings.customMovieMirror);
  const [seriesMirror, setSeriesMirror] = useState(settings.customSeriesMirror);
  const [bridgeUrl, setBridgeUrl] = useState(settings.customBridgeUrl);
  const [probing, setProbing] = useState(false);
  const [mirrors, setMirrors] = useState<MirrorStatus[]>([]);

  const handleSaveNetwork = () => {
    updateSettings({
      customMovieMirror: movieMirror.trim(),
      customSeriesMirror: seriesMirror.trim(),
      customBridgeUrl: bridgeUrl.trim(),
    });
    showToast('Konfigurasi jaringan LK21 disimpan');
  };

  const handleProbe = async () => {
    setProbing(true);
    try {
      const res = await probeAllMirrors();
      setMirrors(res);
    } catch {
      showToast('Gagal menguji mirror');
    } finally {
      setProbing(false);
    }
  };

  const handleClearCache = () => {
    clearApiCache();
    showToast('Cache katalog dibersihkan');
  };

  return (
    <div className="mx-auto max-w-4xl px-5 pt-28 pb-28 md:px-10 md:pb-16">
      <div className="mb-10 border-b pb-6" style={{ borderColor: 'var(--line)' }}>
        <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl" style={{ color: 'var(--fg)' }}>
          Pengaturan Studio
        </h1>
        <p className="mt-1.5 text-sm" style={{ color: 'var(--fg-muted)' }}>
          Sesuaikan tampilan visual minimalis, efek proyektor 35mm, dan koneksi mirror LK21.de.
        </p>
      </div>

      {/* Theme Selector */}
      <section className="mb-12">
        <h2 className="font-display mb-4 text-lg font-bold" style={{ color: 'var(--fg)' }}>
          Tema Visual
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                onClick={() => updateSettings({ theme: t.id })}
                className="flex flex-col justify-between rounded-xl border p-4 text-left transition-all"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: active ? 'var(--accent)' : 'var(--line)',
                }}
              >
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      {t.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-5 w-5 rounded-full border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {active && (
                      <span
                        className="flex h-6 w-6 items-center justify-center rounded-full"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="font-display text-base font-bold" style={{ color: 'var(--fg)' }}>
                    {t.name}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    {t.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Experience Toggles */}
      <section className="mb-12 border-t pt-8" style={{ borderColor: 'var(--line)' }}>
        <h2 className="font-display mb-4 text-lg font-bold" style={{ color: 'var(--fg)' }}>
          Pemutaran &amp; Atmosfer
        </h2>

        <div className="divide-y rounded-xl border" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--bg-elevated)' }}>
          <ToggleRow
            label="Tekstur Film Grain 35mm"
            desc="Lapisan analog halus beropasitas rendah untuk nuansa ruang screening."
            checked={settings.filmGrain}
            onChange={(v) => updateSettings({ filmGrain: v })}
          />
          <ToggleRow
            label="Putar Otomatis Episode Berikutnya"
            desc="Langsung lanjut ke episode berikutnya saat stream HLS berakhir."
            checked={settings.autoPlayNext}
            onChange={(v) => updateSettings({ autoPlayNext: v })}
          />
        </div>
      </section>

      {/* LK21 Mirror & Bridge Settings */}
      <section className="mb-12 border-t pt-8" style={{ borderColor: 'var(--line)' }}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold" style={{ color: 'var(--fg)' }}>
              Sumber LK21.de &amp; Mirror Failover
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--fg-muted)' }}>
              Default memulai dari https://lk21.de dan mengikuti redirect mirror resmi secara otomatis.
            </p>
          </div>
          <button
            onClick={handleProbe}
            disabled={probing}
            className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors hover:border-[var(--accent)]"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
          >
            {probing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
            Uji Ping Mirror
          </button>
        </div>

        <div className="space-y-4 rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--line)' }}>
          <div>
            <label className="mb-2 block text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              Mode Sumber Katalog
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { id: 'auto' as const, label: 'Auto (LK21 + Failover)', sub: 'LK21.de utama, otomatis failover bila diblokir' },
                { id: 'lk21' as const, label: 'LK21.de Langsung', sub: 'Hanya fetch langsung dari lk21.de' },
                { id: 'global' as const, label: 'Global Cinema', sub: 'Cinemeta + 6 server (NontonGo Sub Indo, VidSrc)' },
              ].map((opt) => {
                const active = settings.sourceMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      updateSettings({ sourceMode: opt.id });
                      showToast(`Mode sumber: ${opt.label}`);
                    }}
                    className="rounded-lg border p-3 text-left transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--surface-hover)' : 'var(--surface)',
                      borderColor: active ? 'var(--accent)' : 'var(--line)',
                    }}
                  >
                    <div className="text-xs font-semibold" style={{ color: active ? 'var(--accent)' : 'var(--fg)' }}>
                      {opt.label}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              Custom Mirror Film (opsional, contoh: https://tv13.lk21official.cc)
            </label>
            <input
              type="url"
              value={movieMirror}
              onChange={(e) => setMovieMirror(e.target.value)}
              placeholder="https://lk21.de"
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              Custom Mirror Series / NontonDrama (opsional)
            </label>
            <input
              type="url"
              value={seriesMirror}
              onChange={(e) => setSeriesMirror(e.target.value)}
              placeholder="https://tv1.nontondrama.vip"
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              Custom API Bridge URL (opsional, jika memakai Cloudflare Worker LK21 sendiri)
            </label>
            <input
              type="url"
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
              placeholder="https://your-lk21-worker.workers.dev"
              className="w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--fg)' }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              onClick={handleSaveNetwork}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Simpan &amp; Terapkan
            </button>

            <button
              onClick={handleClearCache}
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-medium"
              style={{ borderColor: 'var(--line)', color: 'var(--fg-muted)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Bersihkan Cache
            </button>
          </div>
        </div>

        {/* Ping Results Table */}
        {mirrors.length > 0 && (
          <div className="mt-4 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--line)' }}>
            <table className="w-full text-left text-xs">
              <thead style={{ backgroundColor: 'var(--surface)', color: 'var(--fg-muted)' }}>
                <tr>
                  <th className="px-4 py-2.5 font-medium">Mirror</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Latensi</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {mirrors.map((m) => (
                  <tr key={m.url} style={{ backgroundColor: 'var(--bg-elevated)' }}>
                    <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg)' }}>
                      <div>{m.url}</div>
                      {m.finalUrl !== m.url && (
                        <div className="text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                          → {m.finalUrl}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className="font-semibold"
                        style={{ color: m.ok ? 'var(--accent)' : 'var(--fg-muted)' }}
                      >
                        {m.ok ? `OK (${m.status})` : m.note}
                      </span>
                    </td>
                    <td className="tabular-nums px-4 py-2.5" style={{ color: 'var(--fg-muted)' }}>
                      {m.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="border-t pt-6 text-xs" style={{ borderColor: 'var(--line)', color: 'var(--fg-subtle)' }}>
        Cinefilm v1.0.1 · Cross-Platform Windows (.exe) &amp; Android (.apk) · github.com/rottencheeseyummy
      </footer>
    </div>
  );
}

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4" style={{ borderColor: 'var(--line)' }}>
      <div>
        <div className="text-sm font-medium" style={{ color: 'var(--fg)' }}>
          {label}
        </div>
        <div className="mt-0.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
          {desc}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
        style={{ backgroundColor: checked ? 'var(--accent)' : 'var(--surface-hover)' }}
      >
        <span
          className="block h-4.5 w-4.5 rounded-full transition-transform"
          style={{
            backgroundColor: checked ? 'var(--accent-fg)' : 'var(--fg-muted)',
            transform: checked ? 'translateX(22px)' : 'translateX(3px)',
          }}
        />
      </button>
    </div>
  );
}
