import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  ClipboardCheck,
  Copy,
  FolderTree,
  Image as ImageIcon,
  PenTool,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useBackOverlay, useYodhaNavigation } from '../../navigation/YodhaNavigationContext';
import {
  createQuestionWithDetails,
  db,
  duplicateQuestionById,
  enqueueSync,
  generateUuid,
} from '../../database/local-db';
import { masteryStageLabel } from '../../engine/mastery';
import {
  formatSourceSummary,
  getQuestionAuthor,
  getQuestionBookName,
  getQuestionExercise,
  isPYQQuestion,
  SOURCE_PRESET_BY_ID,
} from '../../engine/sources';
import { toLocalDateKey } from '../../engine/targets';
import { MathText } from '../../components/common/MathText';
import { MathSymbolToolbar } from '../../components/editor/MathSymbolToolbar';
import {
  EMPTY_SOURCE_METADATA,
  SourceMetadataFields,
  type SourceMetadataValue,
} from '../../components/question/SourceMetadataFields';
import type { DifficultyLevel, QuestionType } from '../../types/qforge';

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq_single: 'MCQ Single',
  mcq_multi: 'MCQ Multi',
  numerical: 'Numerical',
  integer: 'Integer',
  subjective: 'Subjective',
  assertion_reason: 'Assertion–Reason',
  match_column: 'Match Column',
  image_based: 'Image-Based',
};

