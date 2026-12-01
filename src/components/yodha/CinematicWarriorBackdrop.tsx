import React, { useEffect, useState } from 'react';
import { YODHA_BRAND, type EffectiveMotionConfig } from '../../theme/yodhaMotion';

interface CinematicWarriorBackdropProps {
  effectiveMotion: EffectiveMotionConfig;
}

/**
 * Focal Home hero backdrop using official IMAGE 1 (Warrior Artwork) with
 * subtle desktop pointer parallax, atmospheric radial glow, and high-contrast scrim.
 * Particle & ember motion is rendered by the single persistent YodhaGlobalLivingBackground canvas
 * mounted at app root (never duplicated per screen).
 */
export const CinematicWarriorBackdrop: React.FC<CinematicWarriorBackdropProps> = ({
  effectiveMotion,
}) => {
  const [parallaxOffset, setParallaxOffset] = useState({ x: 0, y: 0 });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!effectiveMotion.enableParallax || isMobile) {
      setParallaxOffset({ x: 0, y: 0 });
      return;
    }

    const maxPx = effectiveMotion.parallaxMaxPx;
    const onMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      const ny = e.clientY / Math.max(1, window.innerHeight) - 0.5;
      setParallaxOffset({
        x: Math.round(-nx * maxPx * 2 * 10) / 10,
        y: Math.round(-ny * maxPx * 2 * 10) / 10,
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [effectiveMotion.enableParallax, effectiveMotion.parallaxMaxPx, isMobile]);

  const warriorSrc = isMobile
    ? YODHA_BRAND.assets.warriorMobile
    : YODHA_BRAND.assets.warriorDesktop;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
    >
      {/* Official IMAGE 1 Warrior Artwork — preserved aspect ratio via object-cover, subtle right focus */}
      <div
        className={`absolute inset-0 transition-transform duration-300 ease-out ${
          effectiveMotion.enableBackgroundMovement ? 'yodha-animate-drift' : ''
        }`}
        style={{
          transform: effectiveMotion.enableParallax
            ? `translate3d(${parallaxOffset.x}px, ${parallaxOffset.y}px, 0) scale(1.04)`
            : undefined,
        }}
      >
        <img
          src={warriorSrc}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-[76%_24%] sm:object-[80%_22%] opacity-65 dark:opacity-55"
        />
      </div>

      {/* Controlled atmospheric crimson-orange radial glow */}
      {effectiveMotion.enableGlow && (
        <div
          className={`absolute inset-0 ${
            effectiveMotion.enableBackgroundMovement ? 'yodha-animate-aura' : 'opacity-45'
          }`}
          style={{
            background:
              'radial-gradient(ellipse 65% 75% at 78% 36%, rgba(217,83,30,0.42) 0%, rgba(158,27,27,0.22) 45%, transparent 75%)',
          }}
        />
      )}

      {/* High-contrast readability scrim ensuring >= 9:1 text legibility over artwork */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(95deg, rgba(10,7,8,0.95) 0%, rgba(15,10,11,0.88) 46%, rgba(22,11,10,0.58) 76%, rgba(12,7,8,0.72) 100%)',
        }}
      />
    </div>
  );
};
