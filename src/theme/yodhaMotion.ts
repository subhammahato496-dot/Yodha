export type AnimationQuality = 'ultra' | 'high' | 'balanced' | 'low' | 'off';
export type ParticleDensity = 'low' | 'medium' | 'high' | 'ultra';

export type VisualEnvironment =
  | 'cinematic_home'
  | 'focused_study'
  | 'futuristic_studio';

export interface YodhaAnimationSettings {
  quality: AnimationQuality;
  particleDensity: ParticleDensity;
  goldenParticles: boolean;
  embers: boolean;
  backgroundMovement: boolean;
  parallax: boolean;
  glow: boolean;
  pageTransitions: boolean;
  animatedSplash: boolean;
  reducedMotion: boolean;
  batterySaver: boolean;
  lowPerformanceMode: boolean;
  staticBackground: boolean;
}

export interface DeviceCapabilityProfile {
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
  prefersReducedMotion?: boolean;
  isMobileViewport?: boolean;
}

export interface EffectiveMotionConfig {
  effectiveQuality: AnimationQuality;
  effectiveParticleDensity: ParticleDensity | 'off';
  autoDowngraded: boolean;
  autoDowngradeReason: string | null;
  particleCount: number;
  dustCount: number;
  emberCount: number;
  enableBackgroundMovement: boolean;
  enableParallax: boolean;
  parallaxMaxPx: number;
  enableGlow: boolean;
  enablePageTransitions: boolean;
  enableAnimatedSplash: boolean;
  targetFps: number;
  staticBackground: boolean;
}

export const YODHA_BRAND = {
  name: 'YODHA',
  hindi: 'योद्धा',
  tagline: 'I AM A WARRIOR.',
  motto: 'STRENGTH THROUGH DISCIPLINE · INTELLIGENCE THROUGH LEARNING · EXCELLENCE THROUGH PRACTICE',
  assets: {
    // Official master assets preserved intact
    masterWarrior: '/assets/aistudio/1795936308965_4304eb8a.png',
    masterLogo: '/assets/aistudio/1795937154273_4906b720.png',
    // Optimised responsive variants created directly from the official masters
    logoLockup: '/assets/yodha/yodha-logo-lockup.webp',
    logoLockupSm: '/assets/yodha/yodha-logo-lockup-sm.webp',
    lionMark: '/assets/yodha/yodha-lion-mark.webp',
    warriorDesktop: '/assets/yodha/warrior-artwork-desktop.webp',
    warriorMobile: '/assets/yodha/warrior-artwork-mobile.webp',
  },
} as const;

