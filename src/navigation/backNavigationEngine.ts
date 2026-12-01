export interface BackOverlayEntry {
  id: string;
  label?: string;
  onClose: () => void;
}

export interface UnsavedNavigationGuard {
  id: string;
  title: string;
  message: string;
  stayLabel?: string;
  leaveLabel?: string;
}

export type BackResolutionAction =
  | { type: 'close_overlay'; overlayId: string }
  | { type: 'prompt_unsaved_guard'; guard: UnsavedNavigationGuard }
  | { type: 'prompt_root_exit' }
  | { type: 'navigate_back' };

/**
 * Pure priority resolver for Android hardware/system Back and in-app Back button:
 * 1. Close topmost open modal / dialog / drawer (LIFO).
 * 2. Protect active mock test or unsaved work with explicit confirmation.
 * 3. On root Home screen ('/'), show "Exit YODHA?" confirmation instead of exiting silently.
 * 4. Otherwise navigate back to previous screen in router history.
 */
export function resolveBackNavigationPriority(params: {
  pathname: string;
  overlays: BackOverlayEntry[];
  unsavedGuard: UnsavedNavigationGuard | null;
  hasInternalHistory: boolean;
}): BackResolutionAction {
  const { pathname, overlays, unsavedGuard } = params;

  if (overlays.length > 0) {
    const top = overlays[overlays.length - 1];
    return { type: 'close_overlay', overlayId: top.id };
  }

  if (unsavedGuard) {
    return { type: 'prompt_unsaved_guard', guard: unsavedGuard };
  }

  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/') {
    return { type: 'prompt_root_exit' };
  }

  return { type: 'navigate_back' };
}

/**
 * Computes sensible fallback parent route if a user lands directly on a deep link
 * (e.g. opened /question/123 directly without prior browser history).
 */
export function getParentFallbackRoute(pathname: string): string {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p.startsWith('/question/')) return '/bank';
  if (p.startsWith('/practice/')) return '/bank';
  if (p === '/verification-centre') return '/book-intelligence';
  if (p === '/targets') return '/progress';
  if (p === '/ai-providers') return '/ai-chat';
  if (p === '/') return '/';
  return '/';
}

/**
 * Deduplicates consecutive identical route keys in the internal breadcrumb trail.
 */
export function appendUniqueRouteTrail(trail: string[], nextRouteKey: string, maxLen = 40): string[] {
  if (!nextRouteKey) return trail;
  if (trail.length > 0 && trail[trail.length - 1] === nextRouteKey) {
    return trail;
  }
  const next = [...trail, nextRouteKey];
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}
