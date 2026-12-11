import { useEffect } from 'react';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], select:not([disabled]), input:not([type="hidden"]):not([disabled]), [tabindex="0"]';

function getActiveScope(): HTMLElement {
  const scopes = ['player', 'search', 'detail'];
  for (const name of scopes) {
    const el = document.querySelector<HTMLElement>(`[data-tv-scope="${name}"]`);
    if (el) return el;
  }
  return document.body;
}

function getVisibleFocusables(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  });
}

function findNextFocusable(
  current: HTMLElement,
  candidates: HTMLElement[],
  dir: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
): HTMLElement | null {
  const cur = current.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;
    if (dir === 'ArrowRight') {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (dir === 'ArrowLeft') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (dir === 'ArrowDown') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (dir === 'ArrowUp') {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Strongly favor elements aligned along the travel axis
    const score = primary + secondary * 2.6;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function detectAndroidTv(): boolean {
  const ua = navigator.userAgent || '';
  return /Android\s+TV|GoogleTV|SMART-TV|SmartTV|AFT[A-Z]|BRAVIA|MIBOX|SHIELD|Leanback/i.test(ua);
}

export function useTvNavigation(enabled: boolean, onBack?: () => void) {
  useEffect(() => {
    const isTv = enabled || detectAndroidTv();
    if (isTv) {
      document.body.classList.add('tv-mode');
    } else {
      document.body.classList.remove('tv-mode');
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      const inTextInput = tag === 'INPUT' && (document.activeElement as HTMLInputElement).type !== 'range';

      // Remote Back key handling
      if ((e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack') && !inTextInput) {
        if (onBack) {
          e.preventDefault();
          onBack();
        }
        return;
      }

      if (
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight'
      ) {
        return;
      }

      if (inTextInput) return;

      // Enable TV focus styling immediately when user presses arrow keys on remote/keyboard
      document.body.classList.add('tv-nav-active');

      const scope = getActiveScope();
      const focusables = getVisibleFocusables(scope);
      if (focusables.length === 0) return;

      const active = document.activeElement as HTMLElement | null;
      if (!active || !scope.contains(active) || !focusables.includes(active)) {
        e.preventDefault();
        focusables[0].focus();
        focusables[0].scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        return;
      }

      const next = findNextFocusable(active, focusables, e.key);
      if (next) {
        e.preventDefault();
        next.focus();
        next.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    };

    const onPointerDown = () => {
      if (!isTv) document.body.classList.remove('tv-nav-active');
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [enabled, onBack]);
}
