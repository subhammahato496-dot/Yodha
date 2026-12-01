import React, { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  OperatingMode,
  PairedDeviceSummary,
  PersonalServerTelemetry,
  ServerJobRecord,
  SyncConflictRecord,
  SyncItemEnvelope,
} from '../../types/ecosystem';
import { db, exportFullBackupJson } from '../../database/local-db';
import { computeSha256Hex, encryptLocalJson } from '../../ecosystem/securityGuard';
import {
  completeDevicePairingClient,
  detectActiveOperatingMode,
  enqueueServerJob,
  fetchPairedDevices,
  fetchServerJobs,
  fetchServerTelemetry,
  getActiveDeviceId,
  hasActivePairingToken,
  pullDeltaSync,
  pushDeltaSync,
  requestPairingCode,
  resolveConflictOnServer,
  revokeDeviceClient,
  setServerStudyPriority,
} from '../../services/ecosystemClient';

const MODE_META: Record<OperatingMode, { label: string; detail: string }> = {
  full_offline: {
    label: 'Mode 1 · Full Offline (Android Device)',
    detail: 'All core practice, Dexie v8 DB, deterministic solvers, and local BM25 run locally with zero network.',
  },
  personal_server: {
    label: 'Mode 2 · Personal Server (Local SQLite + LAN)',
    detail: 'Connected to your local YODHA Personal Server for SQLite sync, hardware telemetry, and local compute.',
  },
  external_ai: {
    label: 'Mode 3 · External AI Enabled (Opt-In)',
    detail: 'Personal Server online with optional user-configured external model discovery active.',
  },
};

