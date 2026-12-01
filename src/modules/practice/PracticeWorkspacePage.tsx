import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eraser,
  Filter,
  Flag,
  HelpCircle,
  History,
  ImagePlus,
  Pause,
  Play,
  Save,
  SkipForward,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { db, generateUuid, recordAttemptAndUpdateEngines } from '../../database/local-db';
import { evaluateAnswer, EXAM_MARKING_PRESETS, formatTimerSeconds } from '../../engine/scoring';
import { isIndependentAttempt } from '../../engine/mastery';
import { formatSourceSummary, getQuestionBookName, isPYQQuestion } from '../../engine/sources';
import { MathText } from '../../components/common/MathText';
import { QuestionDiagram } from '../../components/question/QuestionDiagram';
import {
  ImageGalleryViewer,
  type GalleryImageItem,
} from '../../components/question/ImageGalleryViewer';
import {
  requestProgressiveHints,
  requestQuestionXRay,
  requestSolutionAnalysis,
  type AISolutionPayload,
} from '../../services/aiClient';
import type {
  AssistanceLevel,
  ConfidenceLevel,
  MistakeCategory,
  QuestionXRayContent,
} from '../../types/qforge';

const HINT_LEVEL_LABELS = [
  'Hint 1 · Relevant Concept',
  'Hint 2 · Key Observation',
  'Hint 3 · Solving Approach',
  'Hint 4 · Specific Next Step',
];

const MISTAKE_CATEGORIES: MistakeCategory[] = [
  'Conceptual mistake',
  'Calculation mistake',
  'Formula mistake',
  'Misreading',
  'Silly mistake',
  'Time-management issue',
  'Guessing error',
  'Unresolved doubt',
];