export const QuestionBankPage: React.FC = () => {
  const {
    subjects,
    chapters,
    topics,
    sources,
    questions,
    questionAssets,
    attempts,
    masteryByQuestionId,
    refresh,
  } = useQForge();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { saveRouteViewState, getRouteViewState } = useYodhaNavigation();
  const savedBankState = useMemo(() => {
    const raw = getRouteViewState('/bank');
    return (raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null);
  }, [getRouteViewState]);

  const [viewMode, setViewMode] = useState<'bank' | 'explorer'>(
    savedBankState?.viewMode === 'explorer' ? 'explorer' : 'bank'
  );
  const [searchQuery, setSearchQuery] = useState(
    typeof savedBankState?.searchQuery === 'string' ? savedBankState.searchQuery : ''
  );
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [subjectFilter, setSubjectFilter] = useState(
    searchParams.get('subject') ??
      (typeof savedBankState?.subjectFilter === 'string' ? savedBankState.subjectFilter : 'all')
  );
  const [chapterFilter, setChapterFilter] = useState(
    typeof savedBankState?.chapterFilter === 'string' ? savedBankState.chapterFilter : 'all'
  );
  const [topicFilter, setTopicFilter] = useState(
    typeof savedBankState?.topicFilter === 'string' ? savedBankState.topicFilter : 'all'
  );
  const [subtopicFilter, setSubtopicFilter] = useState('');
  const [bookFilter, setBookFilter] = useState(
    typeof savedBankState?.bookFilter === 'string' ? savedBankState.bookFilter : 'all'
  );
  const [authorFilter, setAuthorFilter] = useState('all');
  const [exerciseFilter, setExerciseFilter] = useState('all');
  const [pyqFilter, setPyqFilter] = useState<'all' | 'pyq' | 'normal'>(
    savedBankState?.pyqFilter === 'pyq' || savedBankState?.pyqFilter === 'normal'
      ? savedBankState.pyqFilter
      : 'all'
  );
  const [examFilter, setExamFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState(
    typeof savedBankState?.difficultyFilter === 'string' ? savedBankState.difficultyFilter : 'all'
  );
  const [typeFilter, setTypeFilter] = useState('all');
  const [attemptStatusFilter, setAttemptStatusFilter] = useState('all');
  const [masteryFilter, setMasteryFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('');
  const [dateFromFilter, setDateFromFilter] = useState('');
  const [dateToFilter, setDateToFilter] = useState('');
  const [sortBy, setSortBy] = useState<'code' | 'newest' | 'most_attempted' | 'least_attempted'>('code');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState<number>(
    typeof savedBankState?.page === 'number' && savedBankState.page >= 1 ? savedBankState.page : 1
  );
  const PAGE_SIZE = 30;

  // Bulk selection & confirmation modal state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteIds, setConfirmDeleteIds] = useState<string[] | null>(null);

  // Manual Question Creation modal
  const [showCreator, setShowCreator] = useState(false);

  // Close open modals before navigating Back (Android/Browser Smart Back)
  useBackOverlay(showCreator, () => setShowCreator(false), 'qb_creator_modal');
  useBackOverlay(Boolean(confirmDeleteIds), () => setConfirmDeleteIds(null), 'qb_delete_modal');

  // Persist current filters/search/page so pressing Back from Question Detail restores exact state
  useEffect(() => {
    saveRouteViewState('/bank', {
      viewMode,
      searchQuery,
      subjectFilter,
      chapterFilter,
      topicFilter,
      bookFilter,
      pyqFilter,
      difficultyFilter,
      page,
    });
  }, [
    saveRouteViewState,
    viewMode,
    searchQuery,
    subjectFilter,
    chapterFilter,
    topicFilter,
    bookFilter,
    pyqFilter,
    difficultyFilter,
    page,
  ]);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [creatorNotice, setCreatorNotice] = useState<string | null>(null);
  const [newSubjectId, setNewSubjectId] = useState('sub_phy');
  const [newChapterId, setNewChapterId] = useState('ch_phy_mech');
  const [newTopicId, setNewTopicId] = useState('top_rot');
  const [newSubtopic, setNewSubtopic] = useState('');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionType, setNewQuestionType] = useState<QuestionType>('mcq_single');
  const [newDifficulty, setNewDifficulty] = useState<DifficultyLevel>('Moderate');
  const [newSourceMeta, setNewSourceMeta] = useState<SourceMetadataValue>(EMPTY_SOURCE_METADATA);
  const [newCorrectAnswer, setNewCorrectAnswer] = useState('');
  const [newTolerance, setNewTolerance] = useState('0.02');
  const [newOptionA, setNewOptionA] = useState('');
  const [newOptionB, setNewOptionB] = useState('');
  const [newOptionC, setNewOptionC] = useState('');
  const [newOptionD, setNewOptionD] = useState('');
  const [newSolution, setNewSolution] = useState('');
  const [newHint1, setNewHint1] = useState('');
  const [newHint2, setNewHint2] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newImportant, setNewImportant] = useState(false);
  const [newAllowDuplicate, setNewAllowDuplicate] = useState(false);
  const [newImages, setNewImages] = useState<{ dataUrl: string; caption: string }[]>([]);

  // Subject Explorer editable topic/chapter state
  const [explorerSubjectId, setExplorerSubjectId] = useState('sub_phy');
  const [addingChapterName, setAddingChapterName] = useState('');
  const [addingTopicChapterId, setAddingTopicChapterId] = useState<string | null>(null);
  const [addingTopicName, setAddingTopicName] = useState('');

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s.name])), [subjects]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c.name])), [chapters]);
  const topicById = useMemo(() => new Map(topics.map((t) => [t.id, t.name])), [topics]);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const assetCountByQ = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of questionAssets) {
      map.set(a.question_id, (map.get(a.question_id) ?? 0) + 1);
    }
    return map;
  }, [questionAssets]);

  const attemptSummaryByQ = useMemo(() => {
    const map = new Map<string, { count: number; correct: number; incorrect: number }>();
    for (const a of attempts) {
      if (a.status === 'skipped' || a.status === 'unanswered') continue;
      const cur = map.get(a.question_id) ?? { count: 0, correct: 0, incorrect: 0 };
      cur.count += 1;
      if (a.is_correct) cur.correct += 1;
      else cur.incorrect += 1;
      map.set(a.question_id, cur);
    }
    return map;
  }, [attempts]);

  const distinctBooks = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      const b = getQuestionBookName(q, sourceById.get(q.source_id));
      if (b) set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [questions, sourceById]);

  const distinctAuthors = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      const a = getQuestionAuthor(q, sourceById.get(q.source_id));
      if (a) set.add(a);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [questions, sourceById]);

  const distinctExercises = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      const ex = getQuestionExercise(q, sourceById.get(q.source_id));
      if (ex) set.add(ex);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [questions, sourceById]);

  const availableChapters = useMemo(
    () => (subjectFilter === 'all' ? chapters : chapters.filter((c) => c.subject_id === subjectFilter)),
    [chapters, subjectFilter]
  );

  const availableTopics = useMemo(
    () => (chapterFilter === 'all' ? topics : topics.filter((t) => t.chapter_id === chapterFilter)),
    [topics, chapterFilter]
  );

  const filteredQuestions = useMemo(() => {
    const qLower = deferredSearchQuery.trim().toLowerCase();
    const subLower = subtopicFilter.trim().toLowerCase();
    const list = questions.filter((q) => {
      const src = sourceById.get(q.source_id);
      if (subjectFilter !== 'all' && q.subject_id !== subjectFilter) return false;
      if (chapterFilter !== 'all' && q.chapter_id !== chapterFilter) return false;
      if (topicFilter !== 'all' && q.topic_id !== topicFilter) return false;
      if (subLower && !(q.subtopic ?? '').toLowerCase().includes(subLower)) return false;

      if (bookFilter !== 'all' && getQuestionBookName(q, src) !== bookFilter) return false;
      if (authorFilter !== 'all' && getQuestionAuthor(q, src) !== authorFilter) return false;
      if (exerciseFilter !== 'all' && getQuestionExercise(q, src) !== exerciseFilter) return false;

      const pyq = isPYQQuestion(q, src);
      if (pyqFilter === 'pyq' && !pyq) return false;
      if (pyqFilter === 'normal' && pyq) return false;

      if (examFilter !== 'all' && q.exam_type !== examFilter) return false;
      if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
      if (typeFilter !== 'all' && q.question_type !== typeFilter) return false;
      if (yearFilter.trim() && String(q.exam_year ?? '') !== yearFilter.trim()) return false;

      const att = attemptSummaryByQ.get(q.id) ?? { count: 0, correct: 0, incorrect: 0 };
      if (attemptStatusFilter === 'attempted' && att.count === 0) return false;
      if (attemptStatusFilter === 'unattempted' && att.count > 0) return false;
      if (attemptStatusFilter === 'has_correct' && att.correct === 0) return false;
      if (attemptStatusFilter === 'has_incorrect' && att.incorrect === 0) return false;
      if (attemptStatusFilter === 'bookmarked' && !q.is_bookmarked) return false;
      if (attemptStatusFilter === 'important' && !q.is_important) return false;

      const stage = masteryByQuestionId[q.id]?.mastery_stage ?? 'unseen';
      if (masteryFilter !== 'all' && stage !== masteryFilter) return false;

      if (dateFromFilter || dateToFilter) {
        const createdKey = toLocalDateKey(new Date(q.created_at));
        if (dateFromFilter && createdKey < dateFromFilter) return false;
        if (dateToFilter && createdKey > dateToFilter) return false;
      }

      if (qLower) {
        const hay = `${q.code} ${q.question_text} ${q.subtopic ?? ''} ${topicById.get(q.topic_id) ?? ''} ${
          chapterById.get(q.chapter_id) ?? ''
        } ${formatSourceSummary(q, src)} ${q.tags.join(' ')} ${q.personal_notes ?? ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    if (sortBy === 'newest') {
      return [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    if (sortBy === 'most_attempted') {
      return [...list].sort(
        (a, b) => (attemptSummaryByQ.get(b.id)?.count ?? 0) - (attemptSummaryByQ.get(a.id)?.count ?? 0)
      );
    }
    if (sortBy === 'least_attempted') {
      return [...list].sort(
        (a, b) => (attemptSummaryByQ.get(a.id)?.count ?? 0) - (attemptSummaryByQ.get(b.id)?.count ?? 0)
      );
    }
    return list;
  }, [
    questions,
    sourceById,
    subjectFilter,
    chapterFilter,
    topicFilter,
    subtopicFilter,
    bookFilter,
    authorFilter,
    exerciseFilter,
    pyqFilter,
    examFilter,
    difficultyFilter,
    typeFilter,
    yearFilter,
    attemptStatusFilter,
    masteryFilter,
    dateFromFilter,
    dateToFilter,
    deferredSearchQuery,
    sortBy,
    attemptSummaryByQ,
    masteryByQuestionId,
    topicById,
    chapterById,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedQuestions = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredQuestions.slice(start, start + PAGE_SIZE);
  }, [filteredQuestions, safePage]);

  const creatorChapters = chapters.filter((c) => c.subject_id === newSubjectId);
  const creatorTopics = topics.filter((t) => t.chapter_id === newChapterId);

  const handleSubjectChangeInCreator = (subId: string) => {
    setNewSubjectId(subId);
    const firstCh = chapters.find((c) => c.subject_id === subId);
    const chId = firstCh?.id ?? '';
    setNewChapterId(chId);
    const firstTop = topics.find((t) => t.chapter_id === chId);
    setNewTopicId(firstTop?.id ?? '');
  };

  const handleCreatorImageAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files).slice(0, 4) : [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) continue;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setNewImages((prev) => [...prev, { dataUrl: reader.result as string, caption: file.name }]);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatorError(null);
    setCreatorNotice(null);

    if (!newQuestionText.trim() && newImages.length === 0) {
      setCreatorError('Enter a question statement or attach at least one image.');
      return;
    }
    if (!newCorrectAnswer.trim()) {
      setCreatorError('Verified answer key is required.');
      return;
    }
    if (!newChapterId || !newTopicId) {
      setCreatorError('Please select a chapter and topic.');
      return;
    }

    const needsOpts =
      newQuestionType === 'mcq_single' ||
      newQuestionType === 'mcq_multi' ||
      newQuestionType === 'assertion_reason';
    const opts = needsOpts
      ? [
          { label: 'A' as const, content: newOptionA },
          { label: 'B' as const, content: newOptionB },
          { label: 'C' as const, content: newOptionC },
          { label: 'D' as const, content: newOptionD },
        ]
      : undefined;

    if (needsOpts && opts!.some((o) => !o.content.trim())) {
      setCreatorError('All four options (A, B, C, D) are required for this question type.');
      return;
    }

    const parsedYear = newSourceMeta.examYear.trim() ? Number(newSourceMeta.examYear.trim()) : null;
    if (parsedYear !== null && (Number.isNaN(parsedYear) || parsedYear < 1970 || parsedYear > 2030)) {
      setCreatorError('Enter a valid examination year (1970–2030) or leave blank.');
      return;
    }

    const preset = SOURCE_PRESET_BY_ID[newSourceMeta.sourceClassification];
    const res = await createQuestionWithDetails({
      subject_id: newSubjectId,
      chapter_id: newChapterId,
      topic_id: newTopicId,
      subtopic: newSubtopic,
      source_name: newSourceMeta.sourceName.trim() || preset.label,
      source_type: preset.defaultSourceType,
      source_classification: newSourceMeta.sourceClassification,
      book_name: newSourceMeta.bookName,
      author: newSourceMeta.author,
      edition: newSourceMeta.edition,
      volume: newSourceMeta.volume,
      book_chapter: newSourceMeta.bookChapter,
      exercise: newSourceMeta.exercise,
      question_number: newSourceMeta.questionNumber,
      page_number: newSourceMeta.pageNumber,
      exam_session: newSourceMeta.examSession,
      exam_paper: newSourceMeta.examPaper,
      pyq_question_number: newSourceMeta.pyqQuestionNumber,
      question_text: newQuestionText.trim() || 'Refer to attached image(s).',
      question_type: newQuestionType,
      difficulty: newDifficulty,
      exam_type: newSourceMeta.examType,
      exam_year: parsedYear,
      correct_answer: newCorrectAnswer,
      numerical_tolerance:
        newQuestionType === 'numerical' ? Number(newTolerance) || 0.02 : undefined,
      verification_status: 'user_created',
      personal_notes: newNotes,
      is_important: newImportant,
      tags: [],
      options: opts,
      verified_solution: newSolution,
      hints: [newHint1, newHint2].filter(Boolean),
      images: newImages.map((img) => ({
        dataUrl: img.dataUrl,
        caption: img.caption,
        assetType: 'uploaded_image' as const,
      })),
      allowDuplicate: newAllowDuplicate,
    });

    if (res.isDuplicate) {
      setCreatorError(
        `Duplicate question detected (${res.existingCode}). Tick "Allow intentional duplicate" below to save anyway.`
      );
      return;
    }

    await refresh();
    setNewQuestionText('');
    setNewSubtopic('');
    setNewCorrectAnswer('');
    setNewOptionA('');
    setNewOptionB('');
    setNewOptionC('');
    setNewOptionD('');
    setNewSolution('');
    setNewHint1('');
    setNewHint2('');
    setNewNotes('');
    setNewImportant(false);
    setNewAllowDuplicate(false);
    setNewImages([]);
    setCreatorNotice(`Saved ${res.question.code} to offline Question Bank.`);
    setShowCreator(false);
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredQuestions.map((q) => q.id);
    const allSelected =
      allFilteredIds.length > 0 && allFilteredIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : allFilteredIds);
  };

  const handleToggleBookmark = async (qId: string, current: boolean) => {
    await db.questions.update(qId, { is_bookmarked: !current, updated_at: new Date().toISOString() });
    await refresh();
  };

  const handleToggleImportant = async (qId: string, current: boolean) => {
    await db.questions.update(qId, { is_important: !current, updated_at: new Date().toISOString() });
    await refresh();
  };

  const handleDuplicate = async (qId: string) => {
    const copy = await duplicateQuestionById(qId);
    if (copy) {
      setCreatorNotice(`Created intentional duplicate ${copy.code}.`);
      await refresh();
    }
  };

  const handleBulkBookmark = async () => {
    const now = new Date().toISOString();
    await Promise.all(selectedIds.map((id) => db.questions.update(id, { is_bookmarked: true, updated_at: now })));
    setCreatorNotice(`Bookmarked ${selectedIds.length} question(s).`);
    await refresh();
  };

  const handleBulkImportant = async () => {
    const now = new Date().toISOString();
    await Promise.all(selectedIds.map((id) => db.questions.update(id, { is_important: true, updated_at: now })));
    setCreatorNotice(`Marked ${selectedIds.length} question(s) as Important.`);
    await refresh();
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDeleteIds || confirmDeleteIds.length === 0) return;
    const now = new Date().toISOString();
    for (const id of confirmDeleteIds) {
      await db.questions.update(id, { deleted_at: now, updated_at: now });
      await enqueueSync('questions', id, 'soft_delete');
    }
    setCreatorNotice(
      `Archived ${confirmDeleteIds.length} question(s). Historical attempts & test records remain intact.`
    );
    setSelectedIds((prev) => prev.filter((id) => !confirmDeleteIds.includes(id)));
    setConfirmDeleteIds(null);
    await refresh();
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingChapterName.trim()) return;
    const existingForSub = chapters.filter((c) => c.subject_id === explorerSubjectId);
    const chId = generateUuid();
    await db.chapters.add({
      id: chId,
      subject_id: explorerSubjectId,
      name: addingChapterName.trim(),
      syllabus_order: existingForSub.length + 1,
      syllabus_version: 'Custom-2026',
    });
    await db.topics.add({
      id: generateUuid(),
      chapter_id: chId,
      parent_topic_id: null,
      name: `${addingChapterName.trim()} Core Concepts`,
      description: 'Default topic created with chapter.',
    });
    setAddingChapterName('');
    await refresh();
  };

  const handleAddTopic = async (chapterId: string) => {
    if (!addingTopicName.trim()) return;
    await db.topics.add({
      id: generateUuid(),
      chapter_id: chapterId,
      parent_topic_id: null,
      name: addingTopicName.trim(),
      description: 'User-defined syllabus topic.',
    });
    setAddingTopicName('');
    setAddingTopicChapterId(null);
    await refresh();
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setSubjectFilter('all');
    setChapterFilter('all');
    setTopicFilter('all');
    setSubtopicFilter('');
    setBookFilter('all');
    setAuthorFilter('all');
    setExerciseFilter('all');
    setPyqFilter('all');
    setExamFilter('all');
    setDifficultyFilter('all');
    setTypeFilter('all');
    setAttemptStatusFilter('all');
    setMasteryFilter('all');
    setYearFilter('');
    setDateFromFilter('');
    setDateToFilter('');
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Question Bank View"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'bank'}
            onClick={() => setViewMode('bank')}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'bank'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            Question Bank ({questions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'explorer'}
            onClick={() => setViewMode('explorer')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'explorer'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            Subject Explorer
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => navigate('/import')}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            Import Image / OCR
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatorError(null);
              setShowCreator(true);
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Question
          </button>
        </div>
      </div>

      {creatorNotice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{creatorNotice}</span>
          <button type="button" onClick={() => setCreatorNotice(null)} aria-label="Dismiss notice" className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {viewMode === 'bank' ? (
        <>
          {/* Search & Filter Controls */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="qb-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search statement, code, book, author, exercise, topic, notes..."
                  className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by subject"
                  value={subjectFilter}
                  onChange={(e) => {
                    setSubjectFilter(e.target.value);
                    setChapterFilter('all');
                    setTopicFilter('all');
                  }}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                >
                  <option value="all">All Subjects</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>

                <select
                  aria-label="Sort questions"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                >
                  <option value="code">Sort: Code</option>
                  <option value="newest">Sort: Newest Added</option>
                  <option value="most_attempted">Sort: Most Attempted</option>
                  <option value="least_attempted">Sort: Least Attempted</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-expanded={showFilters}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Advanced Filters
                </button>
              </div>
            </div>

            {showFilters && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Chapter</label>
                  <select
                    value={chapterFilter}
                    onChange={(e) => {
                      setChapterFilter(e.target.value);
                      setTopicFilter('all');
                    }}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Chapters</option>
                    {availableChapters.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Topic</label>
                  <select
                    value={topicFilter}
                    onChange={(e) => setTopicFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Topics</option>
                    {availableTopics.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Subtopic</label>
                  <input
                    type="text"
                    value={subtopicFilter}
                    onChange={(e) => setSubtopicFilter(e.target.value)}
                    placeholder="Filter subtopic..."
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">PYQ vs Normal Practice</label>
                  <select
                    value={pyqFilter}
                    onChange={(e) => setPyqFilter(e.target.value as 'all' | 'pyq' | 'normal')}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Sources</option>
                    <option value="pyq">Official PYQs Only</option>
                    <option value="normal">Normal / Book Practice Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Book / Material</label>
                  <select
                    value={bookFilter}
                    onChange={(e) => setBookFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Books</option>
                    {distinctBooks.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Author / Institute</label>
                  <select
                    value={authorFilter}
                    onChange={(e) => setAuthorFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Authors</option>
                    {distinctAuthors.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Exercise</label>
                  <select
                    value={exerciseFilter}
                    onChange={(e) => setExerciseFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Exercises</option>
                    {distinctExercises.map((ex) => (
                      <option key={ex} value={ex}>{ex}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Question Type</label>
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All 8 Types</option>
                    {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Difficulty</label>
                  <select
                    value={difficultyFilter}
                    onChange={(e) => setDifficultyFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Difficulties</option>
                    <option value="Foundation">Foundation</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Challenging">Challenging</option>
                    <option value="Olympiad">Olympiad</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Exam & Year</label>
                  <div className="flex gap-1.5">
                    <select
                      value={examFilter}
                      onChange={(e) => setExamFilter(e.target.value)}
                      className="flex-1 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="all">Any Exam</option>
                      <option value="Practice Set">Practice Set</option>
                      <option value="JEE Main">JEE Main</option>
                      <option value="JEE Advanced">JEE Advanced</option>
                      <option value="Physics Olympiad">Olympiad</option>
                    </select>
                    <input
                      type="text"
                      value={yearFilter}
                      onChange={(e) => setYearFilter(e.target.value)}
                      placeholder="Year"
                      className="w-20 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Attempt / Flag Status</label>
                  <select
                    value={attemptStatusFilter}
                    onChange={(e) => setAttemptStatusFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">Any Status</option>
                    <option value="unattempted">Unsolved / Unattempted</option>
                    <option value="attempted">Solved / Attempted</option>
                    <option value="has_correct">Has Correct History</option>
                    <option value="has_incorrect">Has Incorrect History</option>
                    <option value="bookmarked">Bookmarked</option>
                    <option value="important">Important</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Mastery Stage</label>
                  <select
                    value={masteryFilter}
                    onChange={(e) => setMasteryFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">All Stages</option>
                    <option value="unseen">Not Attempted</option>
                    <option value="attempted">Attempted</option>
                    <option value="incorrect">Incorrect</option>
                    <option value="assisted_solved">Assisted Only</option>
                    <option value="under_revision">Under Revision</option>
                    <option value="independent_solved">Under Revision (1x Ind.)</option>
                    <option value="retained">Repeatedly Solved</option>
                    <option value="mastered">Mastered</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Added From</label>
                  <input
                    type="date"
                    value={dateFromFilter}
                    onChange={(e) => setDateFromFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-500 mb-1">Added To</label>
                  <input
                    type="date"
                    value={dateToFilter}
                    onChange={(e) => setDateToFilter(e.target.value)}
                    className="w-full min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>

                <div className="sm:col-span-2 flex items-end justify-end">
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bulk Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={
                  filteredQuestions.length > 0 &&
                  filteredQuestions.every((q) => selectedIds.includes(q.id))
                }
                onChange={handleSelectAllFiltered}
              />
              <span>
                Showing <strong>{filteredQuestions.length}</strong> of {questions.length} questions
                {selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ''}
              </span>
            </label>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/practice?ids=${selectedIds.join(',')}`)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white font-medium cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Practice Selected
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/mock-tests?ids=${selectedIds.join(',')}`)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Create Test
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkBookmark()}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Bookmark
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkImportant()}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Mark Important
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteIds(selectedIds)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            )}
          </div>

          {/* Question List */}
          {filteredQuestions.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No questions match the current search or filters.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedQuestions.map((q) => {
                const src = sourceById.get(q.source_id);
                const att = attemptSummaryByQ.get(q.id) ?? { count: 0, correct: 0, incorrect: 0 };
                const stage = masteryByQuestionId[q.id]?.mastery_stage ?? 'unseen';
                const imgCount = assetCountByQ.get(q.id) ?? 0;
                const isSelected = selectedIds.includes(q.id);
                return (
                  <article
                    key={q.id}
                    className={`yodha-cv-auto p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        aria-label={`Select ${q.code}`}
                        checked={isSelected}
                        onChange={() => handleToggleSelect(q.id)}
                        className="mt-1 shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {q.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{subjectById.get(q.subject_id)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{topicById.get(q.topic_id)}</span>
                          {q.subtopic && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{q.subtopic}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{q.difficulty}</span>
                          <span aria-hidden="true">·</span>
                          <span>{QUESTION_TYPE_LABELS[q.question_type]}</span>
                          {imgCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                                <ImageIcon className="w-3 h-3" /> {imgCount} img
                              </span>
                            </>
                          )}
                        </div>

                        <div
                          className="text-sm text-slate-800 dark:text-slate-200 line-clamp-2 cursor-pointer hover:text-blue-700 dark:hover:text-blue-300"
                          onClick={() => navigate(`/question/${q.id}`)}
                        >
                          <MathText text={q.question_text} />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>Source: {formatSourceSummary(q, src)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {att.count} attempt{att.count === 1 ? '' : 's'}
                            {att.count > 0 ? ` (${att.correct}✓/${att.incorrect}✕)` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              stage === 'mastered'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : stage === 'incorrect'
                                  ? 'text-red-700 dark:text-red-400 font-medium'
                                  : ''
                            }
                          >
                            {masteryStageLabel(stage)}
                          </span>
                          {q.verification_status === 'ai_unverified' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 dark:text-amber-400">AI Unverified</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-7 lg:pl-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleImportant(q.id, Boolean(q.is_important))}
                        aria-label={`Mark ${q.code} important`}
                        title="Mark Important"
                        className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border cursor-pointer ${
                          q.is_important
                            ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                            : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Star className="w-4 h-4" fill={q.is_important ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleBookmark(q.id, q.is_bookmarked)}
                        aria-label={`Bookmark ${q.code}`}
                        title="Bookmark"
                        className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border cursor-pointer ${
                          q.is_bookmarked
                            ? 'border-blue-600 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50'
                            : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Bookmark className="w-4 h-4" fill={q.is_bookmarked ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicate(q.id)}
                        aria-label={`Duplicate ${q.code}`}
                        title="Duplicate Question"
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteIds([q.id])}
                        aria-label={`Delete ${q.code}`}
                        title="Delete Question"
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/question/${q.id}`)}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        Detail
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/practice/${q.id}`)}
                        className="min-h-[38px] px-3.5 rounded-lg bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        Solve
                      </button>
                    </div>
                  </article>
                );
              })}
              {totalPages > 1 && (
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-mono">
                    Page {safePage} of {totalPages} · Showing {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(filteredQuestions.length, safePage * PAGE_SIZE)} of {filteredQuestions.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => {
                        setPage(Math.max(1, safePage - 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => {
                        setPage(Math.min(totalPages, safePage + 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* Subject Explorer (Preserved intact) */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {subjects.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setExplorerSubjectId(sub.id)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  explorerSubjectId === sub.id
                    ? 'bg-blue-700 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {sub.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {chapters
              .filter((c) => c.subject_id === explorerSubjectId)
              .map((ch) => {
                const chTopics = topics.filter((t) => t.chapter_id === ch.id);
                const chQuestions = questions.filter((q) => q.chapter_id === ch.id);
                return (
                  <div
                    key={ch.id}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                          {ch.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Syllabus {ch.syllabus_version} · {chQuestions.length} question{chQuestions.length === 1 ? '' : 's'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSubjectFilter(ch.subject_id);
                          setChapterFilter(ch.id);
                          setViewMode('bank');
                        }}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Open
                      </button>
                    </div>

                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {chTopics.map((t) => {
                        const tCount = questions.filter((q) => q.topic_id === t.id).length;
                        return (
                          <li key={t.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                            <button
                              type="button"
                              onClick={() => {
                                setSubjectFilter(ch.subject_id);
                                setChapterFilter(ch.id);
                                setTopicFilter(t.id);
                                setViewMode('bank');
                              }}
                              className="text-left text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {t.name}
                            </button>
                            <span className="font-mono text-xs tabular-nums text-slate-400">{tCount}</span>
                          </li>
                        );
                      })}
                    </ul>

                    {addingTopicChapterId === ch.id ? (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={addingTopicName}
                          onChange={(e) => setAddingTopicName(e.target.value)}
                          placeholder="New topic name..."
                          className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddTopic(ch.id)}
                          className="min-h-[38px] px-3 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingTopicChapterId(null)}
                          className="min-h-[38px] px-2 text-xs text-slate-500 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAddingTopicChapterId(ch.id);
                          setAddingTopicName('');
                        }}
                        className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                      >
                        + Add topic to {ch.name}
                      </button>
                    )}
                  </div>
                );
              })}
          </div>

          <form
            onSubmit={handleAddChapter}
            className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
          >
            <label htmlFor="add-chapter-input" className="text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
              Add custom chapter ({subjectById.get(explorerSubjectId)}):
            </label>
            <input
              id="add-chapter-input"
              type="text"
              value={addingChapterName}
              onChange={(e) => setAddingChapterName(e.target.value)}
              placeholder="e.g. Fluid Mechanics or Olympiad Symmetries"
              className="flex-1 min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              Add Chapter
            </button>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal (In-App, never window.confirm) */}
      {confirmDeleteIds && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm question deletion"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Confirm Delete ({confirmDeleteIds.length} question{confirmDeleteIds.length === 1 ? '' : 's'})
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Deleting uses safe archival (soft-delete) so your historical analytics, targets, and past test reports are never corrupted. Proceed?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteIds(null)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedDelete()}
                className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete Question{confirmDeleteIds.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Question Creation Modal (Method C: Fast Android Equation Toolbar + Multi-Image + Full Source Metadata) */}
      {showCreator && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-q-title"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="create-q-title" className="text-lg font-display font-bold text-slate-900 dark:text-white">
                Create Question Manually (Offline)
              </h2>
              <button
                type="button"
                onClick={() => setShowCreator(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {creatorError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
                {creatorError}
              </div>
            )}

            <form onSubmit={handleCreateQuestion} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject</label>
                  <select
                    value={newSubjectId}
                    onChange={(e) => handleSubjectChangeInCreator(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Chapter</label>
                  <select
                    value={newChapterId}
                    onChange={(e) => {
                      setNewChapterId(e.target.value);
                      const ft = topics.find((t) => t.chapter_id === e.target.value);
                      setNewTopicId(ft?.id ?? '');
                    }}
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {creatorChapters.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Topic</label>
                  <select
                    value={newTopicId}
                    onChange={(e) => setNewTopicId(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {creatorTopics.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subtopic (opt)</label>
                  <input
                    type="text"
                    value={newSubtopic}
                    onChange={(e) => setNewSubtopic(e.target.value)}
                    placeholder="Optional"
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Question Type</label>
                  <select
                    value={newQuestionType}
                    onChange={(e) => setNewQuestionType(e.target.value as QuestionType)}
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Difficulty</label>
                  <select
                    value={newDifficulty}
                    onChange={(e) => setNewDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="Foundation">Foundation</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Challenging">Challenging</option>
                    <option value="Olympiad">Olympiad</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Verified Answer Key *</label>
                  <input
                    type="text"
                    value={newCorrectAnswer}
                    onChange={(e) => setNewCorrectAnswer(e.target.value)}
                    placeholder="B / A,C / 4.5 / A-p,B-q"
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    required
                  />
                </div>
              </div>

              {newQuestionType === 'numerical' && (
                <div className="max-w-xs">
                  <label className="block text-xs text-slate-500 mb-1">Numerical Tolerance (±)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newTolerance}
                    onChange={(e) => setNewTolerance(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                  />
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Question Statement (LaTeX supported)
                </label>
                <MathSymbolToolbar onInsert={(s) => setNewQuestionText((prev) => `${prev}${s}`)} />
                <textarea
                  rows={4}
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder="Type question statement with inline $...$ or block $$...$$ equations..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
                {newQuestionText.trim() && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-sm">
                    <p className="text-[11px] text-slate-400 mb-1">Live LaTeX Preview</p>
                    <MathText text={newQuestionText} />
                  </div>
                )}
              </div>

              {(newQuestionType === 'mcq_single' ||
                newQuestionType === 'mcq_multi' ||
                newQuestionType === 'assertion_reason') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={newOptionA}
                    onChange={(e) => setNewOptionA(e.target.value)}
                    placeholder="Option A *"
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="text"
                    value={newOptionB}
                    onChange={(e) => setNewOptionB(e.target.value)}
                    placeholder="Option B *"
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="text"
                    value={newOptionC}
                    onChange={(e) => setNewOptionC(e.target.value)}
                    placeholder="Option C *"
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="text"
                    value={newOptionD}
                    onChange={(e) => setNewOptionD(e.target.value)}
                    placeholder="Option D *"
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Attach Images / Diagrams (optional, offline)
                </label>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleCreatorImageAttach}
                  className="text-xs text-slate-600 dark:text-slate-300"
                />
                {newImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {newImages.map((img, idx) => (
                      <div key={idx} className="relative">
                        <img src={img.dataUrl} alt={img.caption} className="w-16 h-16 object-cover rounded-lg border border-slate-200" />
                        <button
                          type="button"
                          onClick={() => setNewImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center text-[10px] cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <SourceMetadataFields
                value={newSourceMeta}
                onChange={setNewSourceMeta}
                existingBooks={distinctBooks}
                existingAuthors={distinctAuthors}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Verified Solution (opt)</label>
                  <textarea
                    rows={2}
                    value={newSolution}
                    onChange={(e) => setNewSolution(e.target.value)}
                    placeholder="Step-by-step explanation..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Personal Notes (opt)</label>
                  <textarea
                    rows={2}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Shortcut, warning, or concept link..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newHint1}
                  onChange={(e) => setNewHint1(e.target.value)}
                  placeholder="Hint Level 1 (optional)"
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  value={newHint2}
                  onChange={(e) => setNewHint2(e.target.value)}
                  placeholder="Hint Level 2 (optional)"
                  className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newImportant}
                      onChange={(e) => setNewImportant(e.target.checked)}
                    />
                    <span>Mark Important</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newAllowDuplicate}
                      onChange={(e) => setNewAllowDuplicate(e.target.checked)}
                    />
                    <span>Allow intentional duplicate</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreator(false)}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[42px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Question Offline
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
