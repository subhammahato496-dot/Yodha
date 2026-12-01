import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BatteryCharging,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  Download,
  FileUp,
  Flame,
  FlaskConical,
  Gauge,
  Globe,
  GraduationCap,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  MessageSquare,
  Moon,
  Network,
  PenTool,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Upload,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useQIE } from '../../hooks/useQIEStore';
import {
  db,
  exportFullBackupJson,
  exportQuestionsCsv,
  importBackupJson,
} from '../../database/local-db';
import { fetchAIStatus, type AIStatusResponse } from '../../services/aiClient';
import { PWAInstallButton } from '../../components/layout/AppShell';
import {
  DEFAULT_YODHA_ANIMATION_SETTINGS,
  type AnimationQuality,
  type ParticleDensity,
  type YodhaAnimationSettings,
} from '../../theme/yodhaMotion';
import {
  DEFAULT_BACKGROUND_PREFERENCES,
  isValidBackgroundImageSource,
  type BackgroundImagePresetId,
} from '../../theme/backgroundPreferences';
import type { ExamType } from '../../types/qforge';

const PARTICLE_DENSITY_OPTIONS: { id: ParticleDensity; label: string; desc: string }[] = [
  { id: 'low', label: 'Low', desc: 'Light golden sparks (18 + 10 dust)' },
  { id: 'medium', label: 'Medium', desc: 'Balanced warm glow (40 + 22 dust)' },
  { id: 'high', label: 'High', desc: 'Default · Rich golden halos (64 + 34 dust)' },
  { id: 'ultra', label: 'Ultra', desc: 'Full cinema dust & embers (96 + 52 dust)' },
];

const QUALITY_OPTIONS: { id: AnimationQuality; label: string; desc: string }[] = [
  { id: 'ultra', label: 'Ultra', desc: 'Full 60 fps particles & parallax' },
  { id: 'high', label: 'High', desc: 'Rich cinema atmosphere' },
  { id: 'balanced', label: 'Balanced', desc: 'Recommended · smooth & efficient' },
  { id: 'low', label: 'Low', desc: 'Minimal light motion (30 fps)' },
  { id: 'off', label: 'Off', desc: 'Completely static UI' },
];

