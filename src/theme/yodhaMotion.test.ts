import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_YODHA_ANIMATION_SETTINGS,
  YODHA_BRAND,
  getRouteAtmosphereProfile,
  getVisualEnvironment,
  resolveEffectiveMotionConfig,
} from './yodhaMotion';

test('YODHA brand constants preserve exact spelling and official asset paths', () => {
  assert.equal(YODHA_BRAND.name, 'YODHA');
  assert.equal(YODHA_BRAND.hindi, 'योद्धा');
  assert.equal(YODHA_BRAND.tagline, 'I AM A WARRIOR.');
  assert.ok(YODHA_BRAND.assets.masterWarrior.includes('1795936308965_4304eb8a.png'));
  assert.ok(YODHA_BRAND.assets.masterLogo.includes('1795937154273_4906b720.png'));
});

test('Three Visual Personalities strictly isolate Cinematic Home from Focused Study & Test Centre', () => {
  assert.equal(getVisualEnvironment('/'), 'cinematic_home');
  assert.equal(getVisualEnvironment('/practice'), 'focused_study');
  assert.equal(getVisualEnvironment('/practice/q_1'), 'focused_study');
  assert.equal(getVisualEnvironment('/mock-tests'), 'focused_study');
  assert.equal(getVisualEnvironment('/bank'), 'focused_study');
  assert.equal(getVisualEnvironment('/progress'), 'focused_study');
  assert.equal(getVisualEnvironment('/ai-studio'), 'futuristic_studio');
  assert.equal(getVisualEnvironment('/professor'), 'futuristic_studio');
  assert.equal(getVisualEnvironment('/knowledge'), 'futuristic_studio');
  assert.equal(getVisualEnvironment('/book-intelligence'), 'futuristic_studio');
  assert.equal(getVisualEnvironment('/datasets'), 'futuristic_studio');
});

test('Global Living Background adapts visibility across all 8 sections while protecting Practice & Test Centre readability', () => {
  const home = getRouteAtmosphereProfile('/');
  const bank = getRouteAtmosphereProfile('/bank');
  const practice = getRouteAtmosphereProfile('/practice');
  const testCentre = getRouteAtmosphereProfile('/mock-tests');
  const professor = getRouteAtmosphereProfile('/professor');
  const aiStudio = getRouteAtmosphereProfile('/ai-studio');
  const analytics = getRouteAtmosphereProfile('/progress');
  const settings = getRouteAtmosphereProfile('/settings');

  assert.equal(home.section, 'home');
  assert.equal(bank.section, 'question_bank');
  assert.equal(practice.section, 'practice');
  assert.equal(testCentre.section, 'test_centre');
  assert.equal(professor.section, 'professor');
  assert.equal(aiStudio.section, 'ai_studio');
  assert.equal(analytics.section, 'analytics');
  assert.equal(settings.section, 'settings');

  assert.ok(home.artworkOpacity > practice.artworkOpacity);
  assert.ok(home.particleMultiplier > practice.particleMultiplier);
  assert.ok(home.auraOpacity > practice.auraOpacity);
  assert.equal(testCentre.artworkOpacity, 0);
  assert.equal(testCentre.particleMultiplier, 0);
  assert.equal(testCentre.emberMultiplier, 0);
  assert.equal(home.allowParallax, true);
  assert.equal(practice.allowParallax, false);
  assert.equal(testCentre.allowParallax, false);
});

test('Reduced Motion, Off quality, Battery Saver, and Low Performance modes throttle or disable heavy effects', () => {
  const ultraDesktop = resolveEffectiveMotionConfig(
    { ...DEFAULT_YODHA_ANIMATION_SETTINGS, quality: 'ultra' },
    { hardwareConcurrency: 8, deviceMemoryGb: 16, isMobileViewport: false }
  );
  assert.equal(ultraDesktop.effectiveQuality, 'ultra');
  assert.ok(ultraDesktop.particleCount > 30);
  assert.ok(ultraDesktop.emberCount > 10);
  assert.equal(ultraDesktop.enableParallax, true);

  const reduced = resolveEffectiveMotionConfig(
    { ...DEFAULT_YODHA_ANIMATION_SETTINGS, reducedMotion: true },
    { hardwareConcurrency: 8, deviceMemoryGb: 16 }
  );
  assert.equal(reduced.effectiveQuality, 'off');
  assert.equal(reduced.particleCount, 0);
  assert.equal(reduced.emberCount, 0);
  assert.equal(reduced.enableAnimatedSplash, false);
  assert.equal(reduced.staticBackground, true);

  const battery = resolveEffectiveMotionConfig(
    { ...DEFAULT_YODHA_ANIMATION_SETTINGS, quality: 'ultra', batterySaver: true },
    { hardwareConcurrency: 8, deviceMemoryGb: 16 }
  );
  assert.equal(battery.effectiveQuality, 'low');
  assert.equal(battery.particleCount, 0);
  assert.equal(battery.emberCount, 0);
  assert.equal(battery.enableParallax, false);
  assert.equal(battery.enableAnimatedSplash, false);

  const lowPerf = resolveEffectiveMotionConfig(
    { ...DEFAULT_YODHA_ANIMATION_SETTINGS, quality: 'high', lowPerformanceMode: true },
    { hardwareConcurrency: 8, deviceMemoryGb: 16 }
  );
  assert.equal(lowPerf.particleCount, 0);
  assert.equal(lowPerf.enableBackgroundMovement, false);
  assert.equal(lowPerf.enableGlow, false);

  // Automatic downgrade on weak Android hardware
  const weakAndroid = resolveEffectiveMotionConfig(
    { ...DEFAULT_YODHA_ANIMATION_SETTINGS, quality: 'ultra', particleDensity: 'ultra' },
    { hardwareConcurrency: 4, deviceMemoryGb: 3, isMobileViewport: true }
  );
  assert.equal(weakAndroid.effectiveQuality, 'balanced');
  assert.equal(weakAndroid.effectiveParticleDensity, 'medium');
  assert.equal(weakAndroid.autoDowngraded, true);
  assert.ok(weakAndroid.particleCount < ultraDesktop.particleCount);
});

test('Particle density presets scale cleanly from Low to Ultra with High default', () => {
  assert.equal(DEFAULT_YODHA_ANIMATION_SETTINGS.particleDensity, 'high');
  const hw = { hardwareConcurrency: 8, deviceMemoryGb: 16, isMobileViewport: false };
  const low = resolveEffectiveMotionConfig({ quality: 'ultra', particleDensity: 'low' }, hw);
  const med = resolveEffectiveMotionConfig({ quality: 'ultra', particleDensity: 'medium' }, hw);
  const high = resolveEffectiveMotionConfig({ quality: 'ultra', particleDensity: 'high' }, hw);
  const ultra = resolveEffectiveMotionConfig({ quality: 'ultra', particleDensity: 'ultra' }, hw);

  assert.ok(low.particleCount < med.particleCount);
  assert.ok(med.particleCount < high.particleCount);
  assert.ok(high.particleCount < ultra.particleCount);
  assert.ok(high.dustCount > 20);
  assert.ok(ultra.emberCount > high.emberCount);

  assert.equal(getVisualEnvironment('/ai-chat'), 'futuristic_studio');
  assert.equal(getVisualEnvironment('/ai-providers'), 'futuristic_studio');
  assert.equal(getVisualEnvironment('/diagrams'), 'futuristic_studio');
  assert.equal(getRouteAtmosphereProfile('/ai-chat').section, 'ai_chat');
});
