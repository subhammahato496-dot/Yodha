import { YODHA_BRAND } from './yodhaMotion';

export type BackgroundImagePresetId =
  | 'official_warrior'
  | 'crimson_ember'
  | 'custom_upload'
  | 'none';

export interface BackgroundPreferences {
  presetId: BackgroundImagePresetId;
  customImageDataUrl: string | null;
  customImageName: string | null;
  // Separate calibrated opacity & overlay controls for Dark and Light themes (Part 7)
  darkImageOpacity: number; // 0.0 to 0.75
  darkOverlayStrength: number; // 0.2 to 0.95
  lightImageOpacity: number; // 0.0 to 0.65
  lightOverlayStrength: number; // 0.35 to 0.92
  updatedAt: string;
}

export const BACKGROUND_PREFS_STORAGE_KEY = 'yodha_bg_preferences_v1';

export const DEFAULT_BACKGROUND_PREFERENCES: BackgroundPreferences = {
  presetId: 'official_warrior',
  customImageDataUrl: null,
  customImageName: null,
  darkImageOpacity: 0.34,
  darkOverlayStrength: 0.72,
  lightImageOpacity: 0.24,
  lightOverlayStrength: 0.74,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 100) / 100));
}

/**
 * Validates image paths & uploaded data URLs so unsafe schemes (e.g. javascript:)
 * or broken empty strings can never corrupt background rendering.
 */
export function isValidBackgroundImageSource(src: string | null | undefined): boolean {
  if (!src || typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 6_500_000; // ~4.8MB image safety cap
  }
  return false;
}

export function sanitizeBackgroundPreferences(
  raw?: Partial<BackgroundPreferences> | null
): BackgroundPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BACKGROUND_PREFERENCES };
  }
  const allowedPresets: BackgroundImagePresetId[] = [
    'official_warrior',
    'crimson_ember',
    'custom_upload',
    'none',
  ];
  const presetId: BackgroundImagePresetId = allowedPresets.includes(
    raw.presetId as BackgroundImagePresetId
  )
    ? (raw.presetId as BackgroundImagePresetId)
    : DEFAULT_BACKGROUND_PREFERENCES.presetId;

  const validCustom = isValidBackgroundImageSource(raw.customImageDataUrl)
    ? (raw.customImageDataUrl as string)
    : null;

  return {
    presetId: presetId === 'custom_upload' && !validCustom ? 'official_warrior' : presetId,
    customImageDataUrl: validCustom,
    customImageName:
      validCustom && typeof raw.customImageName === 'string'
        ? raw.customImageName.slice(0, 120)
        : null,
    darkImageOpacity: clampNumber(
      raw.darkImageOpacity,
      0,
      0.75,
      DEFAULT_BACKGROUND_PREFERENCES.darkImageOpacity
    ),
    darkOverlayStrength: clampNumber(
      raw.darkOverlayStrength,
      0.2,
      0.95,
      DEFAULT_BACKGROUND_PREFERENCES.darkOverlayStrength
    ),
    lightImageOpacity: clampNumber(
      raw.lightImageOpacity,
      0,
      0.65,
      DEFAULT_BACKGROUND_PREFERENCES.lightImageOpacity
    ),
    lightOverlayStrength: clampNumber(
      raw.lightOverlayStrength,
      0.35,
      0.92,
      DEFAULT_BACKGROUND_PREFERENCES.lightOverlayStrength
    ),
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.length > 0
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

/**
 * Loads background preferences strictly from their dedicated storage key,
 * independent of theme changes.
 */
export function loadBackgroundPreferencesFromStorage(): BackgroundPreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_BACKGROUND_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(BACKGROUND_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BACKGROUND_PREFERENCES };
    return sanitizeBackgroundPreferences(JSON.parse(raw) as Partial<BackgroundPreferences>);
  } catch {
    return { ...DEFAULT_BACKGROUND_PREFERENCES };
  }
}

export function saveBackgroundPreferencesToStorage(prefs: BackgroundPreferences): BackgroundPreferences {
  const clean = sanitizeBackgroundPreferences({
    ...prefs,
    updatedAt: new Date().toISOString(),
  });
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(BACKGROUND_PREFS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // If localStorage quota is exceeded (very large image), callers still persist in IndexedDB
    }
  }
  return clean;
}

/**
 * Resolves the active image URL and calibrated opacity/overlay for either Dark or Light theme.
 * Never resets when switching themes!
 */
export function resolveActiveBackgroundSurface(params: {
  prefs: BackgroundPreferences;
  isDark: boolean;
  isMobile: boolean;
  routeArtworkScale: number; // 0..1 from RouteAtmosphereProfile (e.g. 0 on Test Centre)
  imageFailed?: boolean;
}): {
  imageSrc: string | null;
  imageOpacity: number;
  overlayGradient: string;
} {
  const { prefs, isDark, isMobile, routeArtworkScale, imageFailed } = params;

  let imageSrc: string | null = null;
  if (!imageFailed && prefs.presetId !== 'none') {
    if (prefs.presetId === 'custom_upload' && isValidBackgroundImageSource(prefs.customImageDataUrl)) {
      imageSrc = prefs.customImageDataUrl;
    } else if (prefs.presetId === 'official_warrior' || prefs.presetId === 'crimson_ember') {
      imageSrc = isMobile ? YODHA_BRAND.assets.warriorMobile : YODHA_BRAND.assets.warriorDesktop;
    }
  }

  // On calm study / test centre (routeArtworkScale === 0), suppress image cleanly without losing saved preference
  const baseOpacity = isDark ? prefs.darkImageOpacity : prefs.lightImageOpacity;
  const normalizedScale = Math.max(0, Math.min(1, routeArtworkScale));
  const imageOpacity = imageSrc ? Math.round(baseOpacity * normalizedScale * 1000) / 1000 : 0;

  const overlayStrength = isDark ? prefs.darkOverlayStrength : prefs.lightOverlayStrength;
  const overlayGradient = isDark
    ? `radial-gradient(circle at 82% 22%, rgba(14,8,9,${(overlayStrength * 0.68).toFixed(2)}) 0%, rgba(8,6,7,${Math.min(0.95, overlayStrength + 0.08).toFixed(2)}) 58%, rgba(6,5,6,${Math.min(0.98, overlayStrength + 0.18).toFixed(2)}) 100%)`
    : `linear-gradient(180deg, rgba(250,246,240,${Math.max(0.45, overlayStrength - 0.08).toFixed(2)}) 0%, rgba(246,239,229,${Math.min(0.94, overlayStrength + 0.04).toFixed(2)}) 100%)`;

  return {
    imageSrc,
    imageOpacity,
    overlayGradient,
  };
}
