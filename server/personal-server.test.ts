import test from 'node:test';
import assert from 'node:assert/strict';
import { YodhaPersonalServer } from './personal-server';

test('Personal Server SQLite telemetry, device pairing, revocation, and AES-256-GCM vault', async () => {
  const srv = new YodhaPersonalServer(':memory:');
  try {
    const telemetry = await srv.getTelemetry(false);
    assert.ok(telemetry.cpuCores >= 1);
    assert.ok(telemetry.memoryTotalMb > 0);
    assert.equal(telemetry.pairedDeviceCount, 0);

    // Pairing flow
    const { code } = srv.createPairingCode();
    assert.equal(code.length, 6);

    const paired = srv.completeDevicePairing({
      code,
      deviceName: 'Pixel 9 Pro',
      platform: 'Android PWA',
    });
    assert.ok(paired.accessToken.startsWith('ydh_'));
    assert.ok(srv.verifyDeviceToken(paired.accessToken));

    // Reusing same code must fail
    assert.throws(() => {
      srv.completeDevicePairing({ code, deviceName: 'Rogue', platform: 'Unknown' });
    }, /invalid or expired/i);

    // Revocation immediately invalidates token
    assert.equal(srv.revokePairedDevice(paired.device.deviceId), true);
    assert.equal(srv.verifyDeviceToken(paired.accessToken), null);

    // AES-256-GCM encrypted vault round-trip
    srv.storeEncryptedSecret('provider_key_demo', 'secret-value-12345');
    assert.equal(srv.readEncryptedSecret('provider_key_demo'), 'secret-value-12345');
  } finally {
    srv.close();
  }
});

test('Personal Server Delta Sync detects offline concurrent edit conflicts with zero silent overwrite', () => {
  const srv = new YodhaPersonalServer(':memory:');
  try {
    const first = srv.pushSyncItems([
      {
        entityType: 'unifiedMemory',
        entityId: 'mem_1',
        deviceId: 'phone_a',
        baseHash: null,
        contentHash: 'hash_v1',
        updatedAt: '2026-11-30T01:00:00.000Z',
        payload: { title: 'Rolling', content: 'v1' },
      },
    ]);
    assert.equal(first.applied, 1);
    assert.equal(first.conflicts.length, 0);

    // Fast-forward update with matching baseHash succeeds cleanly
    const second = srv.pushSyncItems([
      {
        entityType: 'unifiedMemory',
        entityId: 'mem_1',
        deviceId: 'phone_a',
        baseHash: 'hash_v1',
        contentHash: 'hash_v2',
        updatedAt: '2026-11-30T01:05:00.000Z',
        payload: { title: 'Rolling', content: 'v2' },
      },
    ]);
    assert.equal(second.applied, 1);
    assert.equal(second.conflicts.length, 0);

    // Concurrent edit based on stale hash_v1 triggers explicit conflict (no silent overwrite)
    const conflictPush = srv.pushSyncItems([
      {
        entityType: 'unifiedMemory',
        entityId: 'mem_1',
        deviceId: 'tablet_b',
        baseHash: 'hash_v1',
        contentHash: 'hash_v2_divergent',
        updatedAt: '2026-11-30T01:06:00.000Z',
        payload: { title: 'Rolling', content: 'v2 divergent' },
      },
    ]);
    assert.equal(conflictPush.applied, 0);
    assert.equal(conflictPush.conflicts.length, 1);
    assert.equal(conflictPush.conflicts[0].status, 'open');

    // Manual resolution applies chosen version
    const resolved = srv.resolveSyncConflict(conflictPush.conflicts[0].id, 'keep_local');
    assert.equal(resolved?.status, 'resolved_local');
  } finally {
    srv.close();
  }
});

test('Personal Server study-first job preemption, autonomy rollback, and live event bus', () => {
  const srv = new YodhaPersonalServer(':memory:');
  try {
    const received: string[] = [];
    const unsub = srv.subscribeEvents((evt) => received.push(evt.message));

    srv.setStudyPriorityMode(false);
    const job = srv.enqueueJob({ kind: 'book_index', title: 'Index Irodov PDF', priority: 'background' });
    assert.equal(job.status, 'running');

    srv.setStudyPriorityMode(true);
    const paused = srv.listJobs().find((j) => j.id === job.id);
    assert.equal(paused?.status, 'paused_for_study');

    const auto = srv.recordAutonomyActivity({
      actionType: 'weak_topic_plan',
      title: 'Add friction check',
      detail: 'Verified rule',
      permissionTier: 'require_approval',
      status: 'pending_approval',
    });
    const rolled = srv.transitionAutonomyStatus(auto.id, 'rolled_back');
    assert.equal(rolled?.status, 'rolled_back');

    unsub();
    assert.ok(received.length >= 3);
  } finally {
    srv.close();
  }
});
