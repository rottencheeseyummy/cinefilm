import { useEffect, useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';

export function TitleBar() {
  const desktop = window.cinefilmDesktop;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    desktop.isMaximized().then(setMaximized).catch(() => {});
    return desktop.onMaximizeChange(setMaximized);
  }, [desktop]);

  if (!desktop?.isElectron) return null;

  return (
    <div
      className="drag-region fixed top-0 left-0 right-0 z-50 flex h-9 items-center justify-between border-b px-4 select-none backdrop-blur-md"
      style={{
        backgroundColor: 'var(--bg-glass)',
        borderColor: 'var(--line)',
      }}
    >
      <div className="flex items-center gap-2.5 text-xs tracking-wide" style={{ color: 'var(--fg-muted)' }}>
        <span
          className="inline-block h-2 w-2 rounded-full"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <span className="font-display font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
          CINEFILM
        </span>
        <span className="opacity-50">/</span>
        <span>Desktop Studio</span>
      </div>

      <div className="no-drag flex items-center">
        <button
          onClick={() => desktop.minimize()}
          aria-label="Minimize"
          className="flex h-9 w-11 items-center justify-center transition-colors hover:bg-[var(--surface)]"
          style={{ color: 'var(--fg-muted)' }}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => desktop.toggleMaximize().then(setMaximized)}
          aria-label="Maximize"
          className="flex h-9 w-11 items-center justify-center transition-colors hover:bg-[var(--surface)]"
          style={{ color: 'var(--fg-muted)' }}
        >
          {maximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
        </button>
        <button
          onClick={() => desktop.close()}
          aria-label="Close"
          className="flex h-9 w-11 items-center justify-center transition-colors hover:bg-[#e5484d] hover:text-white"
          style={{ color: 'var(--fg-muted)' }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
