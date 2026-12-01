import React, { useEffect, useRef, useState } from 'react';
import { YODHA_BRAND, type EffectiveMotionConfig } from '../../theme/yodhaMotion';

const SESSION_FLAG = 'yodha_session_opened_v1';
const RETURNING_FLAG = 'yodha_returning_user_v1';

interface YodhaSplashScreenProps {
  effectiveMotion: EffectiveMotionConfig;
  replayToken: number;
}

type SplashScene = 1 | 2 | 3 | 4 | 5;

export const YodhaSplashScreen: React.FC<YodhaSplashScreenProps> = ({
  effectiveMotion,
  replayToken,
}) => {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).get('autostart') === '1') return false;
    if (!effectiveMotion.enableAnimatedSplash) return false;
    // Never replay unnecessarily if already opened in this active session (e.g. resume from background)
    if (sessionStorage.getItem(SESSION_FLAG) === '1') return false;
    return true;
  });

  const [scene, setScene] = useState<SplashScene>(1);
  const [isBriefReturn, setIsBriefReturn] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(RETURNING_FLAG) === '1';
  });

  const timersRef = useRef<number[]>([]);

  const clearAllTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  const finishSplash = () => {
    clearAllTimers();
    try {
      sessionStorage.setItem(SESSION_FLAG, '1');
      localStorage.setItem(RETURNING_FLAG, '1');
    } catch {
      // Ignore storage quota / private mode errors
    }
    setVisible(false);
  };

  // Trigger manual replay from Settings -> Appearance & Animation
  useEffect(() => {
    if (replayToken > 0) {
      setIsBriefReturn(false);
      setScene(1);
      setVisible(true);
    }
  }, [replayToken]);

  // Orchestrate the 5-scene YODHA opening experience
  useEffect(() => {
    if (!visible) return;
    clearAllTimers();

    // If user switched to Reduced Motion / Off while mounting
    if (!effectiveMotion.enableAnimatedSplash && replayToken === 0) {
      finishSplash();
      return;
    }

    // Returning users get a crisp, brief royal reveal (~1.25s); first launch or manual replay gets full 5-scene (~2.9s)
    const schedule: [number, SplashScene][] = isBriefReturn
      ? [
          [120, 2],
          [380, 3],
          [680, 4],
          [980, 5],
        ]
      : [
          [320, 2],
          [900, 3],
          [1480, 4],
          [2420, 5],
        ];
    const totalDuration = isBriefReturn ? 1280 : 2900;

    setScene(1);
    for (const [delay, targetScene] of schedule) {
      timersRef.current.push(window.setTimeout(() => setScene(targetScene), delay));
    }
    timersRef.current.push(window.setTimeout(() => finishSplash(), totalDuration));

    return () => clearAllTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, isBriefReturn, replayToken]);

  if (!visible) return null;

  const isTransitioningOut = scene === 5;
  const showLionOnly = scene === 2;
  const showFullLogo = scene >= 3;
  const showBrandText = scene >= 4;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="YODHA opening introduction"
      data-testid="yodha-splash-screen"
      data-scene={scene}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#040304] select-none transition-opacity duration-500 ease-out ${
        isTransitioningOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Scene 5: Subtle crimson-orange warrior transition curtain */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 transition-opacity duration-500 ${
          isTransitioningOut ? 'opacity-80' : 'opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(217,83,30,0.45) 0%, rgba(158,27,27,0.32) 48%, rgba(7,6,7,0.96) 100%)',
        }}
      />

      {/* Scene 1 -> 4: Golden atmospheric halo emerging from darkness */}
      <div
        aria-hidden="true"
        className="absolute w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full pointer-events-none transition-all duration-700 ease-out"
        style={{
          background:
            'radial-gradient(circle, rgba(216,168,78,0.24) 0%, rgba(158,27,27,0.12) 48%, transparent 72%)',
          opacity: scene === 1 ? 0.4 : scene >= 2 ? 0.9 : 0,
          transform: scene === 1 ? 'scale(0.72)' : isTransitioningOut ? 'scale(1.25)' : 'scale(1)',
        }}
      />

      {/* Skip button for instant access */}
      <button
        type="button"
        onClick={finishSplash}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D8A84E]/25 bg-black/50 text-xs font-medium text-[#E8D9BC] hover:bg-[#1A1315] hover:border-[#D8A84E]/50 transition-colors cursor-pointer"
      >
        Skip Intro
      </button>

      {/* Centerpiece Official IMAGE 2 Presentation */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center max-w-md w-full">
        {/* Official YODHA Golden Lion + योद्धा Lockup (zero distortion, pixel-faithful to IMAGE 2) */}
        <div
          className="relative w-[220px] sm:w-[270px] aspect-[693/715] flex items-center justify-center overflow-hidden rounded-2xl transition-all duration-700 ease-out"
          style={{
            opacity: scene >= 2 ? 1 : 0,
            transform:
              scene === 1
                ? 'scale(0.92) translateY(8px)'
                : isTransitioningOut
                  ? 'scale(1.06) translateY(-10px)'
                  : 'scale(1) translateY(0)',
            filter:
              effectiveMotion.enableGlow && scene >= 2
                ? 'drop-shadow(0 0 28px rgba(216,168,78,0.28))'
                : 'none',
          }}
        >
          <img
            src={YODHA_BRAND.assets.logoLockup}
            alt="Official YODHA (योद्धा) golden lion crown emblem and Devanagari wordmark"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain transition-[clip-path,opacity] duration-700 ease-out"
            style={{
              // Scene 2 reveals the Golden Lion Emblem first; Scene 3 unveils the full योद्धा wordmark seamlessly
              clipPath: showFullLogo
                ? 'inset(0% 0% 0% 0%)'
                : showLionOnly
                  ? 'inset(0% 0% 52% 0%)'
                  : 'inset(0% 0% 100% 0%)',
            }}
          />

          {/* Scene 3: Subtle golden metallic illumination sweep across the official wordmark */}
          {scene === 3 && effectiveMotion.enableGlow && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-24 yodha-animate-sweep"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(242,201,107,0.34) 50%, transparent 100%)',
                mixBlendMode: 'screen',
              }}
            />
          )}
        </div>

        {/* Scene 4: Brand Reveal — YODHA + I AM A WARRIOR. */}
        <div
          className="mt-5 space-y-2.5 transition-all duration-500 ease-out"
          style={{
            opacity: showBrandText ? 1 : 0,
            transform: showBrandText ? 'translateY(0)' : 'translateY(10px)',
          }}
        >
          <div className="yodha-gold-rule w-40 mx-auto" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.26em] text-[#F4EFE6]">
            {YODHA_BRAND.name}
          </h1>
          <p className="text-xs sm:text-sm font-medium tracking-[0.22em] text-[#D8A84E]">
            {YODHA_BRAND.tagline}
          </p>
        </div>
      </div>
    </div>
  );
};
