import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  appendUniqueRouteTrail,
  getParentFallbackRoute,
  resolveBackNavigationPriority,
  type BackOverlayEntry,
  type UnsavedNavigationGuard,
} from './backNavigationEngine';

interface RouteViewStateMap {
  [routeKey: string]: Record<string, unknown>;
}

export interface YodhaNavigationContextValue {
  canGoBackInApp: boolean;
  routeTrail: string[];
  registerOverlay: (entry: BackOverlayEntry) => () => void;
  setUnsavedGuard: (guard: UnsavedNavigationGuard | null) => void;
  goBackSmart: () => void;
  saveRouteViewState: <T extends Record<string, unknown>>(routeKey: string, state: T) => void;
  getRouteViewState: <T extends Record<string, unknown>>(routeKey: string) => T | null;
  triggerRootExitPrompt: () => void;
}

const YodhaNavigationContext = createContext<YodhaNavigationContextValue | null>(null);

const SCROLL_CACHE_KEY = 'yodha_scroll_positions_v1';

function readScrollCache(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(SCROLL_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeScrollCache(map: Record<string, number>) {
  try {
    sessionStorage.setItem(SCROLL_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode
  }
}

export const YodhaNavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();

  const overlaysRef = useRef<BackOverlayEntry[]>([]);
  const unsavedGuardRef = useRef<UnsavedNavigationGuard | null>(null);
  const routeViewStateRef = useRef<RouteViewStateMap>({});
  const scrollCacheRef = useRef<Record<string, number>>(readScrollCache());
  const internalDepthRef = useRef<number>(0);
  const rootSentinelArmedRef = useRef<boolean>(false);
  const bypassPopGuardRef = useRef<boolean>(false);

  const [routeTrail, setRouteTrail] = useState<string[]>([location.pathname]);
  const [showExitDialog, setShowExitDialog] = useState(false);
  const [pendingUnsavedConfirm, setPendingUnsavedConfirm] = useState<{
    guard: UnsavedNavigationGuard;
    onConfirmLeave: () => void;
  } | null>(null);

  const routeKey = `${location.pathname}${location.search}`;

  // Track internal SPA navigation trail & restore saved scroll position cleanly
  useEffect(() => {
    internalDepthRef.current += 1;
    setRouteTrail((prev) => appendUniqueRouteTrail(prev, location.pathname));

    const savedScroll = scrollCacheRef.current[routeKey];
    if (typeof savedScroll === 'number' && savedScroll > 0) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedScroll, behavior: 'auto' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    // Arm a lightweight sentinel entry on root '/' so Android hardware Back shows "Exit YODHA?"
    // instead of abruptly terminating the PWA / browser tab.
    if (location.pathname === '/' && typeof window !== 'undefined') {
      const st = window.history.state as Record<string, unknown> | null;
      if (!st || !st.yodhaRootGuard) {
        try {
          window.history.pushState(
            { ...(st ?? {}), yodhaRootGuard: true },
            '',
            window.location.href
          );
          rootSentinelArmedRef.current = true;
        } catch {
          // Ignore restricted history environments
        }
      }
    }
  }, [location.pathname, routeKey]);

  // Throttled scroll position persistence per route (passive listener, zero React re-renders)
  useEffect(() => {
    let timer: number | null = null;
    const onScroll = () => {
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        scrollCacheRef.current[routeKey] = window.scrollY;
        writeScrollCache(scrollCacheRef.current);
      }, 150);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      scrollCacheRef.current[routeKey] = window.scrollY;
      writeScrollCache(scrollCacheRef.current);
      window.removeEventListener('scroll', onScroll);
    };
  }, [routeKey]);

  // Register modal / dialog / drawer onto the LIFO Back stack
  const registerOverlay = useCallback((entry: BackOverlayEntry) => {
    overlaysRef.current = [
      ...overlaysRef.current.filter((e) => e.id !== entry.id),
      entry,
    ];
    if (typeof window !== 'undefined') {
      try {
        window.history.pushState(
          { ...(window.history.state ?? {}), yodhaOverlay: entry.id },
          '',
          window.location.href
        );
      } catch {
        // Ignore history restrictions
      }
    }
    return () => {
      overlaysRef.current = overlaysRef.current.filter((e) => e.id !== entry.id);
    };
  }, []);

  const setUnsavedGuard = useCallback((guard: UnsavedNavigationGuard | null) => {
    unsavedGuardRef.current = guard;
  }, []);

  const saveRouteViewState = useCallback(
    <T extends Record<string, unknown>>(key: string, state: T) => {
      routeViewStateRef.current[key] = state;
    },
    []
  );

  const getRouteViewState = useCallback(
    <T extends Record<string, unknown>>(key: string): T | null => {
      return (routeViewStateRef.current[key] as T | undefined) ?? null;
    },
    []
  );

  // Intercept browser/Android hardware Back (popstate) for overlays, unsaved tests, and root exit guard
  useEffect(() => {
    const onPopState = () => {
      if (bypassPopGuardRef.current) {
        bypassPopGuardRef.current = false;
        return;
      }

      // 1. If any modal/drawer is open, close the topmost overlay and remain on the current route
      if (overlaysRef.current.length > 0) {
        const top = overlaysRef.current[overlaysRef.current.length - 1];
        overlaysRef.current = overlaysRef.current.slice(0, -1);
        top.onClose();
        return;
      }

      // 2. If active mock test / unsaved work guard is armed, pause navigation and ask user
      if (unsavedGuardRef.current) {
        const activeGuard = unsavedGuardRef.current;
        try {
          window.history.pushState(window.history.state, '', window.location.href);
        } catch {
          // Ignore
        }
        setPendingUnsavedConfirm({
          guard: activeGuard,
          onConfirmLeave: () => {
            unsavedGuardRef.current = null;
            setPendingUnsavedConfirm(null);
            bypassPopGuardRef.current = true;
            navigate(-1);
          },
        });
        return;
      }

      // 3. On root Home screen, intercept Back press to display "Exit YODHA?" confirmation
      if (window.location.pathname === '/' && rootSentinelArmedRef.current) {
        try {
          window.history.pushState(
            { yodhaRootGuard: true },
            '',
            window.location.href
          );
        } catch {
          // Ignore
        }
        setShowExitDialog(true);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [navigate]);

  const goBackSmart = useCallback(() => {
    const action = resolveBackNavigationPriority({
      pathname: location.pathname,
      overlays: overlaysRef.current,
      unsavedGuard: unsavedGuardRef.current,
      hasInternalHistory: internalDepthRef.current > 1,
    });

    if (action.type === 'close_overlay') {
      const top = overlaysRef.current.find((o) => o.id === action.overlayId);
      overlaysRef.current = overlaysRef.current.filter((o) => o.id !== action.overlayId);
      top?.onClose();
      return;
    }

    if (action.type === 'prompt_unsaved_guard') {
      setPendingUnsavedConfirm({
        guard: action.guard,
        onConfirmLeave: () => {
          unsavedGuardRef.current = null;
          setPendingUnsavedConfirm(null);
          if (internalDepthRef.current > 1) {
            navigate(-1);
          } else {
            navigate(getParentFallbackRoute(location.pathname));
          }
        },
      });
      return;
    }

    if (action.type === 'prompt_root_exit') {
      setShowExitDialog(true);
      return;
    }

    if (internalDepthRef.current > 1) {
      navigate(-1);
    } else {
      navigate(getParentFallbackRoute(location.pathname));
    }
  }, [location.pathname, navigate]);

  const triggerRootExitPrompt = useCallback(() => {
    setShowExitDialog(true);
  }, []);

  const handleConfirmExit = () => {
    setShowExitDialog(false);
    rootSentinelArmedRef.current = false;
    bypassPopGuardRef.current = true;
    // Let the browser/Android WebView/PWA handle native back exit cleanly
    window.history.go(-2);
  };

  const canGoBackInApp = location.pathname !== '/';

  const value = useMemo<YodhaNavigationContextValue>(
    () => ({
      canGoBackInApp,
      routeTrail,
      registerOverlay,
      setUnsavedGuard,
      goBackSmart,
      saveRouteViewState,
      getRouteViewState,
      triggerRootExitPrompt,
    }),
    [
      canGoBackInApp,
      routeTrail,
      registerOverlay,
      setUnsavedGuard,
      goBackSmart,
      saveRouteViewState,
      getRouteViewState,
      triggerRootExitPrompt,
    ]
  );

  return (
    <YodhaNavigationContext.Provider value={value}>
      {children}

      {/* Root Screen Exit Confirmation Modal (Part 9C) */}
      {showExitDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="yodha-exit-title"
          data-testid="yodha-exit-dialog"
          className="fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/30 p-5 shadow-2xl space-y-4">
            <div>
              <h2
                id="yodha-exit-title"
                className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]"
              >
                Exit YODHA?
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#B6ACA0] mt-1.5 leading-relaxed">
                All study progress, notes, and uploaded books are saved locally in your browser. Are you sure you want to leave YODHA?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowExitDialog(false)}
                className="px-4 py-2 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
              >
                Stay in YODHA
              </button>
              <button
                type="button"
                onClick={handleConfirmExit}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 text-xs font-medium text-slate-700 dark:text-[#E2D6C5] hover:bg-slate-100 dark:hover:bg-[#1E1719] cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Test / Unsaved Work Guard Modal (Part 9D) */}
      {pendingUnsavedConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="yodha-unsaved-title"
          data-testid="yodha-unsaved-guard-dialog"
          className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141012] border border-amber-300 dark:border-[#D8A84E]/40 p-5 shadow-2xl space-y-4">
            <div>
              <h2
                id="yodha-unsaved-title"
                className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6]"
              >
                {pendingUnsavedConfirm.guard.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#B6ACA0] mt-1.5 leading-relaxed">
                {pendingUnsavedConfirm.guard.message}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingUnsavedConfirm(null)}
                className="px-4 py-2 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
              >
                {pendingUnsavedConfirm.guard.stayLabel || 'Stay'}
              </button>
              <button
                type="button"
                onClick={pendingUnsavedConfirm.onConfirmLeave}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 text-xs font-medium text-slate-700 dark:text-[#E2D6C5] hover:bg-slate-100 dark:hover:bg-[#1E1719] cursor-pointer"
              >
                {pendingUnsavedConfirm.guard.leaveLabel || 'Leave Page'}
              </button>
            </div>
          </div>
        </div>
      )}
    </YodhaNavigationContext.Provider>
  );
};

export function useYodhaNavigation(): YodhaNavigationContextValue {
  const ctx = useContext(YodhaNavigationContext);
  if (!ctx) {
    throw new Error('useYodhaNavigation must be used inside YodhaNavigationProvider');
  }
  return ctx;
}

/**
 * Convenience hook for any modal, dialog, or drawer so pressing Android/Browser Back
 * closes the overlay BEFORE navigating away.
 */
export function useBackOverlay(isOpen: boolean, onClose: () => void, id: string) {
  const { registerOverlay } = useYodhaNavigation();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return registerOverlay({
      id,
      onClose: () => onCloseRef.current(),
    });
  }, [isOpen, id, registerOverlay]);
}
