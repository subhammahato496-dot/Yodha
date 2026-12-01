import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { db, ensureDatabaseSeeded } from '../database/local-db';
import {
  computeDetailedAnalytics,
  computePerformanceAnalytics,
  recommendNextQuestions,
  type DetailedQuestionAnalytics,
  type PerformanceAnalyticsSummary,
  type RecommendedQuestion,
} from '../engine/analytics';
import { evaluateTargetProgress, type TargetProgress } from '../engine/targets';
import {
  detectBrowserDeviceProfile,
  mergeAnimationSettings,
  resolveEffectiveMotionConfig,
  type EffectiveMotionConfig,
  type YodhaAnimationSettings,
} from '../theme/yodhaMotion';
import {
  loadBackgroundPreferencesFromStorage,
  sanitizeBackgroundPreferences,
  saveBackgroundPreferencesToStorage,
  type BackgroundPreferences,
} from '../theme/backgroundPreferences';
import type {
  ActiveTestSession,
  AIAnalysisRecord,
  AttemptRecord,
  Chapter,
  HintRecord,
  ImportJob,
  MasteryRecord,
  MistakeRecord,
  MockTest,
  PracticeDraft,
  Question,
  QuestionAsset,
  QuestionOption,
  RevisionScheduleRecord,
  SolutionRecord,
  SourceRecord,
  Subject,
  SyncQueueItem,
  TargetRecord,
  TestAttempt,
  Topic,
  UserSettings,
} from '../types/qforge';

export interface QForgeContextValue {
  ready: boolean;
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  sources: SourceRecord[];
  questions: Question[];
  allQuestionsIncludingDeleted: Question[];
  questionAssets: QuestionAsset[];
  options: QuestionOption[];
  solutions: SolutionRecord[];
  hints: HintRecord[];
  attempts: AttemptRecord[];
  mistakes: MistakeRecord[];
  revisions: RevisionScheduleRecord[];
  masteryRecords: MasteryRecord[];
  masteryByQuestionId: Record<string, MasteryRecord>;
  tests: MockTest[];
  testAttempts: TestAttempt[];
  activeTestSessions: ActiveTestSession[];
  targets: TargetRecord[];
  targetProgressList: TargetProgress[];
  aiAnalyses: AIAnalysisRecord[];
  importJobs: ImportJob[];
  syncQueue: SyncQueueItem[];
  drafts: PracticeDraft[];
  settings: UserSettings | null;
  animationSettings: YodhaAnimationSettings;
  effectiveMotion: EffectiveMotionConfig;
  backgroundPrefs: BackgroundPreferences;
  replaySplashCounter: number;
  analytics: PerformanceAnalyticsSummary;
  detailedAnalytics: DetailedQuestionAnalytics;
  recommendations: RecommendedQuestion[];
  refresh: () => Promise<void>;
  toggleTheme: () => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  updateAnimationSettings: (patch: Partial<YodhaAnimationSettings>) => Promise<void>;
  updateBackgroundPrefs: (patch: Partial<BackgroundPreferences>) => Promise<void>;
  triggerSplashReplay: () => void;
}

const QForgeContext = createContext<QForgeContextValue | null>(null);