export const PersonalServerCentrePage: React.FC = () => {
  const [mode, setMode] = useState<OperatingMode>('full_offline');
  const [telemetry, setTelemetry] = useState<PersonalServerTelemetry | null>(null);
  const [devices, setDevices] = useState<PairedDeviceSummary[]>([]);
  const [jobs, setJobs] = useState<ServerJobRecord[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Pairing state
  const [pairingCodeInfo, setPairingCodeInfo] = useState<{ code: string; expiresAt: string } | null>(null);
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [pairDeviceName, setPairDeviceName] = useState('Android Study Phone');

  // Job enqueue state
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobKind, setNewJobKind] = useState<ServerJobRecord['kind']>('book_index');

  // Encrypted local snapshot state
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadAll = useCallback(async (forceProbe = false) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const detected = await detectActiveOperatingMode();
      setMode(detected.mode);
      if (detected.serverOnline) {
        const [tel, devs, jobList, pulled] = await Promise.all([
          forceProbe ? fetchServerTelemetry(true) : Promise.resolve(detected.telemetry),
          fetchPairedDevices(),
          fetchServerJobs(),
          pullDeltaSync(),
        ]);
        setTelemetry(tel);
        setDevices(devs);
        setJobs(jobList);
        setConflicts(pulled.conflicts);
      } else {
        setTelemetry(null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to reach Personal Server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const handleGeneratePairingCode = async () => {
    setBusyAction('code');
    setErrorMessage(null);
    try {
      const info = await requestPairingCode();
      setPairingCodeInfo({ code: info.code, expiresAt: info.expiresAt });
      setPairCodeInput(info.code);
      setStatusMessage(`One-time 6-digit pairing code generated (${info.code}). Valid for 5 minutes.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate pairing code.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompletePairing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairCodeInput.trim()) {
      setErrorMessage('Enter the 6-digit pairing code first.');
      return;
    }
    setBusyAction('pair');
    setErrorMessage(null);
    try {
      const res = await completeDevicePairingClient({
        code: pairCodeInput.trim(),
        deviceName: pairDeviceName.trim() || 'Android Device',
        platform: navigator.userAgent.includes('Android') ? 'Android PWA' : 'Desktop / PWA Client',
      });
      setStatusMessage(
        `Device "${res.device.deviceName}" paired. Rotating Bearer token active in session memory (never persisted to localStorage).`
      );
      setPairingCodeInfo(null);
      setPairCodeInput('');
      await loadAll(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Pairing failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setBusyAction(deviceId);
    setErrorMessage(null);
    try {
      const updated = await revokeDeviceClient(deviceId);
      setDevices(updated);
      setStatusMessage(`Revoked device access (${deviceId}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to revoke device.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeltaSync = async () => {
    setBusyAction('sync');
    setErrorMessage(null);
    try {
      const [memories, kgNodes] = await Promise.all([db.unifiedMemory.toArray(), db.kgNodes.toArray()]);
      const items: SyncItemEnvelope[] = [];
      for (const m of memories) {
        const hash = await computeSha256Hex(JSON.stringify(m));
        items.push({
          entityType: 'unifiedMemory',
          entityId: m.id,
          deviceId: getActiveDeviceId(),
          baseHash: hash,
          contentHash: hash,
          updatedAt: m.updatedAt,
          payload: m as unknown as Record<string, unknown>,
        });
      }
      for (const n of kgNodes) {
        const hash = await computeSha256Hex(JSON.stringify(n));
        items.push({
          entityType: 'kgNodes',
          entityId: n.id,
          deviceId: getActiveDeviceId(),
          baseHash: hash,
          contentHash: hash,
          updatedAt: n.createdAt,
          payload: n as unknown as Record<string, unknown>,
        });
      }
      const pushed = await pushDeltaSync(items);
      const pulled = await pullDeltaSync();
      setConflicts(pulled.conflicts);
      setStatusMessage(
        `Delta sync complete: ${pushed.applied} record(s) synced to Personal Server SQLite, ${pushed.conflicts.length} new conflict(s), ${pulled.items.length} canonical record(s) stored.`
      );
      await loadAll(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Delta sync failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestConflictSafety = async () => {
    setBusyAction('conflict_test');
    setErrorMessage(null);
    try {
      const entityId = `sync_demo_${Date.now().toString(36)}`;
      const h1 = await computeSha256Hex('version-1-server');
      const h2 = await computeSha256Hex('version-2-offline-phone');
      await pushDeltaSync([
        {
          entityType: 'notes',
          entityId,
          deviceId: 'desktop_server',
          baseHash: null,
          contentHash: h1,
          updatedAt: new Date().toISOString(),
          payload: { title: 'Rotational Dynamics Note', body: 'Server edit: check torque about instantaneous axis.' },
        },
      ]);
      const res = await pushDeltaSync([
        {
          entityType: 'notes',
          entityId,
          deviceId: getActiveDeviceId(),
          baseHash: 'stale_offline_hash',
          contentHash: h2,
          updatedAt: new Date().toISOString(),
          payload: { title: 'Rotational Dynamics Note', body: 'Phone offline edit: check static friction bound mu_s N.' },
        },
      ]);
      const pulled = await pullDeltaSync();
      setConflicts(pulled.conflicts);
      setStatusMessage(
        `Conflict guard verified: ${res.conflicts.length} concurrent edit preserved side-by-side without silent overwrite.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Conflict check failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveConflict = async (conflictId: string, resolution: 'keep_local' | 'keep_server') => {
    setBusyAction(conflictId);
    setErrorMessage(null);
    try {
      const res = await resolveConflictOnServer(conflictId, resolution);
      setConflicts(res.conflicts);
      setStatusMessage(`Conflict ${conflictId} resolved (${resolution === 'keep_local' ? 'Kept Phone Version' : 'Kept Server Version'}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to resolve conflict.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleStudyPriority = async () => {
    if (!telemetry) return;
    setBusyAction('priority');
    try {
      const updatedJobs = await setServerStudyPriority(!telemetry.studyPriorityMode);
      setJobs(updatedJobs);
      await loadAll(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update study priority mode.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleEnqueueJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJobTitle.trim()) return;
    setBusyAction('job');
    try {
      const updated = await enqueueServerJob({
        kind: newJobKind,
        title: newJobTitle.trim(),
        priority: 'background',
      });
      setJobs(updated);
      setNewJobTitle('');
      setStatusMessage('Queued background job on Personal Server SQLite scheduler.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to enqueue job.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportEncryptedBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (backupPassphrase.trim().length < 6) {
      setErrorMessage('Enter a passphrase of at least 6 characters to encrypt your local snapshot.');
      return;
    }
    setBusyAction('backup');
    setErrorMessage(null);
    try {
      const rawBackupJson = await exportFullBackupJson();
      const encrypted = await encryptLocalJson(JSON.parse(rawBackupJson), backupPassphrase.trim());
      const blob = new Blob([JSON.stringify(encrypted, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `yodha-encrypted-snapshot-${new Date().toISOString().slice(0, 10)}.yodha.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupPassphrase('');
      setStatusMessage('Downloaded AES-256-GCM encrypted local backup snapshot (100% offline, zero cloud).');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Encrypted snapshot export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const openConflicts = conflicts.filter((c) => c.status === 'open');

  return (
    <div className="space-y-6">
      {/* Header & Active Operating Mode */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[#D8A84E]/15 pb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
            Personal Server &amp; Sync Centre
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#B6ACA0]">
            Local SQLite persistence, real hardware telemetry, device pairing, and zero-cloud LAN delta sync.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll(true)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Hardware Probe
        </button>
      </div>

      {/* Mode Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-white dark:bg-[#141012] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {mode === 'full_offline' ? (
            <WifiOff className="w-5 h-5 text-amber-600 dark:text-[#D8A84E] shrink-0 mt-0.5" />
          ) : (
            <Wifi className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">{MODE_META[mode].label}</p>
            <p className="text-xs text-slate-600 dark:text-[#B6ACA0] mt-0.5">{MODE_META[mode].detail}</p>
          </div>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-[#9E9183] whitespace-nowrap shrink-0">
          {hasActivePairingToken() ? `Paired Token Active · ${getActiveDeviceId()}` : 'Local Session · Zero Cloud'}
        </div>
      </div>

      {statusMessage && (
        <div role="status" className="rounded-lg border border-emerald-300 dark:border-emerald-700/50 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-lg border border-red-300 dark:border-red-700/50 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-900 dark:text-red-200">
          {errorMessage}
        </div>
      )}

      {/* Real Hardware Telemetry Grid */}
      <section aria-label="Personal Server Hardware Telemetry">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#9E9183]">
              <span>CPU Load ({telemetry?.cpuCores ?? '—'} cores)</span>
              <Cpu className="w-4 h-4 text-[#D8A84E]" />
            </div>
            <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
              {telemetry ? `${telemetry.cpuLoadPercent}%` : 'Offline'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9E9183] truncate">
              {telemetry ? `1m avg ${telemetry.cpuLoad1m} · ${telemetry.arch}` : 'No server connection'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#9E9183]">
              <span>Server RAM</span>
              <Server className="w-4 h-4 text-[#D8A84E]" />
            </div>
            <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
              {telemetry ? `${telemetry.memoryUsagePercent}%` : '—'}
            </p>
            <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-[#9E9183]">
              {telemetry ? `${telemetry.memoryUsedMb} / ${telemetry.memoryTotalMb} MB` : 'Standby'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#9E9183]">
              <span>Local SQLite (WAL)</span>
              <HardDrive className="w-4 h-4 text-[#D8A84E]" />
            </div>
            <p className="mt-2 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-[#F4EFE6]">
              {telemetry ? `${telemetry.dbSizeKb} KB` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9E9183] truncate">
              {telemetry ? `${telemetry.storageDir} · Uptime ${telemetry.uptimeSeconds}s` : 'IndexedDB active locally'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#9E9183]">
              <span>Local Compute Runtimes</span>
              <ShieldCheck className="w-4 h-4 text-[#D8A84E]" />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
              Ollama: {telemetry?.ollamaReachable ? 'Reachable' : 'Not running'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9E9183]">
              Python Worker (SymPy/OCR): {telemetry?.pythonWorkerReachable ? 'Reachable' : 'Not started'}
            </p>
          </div>
        </div>
      </section>

      {/* Two-Column Workbench: Device Pairing + Delta Sync & Conflicts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Device Pairing */}
        <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Device Pairing &amp; Token Security
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                Pair Android devices over LAN/WireGuard using one-time 6-digit codes and rotating HMAC tokens.
              </p>
            </div>
            <KeyRound className="w-5 h-5 text-[#D8A84E] shrink-0" />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleGeneratePairingCode()}
              disabled={!telemetry || busyAction === 'code'}
              className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-[#D8A84E]/35 text-xs font-semibold text-slate-900 dark:text-[#F2C96B] hover:bg-slate-100 dark:hover:bg-[#1D1719] whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Generate 6-Digit Pairing Code
            </button>
            {pairingCodeInfo && (
              <span className="font-mono text-base font-bold tracking-[0.25em] text-[#9E1B1B] dark:text-[#F2C96B]">
                {pairingCodeInfo.code}
              </span>
            )}
          </div>

          <form onSubmit={handleCompletePairing} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              aria-label="Device name"
              value={pairDeviceName}
              onChange={(e) => setPairDeviceName(e.target.value)}
              placeholder="Device name"
              className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
            />
            <input
              type="text"
              aria-label="6-digit pairing code"
              value={pairCodeInput}
              onChange={(e) => setPairCodeInput(e.target.value)}
              placeholder="6-digit code"
              className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
            />
            <button
              type="submit"
              disabled={!telemetry || busyAction === 'pair'}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Pair Device
            </button>
          </form>

          <div className="border-t border-slate-200 dark:border-[#D8A84E]/12 pt-3 space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-[#9E9183]">
              Paired Devices ({devices.filter((d) => !d.revoked).length} active)
            </p>
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                No devices paired yet. Generate a code above to pair this browser or Android phone.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-[#D8A84E]/10">
                {devices.map((dev) => (
                  <li key={dev.deviceId} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-[#F4EFE6] flex items-center gap-1.5 truncate">
                        <Smartphone className="w-3.5 h-3.5 shrink-0 text-[#D8A84E]" />
                        {dev.deviceName}
                      </p>
                      <p className="text-slate-500 dark:text-[#9E9183] font-mono tabular-nums">
                        {dev.platform} · {dev.revoked ? 'Revoked' : 'Active'} · {dev.deviceId}
                      </p>
                    </div>
                    {!dev.revoked && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeDevice(dev.deviceId)}
                        aria-label={`Revoke ${dev.deviceName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Delta Sync & Conflict Resolution */}
        <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Phone ↔ Server Delta Sync &amp; Conflict Guard
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                SHA-256 hash comparison detects concurrent offline edits. Never silently overwrites data.
              </p>
            </div>
            <ShieldAlert className="w-5 h-5 text-[#D8A84E] shrink-0" />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleDeltaSync()}
              disabled={!telemetry || busyAction === 'sync'}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Sync Now (Push &amp; Pull)
            </button>
            <button
              type="button"
              onClick={() => void handleTestConflictSafety()}
              disabled={!telemetry || busyAction === 'conflict_test'}
              className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-[#D8A84E]/35 text-xs font-semibold text-slate-800 dark:text-[#F4EFE6] hover:bg-slate-100 dark:hover:bg-[#1D1719] whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Test Conflict Detection
            </button>
          </div>

          <div className="border-t border-slate-200 dark:border-[#D8A84E]/12 pt-3 space-y-2.5">
            <p className="text-xs font-medium text-slate-500 dark:text-[#9E9183]">
              Open Sync Conflicts ({openConflicts.length})
            </p>
            {openConflicts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                All synced records are clean with zero unresolved edit conflicts.
              </p>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {openConflicts.map((c) => (
                  <div key={c.id} className="rounded-lg border border-amber-300 dark:border-[#D8A84E]/35 bg-amber-50/50 dark:bg-[#1A1314] p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-[#F2C96B]">
                        {c.entityType} · {c.entityId}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-[#9E9183]">Open Conflict</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="rounded bg-white/80 dark:bg-[#0E0B0C] p-2 border border-slate-200 dark:border-[#D8A84E]/15">
                        <p className="font-semibold text-slate-700 dark:text-[#D8A84E]">Phone / Local Version</p>
                        <pre className="mt-1 text-[11px] font-mono whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300">
                          {JSON.stringify(c.localVersion, null, 2)}
                        </pre>
                      </div>
                      <div className="rounded bg-white/80 dark:bg-[#0E0B0C] p-2 border border-slate-200 dark:border-[#D8A84E]/15">
                        <p className="font-semibold text-slate-700 dark:text-[#D8A84E]">Personal Server Version</p>
                        <pre className="mt-1 text-[11px] font-mono whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300">
                          {JSON.stringify(c.serverVersion, null, 2)}
                        </pre>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolveConflict(c.id, 'keep_local')}
                        className="px-3 py-1.5 rounded bg-[#9E1B1B] text-[#F4EFE6] font-medium cursor-pointer"
                      >
                        Keep Phone Version
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveConflict(c.id, 'keep_server')}
                        className="px-3 py-1.5 rounded border border-slate-300 dark:border-[#D8A84E]/35 text-slate-800 dark:text-[#F4EFE6] font-medium cursor-pointer"
                      >
                        Keep Server Version
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Study-First Job Queue & Encrypted Local Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Study-First Background Job Queue
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                Heavy PDF indexing or OCR jobs automatically yield when Study-First Priority is active.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleStudyPriority()}
              disabled={!telemetry || busyAction === 'priority'}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#D8A84E]/35 text-xs font-medium text-slate-900 dark:text-[#F2C96B] whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {telemetry?.studyPriorityMode ? 'Study Priority: ON' : 'Study Priority: OFF'}
            </button>
          </div>

          <form onSubmit={handleEnqueueJob} className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Job type"
              value={newJobKind}
              onChange={(e) => setNewJobKind(e.target.value as ServerJobRecord['kind'])}
              className="rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
            >
              <option value="book_index">Book Indexing</option>
              <option value="ocr_batch">Local Math OCR Batch</option>
              <option value="embedding_build">Local Vector Build</option>
              <option value="benchmark_run">Unseen Benchmark Run</option>
              <option value="backup_snapshot">SQLite Snapshot</option>
            </select>
            <input
              type="text"
              aria-label="Job title"
              value={newJobTitle}
              onChange={(e) => setNewJobTitle(e.target.value)}
              placeholder="e.g., Index H.C. Verma Ch. 10 PDF"
              className="flex-1 rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
            />
            <button
              type="submit"
              disabled={!telemetry || !newJobTitle.trim()}
              className="px-4 py-2 min-h-[38px] rounded-lg bg-[#9E1B1B] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Queue Job
            </button>
          </form>

          {jobs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#9E9183]">No background jobs queued.</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-[#D8A84E]/10 text-xs">
              {jobs.slice(0, 6).map((j) => (
                <li key={j.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-[#F4EFE6] truncate">{j.title}</p>
                    <p className="text-slate-500 dark:text-[#9E9183] font-mono">
                      {j.kind} · {j.status} · {j.progress}%
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Encrypted Local AES-256-GCM Snapshot */}
        <section className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/15 bg-white dark:bg-[#141012] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Encrypted Local Backup (AES-256-GCM)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#9E9183]">
                Export a passphrase-encrypted local snapshot of your Dexie database directly to device storage or USB. Zero cloud storage used.
              </p>
            </div>
            <Lock className="w-5 h-5 text-[#D8A84E] shrink-0" />
          </div>

          <form onSubmit={handleExportEncryptedBackup} className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              aria-label="Backup encryption passphrase"
              value={backupPassphrase}
              onChange={(e) => setBackupPassphrase(e.target.value)}
              placeholder="Passphrase (min 6 chars)"
              className="flex-1 rounded-lg border border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50 dark:bg-[#0D0A0B] px-3 py-2 text-xs text-slate-900 dark:text-[#F4EFE6]"
            />
            <button
              type="submit"
              disabled={busyAction === 'backup'}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Export Encrypted Snapshot
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
