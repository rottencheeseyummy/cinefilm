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

function isVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4;
}

function getVisibleFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

function focusElement(el: HTMLElement, scrollBlock: ScrollLogicalPosition = 'center') {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: 'smooth', block: scrollBlock, inline: 'center' });
}

function findDirectional(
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
      if (dx <= 8 || Math.abs(dy) > Math.max(cur.height, 90)) continue;
      primary = dx;
      secondary = Math.abs(dy) * 3;
    } else if (dir === 'ArrowLeft') {
      if (dx >= -8 || Math.abs(dy) > Math.max(cur.height, 90)) continue;
      primary = -dx;
      secondary = Math.abs(dy) * 3;
    } else if (dir === 'ArrowDown') {
      if (dy <= 14) continue;
      primary = dy;
      secondary = Math.abs(dx) * 0.45;
    } else if (dir === 'ArrowUp') {
      if (dy >= -14) continue;
      primary = -dy;
      secondary = Math.abs(dx) * 0.45;
    }

    const score = primary + secondary;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function detectAndroidTv(): boolean {
  try {
    if (window.AndroidTvBridge?.isTvDevice?.()) return true;
  } catch {}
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
      const inTextInput =
        tag === 'INPUT' && (document.activeElement as HTMLInputElement).type !== 'range';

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

      document.body.classList.add('tv-nav-active');

      const scope = getActiveScope();
      const active = document.activeElement as HTMLElement | null;

      // ===== 1. SPECIAL HANDLING FOR CINEMA PLAYER SCOPE =====
      if (scope.getAttribute('data-tv-scope') === 'player') {
        const topBar = scope.querySelector<HTMLElement>('[data-tv-player-bar="true"]');
        const stageFocus = scope.querySelector<HTMLElement>('[data-tv-player-stage="true"]');
        const bottomControls = scope.querySelector<HTMLElement>('[data-tv-player-controls="true"]');

        const inTopBar = Boolean(topBar && active && topBar.contains(active));
        const inBottom = Boolean(bottomControls && active && bottomControls.contains(active));

        if (!active || !scope.contains(active)) {
          e.preventDefault();
          const target = stageFocus || getVisibleFocusables(scope)[0];
          if (target) focusElement(target, 'nearest');
          return;
        }

        if (inTopBar) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            const target = stageFocus || (bottomControls ? getVisibleFocusables(bottomControls)[0] : null);
            if (target) focusElement(target, 'nearest');
            return;
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const barItems = getVisibleFocusables(topBar!);
            const idx = barItems.indexOf(active);
            const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
            if (nextIdx >= 0 && nextIdx < barItems.length) {
              e.preventDefault();
              focusElement(barItems[nextIdx], 'nearest');
            }
            return;
          }
          return;
        }

        if (inBottom) {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            const target = topBar ? getVisibleFocusables(topBar)[0] : null;
            if (target) focusElement(target, 'nearest');
            return;
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const items = getVisibleFocusables(bottomControls!);
            const idx = items.indexOf(active);
            const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
            if (nextIdx >= 0 && nextIdx < items.length) {
              e.preventDefault();
              focusElement(items[nextIdx], 'nearest');
            }
            return;
          }
          return;
        }

        const allPlayer = getVisibleFocusables(scope);
        const next = findDirectional(active, allPlayer, e.key);
        if (next) {
          e.preventDefault();
          focusElement(next, 'nearest');
        }
        return;
      }

      // ===== 2. MODAL SCOPES (DETAIL / SEARCH) =====
      if (scope !== document.body) {
        const focusables = getVisibleFocusables(scope);
        if (!focusables.length) return;
        if (!active || !scope.contains(active) || !focusables.includes(active)) {
          e.preventDefault();
          focusElement(focusables[0]);
          return;
        }
        const next = findDirectional(active, focusables, e.key);
        if (next) {
          e.preventDefault();
          focusElement(next);
        }
        return;
      }

      // ===== 3. MAIN DOCUMENT: ISOLATE FIXED HEADER FROM MAIN CONTENT =====
      const header = document.querySelector<HTMLElement>('[data-tv-header="true"]');
      const mainEl = document.querySelector<HTMLElement>('main') || document.body;
      const inHeader = Boolean(header && active && header.contains(active));

      // If focus is currently inside the fixed top navbar
      if (inHeader && header) {
        const headerItems = getVisibleFocusables(header);
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const idx = headerItems.indexOf(active!);
          const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
          if (nextIdx >= 0 && nextIdx < headerItems.length) {
            e.preventDefault();
            headerItems[nextIdx].focus({ preventScroll: true });
          }
          return;
        }
        if (e.key === 'ArrowDown') {
          const mainItems = getVisibleFocusables(mainEl);
          if (mainItems.length > 0) {
            e.preventDefault();
            focusElement(mainItems[0]);
          }
          return;
        }
        return;
      }

      // Focus is inside <main> (or not yet set)
      const mainFocusables = getVisibleFocusables(mainEl);
      if (mainFocusables.length === 0) return;

      if (!active || !mainEl.contains(active) || !mainFocusables.includes(active)) {
        e.preventDefault();
        focusElement(mainFocusables[0]);
        return;
      }

      // Inside a horizontal movie rail: keep Left/Right strictly inside the same rail!
      const currentRow = active.closest<HTMLElement>('[data-tv-row="true"]');
      if (currentRow && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const rowItems = getVisibleFocusables(currentRow);
        const idx = rowItems.indexOf(active);
        const nextIdx = e.key === 'ArrowRight' ? idx + 1 : idx - 1;
        if (nextIdx >= 0 && nextIdx < rowItems.length) {
          e.preventDefault();
          focusElement(rowItems[nextIdx]);
        }
        return;
      }

      // Vertical & grid navigation STRICTLY inside <main> first (NEVER jumps to fixed header/search bar!)
      const nextInMain = findDirectional(active, mainFocusables, e.key);
      if (nextInMain) {
        e.preventDefault();
        focusElement(nextInMain);
        return;
      }

      // Only when ArrowUp reaches the very top of <main> (no content left above!), step into top navbar
      if (e.key === 'ArrowUp' && header) {
        const activeNavBtn =
          header.querySelector<HTMLElement>('[data-tv-active-nav="true"]') ||
          getVisibleFocusables(header)[0];
        if (activeNavBtn) {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          activeNavBtn.focus({ preventScroll: true });
        }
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
