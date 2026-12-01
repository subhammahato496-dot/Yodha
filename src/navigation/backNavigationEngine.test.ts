import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendUniqueRouteTrail,
  getParentFallbackRoute,
  resolveBackNavigationPriority,
} from './backNavigationEngine';

test('Back navigation closes topmost modal before unsaved guard or route navigation', () => {
  const res = resolveBackNavigationPriority({
    pathname: '/bank',
    overlays: [
      { id: 'filter_drawer', onClose: () => {} },
      { id: 'delete_modal', onClose: () => {} },
    ],
    unsavedGuard: { id: 'test', title: 'Leave?', message: 'Active test' },
    hasInternalHistory: true,
  });
  assert.deepEqual(res, { type: 'close_overlay', overlayId: 'delete_modal' });
});

test('Back navigation protects active test/unsaved work when no modal is open', () => {
  const guard = { id: 'cbt_test', title: 'Leave Active Test?', message: 'Timer is still running.' };
  const res = resolveBackNavigationPriority({
    pathname: '/mock-tests',
    overlays: [],
    unsavedGuard: guard,
    hasInternalHistory: true,
  });
  assert.deepEqual(res, { type: 'prompt_unsaved_guard', guard });
});

test('Back navigation prompts Exit YODHA on root screen and navigates back on nested screens', () => {
  const rootAction = resolveBackNavigationPriority({
    pathname: '/',
    overlays: [],
    unsavedGuard: null,
    hasInternalHistory: false,
  });
  assert.deepEqual(rootAction, { type: 'prompt_root_exit' });

  const nestedAction = resolveBackNavigationPriority({
    pathname: '/question/q_1',
    overlays: [],
    unsavedGuard: null,
    hasInternalHistory: true,
  });
  assert.deepEqual(nestedAction, { type: 'navigate_back' });
  assert.equal(getParentFallbackRoute('/question/q_1'), '/bank');
  assert.equal(getParentFallbackRoute('/verification-centre'), '/book-intelligence');
});

test('appendUniqueRouteTrail avoids duplicate consecutive entries', () => {
  let trail = appendUniqueRouteTrail([], '/');
  trail = appendUniqueRouteTrail(trail, '/');
  trail = appendUniqueRouteTrail(trail, '/bank');
  trail = appendUniqueRouteTrail(trail, '/bank');
  trail = appendUniqueRouteTrail(trail, '/question/1');
  assert.deepEqual(trail, ['/', '/bank', '/question/1']);
});
