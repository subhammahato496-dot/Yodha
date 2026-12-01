import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flag,
  Play,
  RotateCcw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useBackOverlay, useYodhaNavigation } from '../../navigation/YodhaNavigationContext';
import {
  EXAM_MARKING_PRESETS,
  formatTimerSeconds,
  scoreMockTest,
  shuffleArray,
  type MockTestScoreSummary,
} from '../../engine/scoring';
import {
  formatSourceSummary,
  getQuestionBookName,
  isPYQQuestion,
} from '../../engine/sources';
import { db, generateUuid, recordAttemptAndUpdateEngines } from '../../database/local-db';
import { LOCAL_USER_ID } from '../../database/seed';
import { MathText } from '../../components/common/MathText';
import { QuestionDiagram } from '../../components/question/QuestionDiagram';
import {
  ImageGalleryViewer,
  type GalleryImageItem,
} from '../../components/question/ImageGalleryViewer';
import type {
  ActiveTestSession,
  DifficultyLevel,
  ExamType,
  MarkingConfiguration,
  MockTest,
  MockTestSection,
  QuestionType,
  TestAttempt,
} from '../../types/qforge';

type ResultBreakdownKey = 'subject' | 'chapter' | 'topic' | 'difficulty' | 'pyq' | 'book';

export const MockTestCentrePage: React.FC = () => {
  const {
    questions,
    allQuestionsIncludingDeleted,
    questionAssets,
    options,
    solutions,
    subjects,
    chapters,
    topics,
    sources,
    attempts,
    tests,
    testAttempts,
    activeTestSessions,
    refresh,
  } = useQForge();
  const { setUnsavedGuard } = useYodhaNavigation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Test Builder state
  const [title, setTitle] = useState('Custom Practice Examination');
  const [testType, setTestType] = useState<MockTest['test_type']>('custom');
  const [examType, setExamType] = useState<ExamType>('JEE Main');
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [filterChapterId, setFilterChapterId] = useState('all');
  const [filterTopicId, setFilterTopicId] = useState('all');
  const [filterBook, setFilterBook] = useState('all');
  const [filterPyqMode, setFilterPyqMode] = useState<'all' | 'pyq' | 'normal'>('all');
  const [filterPyqExam, setFilterPyqExam] = useState('all');
  const [filterPyqYear, setFilterPyqYear] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState<'all' | DifficultyLevel>('all');
  const [filterType, setFilterType] = useState<'all' | QuestionType>('all');
  const [onlyWrongQuestions, setOnlyWrongQuestions] = useState(false);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  const [selectionMode, setSelectionMode] = useState<'random' | 'manual'>('random');
  const [questionCount, setQuestionCount] = useState(5);
  const [manualSelectedIds, setManualSelectedIds] = useState<string[]>([]);

  const [durationMinutes, setDurationMinutes] = useState(20);
  const [correctMarks, setCorrectMarks] = useState(4);
  const [incorrectMarks, setIncorrectMarks] = useState(-1);
  const [unattemptedMarks, setUnattemptedMarks] = useState(0);
  const [partialMarking, setPartialMarking] = useState(false);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [enableSections, setEnableSections] = useState(false);
  const [instructions, setInstructions] = useState(
    'Read every question carefully. You can mark questions for review, clear responses, and switch between questions via the palette before final submission.'
  );
  const [scheduledStart, setScheduledStart] = useState('');
  const [builderError, setBuilderError] = useState<string | null>(null);

  // Active CBT exam runner state
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeTest, setActiveTest] = useState<MockTest | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [answersByQ, setAnswersByQ] = useState<Record<string, string>>({});
  const [timeSpentByQ, setTimeSpentByQ] = useState<Record<string, number>>({});
  const [markedByQ, setMarkedByQ] = useState<Record<string, boolean>>({});
  const [visitedByQ, setVisitedByQ] = useState<Record<string, boolean>>({});
  const [optionOrderByQ, setOptionOrderByQ] = useState<Record<string, ('A' | 'B' | 'C' | 'D')[]>>({});
  const [startedAtIso, setStartedAtIso] = useState('');
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  // Results & Review state
  const [viewingAttempt, setViewingAttempt] = useState<TestAttempt | null>(null);
  const [resultTab, setResultTab] = useState<ResultBreakdownKey>('subject');

  const questionById = useMemo(
    () => new Map(allQuestionsIncludingDeleted.map((q) => [q.id, q])),
    [allQuestionsIncludingDeleted]
  );
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  // Pre-fill from URL `?ids=...` (from Question Bank or Mistake Notebook) or `?attempt=...`
  useEffect(() => {
    const idsParam = searchParams.get('ids');
    if (idsParam) {
      const ids = idsParam.split(',').filter((id) => questions.some((q) => q.id === id));
      if (ids.length > 0) {
        setSelectionMode('manual');
        setManualSelectedIds(ids);
        setTitle(`Custom Selected Test (${ids.length} Qs)`);
        setTestType('custom');
      }
    }
    const attParam = searchParams.get('attempt');
    if (attParam) {
      const found = testAttempts.find((t) => t.id === attParam);
      if (found) setViewingAttempt(found);
    }
  }, [searchParams, questions, testAttempts]);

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

  // Filtered candidate pool for building tests
  const candidatePool = useMemo(() => {
    return questions.filter((q) => {
      const src = sourceById.get(q.source_id);
      if (selectedSubjectIds.length > 0 && !selectedSubjectIds.includes(q.subject_id)) return false;
      if (filterChapterId !== 'all' && q.chapter_id !== filterChapterId) return false;
      if (filterTopicId !== 'all' && q.topic_id !== filterTopicId) return false;
      if (filterBook !== 'all' && getQuestionBookName(q, src) !== filterBook) return false;
      const pyq = isPYQQuestion(q, src);
      if (filterPyqMode === 'pyq' && !pyq) return false;
      if (filterPyqMode === 'normal' && pyq) return false;
      if (filterPyqExam !== 'all' && q.exam_type !== filterPyqExam) return false;
      if (filterPyqYear.trim() && String(q.exam_year ?? '') !== filterPyqYear.trim()) return false;
      if (filterDifficulty !== 'all' && q.difficulty !== filterDifficulty) return false;
      if (filterType !== 'all' && q.question_type !== filterType) return false;
      if (onlyWrongQuestions && !wrongQuestionIds.has(q.id)) return false;
      if (onlyBookmarked && !q.is_bookmarked) return false;
      return true;
    });
  }, [
    questions,
    sourceById,
    selectedSubjectIds,
    filterChapterId,
    filterTopicId,
    filterBook,
    filterPyqMode,
    filterPyqExam,
    filterPyqYear,
    filterDifficulty,
    filterType,
    onlyWrongQuestions,
    onlyBookmarked,
    wrongQuestionIds,
  ]);

  const applyExamPreset = (exam: ExamType) => {
    setExamType(exam);
    const preset = EXAM_MARKING_PRESETS[exam] ?? EXAM_MARKING_PRESETS['JEE Main'];
    setCorrectMarks(preset.correct_marks);
    setIncorrectMarks(preset.incorrect_marks);
    setUnattemptedMarks(preset.unattempted_marks);
    setPartialMarking(preset.partial_marking);
  };

  const activeTestQuestions = useMemo(() => {
    if (!activeTest) return [];
    return activeTest.question_ids
      .map((id) => questionById.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
  }, [activeTest, questionById]);

  // Autosave active test session to IndexedDB for refresh/restart recovery
  const persistSessionSnapshot = async (overrides?: Partial<ActiveTestSession>) => {
    if (!activeTest) return;
    const snap: ActiveTestSession = {
      test_id: activeTest.id,
      test: activeTest,
      started_at: startedAtIso,
      active_index: activeIndex,
      remaining_seconds: remainingSeconds,
      answers_by_q: answersByQ,
      time_spent_by_q: timeSpentByQ,
      marked_by_q: markedByQ,
      visited_by_q: visitedByQ,
      option_order_by_q: optionOrderByQ,
      updated_at: new Date().toISOString(),
      ...overrides,
    };
    await db.activeTestSessions.put(snap);
  };

  const persistRef = useRef(persistSessionSnapshot);
  persistRef.current = persistSessionSnapshot;

  // Autosave whenever answers/marks/index change
  useEffect(() => {
    if (!activeTest || !activeSessionId) return;
    void persistRef.current();
  }, [activeTest, activeSessionId, activeIndex, answersByQ, markedByQ, visitedByQ]);

  // Protect active CBT examination from accidental Android/Browser Back navigation
  useEffect(() => {
    if (!activeTest) {
      setUnsavedGuard(null);
      return;
    }
    setUnsavedGuard({
      id: 'active_mock_test',
      title: 'Leave active examination?',
      message: `Your progress in "${activeTest.title}" is autosaved offline, so you can resume later—or stay to continue your timed exam.`,
      leaveLabel: 'Leave Exam',
      stayLabel: 'Stay in Exam',
    });
    return () => setUnsavedGuard(null);
  }, [activeTest, setUnsavedGuard]);

  // Close Submit Confirmation modal before navigating Back
  useBackOverlay(
    showSubmitConfirm,
    () => setShowSubmitConfirm(false),
    'mock_test_submit_modal'
  );

  const finishMockTest = async () => {
    if (!activeTest) return;
    setShowSubmitConfirm(false);

    const summary: MockTestScoreSummary = scoreMockTest(
      activeTestQuestions,
      answersByQ,
      timeSpentByQ,
      markedByQ,
      activeTest.marking_configuration,
      {
        sections: activeTest.sections,
        visitedByQuestionId: visitedByQ,
        sourcesById: sourceById,
      }
    );

    const submittedAt = new Date().toISOString();
    const totalTimeTaken = Math.max(1, activeTest.duration_seconds - remainingSeconds);
    const testAttemptId = generateUuid();

    const attempt: TestAttempt = {
      id: testAttemptId,
      test_id: activeTest.id,
      user_id: LOCAL_USER_ID,
      title: activeTest.title,
      exam_type: activeTest.exam_type,
      started_at: startedAtIso,
      submitted_at: submittedAt,
      score: summary.totalScore,
      max_score: summary.maxScore,
      accuracy: summary.accuracy,
      time_taken: totalTimeTaken,
      correct_count: summary.correctCount,
      incorrect_count: summary.incorrectCount,
      unattempted_count: summary.unattemptedCount,
      partial_count: summary.partialCount,
      responses: summary.responses,
    };

    await db.testAttempts.add(attempt);
    await db.activeTestSessions.delete(activeTest.id);

    // Record every answered question into append-only attempts & mastery engine
    for (const resp of summary.responses) {
      if (!resp.answer_submitted) continue;
      const q = questionById.get(resp.question_id);
      if (!q) continue;
      await recordAttemptAndUpdateEngines({
        attempt: {
          question_id: q.id,
          started_at: startedAtIso,
          submitted_at: submittedAt,
          time_spent: Math.max(1, resp.time_spent),
          answer_submitted: resp.answer_submitted,
          status: resp.is_correct ? 'correct' : 'incorrect',
          is_correct: resp.is_correct,
          is_partial: resp.is_partial,
          assistance_level: 'independent',
          hints_used: [],
          attempt_mode: 'mock_test',
          rough_notes: `Test: ${activeTest.title}`,
          test_attempt_id: testAttemptId,
        },
        difficulty: q.difficulty,
      });
    }

    setActiveTest(null);
    setActiveSessionId(null);
    await refresh();
    setViewingAttempt(attempt);
  };

  // Countdown + per-question time tracker + periodic 5s autosave
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const finishRef = useRef(finishMockTest);
  finishRef.current = finishMockTest;
  const tickCountRef = useRef(0);

  useEffect(() => {
    if (!activeTest) return;
    const id = window.setInterval(() => {
      tickCountRef.current += 1;
      const qId = activeTest.question_ids[activeIndexRef.current];
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void finishRef.current();
          return 0;
        }
        return prev - 1;
      });
      if (qId) {
        setTimeSpentByQ((prev) => ({ ...prev, [qId]: (prev[qId] ?? 0) + 1 }));
      }
      if (tickCountRef.current % 5 === 0) {
        void persistRef.current();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTest]);

  const launchTest = async (testObj: MockTest) => {
    const firstId = testObj.question_ids[0];
    const optOrder: Record<string, ('A' | 'B' | 'C' | 'D')[]> = {};
    if (testObj.shuffle_options) {
      for (const qId of testObj.question_ids) {
        const labels = options
          .filter((o) => o.question_id === qId)
          .map((o) => o.option_label);
        if (labels.length > 0) {
          optOrder[qId] = shuffleArray(labels);
        }
      }
    }

    const nowIso = new Date().toISOString();
    const initialVisited = firstId ? { [firstId]: true } : {};

    await db.activeTestSessions.put({
      test_id: testObj.id,
      test: testObj,
      started_at: nowIso,
      active_index: 0,
      remaining_seconds: testObj.duration_seconds,
      answers_by_q: {},
      time_spent_by_q: {},
      marked_by_q: {},
      visited_by_q: initialVisited,
      option_order_by_q: optOrder,
      updated_at: nowIso,
    });

    setViewingAttempt(null);
    setActiveSessionId(testObj.id);
    setActiveTest(testObj);
    setActiveIndex(0);
    setRemainingSeconds(testObj.duration_seconds);
    setAnswersByQ({});
    setTimeSpentByQ({});
    setMarkedByQ({});
    setVisitedByQ(initialVisited);
    setOptionOrderByQ(optOrder);
    setStartedAtIso(nowIso);
    await refresh();
  };

  const handleResumeSavedSession = (session: ActiveTestSession) => {
    const testObj = session.test ?? tests.find((t) => t.id === session.test_id);
    if (!testObj) return;
    setViewingAttempt(null);
    setActiveSessionId(session.test_id);
    setActiveTest(testObj);
    setActiveIndex(session.active_index);
    setRemainingSeconds(Math.max(10, session.remaining_seconds));
    setAnswersByQ(session.answers_by_q ?? {});
    setTimeSpentByQ(session.time_spent_by_q ?? {});
    setMarkedByQ(session.marked_by_q ?? {});
    setVisitedByQ(session.visited_by_q ?? {});
    setOptionOrderByQ(session.option_order_by_q ?? {});
    setStartedAtIso(session.started_at);
  };

  const handleDiscardSavedSession = async (testId: string) => {
    await db.activeTestSessions.delete(testId);
    await refresh();
  };

  const handleCreateAndStartTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderError(null);

    let chosenQuestions =
      selectionMode === 'manual'
        ? questions.filter((q) => manualSelectedIds.includes(q.id))
        : candidatePool;

    if (chosenQuestions.length === 0) {
      setBuilderError('No questions match your current test selection/filters.');
      return;
    }

    if (selectionMode === 'random') {
      const ordered = shuffleQuestions ? shuffleArray(chosenQuestions) : chosenQuestions;
      chosenQuestions = ordered.slice(0, Math.max(1, Math.min(ordered.length, questionCount)));
    } else if (shuffleQuestions) {
      chosenQuestions = shuffleArray(chosenQuestions);
    }

    const marking: MarkingConfiguration = {
      scheme_name: `${examType} (+${correctMarks} / ${incorrectMarks})`,
      correct_marks: correctMarks,
      incorrect_marks: incorrectMarks,
      unattempted_marks: unattemptedMarks,
      partial_marking: partialMarking,
    };

    // Optional automatic subject-wise sections
    let sections: MockTestSection[] | undefined;
    if (enableSections) {
      const bySub = new Map<string, string[]>();
      for (const q of chosenQuestions) {
        const list = bySub.get(q.subject_id) ?? [];
        list.push(q.id);
        bySub.set(q.subject_id, list);
      }
      sections = Array.from(bySub.entries()).map(([subId, qIds]) => ({
        id: `sec_${subId}`,
        name: subjectById.get(subId) ?? 'Section',
        question_ids: qIds,
        correct_marks: correctMarks,
        incorrect_marks: incorrectMarks,
        unattempted_marks: unattemptedMarks,
        partial_marking: partialMarking,
        time_limit_seconds: Math.round((durationMinutes * 60) / Math.max(1, bySub.size)),
      }));
    }

    const testObj: MockTest = {
      id: generateUuid(),
      user_id: LOCAL_USER_ID,
      title: title.trim() || `${examType} Custom Test`,
      test_type: testType,
      exam_type: examType,
      duration_seconds: Math.max(60, durationMinutes * 60),
      marking_configuration: marking,
      question_ids: chosenQuestions.map((q) => q.id),
      sections,
      shuffle_questions: shuffleQuestions,
      shuffle_options: shuffleOptions,
      instructions: instructions.trim() || undefined,
      scheduled_start_at: scheduledStart ? new Date(scheduledStart).toISOString() : null,
      created_at: new Date().toISOString(),
    };

    await db.tests.add(testObj);
    setSearchParams({});
    await launchTest(testObj);
  };

  const handleRetakeTest = async (testId: string) => {
    const existingTest = tests.find((t) => t.id === testId);
    if (!existingTest) return;
    const nextTest: MockTest = existingTest.shuffle_questions
      ? { ...existingTest, question_ids: shuffleArray(existingTest.question_ids) }
      : existingTest;
    await launchTest(nextTest);
  };

  // ===============================================================
  // RESULTS BREAKDOWN COMPUTATION FOR VIEWING ATTEMPT (must run before any early return)
  // ===============================================================
  const resultBreakdownRows = useMemo(() => {
    if (!viewingAttempt) return [];
    const buckets = new Map<
      string,
      { label: string; total: number; correct: number; incorrect: number; unattempted: number; marks: number; time: number }
    >();

    for (const r of viewingAttempt.responses) {
      const q = questionById.get(r.question_id);
      const src = q ? sourceById.get(q.source_id) : undefined;
      let key = 'Unknown';
      let label = 'Unknown';

      if (resultTab === 'subject') {
        const sid = r.subject_id ?? q?.subject_id ?? 'unknown';
        key = sid;
        label = subjectById.get(sid) ?? sid;
      } else if (resultTab === 'chapter') {
        const cid = r.chapter_id ?? q?.chapter_id ?? 'unknown';
        key = cid;
        label = chapterById.get(cid) ?? cid;
      } else if (resultTab === 'topic') {
        const tid = r.topic_id ?? q?.topic_id ?? 'unknown';
        key = tid;
        label = topicById.get(tid) ?? tid;
      } else if (resultTab === 'difficulty') {
        const d = r.difficulty ?? q?.difficulty ?? 'Moderate';
        key = d;
        label = d;
      } else if (resultTab === 'pyq') {
        const pyq = r.is_pyq_snapshot ?? (q ? isPYQQuestion(q, src) : false);
        key = pyq ? 'pyq' : 'normal';
        label = pyq ? 'Official PYQ' : 'Normal / Book Practice';
      } else if (resultTab === 'book') {
        const b = r.book_name_snapshot ?? (q ? getQuestionBookName(q, src) : '') ?? '';
        key = b || '__none';
        label = b || 'No Book Tagged';
      }

      const cur = buckets.get(key) ?? {
        label,
        total: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        marks: 0,
        time: 0,
      };
      cur.total += 1;
      cur.marks += r.marks_awarded;
      cur.time += r.time_spent;
      if (!r.answer_submitted.trim()) cur.unattempted += 1;
      else if (r.is_correct) cur.correct += 1;
      else cur.incorrect += 1;
      buckets.set(key, cur);
    }

    return Array.from(buckets.values());
  }, [viewingAttempt, resultTab, questionById, sourceById, subjectById, chapterById, topicById]);

  const sameTestAttempts = useMemo(() => {
    if (!viewingAttempt) return [];
    return testAttempts.filter((ta) => ta.test_id === viewingAttempt.test_id);
  }, [viewingAttempt, testAttempts]);

  // ===============================================================
  // ACTIVE CBT EXAMINATION RUNNER
  // ===============================================================
  if (activeTest && activeTestQuestions.length > 0) {
    const q = activeTestQuestions[activeIndex];
    const rawOpts = options.filter((o) => o.question_id === q.id);
    const shuffledLabels = optionOrderByQ[q.id];
    const qOpts = shuffledLabels
      ? shuffledLabels
          .map((lbl) => rawOpts.find((o) => o.option_label === lbl))
          .filter((o): o is NonNullable<typeof o> => Boolean(o))
      : rawOpts;
    const qImages: GalleryImageItem[] = questionAssets
      .filter((a) => a.question_id === q.id && Boolean(a.local_data_url))
      .map((a) => ({
        id: a.id,
        src: a.local_data_url || '',
        caption: a.caption,
        assetType: a.asset_type,
      }));
    const currentAns = answersByQ[q.id] ?? '';

    const usesChoice =
      qOpts.length > 0 &&
      (q.question_type === 'mcq_single' ||
        q.question_type === 'mcq_multi' ||
        q.question_type === 'assertion_reason');

    const toggleOption = (label: string) => {
      if (q.question_type === 'mcq_single' || q.question_type === 'assertion_reason') {
        setAnswersByQ((prev) => ({ ...prev, [q.id]: label }));
      } else {
        const list = currentAns ? currentAns.split(',') : [];
        const next = list.includes(label) ? list.filter((x) => x !== label) : [...list, label];
        setAnswersByQ((prev) => ({ ...prev, [q.id]: next.sort().join(',') }));
      }
    };

    const goToIndex = (idx: number) => {
      const clamped = Math.max(0, Math.min(activeTestQuestions.length - 1, idx));
      const targetId = activeTestQuestions[clamped]?.id;
      setActiveIndex(clamped);
      if (targetId) {
        setVisitedByQ((prev) => ({ ...prev, [targetId]: true }));
      }
    };

    // Exact CBT Palette counts
    let answeredCount = 0;
    let markedCount = 0;
    let notVisitedCount = 0;
    let notAnsweredCount = 0;
    for (const item of activeTestQuestions) {
      const ans = Boolean((answersByQ[item.id] ?? '').trim());
      const mk = Boolean(markedByQ[item.id]);
      const vis = Boolean(visitedByQ[item.id]);
      if (mk) markedCount += 1;
      if (ans) answeredCount += 1;
      else if (!vis) notVisitedCount += 1;
      else notAnsweredCount += 1;
    }

    return (
      <div className="space-y-4">
        {/* Top CBT Bar */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{activeTest.title}</p>
            <p className="text-xs text-slate-500">
              {activeTest.marking_configuration.scheme_name} · Q{activeIndex + 1}/{activeTestQuestions.length} · Auto-saved offline
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`font-mono text-sm font-bold tabular-nums px-3 py-1.5 rounded-lg ${
                remainingSeconds < 120
                  ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5 inline mr-1.5" />
              {formatTimerSeconds(remainingSeconds)}
            </span>
            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="min-h-[40px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              Submit Exam
            </button>
          </div>
        </div>

        {/* Section Switcher if enabled */}
        {activeTest.sections && activeTest.sections.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {activeTest.sections.map((sec) => {
              const firstIdx = activeTestQuestions.findIndex((item) => sec.question_ids.includes(item.id));
              const isInSec = sec.question_ids.includes(q.id);
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    if (firstIdx >= 0) goToIndex(firstIdx);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    isInSec
                      ? 'bg-blue-700 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {sec.name} ({sec.question_ids.length})
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Question Display */}
          <section className="lg:col-span-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                Q{activeIndex + 1} · {q.code} · {subjectById.get(q.subject_id)} · {q.question_type.replace('_', ' ').toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setMarkedByQ((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border cursor-pointer ${
                  markedByQ[q.id]
                    ? 'border-amber-600 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                {markedByQ[q.id] ? 'Marked for Review' : 'Mark for Review'}
              </button>
            </div>

            <div className="text-base text-slate-900 dark:text-slate-100">
              <MathText text={q.question_text} />
            </div>
            <QuestionDiagram diagramKey={q.diagram_key} />
            {qImages.length > 0 && <ImageGalleryViewer images={qImages} />}

            {usesChoice ? (
              <div className="space-y-2.5 pt-2">
                {qOpts.map((opt) => {
                  const chosen = currentAns.split(',').includes(opt.option_label);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-label={`Option ${opt.option_label}`}
                      aria-pressed={chosen}
                      onClick={() => toggleOption(opt.option_label)}
                      className={`w-full min-h-[46px] text-left rounded-xl border p-3 flex items-start gap-3 cursor-pointer ${
                        chosen
                          ? 'border-blue-700 bg-blue-50/80 dark:bg-blue-950/50'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span className="font-mono text-xs font-bold mt-0.5">{opt.option_label}.</span>
                      <div className="text-sm">
                        <MathText text={opt.option_content} />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div>
                <label htmlFor="exam-num-input" className="block text-xs text-slate-500 mb-1">
                  Enter Your Response ({q.question_type.replace('_', ' ')})
                </label>
                <input
                  id="exam-num-input"
                  type="text"
                  inputMode={q.question_type === 'numerical' || q.question_type === 'integer' ? 'decimal' : 'text'}
                  value={currentAns}
                  onChange={(e) => setAnswersByQ((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Type answer..."
                  className="w-full max-w-sm min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAnswersByQ((prev) => ({ ...prev, [q.id]: '' }))}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Clear Response
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => goToIndex(activeIndex - 1)}
                  className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeIndex < activeTestQuestions.length - 1) {
                      goToIndex(activeIndex + 1);
                    } else {
                      setShowSubmitConfirm(true);
                    }
                  }}
                  className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                >
                  {activeIndex < activeTestQuestions.length - 1 ? 'Save & Next' : 'Review & Submit'}
                </button>
              </div>
            </div>
          </section>

          {/* CBT Question Palette */}
          <aside className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">CBT Question Palette</h3>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                <span>Answered ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-red-400 inline-block" />
                <span>Not Answered ({notAnsweredCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-300 dark:bg-slate-700 inline-block" />
                <span>Not Visited ({notVisitedCount})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-500 inline-block" />
                <span>Marked ({markedCount})</span>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {activeTestQuestions.map((item, idx) => {
                const answered = Boolean((answersByQ[item.id] ?? '').trim());
                const marked = Boolean(markedByQ[item.id]);
                const visited = Boolean(visitedByQ[item.id]);
                let cls = 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'; // Not visited
                if (marked) cls = 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200';
                else if (answered) cls = 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200';
                else if (visited) cls = 'bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-200';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goToIndex(idx)}
                    className={`min-h-[40px] rounded-lg font-mono text-xs font-semibold border cursor-pointer ${
                      idx === activeIndex
                        ? 'ring-2 ring-blue-600 border-blue-600'
                        : 'border-slate-200 dark:border-slate-700'
                    } ${cls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {activeTest.instructions && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 leading-relaxed">
                <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Instructions</p>
                <p>{activeTest.instructions}</p>
              </div>
            )}
          </aside>
        </div>

        {/* Final Submit Confirmation Modal (In-App) */}
        {showSubmitConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm final exam submission"
            className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl">
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Submit Examination?
              </h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 p-2.5">
                  Answered: <strong className="font-mono">{answeredCount}</strong>
                </div>
                <div className="rounded-lg bg-red-50 dark:bg-red-950/40 p-2.5">
                  Not Answered: <strong className="font-mono">{notAnsweredCount}</strong>
                </div>
                <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2.5">
                  Not Visited: <strong className="font-mono">{notVisitedCount}</strong>
                </div>
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 p-2.5">
                  Marked for Review: <strong className="font-mono">{markedCount}</strong>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Time remaining: <strong className="font-mono">{formatTimerSeconds(remainingSeconds)}</strong>. Once submitted, your score and question-level attempts will be permanently recorded.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(false)}
                  className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  Return to Exam
                </button>
                <button
                  type="button"
                  onClick={() => void finishMockTest()}
                  className="min-h-[40px] px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm & Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===============================================================
  return (
    <div className="space-y-6">
      {/* Interrupted Session Recovery Banner */}
      {activeTestSessions.length > 0 && (
        <section className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Interrupted Test Session Recovered from Offline Storage</span>
          </div>
          {activeTestSessions.map((sess) => {
            const tObj = sess.test ?? tests.find((t) => t.id === sess.test_id);
            const answered = Object.values(sess.answers_by_q ?? {}).filter((v) => v.trim()).length;
            return (
              <div
                key={sess.test_id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white/80 dark:bg-slate-900/70 rounded-lg p-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {tObj?.title ?? 'Saved Custom Test'}
                  </p>
                  <p className="text-slate-500 font-mono">
                    {answered} answered · {formatTimerSeconds(sess.remaining_seconds)} remaining · Saved {new Date(sess.updated_at).toLocaleTimeString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleResumeSavedSession(sess)}
                    className="min-h-[36px] px-3.5 rounded-lg bg-blue-700 text-white font-semibold cursor-pointer"
                  >
                    Resume Exam
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDiscardSavedSession(sess.test_id)}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Detailed Test Results, Multi-Dimension Breakdown & Retake Comparison */}
      {viewingAttempt && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">
                Examination Result · {new Date(viewingAttempt.submitted_at).toLocaleString()}
              </p>
              <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                {viewingAttempt.title}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="font-mono text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                  {viewingAttempt.score} / {viewingAttempt.max_score}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {viewingAttempt.accuracy}% acc · {formatTimerSeconds(viewingAttempt.time_taken)} (avg{' '}
                  {formatTimerSeconds(
                    Math.round(viewingAttempt.time_taken / Math.max(1, viewingAttempt.responses.length))
                  )}
                  /Q)
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRetakeTest(viewingAttempt.test_id)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retake Test
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <span className="text-slate-500">Correct</span>
              <p className="font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-400">
                {viewingAttempt.correct_count ?? viewingAttempt.responses.filter((r) => r.is_correct).length}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <span className="text-slate-500">Partial</span>
              <p className="font-mono text-lg font-semibold text-blue-700 dark:text-blue-400">
                {viewingAttempt.partial_count ?? viewingAttempt.responses.filter((r) => r.is_partial).length}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <span className="text-slate-500">Incorrect</span>
              <p className="font-mono text-lg font-semibold text-red-700 dark:text-red-400">
                {viewingAttempt.incorrect_count ??
                  viewingAttempt.responses.filter((r) => r.answer_submitted && !r.is_correct && !r.is_partial).length}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <span className="text-slate-500">Unattempted</span>
              <p className="font-mono text-lg font-semibold text-slate-700 dark:text-slate-300">
                {viewingAttempt.unattempted_count ??
                  viewingAttempt.responses.filter((r) => !r.answer_submitted).length}
              </p>
            </div>
          </div>

          {/* Breakdown Tabs: Subject / Chapter / Topic / Difficulty / PYQ vs Normal / Book */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'subject', label: 'Subject' },
                  { id: 'chapter', label: 'Chapter' },
                  { id: 'topic', label: 'Topic' },
                  { id: 'difficulty', label: 'Difficulty' },
                  { id: 'pyq', label: 'PYQ vs Normal' },
                  { id: 'book', label: 'Book' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setResultTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    resultTab === t.id
                      ? 'bg-slate-900 dark:bg-blue-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 px-2 text-right font-medium">Qs</th>
                    <th className="py-2 px-2 text-right font-medium">Correct / Wrong / Unans</th>
                    <th className="py-2 px-2 text-right font-medium">Marks</th>
                    <th className="py-2 pl-2 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {resultBreakdownRows.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">{row.label}</td>
                      <td className="py-2 px-2 text-right font-mono">{row.total}</td>
                      <td className="py-2 px-2 text-right font-mono">
                        <span className="text-emerald-700 dark:text-emerald-400">{row.correct}</span> /{' '}
                        <span className="text-red-700 dark:text-red-400">{row.incorrect}</span> / {row.unattempted}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold">{row.marks}</td>
                      <td className="py-2 pl-2 text-right font-mono text-slate-500">{formatTimerSeconds(row.time)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Retake Comparison (when same test attempted > 1 time) */}
          {sameTestAttempts.length > 1 && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Retake Comparison ({sameTestAttempts.length} attempts of this test)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {sameTestAttempts.map((ta, i) => (
                  <button
                    key={ta.id}
                    type="button"
                    onClick={() => setViewingAttempt(ta)}
                    className={`text-left rounded-lg border p-2.5 cursor-pointer ${
                      ta.id === viewingAttempt.id
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <p className="font-mono font-semibold">
                      Attempt #{sameTestAttempts.length - i}: {ta.score}/{ta.max_score}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {ta.accuracy}% acc · {formatTimerSeconds(ta.time_taken)}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Question-by-Question Review */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Question-by-Question Review
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {viewingAttempt.responses.map((r, i) => {
                const q = questionById.get(r.question_id);
                const sol = solutions.find((s) => s.question_id === r.question_id);
                return (
                  <details key={`${r.question_id}_${i}`} className="py-2.5 group">
                    <summary className="flex items-center justify-between gap-3 text-xs cursor-pointer list-none">
                      <div className="flex items-center gap-2 min-w-0">
                        {r.is_correct ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-mono font-semibold">{q?.code ?? `Q${i + 1}`}</span>
                        <span className="text-slate-500 truncate">
                          Yours: <strong>{r.answer_submitted || 'Blank'}</strong> · Key:{' '}
                          <strong>{q?.correct_answer ?? 'N/A'}</strong> · {formatTimerSeconds(r.time_spent)}
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums shrink-0">
                        {r.marks_awarded >= 0 ? `+${r.marks_awarded}` : r.marks_awarded}
                      </span>
                    </summary>
                    <div className="mt-2.5 pl-6 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      {q && <MathText text={q.question_text} />}
                      {r.source_label_snapshot && (
                        <p className="text-[11px] text-slate-500">Source: {r.source_label_snapshot}</p>
                      )}
                      {sol && (
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                          <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                            Solution ({sol.verified ? 'Verified' : 'Unverified'})
                          </p>
                          <MathText text={sol.solution_content} />
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Custom Test Builder + Past History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleCreateAndStartTest}
          className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Custom Test Builder & CBT Exam Engine
              </h2>
              <p className="text-xs text-slate-500">
                Build tests from books, PYQs, mixed subjects, wrong questions, bookmarks, or hand-picked selections.
              </p>
            </div>
            <span className="text-xs font-mono text-blue-700 dark:text-blue-400">
              Pool: {candidatePool.length} matching Qs
            </span>
          </div>

          {builderError && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
              {builderError}
            </div>
          )}

          {/* Title & Exam Preset */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Test Name</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Marking Scheme Preset</label>
              <select
                value={examType}
                onChange={(e) => applyExamPreset(e.target.value as ExamType)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="JEE Main">JEE Main (+4 / -1)</option>
                <option value="JEE Advanced">JEE Advanced (+4 / -2, Partial)</option>
                <option value="Physics Olympiad">Physics Olympiad (+10 / 0)</option>
                <option value="Practice Set">Custom / Diagnostic (+4 / 0)</option>
              </select>
            </div>
          </div>

          {/* Mixed Subjects Multi-Select */}
          <div className="space-y-1.5">
            <p className="text-xs text-slate-500">Subjects (leave unchecked for all / mixed subjects)</p>
            <div className="flex flex-wrap gap-2">
              {subjects.map((sub) => {
                const checked = selectedSubjectIds.includes(sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      setSelectedSubjectIds((prev) =>
                        checked ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      checked
                        ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {sub.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rich Source/Chapter/Topic/Book/PYQ/Difficulty/Type Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            <select
              value={filterChapterId}
              onChange={(e) => {
                setFilterChapterId(e.target.value);
                setFilterTopicId('all');
              }}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Chapters</option>
              {chapters
                .filter((c) => selectedSubjectIds.length === 0 || selectedSubjectIds.includes(c.subject_id))
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>

            <select
              value={filterTopicId}
              onChange={(e) => setFilterTopicId(e.target.value)}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Topics</option>
              {topics
                .filter((t) => filterChapterId === 'all' || t.chapter_id === filterChapterId)
                .map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
            </select>

            <select
              value={filterBook}
              onChange={(e) => setFilterBook(e.target.value)}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">Any Book / Source</option>
              {distinctBooks.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            <select
              value={filterPyqMode}
              onChange={(e) => setFilterPyqMode(e.target.value as 'all' | 'pyq' | 'normal')}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">PYQ + Normal Practice</option>
              <option value="pyq">PYQs Only</option>
              <option value="normal">Normal / Book Only</option>
            </select>

            <div className="flex gap-1.5">
              <select
                value={filterPyqExam}
                onChange={(e) => setFilterPyqExam(e.target.value)}
                className="flex-1 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">Any Exam</option>
                <option value="JEE Main">JEE Main</option>
                <option value="JEE Advanced">JEE Advanced</option>
                <option value="Physics Olympiad">Olympiad</option>
              </select>
              <input
                type="text"
                value={filterPyqYear}
                onChange={(e) => setFilterPyqYear(e.target.value)}
                placeholder="Year"
                className="w-20 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <select
              value={filterDifficulty}
              onChange={(e) => setFilterDifficulty(e.target.value as 'all' | DifficultyLevel)}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">Any Difficulty</option>
              <option value="Foundation">Foundation</option>
              <option value="Moderate">Moderate</option>
              <option value="Challenging">Challenging</option>
              <option value="Olympiad">Olympiad</option>
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | QuestionType)}
              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All 8 Question Types</option>
              <option value="mcq_single">MCQ Single</option>
              <option value="mcq_multi">MCQ Multi</option>
              <option value="numerical">Numerical</option>
              <option value="integer">Integer</option>
              <option value="subjective">Subjective</option>
              <option value="assertion_reason">Assertion–Reason</option>
              <option value="match_column">Match Column</option>
              <option value="image_based">Image-Based</option>
            </select>

            <label className="inline-flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWrongQuestions}
                onChange={(e) => setOnlyWrongQuestions(e.target.checked)}
              />
              <span>Wrong Questions Only</span>
            </label>

            <label className="inline-flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyBookmarked}
                onChange={(e) => setOnlyBookmarked(e.target.checked)}
              />
              <span>Bookmarked Only</span>
            </label>
          </div>

          {/* Selection Mode: Random from pool vs Individual Pick */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="radio"
                  name="selMode"
                  checked={selectionMode === 'random'}
                  onChange={() => setSelectionMode('random')}
                />
                <span>Pick up to N from filtered pool ({candidatePool.length} available)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="radio"
                  name="selMode"
                  checked={selectionMode === 'manual'}
                  onChange={() => setSelectionMode('manual')}
                />
                <span>Select individual questions ({manualSelectedIds.length} picked)</span>
              </label>
            </div>

            {selectionMode === 'random' ? (
              <div className="flex items-center gap-3">
                <label className="text-xs text-slate-500">Question Count:</label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, candidatePool.length)}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value) || 5)}
                  className="w-24 min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {candidatePool.map((q) => {
                  const checked = manualSelectedIds.includes(q.id);
                  return (
                    <label key={q.id} className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setManualSelectedIds((prev) =>
                            checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                          )
                        }
                      />
                      <span className="font-mono font-semibold">{q.code}</span>
                      <span className="text-slate-500">{subjectById.get(q.subject_id)}</span>
                      <span className="text-slate-400 truncate flex-1">{q.question_text.slice(0, 55)}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Timing & Marking */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Duration (min)</label>
              <input
                type="number"
                min={1}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 15)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Correct Marks (+)</label>
              <input
                type="number"
                value={correctMarks}
                onChange={(e) => setCorrectMarks(Number(e.target.value) || 4)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Wrong Marks (−)</label>
              <input
                type="number"
                max={0}
                value={incorrectMarks}
                onChange={(e) => setIncorrectMarks(Number(e.target.value) || 0)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Unattempted Marks</label>
              <input
                type="number"
                value={unattemptedMarks}
                onChange={(e) => setUnattemptedMarks(Number(e.target.value) || 0)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          {/* Advanced CBT Options */}
          <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={partialMarking}
                onChange={(e) => setPartialMarking(e.target.checked)}
              />
              <span>Partial marking (MCQ Multi)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle questions</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              <span>Shuffle options</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enableSections}
                onChange={(e) => setEnableSections(e.target.checked)}
              />
              <span>Subject sections</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Test Instructions</label>
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Optional Scheduled Start</label>
              <input
                type="datetime-local"
                value={scheduledStart}
                onChange={(e) => setScheduledStart(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Launch Timed CBT Examination
          </button>
        </form>

        {/* Past Tests & Retakes Sidebar */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            Past Test History ({testAttempts.length})
          </h2>
          {testAttempts.length === 0 ? (
            <p className="text-xs text-slate-500">
              Submitted tests appear here with full Subject/Chapter/Topic/Book breakdowns and one-click retakes.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {testAttempts.map((ta) => (
                <div key={ta.id} className="py-3 first:pt-0 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-slate-900 dark:text-white truncate">{ta.title}</p>
                    <span className="font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                      {ta.score}/{ta.max_score}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {ta.accuracy}% acc · {formatTimerSeconds(ta.time_taken)} ·{' '}
                    {new Date(ta.submitted_at).toLocaleDateString()}
                  </p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setViewingAttempt(ta)}
                      className="text-blue-700 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                      View Report
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => void handleRetakeTest(ta.test_id)}
                      className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                    >
                      Retake
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
