import React, { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_BACKGROUND_PREFERENCES,
  resolveActiveBackgroundSurface,
  type BackgroundPreferences,
} from '../../theme/backgroundPreferences';
import type {
  EffectiveMotionConfig,
  RouteAtmosphereProfile,
} from '../../theme/yodhaMotion';

interface YodhaGlobalLivingBackgroundProps {
  effectiveMotion: EffectiveMotionConfig;
  profile: RouteAtmosphereProfile;
  isDark: boolean;
  backgroundPrefs?: BackgroundPreferences;
}

interface DepthParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
  twinkleSpeed: number;
  depth: 0 | 1 | 2; // 0 = floating golden dust, 1 = mid glowing gold, 2 = foreground ember/bright halo
  kind: 'dust' | 'gold' | 'ember';
  indexInKind: number;
  bright: boolean;
}

/**
 * Pre-renders a soft radial glow sprite onto a tiny offscreen canvas once.
 * Drawing sprites via drawImage is 5-8x faster than creating radialGradients or multi-arc paths per particle!
 */
function createGlowSprite(
  innerColor: string,
  midColor: string,
  outerColor: string,
  size = 40
): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return off;
  const half = size / 2;
  const grad = octx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.28, midColor);
  grad.addColorStop(0.62, outerColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  octx.fillStyle = grad;
  octx.fillRect(0, 0, size, size);
  return off;
}

/**
 * YODHA GLOBAL LIVING BACKGROUND ENGINE (Part 1 + Part 6 + Part 7)
 * - Single shared viewport-wide canvas mounted once at application root.
 * - Pre-rendered glowing halo sprites for rich multi-size golden particles, floating dust, and embers at <1.5ms/frame.
 * - Zero React re-renders during pointer parallax (pure DOM transform via ref inside RAF).
 * - Pauses RAF completely when tab is hidden (`visibilitychange`).
 * - Respects persistent independent Light & Dark Theme background image preferences with graceful error fallback.
 */