export const PracticeWorkspacePage: React.FC = () => {
  const { questionId } = useParams<{ questionId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    questions,
    questionAssets,
    options,
    hints,
    solutions,
    subjects,
    chapters,
    topics,
    sources,
    attempts,
    drafts,
    aiAnalyses,
    settings,
    recommendations,
    refresh,
  } = useQForge();

  // Custom Practice Session Filters
  const [showSessionFilters, setShowSessionFilters] = useState(false);
  const [fSubject, setFSubject] = useState('all');
  const [fChapter, setFChapter] = useState('all');
  const [fTopic, setFTopic] = useState('all');
  const [fBook, setFBook] = useState('all');
  const [fPyq, setFPyq] = useState<'all' | 'pyq' | 'normal'>('all');
  const [fDifficulty, setFDifficulty] = useState('all');
  const [fSpecial, setFSpecial] = useState<'all' | 'bookmarked' | 'wrong' | 'unattempted'>('all');

  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const distinctBooks = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      const b = getQuestionBookName(q, sourceById.get(q.source_id));
      if (b) set.add(b);
    }
    return Array.from(set).sort();
  }, [questions, sourceById]);

  const wrongQuestionIds = useMemo(() => {
    const set = new Set<string>();
    for (const a of attempts) {
      if (!a.is_correct && a.status !== 'skipped' && a.status !== 'unanswered') {
        set.add(a.question_id);
      }
    }
    return set;
  }, [attempts]);

  const attemptedIds = useMemo(() => new Set(attempts.map((a) => a.question_id)), [attempts]);

  const urlIdsParam = searchParams.get('ids');
  const urlIdsList = useMemo(
    () => (urlIdsParam ? urlIdsParam.split(',').filter(Boolean) : []),
    [urlIdsParam]
  );

  // Build active practice queue
  const sessionQueue = useMemo(() => {
    if (urlIdsList.length > 0) {
      const idSet = new Set(urlIdsList);
      return questions.filter((q) => idSet.has(q.id));
    }
    const hasFilter =
      fSubject !== 'all' ||
      fChapter !== 'all' ||
      fTopic !== 'all' ||
      fBook !== 'all' ||
      fPyq !== 'all' ||
      fDifficulty !== 'all' ||
      fSpecial !== 'all';
    if (!hasFilter) return questions;

    return questions.filter((q) => {
      const src = sourceById.get(q.source_id);
      if (fSubject !== 'all' && q.subject_id !== fSubject) return false;
      if (fChapter !== 'all' && q.chapter_id !== fChapter) return false;
      if (fTopic !== 'all' && q.topic_id !== fTopic) return false;
      if (fBook !== 'all' && getQuestionBookName(q, src) !== fBook) return false;
      const pyq = isPYQQuestion(q, src);
      if (fPyq === 'pyq' && !pyq) return false;
      if (fPyq === 'normal' && pyq) return false;
      if (fDifficulty !== 'all' && q.difficulty !== fDifficulty) return false;
      if (fSpecial === 'bookmarked' && !q.is_bookmarked) return false;
      if (fSpecial === 'wrong' && !wrongQuestionIds.has(q.id)) return false;
      if (fSpecial === 'unattempted' && attemptedIds.has(q.id)) return false;
      return true;
    });
  }, [
    questions,
    urlIdsList,
    fSubject,
    fChapter,
    fTopic,
    fBook,
    fPyq,
    fDifficulty,
    fSpecial,
    sourceById,
    wrongQuestionIds,
    attemptedIds,
  ]);

  const activeQuestion = useMemo(() => {
    if (questionId) {
      const exact = sessionQueue.find((q) => q.id === questionId) ?? questions.find((q) => q.id === questionId);
      if (exact) return exact;
    }
    if (urlIdsList.length > 0 && sessionQueue.length > 0) return sessionQueue[0];
    if (sessionQueue.length > 0 && sessionQueue.length !== questions.length) return sessionQueue[0];
    return recommendations[0]?.question ?? sessionQueue[0] ?? questions[0];
  }, [questionId, sessionQueue, questions, recommendations, urlIdsList]);

  const activeIdx = useMemo(
    () => (activeQuestion ? sessionQueue.findIndex((q) => q.id === activeQuestion.id) : -1),
    [sessionQueue, activeQuestion]
  );

  // Practice Workspace state
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);
  const [markedForReview, setMarkedForReview] = useState(false);
  const [confidenceLevel, setConfidenceLevel] = useState<ConfidenceLevel | ''>('');
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [textAnswerInput, setTextAnswerInput] = useState('');
  const [roughNotes, setRoughNotes] = useState('');
  const [handwrittenDataUrl, setHandwrittenDataUrl] = useState<string | null>(null);
  const [revealedHintLevels, setRevealedHintLevels] = useState<number[]>([]);
  const [viewedSolutionBeforeSubmit, setViewedSolutionBeforeSubmit] = useState(false);
  const [learningModeUnlocked, setLearningModeUnlocked] = useState(false);
  const [startedAtIso, setStartedAtIso] = useState(() => new Date().toISOString());

  // Submission & Feedback state
  const [lastAttemptId, setLastAttemptId] = useState<string | null>(null);
  const [submissionFeedback, setSubmissionFeedback] = useState<{
    isCorrect: boolean;
    isPartial: boolean;
    feedback: string;
    assistanceLevel: AssistanceLevel;
    nextReviewDays: number;
    masteryStage: string;
    attemptNumber: number;
  } | null>(null);

  // Active intelligence panel tab
  const [activePanel, setActivePanel] = useState<
    'none' | 'hints' | 'xray' | 'solution' | 'mistake' | 'history'
  >('none');

  // AI States
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [xrayData, setXrayData] = useState<{
    provider: string;
    model: string;
    confidence_note: string;
    content: QuestionXRayContent;
  } | null>(null);
  const [aiHints, setAiHints] = useState<{ level: number; content: string; model: string }[]>([]);
  const [aiSolution, setAiSolution] = useState<{
    provider: string;
    model: string;
    confidence_note: string;
    content: AISolutionPayload;
    saved: boolean;
  } | null>(null);

  // Mistake logger state
  const [mistakeCategory, setMistakeCategory] = useState<MistakeCategory>('Conceptual mistake');
  const [mistakeDescription, setMistakeDescription] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [mistakeSavedMsg, setMistakeSavedMsg] = useState<string | null>(null);

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const hydratedQIdRef = useRef<string | null>(null);

  // Hydrate draft & cached AI analysis when switching questions
  useEffect(() => {
    if (!activeQuestion) return;
    if (hydratedQIdRef.current === activeQuestion.id) return;
    hydratedQIdRef.current = activeQuestion.id;

    const usesChoice =
      activeQuestion.question_type === 'mcq_single' ||
      activeQuestion.question_type === 'mcq_multi' ||
      activeQuestion.question_type === 'assertion_reason';

    const existingDraft = drafts.find((d) => d.question_id === activeQuestion.id);
    if (existingDraft) {
      setElapsedSeconds(existingDraft.elapsed_seconds);
      setRoughNotes(existingDraft.rough_notes);
      setRevealedHintLevels(existingDraft.hints_revealed);
      setMarkedForReview(existingDraft.marked_for_review);
      setHandwrittenDataUrl(existingDraft.handwritten_image_data_url ?? null);
      if (usesChoice) {
        setSelectedOptions(existingDraft.answer_draft ? existingDraft.answer_draft.split(',') : []);
        setTextAnswerInput('');
      } else {
        setTextAnswerInput(existingDraft.answer_draft);
        setSelectedOptions([]);
      }
      setStatusBanner('Resumed unfinished session draft from offline storage.');
    } else {
      setElapsedSeconds(0);
      setRoughNotes('');
      setRevealedHintLevels([]);
      setMarkedForReview(false);
      setHandwrittenDataUrl(null);
      setSelectedOptions([]);
      setTextAnswerInput('');
      setStatusBanner(null);
    }

    setConfidenceLevel('');
    setTimerRunning(true);
    setViewedSolutionBeforeSubmit(false);
    setLearningModeUnlocked(false);
    setSubmissionFeedback(null);
    setLastAttemptId(null);
    setActivePanel('none');
    setAiError(null);
    setAiHints([]);
    setAiSolution(null);
    setMistakeSavedMsg(null);
    setStartedAtIso(new Date().toISOString());

    const cachedXRay = aiAnalyses.find(
      (a) => a.question_id === activeQuestion.id && a.analysis_type === 'xray'
    );
    if (cachedXRay) {
      setXrayData({
        provider: cachedXRay.provider,
        model: cachedXRay.model,
        confidence_note: cachedXRay.confidence_note,
        content: cachedXRay.analysis_content as QuestionXRayContent,
      });
    } else {
      setXrayData(null);
    }
  }, [activeQuestion, drafts, aiAnalyses]);

  // Live timer
  useEffect(() => {
    if (!timerRunning || !activeQuestion) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, activeQuestion]);

  const navigateInQueue = (targetId: string) => {
    const suffix = urlIdsParam ? `?ids=${encodeURIComponent(urlIdsParam)}` : '';
    navigate(`/practice/${targetId}${suffix}`);
  };

  if (!activeQuestion) {
    return (
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          No questions match the current practice session filter.
        </p>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFSubject('all');
              setFChapter('all');
              setFTopic('all');
              setFBook('all');
              setFPyq('all');
              setFDifficulty('all');
              setFSpecial('all');
              setSearchParams({});
            }}
            className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            Reset Session Filters
          </button>
          <button
            type="button"
            onClick={() => navigate('/bank')}
            className="min-h-[40px] px-4 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
          >
            Open Question Bank
          </button>
        </div>
      </div>
    );
  }

  const qOptions = options.filter((o) => o.question_id === activeQuestion.id);
  const qStoredHints = hints.filter((h) => h.question_id === activeQuestion.id);
  const qSolutions = solutions.filter((s) => s.question_id === activeQuestion.id);
  const qAttempts = attempts.filter((a) => a.question_id === activeQuestion.id);
  const qImages: GalleryImageItem[] = questionAssets
    .filter((a) => a.question_id === activeQuestion.id && Boolean(a.local_data_url))
    .map((a) => ({
      id: a.id,
      src: a.local_data_url || '',
      caption: a.caption,
      assetType: a.asset_type,
    }));

  const subjectName = subjects.find((s) => s.id === activeQuestion.subject_id)?.name ?? 'Physics';
  const topicName = topics.find((t) => t.id === activeQuestion.topic_id)?.name ?? 'Core Topic';
  const sourceRec = sourceById.get(activeQuestion.source_id);

  const usesChoiceUI =
    qOptions.length > 0 &&
    (activeQuestion.question_type === 'mcq_single' ||
      activeQuestion.question_type === 'mcq_multi' ||
      activeQuestion.question_type === 'assertion_reason');

  const currentAnswerString = usesChoiceUI
    ? selectedOptions.slice().sort().join(',')
    : textAnswerInput.trim();

  const computeAssistanceLevel = (): AssistanceLevel => {
    if (viewedSolutionBeforeSubmit) return 'solution_viewed';
    if (revealedHintLevels.length === 0) return 'independent';
    const maxLevel = Math.max(...revealedHintLevels);
    return `hint_${Math.min(4, Math.max(1, maxLevel))}` as AssistanceLevel;
  };

  const handleSelectOption = (label: string) => {
    if (
      activeQuestion.question_type === 'mcq_single' ||
      activeQuestion.question_type === 'assertion_reason'
    ) {
      setSelectedOptions([label]);
    } else {
      setSelectedOptions((prev) =>
        prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
      );
    }
  };

  const handleClearAnswer = () => {
    setSelectedOptions([]);
    setTextAnswerInput('');
    setStatusBanner('Cleared current answer selection.');
  };

  const handleSkipQuestion = async () => {
    setTimerRunning(false);
    await recordAttemptAndUpdateEngines({
      attempt: {
        question_id: activeQuestion.id,
        started_at: startedAtIso,
        submitted_at: new Date().toISOString(),
        time_spent: Math.max(1, elapsedSeconds),
        answer_submitted: '',
        status: 'skipped',
        is_correct: false,
        is_partial: false,
        assistance_level: computeAssistanceLevel(),
        hints_used: revealedHintLevels.slice().sort((a, b) => a - b),
        attempt_mode: learningModeUnlocked ? 'learning' : 'practice',
        confidence_level: confidenceLevel || undefined,
        rough_notes: roughNotes,
      },
      difficulty: activeQuestion.difficulty,
    });
    await refresh();
    if (activeIdx >= 0 && activeIdx < sessionQueue.length - 1) {
      navigateInQueue(sessionQueue[activeIdx + 1].id);
    } else {
      setStatusBanner('Question skipped and recorded in analytics.');
    }
  };

  const handleSaveDraftAndExit = async (exitToHome: boolean) => {
    await db.practiceDrafts.put({
      question_id: activeQuestion.id,
      answer_draft: currentAnswerString,
      rough_notes: roughNotes,
      elapsed_seconds: elapsedSeconds,
      hints_revealed: revealedHintLevels,
      marked_for_review: markedForReview,
      handwritten_image_data_url: handwrittenDataUrl,
      updated_at: new Date().toISOString(),
    });
    await refresh();
    if (exitToHome) {
      navigate('/');
    } else {
      setStatusBanner('Session draft saved offline. You can resume anytime.');
    }
  };

  const handleSubmitAttempt = async (subjectiveCorrect?: boolean) => {
    const answerToGrade =
      activeQuestion.question_type === 'subjective'
        ? subjectiveCorrect
          ? 'SELF_VERIFIED_CORRECT'
          : textAnswerInput.trim() || roughNotes.trim() || 'SUBMITTED_DERIVATION'
        : currentAnswerString;

    if (!answerToGrade) {
      setStatusBanner('Enter or select an answer before submitting your attempt.');
      return;
    }

    setTimerRunning(false);
    const marking = EXAM_MARKING_PRESETS[activeQuestion.exam_type] ?? EXAM_MARKING_PRESETS['JEE Main'];
    const evalRes = evaluateAnswer(activeQuestion, answerToGrade, marking);
    const assistanceLevel = computeAssistanceLevel();

    const stepLines = roughNotes
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const { attempt, mastery, revision } = await recordAttemptAndUpdateEngines({
      attempt: {
        question_id: activeQuestion.id,
        started_at: startedAtIso,
        submitted_at: new Date().toISOString(),
        time_spent: Math.max(1, elapsedSeconds),
        answer_submitted: evalRes.normalizedSubmitted,
        status: evalRes.isCorrect ? 'correct' : 'incorrect',
        is_correct: evalRes.isCorrect,
        is_partial: evalRes.isPartial,
        assistance_level: assistanceLevel,
        hints_used: revealedHintLevels.slice().sort((a, b) => a - b),
        attempt_mode: learningModeUnlocked ? 'learning' : 'practice',
        confidence_level: confidenceLevel || undefined,
        rough_notes: roughNotes,
        handwritten_image_data_url: handwrittenDataUrl,
      },
      difficulty: activeQuestion.difficulty,
      steps: stepLines,
    });

    setLastAttemptId(attempt.id);
    setSubmissionFeedback({
      isCorrect: evalRes.isCorrect,
      isPartial: evalRes.isPartial,
      feedback: evalRes.feedback,
      assistanceLevel,
      nextReviewDays: revision.interval_days,
      masteryStage: mastery.mastery_stage,
      attemptNumber: attempt.attempt_number ?? 1,
    });
    setStatusBanner(null);
    await refresh();
  };

  const handleRevealNextHint = () => {
    setActivePanel('hints');
    const nextLevel =
      revealedHintLevels.length === 0 ? 1 : Math.min(4, Math.max(...revealedHintLevels) + 1);
    if (!revealedHintLevels.includes(nextLevel)) {
      setRevealedHintLevels((prev) => [...prev, nextLevel]);
    }
  };

  const handleGenerateAIHints = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestProgressiveHints({
        question_text: activeQuestion.question_text,
        subject: subjectName,
        options: qOptions.map((o) => o.option_content),
      });
      setAiHints(res.data.hints.map((h) => ({ level: h.level, content: h.content, model: res.model })));
      if (revealedHintLevels.length === 0) setRevealedHintLevels([1]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI hints.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleRunXRay = async () => {
    setActivePanel('xray');
    if (xrayData) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestQuestionXRay({
        question_text: activeQuestion.question_text,
        subject: subjectName,
        topic: topicName,
        difficulty: activeQuestion.difficulty,
        options: qOptions.map((o) => o.option_content),
      });
      const payload = {
        provider: res.provider,
        model: res.model,
        confidence_note: res.confidence_note,
        content: res.data,
      };
      setXrayData(payload);
      await db.aiAnalysis.put({
        id: generateUuid(),
        question_id: activeQuestion.id,
        provider: res.provider,
        model: res.model,
        analysis_type: 'xray',
        analysis_content: res.data,
        confidence_note: res.confidence_note,
        verification_status: 'ai_unverified',
        created_at: res.created_at,
      });
      await refresh();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Question X-Ray failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleGenerateAISolution = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestSolutionAnalysis({
        question_text: activeQuestion.question_text,
        subject: subjectName,
        correct_answer: activeQuestion.correct_answer,
        options: qOptions.map((o) => o.option_content),
      });
      setAiSolution({
        provider: res.provider,
        model: res.model,
        confidence_note: res.confidence_note,
        content: res.data,
        saved: false,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI Solution generation failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAISolution = async (markVerified: boolean) => {
    if (!aiSolution) return;
    await db.solutions.add({
      id: generateUuid(),
      question_id: activeQuestion.id,
      solution_type: 'alternative',
      title: `AI Analysis: ${aiSolution.content.alternative_approach_title || 'Structured Derivation'}`,
      solution_content: `${aiSolution.content.detailed_derivation}\n\n**Alternative Approach:**\n${aiSolution.content.alternative_approach}`,
      calculation_checks: aiSolution.content.calculation_checks,
      common_mistakes: aiSolution.content.common_mistakes,
      why_wrong_fails: aiSolution.content.why_wrong_fails,
      verified: markVerified,
      contributor: markVerified ? 'User-Reviewed AI Solution' : `AI (${aiSolution.provider}/${aiSolution.model})`,
      provider: aiSolution.provider,
      model: aiSolution.model,
      created_at: new Date().toISOString(),
    });
    setAiSolution({ ...aiSolution, saved: true });
    await refresh();
  };

  const handleLogMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mistakeDescription.trim()) return;
    await db.mistakes.add({
      id: generateUuid(),
      attempt_id: lastAttemptId ?? 'manual_practice',
      question_id: activeQuestion.id,
      mistake_category: mistakeCategory,
      mistake_description: mistakeDescription.trim(),
      user_attempted_summary: `Submitted: ${currentAnswerString || 'None'} (${formatTimerSeconds(elapsedSeconds)})`,
      correction_note: correctionNote.trim() || 'Review verified derivation and reattempt independently.',
      resolved: false,
      created_at: new Date().toISOString(),
      resolved_at: null,
    });
    if (lastAttemptId) {
      await db.attempts.update(lastAttemptId, { mistake_category: mistakeCategory });
    }
    setMistakeDescription('');
    setCorrectionNote('');
    setMistakeSavedMsg('Logged to Mistake Notebook and linked to this attempt.');
    await refresh();
  };

  const handleHandwrittenUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setStatusBanner('Handwritten attachment must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setHandwrittenDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const independentLockActive =
    Boolean(settings?.require_independent_attempt_before_ai) &&
    !submissionFeedback &&
    !learningModeUnlocked;

  return (
    <div className="space-y-4">
      {/* Top Practice Bar */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
              {activeQuestion.code}
            </span>
            <span aria-hidden="true">·</span>
            <span>{subjectName}</span>
            <span aria-hidden="true">·</span>
            <span>{activeQuestion.difficulty}</span>
            <span aria-hidden="true">·</span>
            <span>{activeQuestion.question_type.replace('_', ' ').toUpperCase()}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {activeIdx >= 0 ? `${activeIdx + 1}/${sessionQueue.length}` : `${sessionQueue.length} in queue`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSessionFilters((v) => !v)}
              className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                showSessionFilters || urlIdsList.length > 0
                  ? 'border-blue-600 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Session Filter
            </button>

            <div
              aria-label="Practice timer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white"
            >
              <span>{formatTimerSeconds(elapsedSeconds)}</span>
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
                className="p-1 text-slate-600 dark:text-slate-300 hover:text-blue-700 cursor-pointer"
              >
                {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                await db.questions.update(activeQuestion.id, { is_bookmarked: !activeQuestion.is_bookmarked });
                await refresh();
              }}
              aria-label={activeQuestion.is_bookmarked ? 'Remove bookmark' : 'Bookmark question'}
              className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border cursor-pointer ${
                activeQuestion.is_bookmarked
                  ? 'border-blue-600 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={activeQuestion.is_bookmarked ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={() => setMarkedForReview((m) => !m)}
              aria-label={markedForReview ? 'Unmark for review' : 'Mark for review'}
              className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border cursor-pointer ${
                markedForReview
                  ? 'border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              <Flag className="w-4 h-4" />
            </button>

            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => {
                  if (activeIdx > 0) navigateInQueue(sessionQueue[activeIdx - 1].id);
                }}
                aria-label="Previous question"
                className="min-h-[38px] px-2.5 text-slate-600 dark:text-slate-300 disabled:opacity-35 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={activeIdx < 0 || activeIdx >= sessionQueue.length - 1}
                onClick={() => {
                  if (activeIdx >= 0 && activeIdx < sessionQueue.length - 1) {
                    navigateInQueue(sessionQueue[activeIdx + 1].id);
                  }
                }}
                aria-label="Next question"
                className="min-h-[38px] px-2.5 border-l border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-35 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Custom Filtered Practice Session Bar */}
        {showSessionFilters && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
            <select
              value={fSubject}
              onChange={(e) => {
                setFSubject(e.target.value);
                setFChapter('all');
                setFTopic('all');
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={fChapter}
              onChange={(e) => {
                setFChapter(e.target.value);
                setFTopic('all');
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">All Chapters</option>
              {chapters
                .filter((c) => fSubject === 'all' || c.subject_id === fSubject)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
            <select
              value={fTopic}
              onChange={(e) => {
                setFTopic(e.target.value);
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">All Topics</option>
              {topics
                .filter((t) => fChapter === 'all' || t.chapter_id === fChapter)
                .map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
            </select>
            <select
              value={fBook}
              onChange={(e) => {
                setFBook(e.target.value);
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">All Books</option>
              {distinctBooks.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <select
              value={fPyq}
              onChange={(e) => {
                setFPyq(e.target.value as 'all' | 'pyq' | 'normal');
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">PYQ + Normal</option>
              <option value="pyq">PYQs Only</option>
              <option value="normal">Normal / Books</option>
            </select>
            <select
              value={fDifficulty}
              onChange={(e) => {
                setFDifficulty(e.target.value);
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">Any Difficulty</option>
              <option value="Foundation">Foundation</option>
              <option value="Moderate">Moderate</option>
              <option value="Challenging">Challenging</option>
              <option value="Olympiad">Olympiad</option>
            </select>
            <select
              value={fSpecial}
              onChange={(e) => {
                setFSpecial(e.target.value as typeof fSpecial);
                setSearchParams({});
              }}
              className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="all">All Status</option>
              <option value="unattempted">Unsolved Only</option>
              <option value="wrong">Wrong Questions</option>
              <option value="bookmarked">Bookmarked Only</option>
            </select>
          </div>
        )}
      </div>

      {statusBanner && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-xs text-blue-800 dark:text-blue-200">
          {statusBanner}
        </div>
      )}

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4 min-w-0">
          {/* Question Statement */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Source: <strong className="text-slate-700 dark:text-slate-200">{formatSourceSummary(activeQuestion, sourceRec)}</strong>
            </div>

            <div className="text-base text-slate-900 dark:text-slate-100">
              <MathText text={activeQuestion.question_text} />
            </div>

            <QuestionDiagram diagramKey={activeQuestion.diagram_key} />
            {qImages.length > 0 && <ImageGalleryViewer images={qImages} />}

            {/* Answer Input Controls for all 8 Question Types */}
            {usesChoiceUI ? (
              <fieldset className="space-y-2.5 pt-2">
                <legend className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {activeQuestion.question_type === 'mcq_multi'
                    ? 'Select all correct options'
                    : activeQuestion.question_type === 'assertion_reason'
                      ? 'Select the correct Assertion–Reason option'
                      : 'Select one option'}
                </legend>
                {qOptions.map((opt) => {
                  const selected = selectedOptions.includes(opt.option_label);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectOption(opt.option_label)}
                      aria-pressed={selected}
                      className={`w-full min-h-[48px] text-left rounded-xl border p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                        selected
                          ? 'border-blue-700 bg-blue-50/80 dark:bg-blue-950/50 dark:border-blue-500'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-md font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          selected
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {opt.option_label}
                      </span>
                      <div className="text-sm text-slate-900 dark:text-slate-100 min-w-0 flex-1">
                        <MathText text={opt.option_content} />
                      </div>
                    </button>
                  );
                })}
              </fieldset>
            ) : activeQuestion.question_type === 'numerical' ||
              activeQuestion.question_type === 'integer' ? (
              <div className="pt-2 space-y-1.5">
                <label
                  htmlFor="numerical-answer"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  {activeQuestion.question_type === 'integer'
                    ? 'Integer Answer (exact whole number)'
                    : `Numerical Answer (tolerance ±${activeQuestion.numerical_tolerance ?? 0.02})`}
                </label>
                <input
                  id="numerical-answer"
                  type="text"
                  inputMode={activeQuestion.question_type === 'integer' ? 'numeric' : 'decimal'}
                  value={textAnswerInput}
                  onChange={(e) => setTextAnswerInput(e.target.value)}
                  placeholder={
                    activeQuestion.question_type === 'integer'
                      ? 'Enter exact integer...'
                      : 'Enter numerical value...'
                  }
                  className="w-full sm:max-w-xs min-h-[46px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-base tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            ) : activeQuestion.question_type === 'match_column' ? (
              <div className="pt-2 space-y-1.5">
                <label
                  htmlFor="match-answer"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Match the Column Pairs (e.g. A-p,B-q,C-r,D-s)
                </label>
                <input
                  id="match-answer"
                  type="text"
                  value={textAnswerInput}
                  onChange={(e) => setTextAnswerInput(e.target.value)}
                  placeholder="A-p,B-q,C-r,D-s"
                  className="w-full sm:max-w-md min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-sm"
                />
              </div>
            ) : activeQuestion.question_type === 'image_based' ? (
              <div className="pt-2 space-y-1.5">
                <label
                  htmlFor="image-answer"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Answer for Image Question (option letter A–D, multi A,C, or numerical value)
                </label>
                <input
                  id="image-answer"
                  type="text"
                  value={textAnswerInput}
                  onChange={(e) => setTextAnswerInput(e.target.value)}
                  placeholder="Enter your answer..."
                  className="w-full sm:max-w-sm min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-sm"
                />
              </div>
            ) : (
              <div className="pt-2 space-y-2">
                <label
                  htmlFor="subjective-answer"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Subjective Final Expression / Summary
                </label>
                <input
                  id="subjective-answer"
                  type="text"
                  value={textAnswerInput}
                  onChange={(e) => setTextAnswerInput(e.target.value)}
                  placeholder="Record your derived result..."
                  className="w-full min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
              </div>
            )}

            {/* Confidence Level Selector */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Confidence (optional):</span>
              {(
                [
                  { value: 'low', label: 'Low' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'high', label: 'High' },
                ] as { value: ConfidenceLevel; label: string }[]
              ).map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setConfidenceLevel((prev) => (prev === value ? '' : value))}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                    confidenceLevel === value
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {/* Rough Notes & Handwritten Work Attachment */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="rough-notes" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Rough Notes & Step-by-Step Scratchpad
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                Attach Handwritten Work
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleHandwrittenUpload}
                  className="sr-only"
                />
              </label>
            </div>
            <textarea
              id="rough-notes"
              rows={3}
              value={roughNotes}
              onChange={(e) => setRoughNotes(e.target.value)}
              placeholder="Write your equations, conservation laws, or key reasoning steps (saved with your attempt)..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            {handwrittenDataUrl && (
              <div className="space-y-1.5">
                <img
                  src={handwrittenDataUrl}
                  alt="Attached handwritten work"
                  referrerPolicy="no-referrer"
                  className="max-h-48 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                />
                <button
                  type="button"
                  onClick={() => setHandwrittenDataUrl(null)}
                  className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Remove attachment
                </button>
              </div>
            )}
          </section>

          {/* Bottom Workspace Action Bar */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSubmitAttempt()}
                className="min-h-[42px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Submit Answer
              </button>
              <button
                type="button"
                onClick={handleClearAnswer}
                className="inline-flex items-center gap-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
              <button
                type="button"
                onClick={() => void handleSkipQuestion()}
                className="inline-flex items-center gap-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Skip
              </button>
              <button
                type="button"
                onClick={handleRevealNextHint}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                Hint ({revealedHintLevels.length}/4)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveDraftAndExit(false)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save Draft
              </button>
              <button
                type="button"
                onClick={() => void handleSaveDraftAndExit(true)}
                className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>

          {/* Submission Evaluation Result */}
          {submissionFeedback && (
            <section
              aria-live="polite"
              className={`rounded-xl border p-4 space-y-3 ${
                submissionFeedback.isCorrect
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40'
              }`}
            >
              <div className="flex items-start gap-3">
                {submissionFeedback.isCorrect ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Attempt #{submissionFeedback.attemptNumber}:{' '}
                    {submissionFeedback.isCorrect
                      ? submissionFeedback.assistanceLevel === 'independent'
                        ? 'Independent Solve Recorded'
                        : 'Assisted Solve Recorded'
                      : submissionFeedback.isPartial
                        ? 'Partially Correct'
                        : 'Incorrect Attempt Recorded'}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    {submissionFeedback.feedback} · Mastery: <strong>{submissionFeedback.masteryStage.replace('_', ' ')}</strong> · Next revision in{' '}
                    <span className="font-mono">{submissionFeedback.nextReviewDays}d</span>.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActivePanel('solution')}
                  className="min-h-[38px] px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
                >
                  Open Solution
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunXRay()}
                  className="min-h-[38px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer"
                >
                  AI Question X-Ray
                </button>
                {!submissionFeedback.isCorrect && (
                  <button
                    type="button"
                    onClick={() => setActivePanel('mistake')}
                    className="min-h-[38px] px-3.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-medium cursor-pointer"
                  >
                    Classify Mistake
                  </button>
                )}
                {activeIdx >= 0 && activeIdx < sessionQueue.length - 1 && (
                  <button
                    type="button"
                    onClick={() => navigateInQueue(sessionQueue[activeIdx + 1].id)}
                    className="min-h-[38px] px-3.5 rounded-lg bg-blue-700 text-white text-xs font-medium cursor-pointer"
                  >
                    Next Question →
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right 5 Cols: Hints, X-Ray, Solution, Mistake, Attempt History */}
        <aside className="lg:col-span-5 space-y-4 min-w-0 lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 grid grid-cols-5 gap-1">
            {[
              { id: 'hints' as const, label: 'Hints' },
              { id: 'xray' as const, label: 'X-Ray' },
              { id: 'solution' as const, label: 'Solution' },
              { id: 'mistake' as const, label: 'Mistake' },
              { id: 'history' as const, label: `Log (${qAttempts.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'solution' && !submissionFeedback) {
                    setViewedSolutionBeforeSubmit(true);
                  }
                  if (tab.id === 'xray' && !independentLockActive) {
                    void handleRunXRay();
                  } else {
                    setActivePanel(tab.id);
                  }
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activePanel === tab.id
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activePanel === 'none' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Independent Solving First
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Solve independently before revealing hints or AI X-Ray. Every attempt is recorded with its sequential attempt number, time spent, confidence, and source link.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRevealNextHint}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  Use Hint 1
                </button>
                <button
                  type="button"
                  onClick={() => setActivePanel('history')}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  Attempt History ({qAttempts.length})
                </button>
              </div>
            </div>
          )}

          {activePanel === 'hints' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Progressive Hints ({revealedHintLevels.length}/4)
                </h3>
                <button
                  type="button"
                  onClick={() => void handleGenerateAIHints()}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading ? 'Generating...' : 'AI Hints'}
                </button>
              </div>

              {aiError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
                  {aiError}
                </div>
              )}

              <div className="space-y-3">
                {[1, 2, 3, 4].map((level) => {
                  const unlocked = revealedHintLevels.includes(level);
                  const stored = qStoredHints.find((h) => h.hint_level === level);
                  const aiH = aiHints.find((h) => h.level === level);
                  const content = stored?.hint_content ?? aiH?.content;

                  return (
                    <div
                      key={level}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {HINT_LEVEL_LABELS[level - 1]}
                        </span>
                        {!unlocked ? (
                          <button
                            type="button"
                            disabled={level > 1 && !revealedHintLevels.includes(level - 1)}
                            onClick={() => setRevealedHintLevels((prev) => [...prev, level])}
                            className="text-xs font-medium text-blue-700 dark:text-blue-400 disabled:text-slate-400 cursor-pointer"
                          >
                            Reveal
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {stored ? 'Verified Hint' : aiH ? `AI (${aiH.model})` : 'Unavailable'}
                          </span>
                        )}
                      </div>
                      {unlocked && (
                        <div className="text-sm text-slate-700 dark:text-slate-300">
                          {content ? (
                            <MathText text={content} />
                          ) : (
                            <p className="text-xs text-slate-500">
                              No stored hint at this level. Click “AI Hints” above to generate staged hints.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activePanel === 'xray' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  AI Question X-Ray
                </h3>
                <div className="flex items-center gap-2">
                  {xrayData && (
                    <span className="text-[11px] font-mono text-slate-500">
                      {xrayData.provider}/{xrayData.model}
                    </span>
                  )}
                  {!independentLockActive && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/professor?q=${encodeURIComponent(activeQuestion.question_text)}&subject=${encodeURIComponent(
                            subjectName
                          )}`
                        )
                      }
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap cursor-pointer"
                    >
                      Open in Offline JEE Professor
                    </button>
                  )}
                </div>
              </div>

              {independentLockActive ? (
                <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                  <p>
                    Independent-first policy is enabled. Submit an attempt first, or deliberately unlock X-Ray in Learning Mode.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLearningModeUnlocked(true);
                      void handleRunXRay();
                    }}
                    className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                  >
                    Open X-Ray in Learning Mode
                  </button>
                </div>
              ) : aiLoading ? (
                <p className="text-xs text-slate-500 animate-pulse">Analyzing underlying concepts, traps, and strategy...</p>
              ) : aiError ? (
                <div className="space-y-2">
                  <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
                    {aiError}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRunXRay()}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Retry X-Ray
                  </button>
                </div>
              ) : xrayData ? (
                <div className="space-y-3.5 text-xs">
                  <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 rounded-lg p-2.5">
                    AI-Generated (Unverified) · {xrayData.confidence_note}
                  </p>
                  {[
                    { title: '1. Core Concepts', items: xrayData.content.core_concepts },
                    { title: '2. Prerequisite Concepts', items: xrayData.content.prerequisite_concepts },
                    { title: '3. Hidden Observations', items: xrayData.content.hidden_observations },
                    { title: '4. Mathematical Principles', items: xrayData.content.mathematical_principles },
                    { title: '6. Common Traps', items: xrayData.content.common_traps },
                    { title: '7. Question-Solving Strategy', items: xrayData.content.solving_strategy },
                    { title: '8. Related Concepts', items: xrayData.content.related_concepts },
                    { title: '9. Potential Variations', items: xrayData.content.potential_variations },
                  ].map((sec) => (
                    <div key={sec.title} className="space-y-1">
                      <h4 className="font-semibold text-slate-800 dark:text-slate-200">{sec.title}</h4>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {sec.items.map((item, i) => (
                          <li key={i}>
                            <MathText text={item} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          )}

          {activePanel === 'solution' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  Solution & Verification
                </h3>
                <button
                  type="button"
                  onClick={() => void handleGenerateAISolution()}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading ? 'Generating...' : 'AI Alternative Solution'}
                </button>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
                Verified Answer Key:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {activeQuestion.correct_answer}
                </strong>
              </div>

              {qSolutions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No stored solution yet. Add a verified solution in Question Detail or generate an AI alternative approach above.
                </p>
              ) : (
                <div className="space-y-3">
                  {qSolutions.map((sol) => (
                    <div
                      key={sol.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{sol.title}</span>
                        <span
                          className={
                            sol.verified
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-medium'
                          }
                        >
                          {sol.verified ? 'Verified' : 'AI Unverified'}
                        </span>
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        <MathText text={sol.solution_content} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {aiError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
                  {aiError}
                </div>
              )}

              {aiSolution && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/25 p-4 space-y-2.5 text-xs">
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    AI-Generated Solution (Unverified) · {aiSolution.provider}/{aiSolution.model}
                  </p>
                  <MathText text={aiSolution.content.detailed_derivation} />
                  {!aiSolution.saved ? (
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveAISolution(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium cursor-pointer"
                      >
                        Save as AI Unverified
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveAISolution(true)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 text-white font-medium cursor-pointer"
                      >
                        Verify & Save Solution
                      </button>
                    </div>
                  ) : (
                    <p className="text-emerald-700 dark:text-emerald-400 font-medium">Saved to local bank.</p>
                  )}
                </div>
              )}
            </section>
          )}

          {activePanel === 'mistake' && (
            <form
              onSubmit={handleLogMistake}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Log to Mistake Notebook
              </h3>

              <div>
                <label className="block text-xs text-slate-500 mb-1">Mistake Classification</label>
                <select
                  value={mistakeCategory}
                  onChange={(e) => setMistakeCategory(e.target.value as MistakeCategory)}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {MISTAKE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">What went wrong?</label>
                <textarea
                  rows={3}
                  value={mistakeDescription}
                  onChange={(e) => setMistakeDescription(e.target.value)}
                  placeholder="Describe the exact conceptual, formula, or calculation slip..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">Prevention Rule / Key Correction</label>
                <textarea
                  rows={2}
                  value={correctionNote}
                  onChange={(e) => setCorrectionNote(e.target.value)}
                  placeholder="How will you prevent this mistake next time?"
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>

              {mistakeSavedMsg && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{mistakeSavedMsg}</p>
              )}

              <button
                type="submit"
                className="w-full min-h-[40px] rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Save Mistake Entry
              </button>
            </form>
          )}

          {activePanel === 'history' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Attempt History ({qAttempts.length})
              </h3>
              {qAttempts.length === 0 ? (
                <p className="text-xs text-slate-500">No previous attempts on this question yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {qAttempts.map((att, idx) => (
                    <div key={att.id} className="py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold">
                          #{att.attempt_number ?? qAttempts.length - idx}{' '}
                          <span
                            className={
                              att.status === 'skipped'
                                ? 'text-slate-500'
                                : att.is_correct
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {att.status === 'skipped' ? 'Skipped' : att.is_correct ? 'Correct' : 'Incorrect'}
                          </span>
                        </span>
                        <span className="font-mono text-slate-400">
                          {formatTimerSeconds(att.time_spent)}
                        </span>
                      </div>
                      <p className="text-slate-500">
                        Ans: {att.answer_submitted || 'Blank'} ·{' '}
                        {isIndependentAttempt(att) ? 'Independent' : 'Assisted'}
                        {att.confidence_level ? ` · Conf: ${att.confidence_level}` : ''}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {new Date(att.submitted_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};
