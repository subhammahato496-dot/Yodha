/**
 * YODHA Ecosystem Client (Phases 2, 7, 9)
 * Talks to the local Personal Server (/api/server/*) with graceful offline fallback.
 * Security: Device pairing Bearer token is held strictly in JS memory (never localStorage/sessionStorage).
 */

import type {
  AutonomyActivityRecord,
  LiveSystemEvent,
  OperatingMode,
  PairedDeviceSummary,
  PersonalServerTelemetry,
  ServerJobRecord,
  SyncConflictRecord,
  SyncItemEnvelope,
  SyncPushResult,
} from '../types/ecosystem';

let inMemoryDeviceToken: string | null = null;
let inMemoryDeviceId = 'local_android_pwa';

export function setActivePairingSession(deviceId: string, token: string | null): void {
  inMemoryDeviceId = deviceId || 'local_android_pwa';
  inMemoryDeviceToken = token;
}

export function getActiveDeviceId(): string {
  return inMemoryDeviceId;
}

export function hasActivePairingToken(): boolean {
  return Boolean(inMemoryDeviceToken);
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (inMemoryDeviceToken) {
    headers.Authorization = `Bearer ${inMemoryDeviceToken}`;
  }
  return headers;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...buildAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchServerTelemetry(forceProbe = false): Promise<PersonalServerTelemetry> {
  const data = await fetchJson<{ telemetry: PersonalServerTelemetry }>(
    `/api/server/telemetry${forceProbe ? '?probe=1' : ''}`
  );
  return data.telemetry;
}

export async function detectActiveOperatingMode(): Promise<{
  mode: OperatingMode;
  serverOnline: boolean;
  externalReady: boolean;
  telemetry: PersonalServerTelemetry | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { mode: 'full_offline', serverOnline: false, externalReady: false, telemetry: null };
  }

  let telemetry: PersonalServerTelemetry | null = null;
  let serverOnline = false;
  let externalReady = false;

  try {
    telemetry = await fetchServerTelemetry(false);
    serverOnline = true;
  } catch {
    serverOnline = false;
  }

  if (serverOnline) {
    try {
      const provRes = await fetchJson<{ providers: Array<{ enabled: boolean; hasApiKey: boolean; providerType: string }> }>('/api/providers');
      externalReady = provRes.providers.some(
        (p) => p.enabled && p.hasApiKey && p.providerType !== 'local_llm'
      );
    } catch {
      externalReady = false;
    }
  }

  const mode: OperatingMode = !serverOnline
    ? 'full_offline'
    : externalReady
      ? 'external_ai'
      : 'personal_server';

  return { mode, serverOnline, externalReady, telemetry };
}

export async function requestPairingCode(): Promise<{ code: string; expiresAt: string; ttlSeconds: number }> {
  return fetchJson('/api/server/pair/code', { method: 'POST' });
}

export async function completeDevicePairingClient(params: {
  code: string;
  deviceName: string;
  platform: string;
}): Promise<{ device: PairedDeviceSummary; accessToken: string }> {
  const res = await fetchJson<{ device: PairedDeviceSummary; accessToken: string }>(
    '/api/server/pair/complete',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
  setActivePairingSession(res.device.deviceId, res.accessToken);
  return res;
}

export async function fetchPairedDevices(): Promise<PairedDeviceSummary[]> {
  const data = await fetchJson<{ devices: PairedDeviceSummary[] }>('/api/server/devices');
  return data.devices;
}

export async function revokeDeviceClient(deviceId: string): Promise<PairedDeviceSummary[]> {
  const data = await fetchJson<{ devices: PairedDeviceSummary[] }>(
    `/api/server/devices/${encodeURIComponent(deviceId)}`,
    { method: 'DELETE' }
  );
  if (deviceId === inMemoryDeviceId) {
    inMemoryDeviceToken = null;
  }
  return data.devices;
}

export async function pushDeltaSync(items: SyncItemEnvelope[]): Promise<SyncPushResult> {
  return fetchJson<SyncPushResult>('/api/server/sync/push', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export async function pullDeltaSync(since?: string): Promise<{
  items: SyncItemEnvelope[];
  conflicts: SyncConflictRecord[];
  serverTimestamp: string;
}> {
  const qs = since ? `?since=${encodeURIComponent(since)}` : '';
  return fetchJson(`/api/server/sync/pull${qs}`);
}

export async function resolveConflictOnServer(
  conflictId: string,
  resolution: 'keep_local' | 'keep_server' | 'merged',
  mergedPayload?: Record<string, unknown>
): Promise<{ conflict: SyncConflictRecord; conflicts: SyncConflictRecord[] }> {
  return fetchJson(`/api/server/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ resolution, mergedPayload }),
  });
}

export async function fetchServerJobs(): Promise<ServerJobRecord[]> {
  const data = await fetchJson<{ jobs: ServerJobRecord[] }>('/api/server/jobs');
  return data.jobs;
}

export async function enqueueServerJob(params: {
  kind: ServerJobRecord['kind'];
  title: string;
  priority?: ServerJobRecord['priority'];
  detail?: string;
}): Promise<ServerJobRecord[]> {
  const data = await fetchJson<{ jobs: ServerJobRecord[] }>('/api/server/jobs', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return data.jobs;
}

export async function setServerStudyPriority(enabled: boolean): Promise<ServerJobRecord[]> {
  const data = await fetchJson<{ jobs: ServerJobRecord[] }>('/api/server/jobs/study-priority', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
  return data.jobs;
}

export async function fetchAutonomyActivities(): Promise<AutonomyActivityRecord[]> {
  const data = await fetchJson<{ activities: AutonomyActivityRecord[] }>('/api/server/autonomy');
  return data.activities;
}

export async function createAutonomyActivityClient(
  entry: Omit<AutonomyActivityRecord, 'id' | 'createdAt' | 'updatedAt'>
): Promise<AutonomyActivityRecord[]> {
  const data = await fetchJson<{ activities: AutonomyActivityRecord[] }>('/api/server/autonomy', {
    method: 'POST',
    body: JSON.stringify(entry),
  });
  return data.activities;
}

export async function transitionAutonomyActivityClient(
  id: string,
  status: 'applied' | 'rolled_back' | 'rejected'
): Promise<AutonomyActivityRecord[]> {
  const data = await fetchJson<{ activities: AutonomyActivityRecord[] }>(
    `/api/server/autonomy/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
  return data.activities;
}

export async function logRealLiveEvent(
  source: LiveSystemEvent['source'],
  level: LiveSystemEvent['level'],
  message: string,
  meta?: Record<string, string | number | boolean>
): Promise<void> {
  try {
    await fetchJson('/api/server/events/log', {
      method: 'POST',
      body: JSON.stringify({ source, level, message, meta }),
    });
  } catch {
    // Offline gracefully skips remote log without interrupting study
  }
}

export async function fetchRecentLiveEvents(limit = 60): Promise<LiveSystemEvent[]> {
  const data = await fetchJson<{ events: LiveSystemEvent[] }>(`/api/server/events?limit=${limit}`);
  return data.events;
}