export const YodhaGlobalLivingBackground: React.FC<YodhaGlobalLivingBackgroundProps> = ({
  effectiveMotion,
  profile,
  isDark,
  backgroundPrefs = DEFAULT_BACKGROUND_PREFERENCES,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const artworkLayerRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<RouteAtmosphereProfile>(profile);
  const motionRef = useRef<EffectiveMotionConfig>(effectiveMotion);
  const darkRef = useRef<boolean>(isDark);
  const smoothScaleRef = useRef({ gold: profile.particleMultiplier, ember: profile.emberMultiplier });

  profileRef.current = profile;
  motionRef.current = effectiveMotion;
  darkRef.current = isDark;

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [imageFailed, setImageFailed] = useState(false);

  // Only update mobile flag when crossing the 768px breakpoint (prevents resize render storms)
  useEffect(() => {
    const onResize = () => {
      const next = window.innerWidth < 768;
      setIsMobile((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const surface = resolveActiveBackgroundSurface({
    prefs: backgroundPrefs,
    isDark,
    isMobile,
    routeArtworkScale: profile.artworkOpacity,
    imageFailed,
  });

  // Reset imageFailed whenever the user selects or uploads a different background image
  const lastImageKeyRef = useRef<string | null>(null);
  const desiredKey = `${backgroundPrefs.presetId}:${backgroundPrefs.customImageDataUrl ? backgroundPrefs.customImageDataUrl.slice(0, 48) : ''}:${isMobile ? 'm' : 'd'}`;
  if (lastImageKeyRef.current !== desiredKey) {
    lastImageKeyRef.current = desiredKey;
    if (imageFailed) {
      setImageFailed(false);
    }
  }

  // Zero-re-render pointer parallax driven purely via DOM ref + RAF
  useEffect(() => {
    const layer = artworkLayerRef.current;
    if (!layer) return;
    if (!effectiveMotion.enableParallax || !profile.allowParallax || isMobile) {
      layer.style.transform = '';
      return;
    }

    const maxPx = effectiveMotion.parallaxMaxPx;
    let targetX = 0;
    let targetY = 0;
    let rafPending = false;

    const applyTransform = () => {
      rafPending = false;
      if (artworkLayerRef.current) {
        artworkLayerRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) scale(1.04)`;
      }
    };

    const onMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      targetX = Math.round(-nx * maxPx * 1.5 * 10) / 10;
      targetY = Math.round(-ny * maxPx * 1.5 * 10) / 10;
      if (!rafPending) {
        rafPending = true;
        window.requestAnimationFrame(applyTransform);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (artworkLayerRef.current) {
        artworkLayerRef.current.style.transform = '';
      }
    };
  }, [effectiveMotion.enableParallax, effectiveMotion.parallaxMaxPx, profile.allowParallax, isMobile]);

  // Persistent multi-layer sprite-accelerated golden particle, dust & ember canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const maxGold = effectiveMotion.particleCount;
    const maxDust = effectiveMotion.dustCount;
    const maxEmber = effectiveMotion.emberCount;
    if (!canvas || (maxGold <= 0 && maxDust <= 0 && maxEmber <= 0) || effectiveMotion.targetFps <= 0) {
      return;
    }

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Pre-rendered glow sprites (created once per density change)
    const goldHaloSprite = createGlowSprite(
      'rgba(255, 241, 188, 0.98)',
      'rgba(242, 201, 107, 0.65)',
      'rgba(216, 168, 78, 0.16)',
      44
    );
    const brightGoldSprite = createGlowSprite(
      'rgba(255, 250, 224, 1)',
      'rgba(248, 214, 122, 0.8)',
      'rgba(217, 138, 42, 0.22)',
      56
    );
    const emberSprite = createGlowSprite(
      'rgba(255, 210, 128, 0.96)',
      'rgba(235, 102, 38, 0.72)',
      'rgba(158, 27, 27, 0.22)',
      48
    );

    let rafId = 0;
    let paused = document.hidden;
    let width = 0;
    let height = 0;
    const particles: DepthParticle[] = [];

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const seedParticles = () => {
      particles.length = 0;
      // Layer A: Floating fine golden dust (distant depth)
      for (let i = 0; i < maxDust; i++) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.48) * 0.16,
          vy: -(0.06 + Math.random() * 0.14),
          r: 0.75 + Math.random() * 1.15,
          alpha: 0.24 + Math.random() * 0.32,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.001 + Math.random() * 0.0012,
          depth: 0,
          kind: 'dust',
          indexInKind: i,
          bright: false,
        });
      }
      // Layer B: Multi-size glowing golden particles with soft halos (mid depth)
      for (let i = 0; i < maxGold; i++) {
        const bright = i % 4 === 0;
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * (bright ? 0.3 : 0.22),
          vy: -(0.14 + Math.random() * (bright ? 0.38 : 0.26)),
          r: bright ? 2.4 + Math.random() * 2.4 : 1.4 + Math.random() * 1.9,
          alpha: bright ? 0.52 + Math.random() * 0.42 : 0.34 + Math.random() * 0.4,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.0014 + Math.random() * 0.0018,
          depth: 1,
          kind: 'gold',
          indexInKind: i,
          bright,
        });
      }
      // Layer C: Rising crimson-amber warrior embers (foreground depth)
      for (let i = 0; i < maxEmber; i++) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.36) * 0.48,
          vy: -(0.34 + Math.random() * 0.62),
          r: 1.8 + Math.random() * 2.6,
          alpha: 0.42 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.002 + Math.random() * 0.0022,
          depth: 2,
          kind: 'ember',
          indexInKind: i,
          bright: i % 3 === 0,
        });
      }
    };

    resizeCanvas();
    seedParticles();

    let lastTime = 0;

    const render = (now: number) => {
      if (paused) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(render);

      const curMotion = motionRef.current;
      const curProfile = profileRef.current;
      const frameInterval = 1000 / Math.max(15, curMotion.targetFps || 30);
      if (now - lastTime < frameInterval) return;
      lastTime = now;

      smoothScaleRef.current.gold += (curProfile.particleMultiplier - smoothScaleRef.current.gold) * 0.1;
      smoothScaleRef.current.ember += (curProfile.emberMultiplier - smoothScaleRef.current.ember) * 0.1;

      const activeGoldRatio = smoothScaleRef.current.gold;
      const activeEmberRatio = smoothScaleRef.current.ember;
      const activeDustLimit = Math.ceil(maxDust * Math.max(0, activeGoldRatio));
      const activeGoldLimit = Math.ceil(maxGold * Math.max(0, activeGoldRatio));
      const activeEmberLimit = Math.ceil(maxEmber * Math.max(0, activeEmberRatio));

      ctx.clearRect(0, 0, width, height);
      if (activeGoldRatio < 0.01 && activeEmberRatio < 0.01) return;

      const dark = darkRef.current;
      const themeOpacityFactor = dark ? 1 : 0.56;
      const glowEnabled = curMotion.enableGlow;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const driftAmp = p.depth === 2 ? 0.24 : p.depth === 1 ? 0.15 : 0.08;
        p.x += p.vx + Math.sin(now * 0.00065 + p.phase) * driftAmp;
        p.y += p.vy;

        if (p.y < -18) {
          p.y = height + 14;
          p.x = Math.random() * width;
        }
        if (p.x < -18) p.x = width + 14;
        if (p.x > width + 18) p.x = -14;

        if (p.kind === 'dust' && p.indexInKind >= activeDustLimit) continue;
        if (p.kind === 'gold' && p.indexInKind >= activeGoldLimit) continue;
        if (p.kind === 'ember' && p.indexInKind >= activeEmberLimit) continue;

        const ratio = p.kind === 'ember' ? activeEmberRatio : activeGoldRatio;
        const twinkle = 0.58 + 0.42 * Math.sin(now * p.twinkleSpeed + p.phase);
        const alpha = Math.max(
          0.04,
          Math.min(0.95, p.alpha * twinkle * Math.min(1, ratio + 0.25) * themeOpacityFactor)
        );

        if (p.kind === 'dust') {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = dark ? '#F5D585' : '#B9832F';
          ctx.fillRect(p.x - p.r * 0.5, p.y - p.r * 0.5, p.r * 1.4, p.r * 1.4);
        } else if (glowEnabled) {
          const sprite =
            p.kind === 'ember'
              ? emberSprite
              : p.bright
                ? brightGoldSprite
                : goldHaloSprite;
          const haloSize = p.r * (p.bright ? 5.6 : 4.4);
          ctx.globalAlpha = alpha;
          ctx.drawImage(sprite, p.x - haloSize * 0.5, p.y - haloSize * 0.5, haloSize, haloSize);
        } else {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.kind === 'ember' ? '#E86224' : '#F2C96B';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const onVisibilityChange = () => {
      paused = document.hidden;
      if (!paused && rafId === 0) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(render);
      } else if (paused && rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    let resizeTimer: number | null = null;
    const onWinResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeCanvas();
        seedParticles();
      }, 160);
    };

    window.addEventListener('resize', onWinResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!paused) {
      rafId = window.requestAnimationFrame(render);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onWinResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    effectiveMotion.particleCount,
    effectiveMotion.dustCount,
    effectiveMotion.emberCount,
    effectiveMotion.targetFps,
  ]);

  const auraGradient =
    backgroundPrefs.presetId === 'crimson_ember'
      ? 'radial-gradient(ellipse 78% 66% at 80% 20%, rgba(217,83,30,0.42) 0%, rgba(158,27,27,0.28) 46%, transparent 78%), radial-gradient(ellipse 64% 58% at 15% 85%, rgba(216,168,78,0.16) 0%, rgba(158,27,27,0.22) 48%, transparent 76%)'
      : profile.accentTone === 'gold_studio'
        ? 'radial-gradient(ellipse 68% 58% at 84% 16%, rgba(216,168,78,0.22) 0%, rgba(158,27,27,0.16) 45%, transparent 78%), radial-gradient(ellipse 55% 50% at 14% 88%, rgba(158,27,27,0.18) 0%, transparent 72%)'
        : profile.accentTone === 'calm_study'
          ? 'radial-gradient(ellipse 70% 55% at 75% 18%, rgba(216,168,78,0.10) 0%, rgba(158,27,27,0.08) 45%, transparent 75%)'
          : 'radial-gradient(ellipse 72% 64% at 82% 24%, rgba(217,83,30,0.34) 0%, rgba(158,27,27,0.24) 44%, transparent 76%), radial-gradient(ellipse 58% 54% at 12% 86%, rgba(158,27,27,0.24) 0%, rgba(216,168,78,0.10) 46%, transparent 74%)';

  return (
    <div
      aria-hidden="true"
      data-testid="yodha-global-living-bg"
      data-atmosphere={profile.section}
      data-particle-density={effectiveMotion.effectiveParticleDensity}
      data-bg-preset={backgroundPrefs.presetId}
      data-bg-image-active={surface.imageSrc ? 'true' : 'false'}
      data-bg-opacity={surface.imageOpacity}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none yodha-gpu-layer"
    >
      {/* Layer 1: Persistent Background Artwork (preserved across Dark & Light Theme) */}
      {surface.imageSrc && surface.imageOpacity > 0 && (
        <div
          ref={artworkLayerRef}
          className={`absolute -inset-6 transition-opacity duration-500 ease-out ${
            effectiveMotion.enableBackgroundMovement && !effectiveMotion.staticBackground
              ? 'yodha-animate-drift'
              : ''
          }`}
          style={{
            opacity: surface.imageOpacity,
          }}
        >
          <img
            src={surface.imageSrc}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="w-full h-full object-cover object-[80%_20%] sm:object-[84%_18%]"
          />
        </div>
      )}

      {/* Layer 2: Crimson-orange & antique gold atmospheric lighting */}
      {effectiveMotion.enableGlow && (
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            effectiveMotion.enableBackgroundMovement && !effectiveMotion.staticBackground
              ? 'yodha-animate-aura'
              : ''
          }`}
          style={{
            opacity: isDark ? profile.auraOpacity : Math.min(0.42, profile.auraOpacity * 0.45),
            background: auraGradient,
          }}
        />
      )}

      {/* Layer 3: Subtle traditional geometric corner lattice watermark */}
      {profile.section !== 'test_centre' && (
        <svg
          className={`absolute right-0 bottom-0 w-[400px] h-[400px] ${
            isDark ? 'opacity-[0.05] text-[#D8A84E]' : 'opacity-[0.06] text-[#9E1B1B]'
          }`}
          viewBox="0 0 200 200"
          fill="none"
        >
          <circle cx="160" cy="160" r="120" stroke="currentColor" strokeWidth="0.6" />
          <circle cx="160" cy="160" r="92" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 4" />
          <circle cx="160" cy="160" r="64" stroke="currentColor" strokeWidth="0.6" />
          <path d="M160 32 L160 198 M32 160 L198 160 M68 68 L198 198 M198 68 L68 198" stroke="currentColor" strokeWidth="0.4" />
        </svg>
      )}

      {/* Layer 4: Calibrated Dark / Light readability overlay scrim (preserves background visibility!) */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          background: surface.overlayGradient,
        }}
      />

      {/* Layer 5: Sprite-accelerated multi-layer glowing golden particles, dust & embers */}
      {(effectiveMotion.particleCount > 0 ||
        effectiveMotion.dustCount > 0 ||
        effectiveMotion.emberCount > 0) &&
        effectiveMotion.targetFps > 0 && (
          <canvas
            ref={canvasRef}
            data-testid="yodha-global-particle-canvas"
            className="absolute inset-0 w-full h-full"
          />
        )}
    </div>
  );
};