export const YODHA_DESIGN_TOKENS = {
  colors: {
    richBlack: '#070607',
    obsidianSurface: '#0E0B0C',
    darkCharcoal: '#151113',
    elevatedCharcoal: '#1E181B',
    deepCrimson: '#9E1B1B',
    crimsonHover: '#B92323',
    burntOrange: '#D9531E',
    antiqueGold: '#D8A84E',
    brightGold: '#F2C96B',
    warmIvory: '#F4EFE6',
    mutedIvory: '#B6ACA0',
    subtleAmber: '#C87D2F',
  },
  fonts: {
    display: "'Cinzel', 'Noto Serif Devanagari', Georgia, serif",
    hindi: "'Noto Serif Devanagari', 'Cinzel', serif",
    sans: "'Plus Jakarta Sans', 'Noto Serif Devanagari', system-ui, -apple-system, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
} as const;

export const DEFAULT_YODHA_ANIMATION_SETTINGS: YodhaAnimationSettings = {
  quality: 'high',
  particleDensity: 'high',
  goldenParticles: true,
  embers: true,
  backgroundMovement: true,
  parallax: true,
  glow: true,
  pageTransitions: true,
  animatedSplash: true,
  reducedMotion: false,
  batterySaver: false,
  lowPerformanceMode: false,
  staticBackground: false,
};

const QUALITY_PRESETS: Record<
  AnimationQuality,
  { parallaxPx: number; fps: number; densityCap: ParticleDensity | 'off' }
> = {
  ultra: { parallaxPx: 14, fps: 60, densityCap: 'ultra' },
  high: { parallaxPx: 11, fps: 60, densityCap: 'ultra' },
  balanced: { parallaxPx: 8, fps: 50, densityCap: 'high' },
  low: { parallaxPx: 0, fps: 30, densityCap: 'low' },
  off: { parallaxPx: 0, fps: 0, densityCap: 'off' },
};

const DENSITY_BUDGETS: Record<
  ParticleDensity,
  { particles: number; dust: number; embers: number }
> = {
  low: { particles: 18, dust: 10, embers: 5 },
  medium: { particles: 40, dust: 22, embers: 12 },
  high: { particles: 64, dust: 34, embers: 19 },
  ultra: { particles: 96, dust: 52, embers: 28 },
};

const DENSITY_ORDER: ParticleDensity[] = ['low', 'medium', 'high', 'ultra'];

function minDensity(a: ParticleDensity, b: ParticleDensity): ParticleDensity {
  return DENSITY_ORDER.indexOf(a) <= DENSITY_ORDER.indexOf(b) ? a : b;
}

export function mergeAnimationSettings(
  partial?: Partial<YodhaAnimationSettings> | null
): YodhaAnimationSettings {
  return {
    ...DEFAULT_YODHA_ANIMATION_SETTINGS,
    ...(partial ?? {}),
  };
}

/**
 * Resolves user appearance/animation preferences together with real device capabilities
 * so lower-end Android devices never stall, overheat, or drain battery.
 */
export function resolveEffectiveMotionConfig(
  rawSettings?: Partial<YodhaAnimationSettings> | null,
  device: DeviceCapabilityProfile = {}
): EffectiveMotionConfig {
  const s = mergeAnimationSettings(rawSettings);

  // Hard accessibility / off stops
  if (s.reducedMotion || device.prefersReducedMotion || s.quality === 'off') {
    return {
      effectiveQuality: 'off',
      effectiveParticleDensity: 'off',
      autoDowngraded: Boolean(device.prefersReducedMotion && !s.reducedMotion),
      autoDowngradeReason:
        device.prefersReducedMotion && !s.reducedMotion
          ? 'System prefers-reduced-motion active'
          : null,
      particleCount: 0,
      dustCount: 0,
      emberCount: 0,
      enableBackgroundMovement: false,
      enableParallax: false,
      parallaxMaxPx: 0,
      enableGlow: false,
      enablePageTransitions: false,
      enableAnimatedSplash: false,
      targetFps: 0,
      staticBackground: true,
    };
  }

  let effectiveQuality: AnimationQuality = s.quality;
  let effectiveDensity: ParticleDensity = s.particleDensity;
  let autoDowngraded = false;
  let autoDowngradeReason: string | null = null;

  // Automatic weak-device protection (Android budget devices: <=4 cores or <=4 GB RAM)
  const lowCores =
    typeof device.hardwareConcurrency === 'number' &&
    device.hardwareConcurrency > 0 &&
    device.hardwareConcurrency <= 4;
  const lowRam =
    typeof device.deviceMemoryGb === 'number' &&
    device.deviceMemoryGb > 0 &&
    device.deviceMemoryGb <= 4;

  if (s.lowPerformanceMode || s.batterySaver) {
    effectiveQuality = 'low';
    effectiveDensity = 'low';
    autoDowngraded = s.quality !== 'low' || s.particleDensity !== 'low';
    autoDowngradeReason = s.batterySaver
      ? 'Battery Saver active'
      : 'Low Performance Mode active';
  } else if ((lowCores || lowRam) && (effectiveQuality === 'ultra' || effectiveQuality === 'high')) {
    effectiveQuality = 'balanced';
    effectiveDensity = minDensity(effectiveDensity, 'medium');
    autoDowngraded = true;
    autoDowngradeReason = 'Auto-balanced for mobile/low-memory hardware';
  }

  const preset = QUALITY_PRESETS[effectiveQuality];
  if (preset.densityCap !== 'off') {
    effectiveDensity = minDensity(effectiveDensity, preset.densityCap);
  }
  const budget = DENSITY_BUDGETS[effectiveDensity];
  const mobileScale = device.isMobileViewport ? 0.68 : 1;
  const staticBg = s.staticBackground || s.batterySaver;
  const particlesActive = !staticBg && s.goldenParticles && !s.lowPerformanceMode;
  const embersActive = !staticBg && s.embers && !s.batterySaver && !s.lowPerformanceMode;

  return {
    effectiveQuality,
    effectiveParticleDensity: particlesActive || embersActive ? effectiveDensity : 'off',
    autoDowngraded,
    autoDowngradeReason,
    particleCount: particlesActive ? Math.round(budget.particles * mobileScale) : 0,
    dustCount: particlesActive ? Math.round(budget.dust * mobileScale) : 0,
    emberCount: embersActive ? Math.round(budget.embers * mobileScale) : 0,
    enableBackgroundMovement: !staticBg && s.backgroundMovement && !s.lowPerformanceMode,
    enableParallax:
      !staticBg && s.parallax && !s.batterySaver && !s.lowPerformanceMode && preset.parallaxPx > 0,
    parallaxMaxPx: preset.parallaxPx,
    enableGlow: s.glow && !s.lowPerformanceMode,
    enablePageTransitions: s.pageTransitions && !s.lowPerformanceMode,
    enableAnimatedSplash: s.animatedSplash && !s.batterySaver,
    targetFps: preset.fps,
    staticBackground: staticBg,
  };
}

export type RouteAtmosphereSection =
  | 'home'
  | 'question_bank'
  | 'practice'
  | 'test_centre'
  | 'professor'
  | 'ai_studio'
  | 'ai_chat'
  | 'analytics'
  | 'settings';

export interface RouteAtmosphereProfile {
  section: RouteAtmosphereSection;
  artworkOpacity: number; // 0..1 intensity multiplier for background artwork
  auraOpacity: number; // 0..1 intensity for living crimson-orange/gold gradient
  particleMultiplier: number; // 0..1 multiplier on effectiveMotion.particleCount
  emberMultiplier: number; // 0..1 multiplier on effectiveMotion.emberCount
  accentTone: 'crimson_warrior' | 'gold_studio' | 'calm_study';
  allowParallax: boolean;
}

/**
 * Shared Global Living Background visibility strategy per application section.
 * Keeps a single mounted sprite-cached canvas alive across navigation while smoothly modulating
 * particle richness so the entire YODHA app feels cohesive without hurting readability.
 */
export function getRouteAtmosphereProfile(pathname: string): RouteAtmosphereProfile {
  if (pathname === '/' || pathname === '') {
    return {
      section: 'home',
      artworkOpacity: 1.0,
      auraOpacity: 0.95,
      particleMultiplier: 1.0,
      emberMultiplier: 1.0,
      accentTone: 'crimson_warrior',
      allowParallax: true,
    };
  }
  if (pathname.startsWith('/ai-chat')) {
    return {
      section: 'ai_chat',
      artworkOpacity: 0.62,
      auraOpacity: 0.82,
      particleMultiplier: 0.84,
      emberMultiplier: 0.62,
      accentTone: 'crimson_warrior',
      allowParallax: true,
    };
  }
  if (pathname.startsWith('/professor')) {
    return {
      section: 'professor',
      artworkOpacity: 0.66,
      auraOpacity: 0.8,
      particleMultiplier: 0.85,
      emberMultiplier: 0.65,
      accentTone: 'crimson_warrior',
      allowParallax: true,
    };
  }
  if (
    pathname.startsWith('/ai-studio') ||
    pathname.startsWith('/ai-providers') ||
    pathname.startsWith('/diagrams') ||
    pathname.startsWith('/knowledge') ||
    pathname.startsWith('/book-intelligence') ||
    pathname.startsWith('/verification-centre') ||
    pathname.startsWith('/datasets')
  ) {
    return {
      section: 'ai_studio',
      artworkOpacity: 0.52,
      auraOpacity: 0.66,
      particleMultiplier: 0.78,
      emberMultiplier: 0.45,
      accentTone: 'gold_studio',
      allowParallax: false,
    };
  }
  if (pathname.startsWith('/mock-tests')) {
    return {
      section: 'test_centre',
      artworkOpacity: 0,
      auraOpacity: 0.14,
      particleMultiplier: 0,
      emberMultiplier: 0,
      accentTone: 'calm_study',
      allowParallax: false,
    };
  }
  if (pathname.startsWith('/practice')) {
    return {
      section: 'practice',
      artworkOpacity: 0.24,
      auraOpacity: 0.28,
      particleMultiplier: 0.3,
      emberMultiplier: 0.1,
      accentTone: 'calm_study',
      allowParallax: false,
    };
  }
  if (pathname.startsWith('/progress') || pathname.startsWith('/targets')) {
    return {
      section: 'analytics',
      artworkOpacity: 0.48,
      auraOpacity: 0.52,
      particleMultiplier: 0.68,
      emberMultiplier: 0.35,
      accentTone: 'gold_studio',
      allowParallax: false,
    };
  }
  if (pathname.startsWith('/settings') || pathname.startsWith('/more')) {
    return {
      section: 'settings',
      artworkOpacity: 0.58,
      auraOpacity: 0.48,
      particleMultiplier: 0.64,
      emberMultiplier: 0.3,
      accentTone: 'crimson_warrior',
      allowParallax: false,
    };
  }
  // Question Bank, Question Detail, PYQ Intelligence, Mistake Notebook, Revision, Import
  return {
    section: 'question_bank',
    artworkOpacity: 0.52,
    auraOpacity: 0.54,
    particleMultiplier: 0.7,
    emberMultiplier: 0.36,
    accentTone: 'crimson_warrior',
    allowParallax: false,
  };
}

/**
 * Maps every application route cleanly to one of YODHA's Three Visual Personalities:
 * 1. Cinematic Home (/) — Warrior artwork, atmospheric lighting, golden particles & embers
 * 2. Focused Study (/practice, /bank, /mock-tests, etc.) — Distraction-free charcoal + ivory + gold
 * 3. Futuristic AI Studio (/ai-chat, /ai-providers, /diagrams, /professor, /ai-studio, /knowledge, /book-intelligence, /datasets)
 */
export function getVisualEnvironment(pathname: string): VisualEnvironment {
  if (pathname === '/' || pathname === '') {
    return 'cinematic_home';
  }
  if (
    pathname.startsWith('/ai-chat') ||
    pathname.startsWith('/ai-providers') ||
    pathname.startsWith('/diagrams') ||
    pathname.startsWith('/ai-studio') ||
    pathname.startsWith('/professor') ||
    pathname.startsWith('/knowledge') ||
    pathname.startsWith('/book-intelligence') ||
    pathname.startsWith('/verification-centre') ||
    pathname.startsWith('/datasets')
  ) {
    return 'futuristic_studio';
  }
  return 'focused_study';
}

export function detectBrowserDeviceProfile(): DeviceCapabilityProfile {
  if (typeof window === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGb: nav.deviceMemory,
    prefersReducedMotion:
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
    isMobileViewport: window.innerWidth < 768,
  };
}
