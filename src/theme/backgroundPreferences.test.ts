import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BACKGROUND_PREFERENCES,
  isValidBackgroundImageSource,
  resolveActiveBackgroundSurface,
  sanitizeBackgroundPreferences,
} from './backgroundPreferences';

test('Background preferences reject unsafe URLs and preserve valid custom data URLs across theme switches', () => {
  assert.equal(isValidBackgroundImageSource('javascript:alert(1)'), false);
  assert.equal(isValidBackgroundImageSource('https://evil.example/a.png'), false);
  assert.equal(isValidBackgroundImageSource('/assets/yodha/warrior-artwork-desktop.webp'), true);
  assert.equal(isValidBackgroundImageSource('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE='), true);

  const customPrefs = sanitizeBackgroundPreferences({
    presetId: 'custom_upload',
    customImageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE=',
    customImageName: 'custom-study-bg.png',
    darkImageOpacity: 0.42,
    lightImageOpacity: 0.31,
    lightOverlayStrength: 0.68,
  });

  // Switching from Dark to Light must keep the exact same custom image and use Light Theme calibrated opacity
  const darkSurface = resolveActiveBackgroundSurface({
    prefs: customPrefs,
    isDark: true,
    isMobile: false,
    routeArtworkScale: 1,
  });
  const lightSurface = resolveActiveBackgroundSurface({
    prefs: customPrefs,
    isDark: false,
    isMobile: false,
    routeArtworkScale: 1,
  });

  assert.equal(darkSurface.imageSrc, customPrefs.customImageDataUrl);
  assert.equal(lightSurface.imageSrc, customPrefs.customImageDataUrl);
  assert.equal(darkSurface.imageOpacity, 0.42);
  assert.equal(lightSurface.imageOpacity, 0.31);
  assert.ok(lightSurface.overlayGradient.includes('250,246,240'));

  // Missing/broken asset gracefully falls back to null image without throwing
  const failedSurface = resolveActiveBackgroundSurface({
    prefs: customPrefs,
    isDark: false,
    isMobile: false,
    routeArtworkScale: 1,
    imageFailed: true,
  });
  assert.equal(failedSurface.imageSrc, null);
  assert.equal(failedSurface.imageOpacity, 0);

  // Invalid custom URL falls back safely to official warrior preset
  const fallbackPrefs = sanitizeBackgroundPreferences({
    presetId: 'custom_upload',
    customImageDataUrl: 'javascript:void(0)',
  });
  assert.equal(fallbackPrefs.presetId, DEFAULT_BACKGROUND_PREFERENCES.presetId);
  assert.equal(fallbackPrefs.customImageDataUrl, null);
});
