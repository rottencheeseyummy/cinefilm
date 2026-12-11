import { RefreshCw, Settings, Globe } from 'lucide-react';
import { useCinema } from '../store/useCinemaStore';

interface MirrorBannerProps {
  message: string;
  onRetry: () => void;
}

export function MirrorBanner({ message, onRetry }: MirrorBannerProps) {
  const { setTab } = useCinema();

  return (
    <div
      className="mx-auto my-12 max-w-2xl rounded-2xl border p-6 md:p-8"
      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--line-strong)' }}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <Globe className="h-5 w-5" style={{ color: 'var(--accent)' }} />
        <h3 className="font-display text-lg font-bold" style={{ color: 'var(--fg)' }}>
          Koneksi ke LK21.de Terbatas di Jaringan Ini
        </h3>
      </div>

      <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
        {message}
      </p>

      <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--fg-subtle)' }}>
        LK21 sering membatasi IP datacenter/luar negeri atau memutar domain mirror. Gunakan jaringan
        lokal Indonesia / DNS 1.1.1.1, atau atur Mirror / Bridge URL kustom di menu Pengaturan.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-transform active:scale-95"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          <RefreshCw className="h-4 w-4" />
          Coba Muat Ulang
        </button>

        <button
          onClick={() => setTab('settings')}
          className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-medium transition-colors hover:border-[var(--line-strong)]"
          style={{ borderColor: 'var(--line)', color: 'var(--fg)' }}
        >
          <Settings className="h-4 w-4" />
          Buka Pengaturan Mirror
        </button>
      </div>
    </div>
  );
}