export const QForgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [questionAssets, setQuestionAssets] = useState<QuestionAsset[]>([]);
  const [options, setOptions] = useState<QuestionOption[]>([]);
  const [solutions, setSolutions] = useState<SolutionRecord[]>([]);
  const [hints, setHints] = useState<HintRecord[]>([]);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [revisions, setRevisions] = useState<RevisionScheduleRecord[]>([]);
  const [masteryRecords, setMasteryRecords] = useState<MasteryRecord[]>([]);
  const [tests, setTests] = useState<MockTest[]>([]);
  const [testAttempts, setTestAttempts] = useState<TestAttempt[]>([]);
  const [activeTestSessions, setActiveTestSessions] = useState<ActiveTestSession[]>([]);
  const [targets, setTargets] = useState<TargetRecord[]>([]);
  const [aiAnalyses, setAiAnalyses] = useState<AIAnalysisRecord[]>([]);
  const [importJobs, setImportJobs] = useState<ImportJob[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [drafts, setDrafts] = useState<PracticeDraft[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [backgroundPrefs, setBackgroundPrefs] = useState<BackgroundPreferences>(() =>
    loadBackgroundPreferencesFromStorage()
  );
  const [replaySplashCounter, setReplaySplashCounter] = useState(0);
  const [deviceProfile, setDeviceProfile] = useState(() => detectBrowserDeviceProfile());

  const backgroundPrefsRef = React.useRef<BackgroundPreferences>(backgroundPrefs);
  backgroundPrefsRef.current = backgroundPrefs;

  const refresh = useCallback(async () => {
    await ensureDatabaseSeeded();
    const [
      s,
      ch,
      top,
      src,
      qs,
      assets,
      opts,
      sols,
      hnts,
      atts,
      msts,
      revs,
      mast,
      tsts,
      tAtts,
      actSess,
      targs,
      aiAn,
      imp,
      syncQ,
      drfts,
      sett,
    ] = await Promise.all([
      db.subjects.orderBy('sort_order').toArray(),
      db.chapters.toArray(),
      db.topics.toArray(),
      db.sources.toArray(),
      db.questions.toArray(),
      db.questionAssets.toArray(),
      db.questionOptions.toArray(),
      db.solutions.toArray(),
      db.hints.toArray(),
      db.attempts.toArray(),
      db.mistakes.toArray(),
      db.revisionSchedule.toArray(),
      db.masteryRecords.toArray(),
      db.tests.toArray(),
      db.testAttempts.toArray(),
      db.activeTestSessions.toArray(),
      db.targets.toArray(),
      db.aiAnalysis.toArray(),
      db.importJobs.toArray(),
      db.syncQueue.toArray(),
      db.practiceDrafts.toArray(),
      db.userSettings.get('settings_default'),
    ]);

    setSubjects(s);
    setChapters(ch.sort((a, b) => a.syllabus_order - b.syllabus_order));
    setTopics(top);
    setSources(src);
    setAllQuestions(qs.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })));
    setQuestionAssets(assets.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)));
    setOptions(opts.sort((a, b) => a.option_order - b.option_order));
    setSolutions(sols);
    setHints(hnts.sort((a, b) => a.hint_level - b.hint_level));
    setAttempts(atts.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()));
    setMistakes(msts.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    setRevisions(revs);
    setMasteryRecords(mast);
    setTests(tsts.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    setTestAttempts(tAtts.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()));
    setActiveTestSessions(actSess.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()));
    setTargets(targs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    setAiAnalyses(aiAn);
    setImportJobs(imp.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    setSyncQueue(syncQ.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
    setDrafts(drfts.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()));
    let resolvedSettings = sett ?? null;
    if (resolvedSettings && !resolvedSettings.yodha_theme_initialized) {
      resolvedSettings = {
        ...resolvedSettings,
        theme: 'dark',
        display_name:
          resolvedSettings.display_name === 'Student Workspace'
            ? 'YODHA Warrior'
            : resolvedSettings.display_name,
        yodha_theme_initialized: true,
        updated_at: new Date().toISOString(),
      };
      await db.userSettings.put(resolvedSettings);
    }
    // Hydrate independent background preferences from whichever storage is newer (localStorage vs IndexedDB)
    const lsBg = loadBackgroundPreferencesFromStorage();
    if (resolvedSettings?.background_preferences) {
      const dbBg = sanitizeBackgroundPreferences(resolvedSettings.background_preferences);
      const chosen =
        new Date(dbBg.updatedAt).getTime() >= new Date(lsBg.updatedAt).getTime() ? dbBg : lsBg;
      backgroundPrefsRef.current = chosen;
      setBackgroundPrefs(chosen);
      saveBackgroundPreferencesToStorage(chosen);
    } else {
      backgroundPrefsRef.current = lsBg;
      setBackgroundPrefs(lsBg);
    }
    setSettings(resolvedSettings);
    setReady(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Only update deviceProfile when mobile breakpoint or reduced-motion actually changes
  useEffect(() => {
    const onResize = () => {
      const next = detectBrowserDeviceProfile();
      setDeviceProfile((prev) =>
        prev.isMobileViewport === next.isMobileViewport &&
        prev.prefersReducedMotion === next.prefersReducedMotion
          ? prev
          : next
      );
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const animationSettings = useMemo(
    () => mergeAnimationSettings(settings?.animation_settings),
    [settings?.animation_settings]
  );

  const effectiveMotion = useMemo(
    () => resolveEffectiveMotionConfig(animationSettings, deviceProfile),
    [animationSettings, deviceProfile]
  );

  useEffect(() => {
    const root = document.documentElement;
    const isDark = (settings?.theme ?? 'dark') === 'dark';
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (animationSettings.reducedMotion || effectiveMotion.effectiveQuality === 'off') {
      root.classList.add('yodha-reduced-motion');
    } else {
      root.classList.remove('yodha-reduced-motion');
    }
  }, [settings?.theme, animationSettings.reducedMotion, effectiveMotion.effectiveQuality]);

  const settingsRef = React.useRef<UserSettings | null>(null);
  settingsRef.current = settings;

  const updateSettings = useCallback(async (patch: Partial<UserSettings>) => {
    const current = settingsRef.current;
    if (!current) return;
    const updated: UserSettings = {
      ...current,
      ...patch,
      yodha_theme_initialized: true,
      updated_at: new Date().toISOString(),
    };
    settingsRef.current = updated;
    setSettings(updated);
    await db.userSettings.put(updated);
  }, []);

  const updateAnimationSettings = useCallback(async (patch: Partial<YodhaAnimationSettings>) => {
    const current = settingsRef.current;
    if (!current) return;
    const nextAnim = mergeAnimationSettings({
      ...current.animation_settings,
      ...patch,
    });
    const updated: UserSettings = {
      ...current,
      animation_settings: nextAnim,
      yodha_theme_initialized: true,
      updated_at: new Date().toISOString(),
    };
    settingsRef.current = updated;
    setSettings(updated);
    await db.userSettings.put(updated);
  }, []);

  const updateBackgroundPrefs = useCallback(async (patch: Partial<BackgroundPreferences>) => {
    const merged = saveBackgroundPreferencesToStorage({
      ...backgroundPrefsRef.current,
      ...patch,
    });
    backgroundPrefsRef.current = merged;
    setBackgroundPrefs(merged);

    const current = settingsRef.current;
    if (current) {
      const updated: UserSettings = {
        ...current,
        background_preferences: merged,
        yodha_theme_initialized: true,
        updated_at: new Date().toISOString(),
      };
      settingsRef.current = updated;
      setSettings(updated);
      await db.userSettings.put(updated);
    }
  }, []);

  const triggerSplashReplay = useCallback(() => {
    setReplaySplashCounter((c) => c + 1);
  }, []);

  // Theme switch strictly updates theme only — NEVER resets or clears backgroundPrefs
  const toggleTheme = useCallback(async () => {
    const current = settingsRef.current;
    if (!current) return;
    await updateSettings({ theme: current.theme === 'dark' ? 'light' : 'dark' });
  }, [updateSettings]);

  const questions = useMemo(() => allQuestions.filter((q) => !q.deleted_at), [allQuestions]);

  const masteryByQuestionId = useMemo(() => {
    const map: Record<string, MasteryRecord> = {};
    for (const m of masteryRecords) {
      map[m.question_id] = m;
    }
    return map;
  }, [masteryRecords]);

  const analytics = useMemo(
    () =>
      computePerformanceAnalytics({
        questions,
        attempts,
        mistakes,
        revisions,
        masteryMap: masteryByQuestionId,
        subjects,
        topics,
      }),
    [questions, attempts, mistakes, revisions, masteryByQuestionId, subjects, topics]
  );

  const detailedAnalytics = useMemo(
    () =>
      computeDetailedAnalytics({
        questions: allQuestions,
        attempts,
        subjects,
        chapters,
        topics,
        sources,
      }),
    [allQuestions, attempts, subjects, chapters, topics, sources]
  );

  const targetProgressList = useMemo(
    () =>
      targets.map((target) =>
        evaluateTargetProgress({
          target,
          attempts,
          questions: allQuestions,
          sources,
        })
      ),
    [targets, attempts, allQuestions, sources]
  );

  const recommendations = useMemo(
    () =>
      recommendNextQuestions({
        questions,
        revisions,
        masteryMap: masteryByQuestionId,
        mistakes,
        limit: 5,
      }),
    [questions, revisions, masteryByQuestionId, mistakes]
  );

  const value: QForgeContextValue = useMemo(
    () => ({
      ready,
      subjects,
      chapters,
      topics,
      sources,
      questions,
      allQuestionsIncludingDeleted: allQuestions,
      questionAssets,
      options,
      solutions,
      hints,
      attempts,
      mistakes,
      revisions,
      masteryRecords,
      masteryByQuestionId,
      tests,
      testAttempts,
      activeTestSessions,
      targets,
      targetProgressList,
      aiAnalyses,
      importJobs,
      syncQueue,
      drafts,
      settings,
      animationSettings,
      effectiveMotion,
      backgroundPrefs,
      replaySplashCounter,
      analytics,
      detailedAnalytics,
      recommendations,
      refresh,
      toggleTheme,
      updateSettings,
      updateAnimationSettings,
      updateBackgroundPrefs,
      triggerSplashReplay,
    }),
    [
      ready,
      subjects,
      chapters,
      topics,
      sources,
      questions,
      allQuestions,
      questionAssets,
      options,
      solutions,
      hints,
      attempts,
      mistakes,
      revisions,
      masteryRecords,
      masteryByQuestionId,
      tests,
      testAttempts,
      activeTestSessions,
      targets,
      targetProgressList,
      aiAnalyses,
      importJobs,
      syncQueue,
      drafts,
      settings,
      animationSettings,
      effectiveMotion,
      backgroundPrefs,
      replaySplashCounter,
      analytics,
      detailedAnalytics,
      recommendations,
      refresh,
      toggleTheme,
      updateSettings,
      updateAnimationSettings,
      updateBackgroundPrefs,
      triggerSplashReplay,
    ]
  );

  return <QForgeContext.Provider value={value}>{children}</QForgeContext.Provider>;
};

export function useQForge(): QForgeContextValue {
  const ctx = useContext(QForgeContext);
  if (!ctx) throw new Error('useQForge must be used inside QForgeProvider');
  return ctx;
}