export const MoreHubPage: React.FC = () => {
  const navigate = useNavigate();
  const { analytics, mistakes, testAttempts, syncQueue, targetProgressList } = useQForge();
  const { concepts, resources, agents, studioFiles, datasetRecords, aiTools, uploadedDocuments, verificationQueue, chatConversations, savedDiagrams } = useQIE();
  const openMistakes = mistakes.filter((m) => !m.resolved).length;
  const activeTargetCount = targetProgressList.filter((tp) => !tp.isHistorical).length;
  const needsReviewCount = verificationQueue.filter(
    (v) => v.status === 'Needs Review' || v.status === 'AI Classified' || v.status === 'Extracted'
  ).length;

  const destinations = [
    {
      to: '/personal-server',
      title: 'Personal Server & Sync Centre',
      subtitle: 'Local SQLite (WAL), live hardware telemetry, 6-digit pairing auth, conflict-safe LAN sync & AES-256-GCM backups',
      icon: HardDrive,
    },
    {
      to: '/debate',
      title: 'Multi-Professor Debate & 6-State Verifier',
      subtitle: '12 specialist professors (incl. Biology), blind Round 1, minority dissent & decoupled verification (zero majority vote)',
      icon: ShieldCheck,
    },
    {
      to: '/memory-graph',
      title: '4-Layer Unified Memory & Knowledge Graph',
      subtitle: 'Strict Student/Academic/Reasoning/System memory isolation, version rollback & prerequisite chains',
      icon: Network,
    },
    {
      to: '/research',
      title: 'Research Intelligence Engine',
      subtitle: 'Multi-source comparison, contradiction detection, prompt-injection guard & Fact/Claim/Hypothesis labeling',
      icon: Globe,
    },
    {
      to: '/content-studio',
      title: 'Content & Voice Study Studio',
      subtitle: 'Absolute-Zero lessons, formula sheets, active flashcards, printable worksheets & hands-free voice study',
      icon: Sparkles,
    },
    {
      to: '/command-centre',
      title: 'Live Command Centre & Autonomy Log',
      subtitle: 'Real SSE event stream, 7-stage verified learning loop & rollbackable autonomy permission controls',
      icon: Gauge,
    },
    {
      to: '/plugins',
      title: 'Sandboxed Plugin Ecosystem',
      subtitle: 'Manifest-validated extensions with default-deny capabilities and global-scrubbed Web Worker isolation',
      icon: Cpu,
    },
    {
      to: '/ai-chat',
      title: 'YODHA AI Chat',
      subtitle: `${chatConversations.length} chat(s) · Switch between Local AI & Gemini/OpenAI/Claude with RAG & JEE modes`,
      icon: MessageSquare,
    },
    {
      to: '/ai-providers',
      title: 'External AI Provider Centre',
      subtitle: 'Dynamic model discovery, Universal Catalogue, Model Router & server-side key safety',
      icon: KeyRound,
    },
    {
      to: '/training-lab',
      title: 'YODHA AI Training Lab',
      subtitle: '13 JEE specialists, 10-step solver, zero-leakage JSONL splits & 9-metric unseen benchmarks',
      icon: FlaskConical,
    },
    {
      to: '/diagrams',
      title: 'Question Diagram Intelligence',
      subtitle: `${savedDiagrams.length} saved diagram(s) · Auto-generate Physics/Math/Chem SVGs & manual drawing canvas`,
      icon: PenTool,
    },
    {
      to: '/professor',
      title: 'AI Professor',
      subtitle: '7-stage verified offline solver, KaTeX derivations, function plots & honest abstention',
      icon: GraduationCap,
    },
    {
      to: '/book-intelligence',
      title: 'Book Intelligence & Upload Centre',
      subtitle: `${uploadedDocuments.length} uploaded doc(s) · PDF extraction, hierarchy & multi-concept tags`,
      icon: FileUp,
    },
    {
      to: '/verification-centre',
      title: 'Verification Centre',
      subtitle: `${needsReviewCount} pending audit · Track uploaded document statuses, audit OCR & fix JEE metadata`,
      icon: ShieldCheck,
    },
    {
      to: '/knowledge',
      title: 'YODHA Knowledge Library',
      subtitle: `${concepts.length} concept nodes · ${resources.length} indexed personal books/notes · hybrid semantic search`,
      icon: Network,
    },
    {
      to: '/ai-studio',
      title: 'YODHA AI Studio',
      subtitle: `20 QIE modules · ${studioFiles.length} Code Lab files · ${aiTools.length} tools · ${agents.length} specialists`,
      icon: Cpu,
    },
    {
      to: '/datasets',
      title: 'YODHA Dataset Manager',
      subtitle: `${datasetRecords.length} structured JSONL records · train/val/hidden-test splits · QC auditor`,
      icon: Database,
    },
    {
      to: '/targets',
      title: 'Question Targets',
      subtitle: `${activeTargetCount} active daily/weekly/monthly/yearly & subject/book targets`,
      icon: Target,
    },
    {
      to: '/mistakes',
      title: 'Mistake Notebook',
      subtitle: `${openMistakes} open mistake(s) classified across 8 root-cause categories`,
      icon: AlertTriangle,
    },
    {
      to: '/revision',
      title: 'Revision Centre',
      subtitle: `${analytics.dueRevisionsCount} due now · adaptive 0d → 30d spaced retrieval`,
      icon: RotateCcw,
    },
    {
      to: '/mock-tests',
      title: 'Test Centre (CBT)',
      subtitle: `${testAttempts.length} exam(s) completed · custom builder, CBT palette & crash recovery`,
      icon: Clock,
    },
    {
      to: '/pyq',
      title: 'PYQ Intelligence',
      subtitle: 'Verified exam-year analytics with zero fabricated PYQ claims',
      icon: ShieldCheck,
    },
    {
      to: '/import',
      title: 'Import & Research Lab',
      subtitle: 'Multi-page OCR, Offline Direct Image storage & Olympiad variations',
      icon: FileUp,
    },
    {
      to: '/settings',
      title: 'Settings, Motion & Backup',
      subtitle: `Appearance, animation quality, splash replay & IndexedDB backup (${syncQueue.length} local queue events)`,
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-600 dark:text-[#D8A84E]">
          YODHA · योद्धा
        </p>
        <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white mt-0.5">
          All Command Modules
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Dedicated modules strictly focused on JEE Main, JEE Advanced &amp; Physics Olympiad mastery, revision, and independent AI engineering.
        </p>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {destinations.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className="w-full min-h-[68px] px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-blue-700 dark:text-[#D8A84E] shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.subtitle}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const SettingsAndBackupPage: React.FC = () => {
  const {
    settings,
    animationSettings,
    effectiveMotion,
    backgroundPrefs,
    updateSettings,
    updateAnimationSettings,
    updateBackgroundPrefs,
    toggleTheme,
    triggerSplashReplay,
    syncQueue,
    questions,
    questionAssets,
    attempts,
    targets,
    refresh,
  } = useQForge();
  const { concepts, resources, studioFiles, benchmarkRuns, datasetRecords, aiTools, refreshQIE } = useQIE();
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAIStatus().then(setAiStatus).catch(() => {});
  }, []);

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = async () => {
    const json = await exportFullBackupJson();
    triggerDownload(json, `yodha-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    setNotice('Exported full YODHA backup (JSON including questions, images, attempts, targets, tests, Knowledge Engine & AI Studio).');
  };

  const handleExportCsv = async () => {
    const csv = await exportQuestionsCsv();
    triggerDownload(csv, `yodha-questions-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv');
    setNotice('Exported Question Bank summary with book & PYQ metadata (CSV).');
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      const res = await importBackupJson(text);
      await Promise.all([refresh(), refreshQIE()]);
      setNotice(
        `Restored ${res.importedQuestions} questions, ${res.importedAttempts} attempts, and ${res.importedTargets} targets (plus Knowledge Engine & AI Studio records) into local IndexedDB.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import backup JSON.');
    }
  };

  const handleClearSyncQueue = async () => {
    await db.syncQueue.clear();
    await refresh();
    setNotice('Cleared local change log queue (no remote cloud server is connected in this local-first build).');
  };

  const effectToggles: {
    key: keyof Pick<
      YodhaAnimationSettings,
      | 'goldenParticles'
      | 'embers'
      | 'backgroundMovement'
      | 'parallax'
      | 'glow'
      | 'pageTransitions'
      | 'animatedSplash'
    >;
    label: string;
    detail: string;
  }[] = [
    { key: 'goldenParticles', label: 'Golden Particles', detail: 'Ambient floating gold dust on Home' },
    { key: 'embers', label: 'Embers', detail: 'Low-density crimson-orange embers on Home' },
    { key: 'backgroundMovement', label: 'Background Movement', detail: 'Subtle atmospheric warrior artwork drift' },
    { key: 'parallax', label: 'Parallax Depth', detail: 'Gentle pointer-responsive backdrop tilt' },
    { key: 'glow', label: 'Atmospheric Glow', detail: 'Soft warm crimson-gold radial lighting' },
    { key: 'pageTransitions', label: 'Page Transitions', detail: 'Smooth GPU-composited route reveals' },
    { key: 'animatedSplash', label: 'Animated Opening Splash', detail: 'Official YODHA emblem intro on fresh launch' },
  ];

  const performanceToggles: {
    key: keyof Pick<
      YodhaAnimationSettings,
      'reducedMotion' | 'batterySaver' | 'lowPerformanceMode' | 'staticBackground'
    >;
    label: string;
    detail: string;
  }[] = [
    { key: 'reducedMotion', label: 'Reduced Motion', detail: 'Disables all animations & splash motion immediately' },
    { key: 'batterySaver', label: 'Battery Saver Mode', detail: 'Locks background static, disables embers & caps motion' },
    { key: 'lowPerformanceMode', label: 'Low Performance Mode', detail: 'Zero canvas particles & glow for budget Android phones' },
    { key: 'staticBackground', label: 'Static Background', detail: 'Keeps official Warrior Artwork crisp with zero movement' },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Appearance, Animation & Performance Settings (Part 7) */}
      <section
        aria-label="Appearance, Animation and Performance Settings"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-amber-700 dark:text-[#D8A84E]">
              YODHA · योद्धा Experience Engine
            </p>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-700 dark:text-[#D8A84E]" />
              Appearance, Animation &amp; Performance Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cinematic atmosphere runs exclusively on Home. Practice &amp; Test Centre stay 100% distraction-free at all settings.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={triggerSplashReplay}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              Replay Opening Animation
            </button>
          </div>
        </div>

        {/* Theme Mode Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Visual Theme</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {settings?.theme === 'dark'
                ? 'YODHA Obsidian Dark (Rich Black, Charcoal, Crimson & Antique Gold)'
                : 'Warm Ivory Light (High-contrast daylight reading surface)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void toggleTheme()}
            className="inline-flex items-center gap-2 min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            {settings?.theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#D8A84E]" />
                Switch to Warm Ivory Light
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-blue-700" />
                Switch to Obsidian Dark
              </>
            )}
          </button>
        </div>

        {/* Animation Quality Tier */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-blue-700 dark:text-[#D8A84E]" />
              Animation Quality &amp; Global Particle Density
            </p>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {effectiveMotion.effectiveParticleDensity.toUpperCase()} · {effectiveMotion.particleCount} gold · {effectiveMotion.dustCount} dust · {effectiveMotion.emberCount} embers · {effectiveMotion.targetFps} fps
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Particle Density">
            {PARTICLE_DENSITY_OPTIONS.map((opt) => {
              const active = animationSettings.particleDensity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => void updateAnimationSettings({ particleDensity: opt.id })}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#9E1B1B] dark:border-[#D8A84E] bg-[#9E1B1B]/10 dark:bg-[#9E1B1B]/25 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label} Particles</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2" role="radiogroup" aria-label="Animation Quality">
            {QUALITY_OPTIONS.map((opt) => {
              const active = animationSettings.quality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => void updateAnimationSettings({ quality: opt.id })}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-700 dark:border-[#D8A84E] bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
          {effectiveMotion.autoDowngraded && effectiveMotion.autoDowngradeReason && (
            <p className="text-[11px] font-mono text-amber-700 dark:text-[#D8A84E]">
              Hardware protection active: {effectiveMotion.autoDowngradeReason}
            </p>
          )}
        </div>

        {/* Independent Background Image & Light/Dark Theme Studio (Part 7) */}
        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#9E1B1B] dark:text-[#D8A84E]" />
                Background Image (Persists Across Dark &amp; Light Theme)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Saved independently from theme mode. Switching between Dark and Light preserves your image with calibrated contrast.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void updateBackgroundPrefs(DEFAULT_BACKGROUND_PREFERENCES)}
              className="text-[11px] font-medium text-blue-700 dark:text-[#D8A84E] hover:underline cursor-pointer"
            >
              Reset Background
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: 'official_warrior', label: 'Official Warrior' },
                { id: 'crimson_ember', label: 'Crimson Ember' },
                { id: 'custom_upload', label: backgroundPrefs.customImageName ? 'Custom Image' : 'Upload Custom' },
                { id: 'none', label: 'Clean Surface' },
              ] as { id: BackgroundImagePresetId; label: string }[]
            ).map((preset) => {
              const active = backgroundPrefs.presetId === preset.id;
              if (preset.id === 'custom_upload' && !backgroundPrefs.customImageDataUrl) {
                return (
                  <label
                    key={preset.id}
                    className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40 px-3 py-2.5 text-left cursor-pointer hover:border-[#D8A84E]"
                  >
                    <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Upload Image
                    </span>
                    <span className="block text-[10px] text-slate-500 mt-0.5">PNG/JPG/WebP (&le;4MB)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 4_200_000) {
                          setError('Background image must be 4 MB or smaller.');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                          if (!isValidBackgroundImageSource(dataUrl)) {
                            setError('Unsupported or invalid image file.');
                            return;
                          }
                          setError(null);
                          void updateBackgroundPrefs({
                            presetId: 'custom_upload',
                            customImageDataUrl: dataUrl,
                            customImageName: file.name,
                          });
                          setNotice(`Saved custom background "${file.name}" for both Dark and Light themes.`);
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                );
              }
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void updateBackgroundPrefs({ presetId: preset.id })}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#9E1B1B] dark:border-[#D8A84E] bg-[#9E1B1B]/10 dark:bg-[#9E1B1B]/25 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <p className="text-xs font-semibold truncate">{preset.label}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {preset.id === 'custom_upload' ? backgroundPrefs.customImageName : active ? 'Active' : 'Select'}
                  </p>
                </button>
              );
            })}
          </div>

          {backgroundPrefs.customImageDataUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
              <span className="truncate text-slate-700 dark:text-slate-300">
                Custom image stored: <strong>{backgroundPrefs.customImageName ?? 'Uploaded image'}</strong>
              </span>
              <div className="flex items-center gap-3">
                <label className="text-blue-700 dark:text-[#D8A84E] font-medium hover:underline cursor-pointer">
                  Replace
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file || file.size > 4_200_000) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                        if (isValidBackgroundImageSource(dataUrl)) {
                          void updateBackgroundPrefs({
                            presetId: 'custom_upload',
                            customImageDataUrl: dataUrl,
                            customImageName: file.name,
                          });
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    void updateBackgroundPrefs({
                      presetId: 'official_warrior',
                      customImageDataUrl: null,
                      customImageName: null,
                    })
                  }
                  className="text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">Dark Theme Calibration</p>
              <label className="block">
                <span className="flex justify-between text-[11px] text-slate-500">
                  <span>Image Opacity</span>
                  <span className="font-mono">{Math.round(backgroundPrefs.darkImageOpacity * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.02}
                  value={backgroundPrefs.darkImageOpacity}
                  onChange={(e) => void updateBackgroundPrefs({ darkImageOpacity: Number(e.target.value) })}
                  className="w-full accent-[#9E1B1B]"
                />
              </label>
              <label className="block">
                <span className="flex justify-between text-[11px] text-slate-500">
                  <span>Dark Scrim Overlay</span>
                  <span className="font-mono">{Math.round(backgroundPrefs.darkOverlayStrength * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0.2}
                  max={0.95}
                  step={0.02}
                  value={backgroundPrefs.darkOverlayStrength}
                  onChange={(e) => void updateBackgroundPrefs({ darkOverlayStrength: Number(e.target.value) })}
                  className="w-full accent-[#D8A84E]"
                />
              </label>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">Light Theme Calibration</p>
              <label className="block">
                <span className="flex justify-between text-[11px] text-slate-500">
                  <span>Image Opacity</span>
                  <span className="font-mono">{Math.round(backgroundPrefs.lightImageOpacity * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.65}
                  step={0.02}
                  value={backgroundPrefs.lightImageOpacity}
                  onChange={(e) => void updateBackgroundPrefs({ lightImageOpacity: Number(e.target.value) })}
                  className="w-full accent-[#9E1B1B]"
                />
              </label>
              <label className="block">
                <span className="flex justify-between text-[11px] text-slate-500">
                  <span>Warm Ivory Veil</span>
                  <span className="font-mono">{Math.round(backgroundPrefs.lightOverlayStrength * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0.35}
                  max={0.92}
                  step={0.02}
                  value={backgroundPrefs.lightOverlayStrength}
                  onChange={(e) => void updateBackgroundPrefs({ lightOverlayStrength: Number(e.target.value) })}
                  className="w-full accent-[#D8A84E]"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Independent Visual Effect Toggles */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-blue-700 dark:text-[#D8A84E]" />
            Individual Cinematic Effects
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {effectToggles.map((item) => {
              const checked = animationSettings[item.key];
              return (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-3.5 py-2.5 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {item.detail}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => void updateAnimationSettings({ [item.key]: e.target.checked })}
                    className="mt-1 h-4 w-4 accent-[#9E1B1B] shrink-0 cursor-pointer"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Performance, Battery & Accessibility Overrides */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              Accessibility, Battery &amp; Android Performance
            </p>
            <button
              type="button"
              onClick={() => void updateAnimationSettings(DEFAULT_YODHA_ANIMATION_SETTINGS)}
              className="text-[11px] font-medium text-blue-700 dark:text-[#D8A84E] hover:underline cursor-pointer"
            >
              Reset Motion Defaults
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {performanceToggles.map((item) => {
              const checked = animationSettings[item.key];
              return (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-3.5 py-2.5 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {item.detail}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => void updateAnimationSettings({ [item.key]: e.target.checked })}
                    className="mt-1 h-4 w-4 accent-[#9E1B1B] shrink-0 cursor-pointer"
                  />
                </label>
              );
            })}
          </div>
        </div>
      </section>

      {/* Study Preferences */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
          Examination &amp; Practice Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-exam" className="block text-xs text-slate-500 mb-1">
              Target Examination
            </label>
            <select
              id="pref-exam"
              value={settings?.selected_exam ?? 'JEE Advanced'}
              onChange={(e) => void updateSettings({ selected_exam: e.target.value as ExamType })}
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="JEE Main">JEE Main</option>
              <option value="JEE Advanced">JEE Advanced</option>
              <option value="Physics Olympiad">Physics Olympiad</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-target" className="block text-xs text-slate-500 mb-1">
              Daily Question Target
            </label>
            <input
              id="pref-target"
              type="number"
              min={1}
              max={60}
              value={settings?.daily_question_target ?? 8}
              onChange={(e) =>
                void updateSettings({ daily_question_target: Math.max(1, Number(e.target.value) || 8) })
              }
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings?.require_independent_attempt_before_ai)}
            onChange={(e) =>
              void updateSettings({ require_independent_attempt_before_ai: e.target.checked })
            }
          />
          Enforce independent attempt before unlocking AI Question X-Ray (Learning Mode override allowed)
        </label>

        <div className="pt-2">
          <PWAInstallButton />
        </div>
      </section>

      {/* Data Ownership: Export / Restore */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-blue-700 dark:text-[#D8A84E]" />
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Local Offline Data Ownership &amp; Backup
          </h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Stored locally in browser IndexedDB (Dexie.js v7):{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{questions.length}</span> questions ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{questionAssets.length}</span> attached images ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{attempts.length}</span> append-only attempts ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{targets.length}</span> targets ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{concepts.length}</span> knowledge nodes ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{resources.length}</span> indexed books/notes ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{datasetRecords.length}</span> dataset records ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{studioFiles.length}</span> studio files ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{aiTools.length}</span> AI tools ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{benchmarkRuns.length}</span> benchmark runs ·{' '}
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{syncQueue.length}</span> local queue entries.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Full JSON Backup
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Questions CSV
          </button>
          <label className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer">
            <Upload className="w-4 h-4" />
            Restore JSON Backup
            <input type="file" accept="application/json" onChange={handleRestoreJson} className="sr-only" />
          </label>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Local Storage Notice: All changes are persisted locally in IndexedDB ({syncQueue.length} local queue entry{syncQueue.length === 1 ? '' : 's'}). No external cloud sync backend is connected — use JSON Backup above to move data across devices.
          </span>
          {syncQueue.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearSyncQueue()}
              className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer shrink-0"
            >
              Clear Local Queue
            </button>
          )}
        </div>
      </section>

      {/* Offline vs Internet-Required Capabilities */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
          Offline vs Internet-Required Capabilities
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-1.5">
            <p className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" />
              100% Offline (IndexedDB)
            </p>
            <ul className="space-y-1 text-emerald-800 dark:text-emerald-300 list-disc pl-4">
              <li>Question Bank, filters, search, bulk actions &amp; detail view</li>
              <li>Direct Image Question Storage (multi-photo + zoom/rotate)</li>
              <li>Manual Question Creation with LaTeX toolbar &amp; source metadata</li>
              <li>Independent Practice Engine (all 8 question types)</li>
              <li>Custom Test Center CBT, autosave &amp; crash/reload recovery</li>
              <li>Mistake Notebook, Spaced Revision &amp; Question Mastery</li>
              <li>Question Analytics, Date Ranges, Heatmap &amp; Targets</li>
              <li>Full JSON Backup / Restore &amp; CSV Export</li>
            </ul>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              Internet Required (Server-Side AI Gateway)
            </p>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>Camera / Multi-Page OCR Text &amp; LaTeX Extraction</li>
              <li>AI Auto-Classify (subject, chapter, topic, difficulty, type)</li>
              <li>AI Progressive Hints, Question X-Ray &amp; Multi-Method Solutions</li>
              <li>AI Mistake Root-Cause Diagnosis</li>
              <li>AI Olympiad / JEE Variation Generator</li>
            </ul>
            <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
              AI keys stay strictly on the server and are never exposed to the browser.
            </p>
          </div>
        </div>
      </section>

      {/* Server-Side AI Gateway Overview (zero secrets exposed) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
          Server-Side AI Gateway Providers
        </h2>
        <p className="text-xs text-slate-500">
          All AI provider credentials are stored exclusively on the backend server. AI features remain optional while offline solving works continuously.
        </p>
        {aiStatus ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {aiStatus.providers.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                  <span className="text-slate-400"> · {p.model}</span>
                </div>
                <span
                  className={
                    p.configured
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-slate-400'
                  }
                >
                  {p.configured ? 'Configured on server' : 'Optional adapter standby'}
                </span>
              </div>
            ))}
            <div className="pt-2.5 text-slate-500 font-mono tabular-nums">
              Session requests: {aiStatus.usage.total_requests} · Tokens tracked: {aiStatus.usage.total_tokens}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Gateway status unavailable while offline.</p>
        )}
      </section>
    </div>
  );
};
