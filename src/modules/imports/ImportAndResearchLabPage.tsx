import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  FileUp,
  FlaskConical,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { createQuestionWithDetails, db, generateUuid } from '../../database/local-db';
import { LOCAL_USER_ID } from '../../database/seed';
import { computeContentHash, computeTextSimilarity } from '../../engine/dedup';
import {
  getQuestionAuthor,
  getQuestionBookName,
  SOURCE_PRESET_BY_ID,
} from '../../engine/sources';
import {
  requestMultimodalExtract,
  requestQuestionClassify,
  requestVariation,
  type AIVariationPayload,
} from '../../services/aiClient';
import { MathText } from '../../components/common/MathText';
import { MathSymbolToolbar } from '../../components/editor/MathSymbolToolbar';
import {
  ImageGalleryViewer,
  type GalleryImageItem,
} from '../../components/question/ImageGalleryViewer';
import {
  EMPTY_SOURCE_METADATA,
  SourceMetadataFields,
  type SourceMetadataValue,
} from '../../components/question/SourceMetadataFields';
import type { DifficultyLevel, QuestionType } from '../../types/qforge';

interface UploadedFileItem {
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
  base64: string;
  caption: string;
}

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'mcq_single', label: 'MCQ Single Correct' },
  { value: 'mcq_multi', label: 'MCQ Multiple Correct' },
  { value: 'numerical', label: 'Numerical Value' },
  { value: 'integer', label: 'Integer Type' },
  { value: 'subjective', label: 'Subjective' },
  { value: 'assertion_reason', label: 'Assertion–Reason' },
  { value: 'match_column', label: 'Match the Column' },
  { value: 'image_based', label: 'Image-Based Question' },
];

export const ImportAndResearchLabPage: React.FC = () => {
  const { subjects, chapters, topics, sources, questions, importJobs, refresh } = useQForge();
  const [activeTab, setActiveTab] = useState<'ocr' | 'direct_image' | 'research'>('ocr');

  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
  const existingBooks = useMemo(
    () =>
      Array.from(
        new Set(
          questions
            .map((q) => getQuestionBookName(q, sourceById.get(q.source_id)))
            .filter(Boolean)
        )
      ).sort(),
    [questions, sourceById]
  );
  const existingAuthors = useMemo(
    () =>
      Array.from(
        new Set(
          questions
            .map((q) => getQuestionAuthor(q, sourceById.get(q.source_id)))
            .filter(Boolean)
        )
      ).sort(),
    [questions, sourceById]
  );

  // ==========================================================
  // METHOD A: Camera / Multi-Page OCR Import (AI — Internet)
  // ==========================================================
  const [ocrFiles, setOcrFiles] = useState<UploadedFileItem[]>([]);
  const [rawInputText, setRawInputText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [stagedText, setStagedText] = useState('');
  const [stagedType, setStagedType] = useState<QuestionType>('mcq_single');
  const [stagedDifficulty, setStagedDifficulty] = useState<DifficultyLevel>('Moderate');
  const [stagedSubjectId, setStagedSubjectId] = useState('sub_phy');
  const [stagedChapterId, setStagedChapterId] = useState('ch_phy_mech');
  const [stagedTopicId, setStagedTopicId] = useState('top_rot');
  const [stagedSubtopic, setStagedSubtopic] = useState('');
  const [stagedSourceMeta, setStagedSourceMeta] = useState<SourceMetadataValue>(EMPTY_SOURCE_METADATA);
  const [stagedAnswer, setStagedAnswer] = useState('');
  const [stagedOptions, setStagedOptions] = useState<[string, string, string, string]>(['', '', '', '']);
  const [stagedSolution, setStagedSolution] = useState('');
  const [stagedNotes, setStagedNotes] = useState('');
  const [preserveOcrOriginals, setPreserveOcrOriginals] = useState(true);
  const [allowOcrDuplicate, setAllowOcrDuplicate] = useState(false);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [diagramDetected, setDiagramDetected] = useState(false);
  const [diagramDesc, setDiagramDesc] = useState('');
  const [uncertaintyNotes, setUncertaintyNotes] = useState<string[]>([]);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);

  // ==========================================================
  // METHOD B: Direct Image Question Storage (100% Offline)
  // ==========================================================
  const [directImages, setDirectImages] = useState<UploadedFileItem[]>([]);
  const [directCaptionText, setDirectCaptionText] = useState('');
  const [directSubjectId, setDirectSubjectId] = useState('sub_phy');
  const [directChapterId, setDirectChapterId] = useState('ch_phy_mech');
  const [directTopicId, setDirectTopicId] = useState('top_rot');
  const [directSubtopic, setDirectSubtopic] = useState('');
  const [directType, setDirectType] = useState<QuestionType>('image_based');
  const [directDifficulty, setDirectDifficulty] = useState<DifficultyLevel>('Moderate');
  const [directSourceMeta, setDirectSourceMeta] = useState<SourceMetadataValue>(EMPTY_SOURCE_METADATA);
  const [directAnswer, setDirectAnswer] = useState('');
  const [directOptions, setDirectOptions] = useState<[string, string, string, string]>(['', '', '', '']);
  const [directSolution, setDirectSolution] = useState('');
  const [directNotes, setDirectNotes] = useState('');
  const [directImportant, setDirectImportant] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [directSuccess, setDirectSuccess] = useState<string | null>(null);

  // ==========================================================
  // Variation & Physics Olympiad Research Lab
  // ==========================================================
  const [baseQuestionId, setBaseQuestionId] = useState(questions[0]?.id ?? '');
  const [enrichmentMode, setEnrichmentMode] = useState<'variation' | 'olympiad'>('variation');
  const [varLoading, setVarLoading] = useState(false);
  const [varError, setVarError] = useState<string | null>(null);
  const [generatedVar, setGeneratedVar] = useState<{
    provider: string;
    model: string;
    data: AIVariationPayload;
    savedCode?: string;
  } | null>(null);

  const readFilesToItems = (
    fileList: FileList | null,
    maxCount: number,
    onDone: (items: UploadedFileItem[]) => void,
    onErr: (msg: string) => void
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, maxCount);
    const results: UploadedFileItem[] = [];
    let processed = 0;

    for (const file of files) {
      if (file.size > 6 * 1024 * 1024) {
        onErr(`"${file.name}" exceeds 6 MB limit. Please crop or resize.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const commaIdx = reader.result.indexOf(',');
          results.push({
            id: generateUuid(),
            name: file.name,
            mime: file.type || 'image/png',
            dataUrl: reader.result,
            base64: commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result,
            caption: file.name,
          });
        }
        processed += 1;
        if (processed === files.length) {
          onDone(results);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const duplicateMatch = useMemo(() => {
    if (!stagedText.trim()) return null;
    const h = computeContentHash(stagedText);
    const exact = questions.find((q) => q.content_hash === h);
    if (exact) return { kind: 'exact' as const, code: exact.code, similarity: 100 };
    let best: { code: string; sim: number } | null = null;
    for (const q of questions) {
      const sim = computeTextSimilarity(stagedText, q.question_text);
      if (sim >= 0.65 && (!best || sim > best.sim)) {
        best = { code: q.code, sim };
      }
    }
    return best ? { kind: 'near' as const, code: best.code, similarity: Math.round(best.sim * 100) } : null;
  }, [stagedText, questions]);

  const handleRunExtraction = async () => {
    setExtractError(null);
    setImportSuccessMsg(null);
    if (ocrFiles.length === 0 && !rawInputText.trim()) {
      setExtractError('Attach one or more question images/PDFs or paste raw text first.');
      return;
    }
    setExtracting(true);
    try {
      const res = await requestMultimodalExtract({
        images: ocrFiles.map((f) => ({ base64: f.base64, mime_type: f.mime })),
        raw_text: rawInputText.trim() || undefined,
      });
      const d = res.data;
      setStagedText(d.question_text || '');
      const validTypes: QuestionType[] = [
        'mcq_single',
        'mcq_multi',
        'numerical',
        'integer',
        'subjective',
        'assertion_reason',
        'match_column',
        'image_based',
      ];
      if (validTypes.includes(d.question_type as QuestionType)) {
        setStagedType(d.question_type as QuestionType);
      }
      if (['Foundation', 'Moderate', 'Challenging', 'Olympiad'].includes(d.suggested_difficulty)) {
        setStagedDifficulty(d.suggested_difficulty as DifficultyLevel);
      }
      setStagedAnswer(d.detected_answer || '');
      if (Array.isArray(d.options) && d.options.length > 0) {
        setStagedOptions([
          d.options[0] ?? '',
          d.options[1] ?? '',
          d.options[2] ?? '',
          d.options[3] ?? '',
        ]);
      }
      setOcrConfidence(typeof d.confidence_score === 'number' ? d.confidence_score : 0.75);
      setDiagramDetected(Boolean(d.has_diagram));
      setDiagramDesc(d.diagram_description || '');
      setUncertaintyNotes(Array.isArray(d.uncertainty_notes) ? d.uncertainty_notes : []);

      // Match subject/chapter/topic if confidently identified
      const matchedSub = subjects.find((s) =>
        s.name.toLowerCase().includes((d.suggested_subject || '').toLowerCase())
      );
      if (matchedSub) {
        setStagedSubjectId(matchedSub.id);
        const subChs = chapters.filter((c) => c.subject_id === matchedSub.id);
        const matchedCh =
          subChs.find((c) => c.name.toLowerCase().includes((d.suggested_chapter || '').toLowerCase())) ??
          subChs[0];
        if (matchedCh) {
          setStagedChapterId(matchedCh.id);
          const chTops = topics.filter((t) => t.chapter_id === matchedCh.id);
          const matchedTop =
            chTops.find((t) => t.name.toLowerCase().includes((d.suggested_topic || '').toLowerCase())) ??
            chTops[0];
          if (matchedTop) setStagedTopicId(matchedTop.id);
        }
      }

      await db.importJobs.add({
        id: generateUuid(),
        user_id: LOCAL_USER_ID,
        filename: ocrFiles.map((f) => f.name).join(', ') || 'Pasted Text',
        file_type: ocrFiles.some((f) => f.mime === 'application/pdf')
          ? 'pdf'
          : ocrFiles.length > 0
            ? 'image'
            : 'manual',
        processing_status: 'pending_review',
        extracted_count: 1,
        error_count: 0,
        ocr_confidence_note: `Confidence: ${Math.round((d.confidence_score ?? 0.75) * 100)}% — awaiting review`,
        created_at: new Date().toISOString(),
      });
      await refresh();
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'OCR extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleAIClassify = async () => {
    if (!stagedText.trim()) return;
    setClassifying(true);
    setExtractError(null);
    try {
      const res = await requestQuestionClassify({ question_text: stagedText });
      const d = res.data;
      const matchedSub = subjects.find((s) =>
        s.name.toLowerCase().includes((d.subject || '').toLowerCase())
      );
      if (matchedSub) {
        setStagedSubjectId(matchedSub.id);
        const subChs = chapters.filter((c) => c.subject_id === matchedSub.id);
        const matchedCh =
          subChs.find((c) => c.name.toLowerCase().includes((d.chapter || '').toLowerCase())) ??
          subChs[0];
        if (matchedCh) {
          setStagedChapterId(matchedCh.id);
          const chTops = topics.filter((t) => t.chapter_id === matchedCh.id);
          const matchedTop =
            chTops.find((t) => t.name.toLowerCase().includes((d.topic || '').toLowerCase())) ??
            chTops[0];
          if (matchedTop) setStagedTopicId(matchedTop.id);
        }
      }
      if (['Foundation', 'Moderate', 'Challenging', 'Olympiad'].includes(d.difficulty)) {
        setStagedDifficulty(d.difficulty as DifficultyLevel);
      }
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI classification failed.');
    } finally {
      setClassifying(false);
    }
  };

  const handleSaveReviewedImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExtractError(null);
    if (!stagedText.trim() || !stagedAnswer.trim()) {
      setExtractError('Review and fill both the question statement and verified answer before saving.');
      return;
    }

    const needsOptions =
      stagedType === 'mcq_single' ||
      stagedType === 'mcq_multi' ||
      stagedType === 'assertion_reason';
    const opts = needsOptions
      ? (['A', 'B', 'C', 'D'] as const).map((label, i) => ({
          label,
          content: stagedOptions[i],
        }))
      : undefined;

    if (needsOptions && opts!.some((o) => !o.content.trim())) {
      setExtractError('Fill all four options (A–D) before saving.');
      return;
    }

    const yearVal = stagedSourceMeta.examYear.trim() ? Number(stagedSourceMeta.examYear.trim()) : null;
    const preset = SOURCE_PRESET_BY_ID[stagedSourceMeta.sourceClassification];
    const originalImageAssets = preserveOcrOriginals
      ? ocrFiles
          .filter((f) => f.mime.startsWith('image/'))
          .map((f, idx) => ({
            dataUrl: f.dataUrl,
            caption: `Original Capture ${idx + 1} (${f.name})`,
            assetType: 'ocr_original' as const,
          }))
      : undefined;

    const res = await createQuestionWithDetails({
      subject_id: stagedSubjectId,
      chapter_id: stagedChapterId,
      topic_id: stagedTopicId,
      subtopic: stagedSubtopic,
      source_name: stagedSourceMeta.sourceName || preset.label,
      source_type: preset.defaultSourceType,
      source_classification: stagedSourceMeta.sourceClassification,
      book_name: stagedSourceMeta.bookName,
      author: stagedSourceMeta.author,
      edition: stagedSourceMeta.edition,
      volume: stagedSourceMeta.volume,
      book_chapter: stagedSourceMeta.bookChapter,
      exercise: stagedSourceMeta.exercise,
      question_number: stagedSourceMeta.questionNumber,
      page_number: stagedSourceMeta.pageNumber,
      exam_session: stagedSourceMeta.examSession,
      exam_paper: stagedSourceMeta.examPaper,
      pyq_question_number: stagedSourceMeta.pyqQuestionNumber,
      question_text: stagedText,
      question_type: stagedType,
      difficulty: stagedDifficulty,
      exam_type: stagedSourceMeta.examType,
      exam_year: yearVal,
      correct_answer: stagedAnswer,
      verification_status: 'user_created',
      personal_notes: stagedNotes,
      tags: ['ocr-imported'],
      options: opts,
      verified_solution: stagedSolution,
      images: originalImageAssets,
      allowDuplicate: allowOcrDuplicate,
    });

    if (res.isDuplicate) {
      setExtractError(
        `Exact duplicate of ${res.existingCode}. Check "Allow intentional duplicate" if you want to save a separate copy.`
      );
      return;
    }

    await db.importJobs.add({
      id: generateUuid(),
      user_id: LOCAL_USER_ID,
      filename: ocrFiles.map((f) => f.name).join(', ') || 'Reviewed OCR Draft',
      file_type: ocrFiles.some((f) => f.mime === 'application/pdf')
        ? 'pdf'
        : ocrFiles.length > 0
          ? 'image'
          : 'manual',
      processing_status: 'completed',
      extracted_count: 1,
      error_count: 0,
      created_at: new Date().toISOString(),
    });

    setStagedText('');
    setStagedAnswer('');
    setStagedOptions(['', '', '', '']);
    setStagedSolution('');
    setStagedNotes('');
    setOcrConfidence(null);
    setDiagramDetected(false);
    setDiagramDesc('');
    setUncertaintyNotes([]);
    setOcrFiles([]);
    setRawInputText('');
    setAllowOcrDuplicate(false);
    setImportSuccessMsg(`Verified and saved as ${res.question.code} in offline Question Bank.`);
    await refresh();
  };

  const handleSaveDirectImageQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setDirectError(null);
    setDirectSuccess(null);

    if (directImages.length === 0) {
      setDirectError('Attach at least one question photo/image before saving.');
      return;
    }
    if (!directAnswer.trim()) {
      setDirectError('Enter the verified answer key so practice & tests can check your attempts.');
      return;
    }

    const needsOptions =
      directType === 'mcq_single' ||
      directType === 'mcq_multi' ||
      directType === 'assertion_reason';
    const opts = needsOptions
      ? (['A', 'B', 'C', 'D'] as const).map((label, i) => ({
          label,
          content: directOptions[i].trim() || `Option ${label} (see image)`,
        }))
      : undefined;

    const yearVal = directSourceMeta.examYear.trim() ? Number(directSourceMeta.examYear.trim()) : null;
    const preset = SOURCE_PRESET_BY_ID[directSourceMeta.sourceClassification];
    const fallbackStatement =
      directCaptionText.trim() ||
      `Image-based question (${directSourceMeta.bookName || directSourceMeta.sourceName || preset.label}${
        directSourceMeta.questionNumber ? ` Q.${directSourceMeta.questionNumber}` : ''
      }) — refer to attached image(s).`;

    const res = await createQuestionWithDetails({
      subject_id: directSubjectId,
      chapter_id: directChapterId,
      topic_id: directTopicId,
      subtopic: directSubtopic,
      source_name: directSourceMeta.sourceName || preset.label,
      source_type: preset.defaultSourceType,
      source_classification: directSourceMeta.sourceClassification,
      book_name: directSourceMeta.bookName,
      author: directSourceMeta.author,
      edition: directSourceMeta.edition,
      volume: directSourceMeta.volume,
      book_chapter: directSourceMeta.bookChapter,
      exercise: directSourceMeta.exercise,
      question_number: directSourceMeta.questionNumber,
      page_number: directSourceMeta.pageNumber,
      exam_session: directSourceMeta.examSession,
      exam_paper: directSourceMeta.examPaper,
      pyq_question_number: directSourceMeta.pyqQuestionNumber,
      question_text: fallbackStatement,
      question_type: directType,
      difficulty: directDifficulty,
      exam_type: directSourceMeta.examType,
      exam_year: yearVal,
      correct_answer: directAnswer,
      verification_status: 'user_created',
      personal_notes: directNotes,
      is_important: directImportant,
      tags: ['direct-image', 'offline-stored'],
      options: opts,
      verified_solution: directSolution,
      images: directImages.map((img, idx) => ({
        dataUrl: img.dataUrl,
        caption: img.caption || `Page ${idx + 1}`,
        assetType: 'uploaded_image' as const,
      })),
      allowDuplicate: true, // Distinct image questions may share default caption
    });

    await db.importJobs.add({
      id: generateUuid(),
      user_id: LOCAL_USER_ID,
      filename: directImages.map((i) => i.name).join(', '),
      file_type: 'image',
      processing_status: 'completed',
      extracted_count: 1,
      error_count: 0,
      ocr_confidence_note: 'Direct offline image storage (no OCR)',
      created_at: new Date().toISOString(),
    });

    setDirectImages([]);
    setDirectCaptionText('');
    setDirectAnswer('');
    setDirectOptions(['', '', '', '']);
    setDirectSolution('');
    setDirectNotes('');
    setDirectImportant(false);
    setDirectSuccess(
      `Saved ${res.question.code} offline with ${directImages.length} original image(s) linked to its source metadata.`
    );
    await refresh();
  };

  const handleGenerateVariation = async () => {
    const baseQ = questions.find((q) => q.id === baseQuestionId);
    if (!baseQ) return;
    setVarLoading(true);
    setVarError(null);
    setGeneratedVar(null);
    try {
      const subName = subjects.find((s) => s.id === baseQ.subject_id)?.name ?? 'Physics';
      const res = await requestVariation({
        question_text: baseQ.question_text,
        subject: subName,
        difficulty: baseQ.difficulty,
        enrichment_mode: enrichmentMode,
      });
      setGeneratedVar({
        provider: res.provider,
        model: res.model,
        data: res.data,
      });
    } catch (err) {
      setVarError(err instanceof Error ? err.message : 'Variation generation failed.');
    } finally {
      setVarLoading(false);
    }
  };

  const handleSaveVariation = async () => {
    const baseQ = questions.find((q) => q.id === baseQuestionId);
    if (!baseQ || !generatedVar) return;
    const d = generatedVar.data;
    const validType: QuestionType = ['mcq_single', 'mcq_multi', 'numerical', 'subjective'].includes(
      d.question_type
    )
      ? (d.question_type as QuestionType)
      : 'numerical';
    const validDiff: DifficultyLevel = ['Foundation', 'Moderate', 'Challenging', 'Olympiad'].includes(
      d.difficulty
    )
      ? (d.difficulty as DifficultyLevel)
      : enrichmentMode === 'olympiad'
        ? 'Olympiad'
        : baseQ.difficulty;

    const opts =
      (validType === 'mcq_single' || validType === 'mcq_multi') &&
      Array.isArray(d.options) &&
      d.options.length === 4
        ? (['A', 'B', 'C', 'D'] as const).map((label, i) => ({
            label,
            content: d.options![i],
          }))
        : undefined;

    const res = await createQuestionWithDetails({
      subject_id: baseQ.subject_id,
      chapter_id: baseQ.chapter_id,
      topic_id: baseQ.topic_id,
      source_name: `AI Variation (${generatedVar.provider}/${generatedVar.model})`,
      source_type: 'ai_variation',
      source_classification: 'normal_practice',
      question_text: d.question_text,
      question_type: opts ? validType : 'numerical',
      difficulty: validDiff,
      exam_type: enrichmentMode === 'olympiad' ? 'Physics Olympiad' : 'Practice Set',
      exam_year: null,
      correct_answer: d.correct_answer,
      verification_status: 'ai_unverified',
      is_variation_of: baseQ.id,
      tags: ['ai-variation', enrichmentMode],
      options: opts,
      verified_solution: `${d.twist_explanation}\n\n${d.solution_outline}`,
    });

    if (!res.isDuplicate) {
      setGeneratedVar({ ...generatedVar, savedCode: res.question.code });
      await refresh();
    }
  };

  const directGalleryItems: GalleryImageItem[] = directImages.map((img) => ({
    id: img.id,
    src: img.dataUrl,
    caption: img.caption,
    assetType: 'uploaded_image',
  }));

  const ocrGalleryItems: GalleryImageItem[] = ocrFiles
    .filter((f) => f.mime.startsWith('image/'))
    .map((f) => ({
      id: f.id,
      src: f.dataUrl,
      caption: f.name,
      assetType: 'ocr_original',
    }));

  return (
    <div className="space-y-5">
      {/* Import Mode Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Import and Research Lab"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ocr'}
            onClick={() => setActiveTab('ocr')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg cursor-pointer ${
              activeTab === 'ocr'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileUp className="w-3.5 h-3.5" />
            Camera / Multi-Page OCR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'direct_image'}
            onClick={() => setActiveTab('direct_image')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg cursor-pointer ${
              activeTab === 'direct_image'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Direct Image Question (Offline)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'research'}
            onClick={() => setActiveTab('research')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg cursor-pointer ${
              activeTab === 'research'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Variation & Olympiad Lab
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          {activeTab === 'direct_image' ? (
            <>
              <WifiOff className="w-3.5 h-3.5 text-emerald-600" />
              <span>100% Offline · Stored directly in IndexedDB</span>
            </>
          ) : (
            <>
              <Wifi className="w-3.5 h-3.5 text-blue-600" />
              <span>AI Extraction / Research requires internet · Manual edits & saving work offline</span>
            </>
          )}
        </div>
      </div>

      {/* TAB A: CAMERA / MULTI-PAGE OCR */}
      {activeTab === 'ocr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                1. Capture Multi-Page Photos, PDF, or Text
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Preserves LaTeX math/chemistry, flags uncertain regions & diagrams, and keeps original photo captures linked to the saved question.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="min-h-[76px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 p-3 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <FileUp className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Add Images / PDF</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  onChange={(e) => {
                    setExtractError(null);
                    readFilesToItems(
                      e.target.files,
                      5 - ocrFiles.length,
                      (items) => setOcrFiles((prev) => [...prev, ...items].slice(0, 5)),
                      (msg) => setExtractError(msg)
                    );
                  }}
                  className="sr-only"
                />
              </label>

              <label className="min-h-[76px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 p-3 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <Camera className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Camera Capture</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    setExtractError(null);
                    readFilesToItems(
                      e.target.files,
                      1,
                      (items) => setOcrFiles((prev) => [...prev, ...items].slice(0, 5)),
                      (msg) => setExtractError(msg)
                    );
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            {ocrFiles.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Attached Pages ({ocrFiles.length}/5)
                  </span>
                  <button
                    type="button"
                    onClick={() => setOcrFiles([])}
                    className="text-red-600 hover:underline cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>
                {ocrGalleryItems.length > 0 && (
                  <ImageGalleryViewer images={ocrGalleryItems} compact />
                )}
                <ul className="space-y-1 text-xs">
                  {ocrFiles.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span className="truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setOcrFiles((prev) => prev.filter((x) => x.id !== f.id))}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Remove ${f.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <label htmlFor="raw-ocr-text" className="block text-xs text-slate-500 mb-1">
                Or paste raw copied text / rough OCR output
              </label>
              <textarea
                id="raw-ocr-text"
                rows={4}
                value={rawInputText}
                onChange={(e) => setRawInputText(e.target.value)}
                placeholder="Paste unformatted question text or math equations to structure into LaTeX..."
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>

            {extractError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
                {extractError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleRunExtraction()}
              disabled={extracting}
              className="w-full min-h-[44px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {extracting ? 'Extracting Text, Equations & Diagrams...' : 'Extract via AI OCR (Internet)'}
            </button>

            {importJobs.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Recent Import Jobs ({importJobs.length})
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-500">
                  {importJobs.slice(0, 4).map((job) => (
                    <li key={job.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{job.filename}</span>
                      <span className="font-mono text-[11px] shrink-0">{job.processing_status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <form
            onSubmit={handleSaveReviewedImport}
            className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                2. Mandatory Human Review & Source Attribution
              </h2>
              <div className="flex items-center gap-2">
                {ocrConfidence !== null && (
                  <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                    Confidence: {Math.round(ocrConfidence * 100)}%
                  </span>
                )}
                {stagedText.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleAIClassify()}
                    disabled={classifying}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-medium cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {classifying ? 'Classifying...' : 'AI Auto-Tag'}
                  </button>
                )}
              </div>
            </div>

            {importSuccessMsg && (
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                {importSuccessMsg}
              </div>
            )}

            {diagramDetected && (
              <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200">
                <strong>Diagram / Graph Detected:</strong> {diagramDesc || 'Preserve original capture below so the figure stays attached to this question.'}
              </div>
            )}

            {uncertaintyNotes.length > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Uncertain OCR Regions — Inspect Carefully
                </p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {uncertaintyNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}

            {duplicateMatch && (
              <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200 space-y-1.5">
                <p>
                  {duplicateMatch.kind === 'exact'
                    ? `Exact duplicate detected: matches existing question ${duplicateMatch.code}.`
                    : `Possible near-duplicate (${duplicateMatch.similarity}% token overlap with ${duplicateMatch.code}).`}
                </p>
                {duplicateMatch.kind === 'exact' && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowOcrDuplicate}
                      onChange={(e) => setAllowOcrDuplicate(e.target.checked)}
                    />
                    <span>Allow saving an intentional duplicate copy</span>
                  </label>
                )}
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="imp-text" className="block text-xs text-slate-500">
                Extracted Statement (editable LaTeX)
              </label>
              <MathSymbolToolbar onInsert={(s) => setStagedText((prev) => `${prev}${s}`)} />
              <textarea
                id="imp-text"
                rows={4}
                value={stagedText}
                onChange={(e) => setStagedText(e.target.value)}
                placeholder="Extracted question appears here for editing before saving..."
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              {stagedText.trim() && (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-sm">
                  <p className="text-[11px] text-slate-400 mb-1">Rendered Math Preview</p>
                  <MathText text={stagedText} />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Subject</label>
                <select
                  value={stagedSubjectId}
                  onChange={(e) => {
                    setStagedSubjectId(e.target.value);
                    const ch = chapters.find((c) => c.subject_id === e.target.value);
                    if (ch) {
                      setStagedChapterId(ch.id);
                      const tp = topics.find((t) => t.chapter_id === ch.id);
                      if (tp) setStagedTopicId(tp.id);
                    }
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Chapter</label>
                <select
                  value={stagedChapterId}
                  onChange={(e) => {
                    setStagedChapterId(e.target.value);
                    const tp = topics.find((t) => t.chapter_id === e.target.value);
                    if (tp) setStagedTopicId(tp.id);
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {chapters.filter((c) => c.subject_id === stagedSubjectId).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Topic</label>
                <select
                  value={stagedTopicId}
                  onChange={(e) => setStagedTopicId(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {topics.filter((t) => t.chapter_id === stagedChapterId).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Subtopic (opt)</label>
                <input
                  type="text"
                  value={stagedSubtopic}
                  onChange={(e) => setStagedSubtopic(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Question Type</label>
                <select
                  value={stagedType}
                  onChange={(e) => setStagedType(e.target.value as QuestionType)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {QUESTION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Difficulty</label>
                <select
                  value={stagedDifficulty}
                  onChange={(e) => setStagedDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="Foundation">Foundation</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Challenging">Challenging</option>
                  <option value="Olympiad">Olympiad</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Verified Answer Key</label>
                <input
                  type="text"
                  value={stagedAnswer}
                  onChange={(e) => setStagedAnswer(e.target.value)}
                  placeholder="e.g. B, A,C, 4.5, or A-p,B-q"
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            {(stagedType === 'mcq_single' ||
              stagedType === 'mcq_multi' ||
              stagedType === 'assertion_reason') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => (
                  <input
                    key={lbl}
                    type="text"
                    aria-label={`Option ${lbl}`}
                    value={stagedOptions[idx]}
                    onChange={(e) => {
                      const next = [...stagedOptions] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setStagedOptions(next);
                    }}
                    placeholder={`Option ${lbl}`}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                ))}
              </div>
            )}

            <SourceMetadataFields
              value={stagedSourceMeta}
              onChange={setStagedSourceMeta}
              existingBooks={existingBooks}
              existingAuthors={existingAuthors}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Verified Solution (opt)</label>
                <textarea
                  rows={2}
                  value={stagedSolution}
                  onChange={(e) => setStagedSolution(e.target.value)}
                  placeholder="Optional step-by-step explanation..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Personal Notes (opt)</label>
                <textarea
                  rows={2}
                  value={stagedNotes}
                  onChange={(e) => setStagedNotes(e.target.value)}
                  placeholder="Key insight, teacher hint, or book note..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            {ocrFiles.some((f) => f.mime.startsWith('image/')) && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveOcrOriginals}
                  onChange={(e) => setPreserveOcrOriginals(e.target.checked)}
                />
                <span>Preserve original photo capture(s) alongside extracted text</span>
              </label>
            )}

            <button
              type="submit"
              disabled={!stagedText.trim() || (duplicateMatch?.kind === 'exact' && !allowOcrDuplicate)}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-blue-700 text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
            >
              Confirm Review & Save to Question Bank
            </button>
          </form>
        </div>
      )}

      {/* TAB B: DIRECT IMAGE QUESTION STORAGE (100% OFFLINE — NO OCR REQUIRED) */}
      {activeTab === 'direct_image' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                1. Capture or Upload Original Question Images
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Works 100% offline with zero OCR dependency. Perfect for complex diagrams, printed coaching sheets, or handwritten problems. Supports multiple images with zoom, rotation, and full-screen viewing.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="min-h-[76px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 p-3 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <ImageIcon className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Select Images</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => {
                    setDirectError(null);
                    readFilesToItems(
                      e.target.files,
                      6 - directImages.length,
                      (items) => setDirectImages((prev) => [...prev, ...items].slice(0, 6)),
                      (msg) => setDirectError(msg)
                    );
                  }}
                  className="sr-only"
                />
              </label>

              <label className="min-h-[76px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 p-3 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <Camera className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Take Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    setDirectError(null);
                    readFilesToItems(
                      e.target.files,
                      1,
                      (items) => setDirectImages((prev) => [...prev, ...items].slice(0, 6)),
                      (msg) => setDirectError(msg)
                    );
                  }}
                  className="sr-only"
                />
              </label>
            </div>

            {directGalleryItems.length > 0 ? (
              <div className="space-y-2.5">
                <ImageGalleryViewer images={directGalleryItems} />
                <div className="space-y-1.5">
                  {directImages.map((img, idx) => (
                    <div key={img.id} className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-slate-400">#{idx + 1}</span>
                      <input
                        type="text"
                        value={img.caption}
                        onChange={(e) =>
                          setDirectImages((prev) =>
                            prev.map((x) => (x.id === img.id ? { ...x, caption: e.target.value } : x))
                          )
                        }
                        placeholder="Image label / caption"
                        className="flex-1 min-h-[32px] px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setDirectImages((prev) => prev.filter((x) => x.id !== img.id))}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Remove image ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
                Attach 1 to 6 photos of your question (diagram, statement, options, or solution page).
              </div>
            )}
          </section>

          <form
            onSubmit={handleSaveDirectImageQuestion}
            className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              2. Tag Subject, Source Metadata & Verified Answer
            </h2>

            {directError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
                {directError}
              </div>
            )}
            {directSuccess && (
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                {directSuccess}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Subject</label>
                <select
                  value={directSubjectId}
                  onChange={(e) => {
                    setDirectSubjectId(e.target.value);
                    const ch = chapters.find((c) => c.subject_id === e.target.value);
                    if (ch) {
                      setDirectChapterId(ch.id);
                      const tp = topics.find((t) => t.chapter_id === ch.id);
                      if (tp) setDirectTopicId(tp.id);
                    }
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Chapter</label>
                <select
                  value={directChapterId}
                  onChange={(e) => {
                    setDirectChapterId(e.target.value);
                    const tp = topics.find((t) => t.chapter_id === e.target.value);
                    if (tp) setDirectTopicId(tp.id);
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {chapters.filter((c) => c.subject_id === directSubjectId).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Topic</label>
                <select
                  value={directTopicId}
                  onChange={(e) => setDirectTopicId(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {topics.filter((t) => t.chapter_id === directChapterId).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Subtopic (opt)</label>
                <input
                  type="text"
                  value={directSubtopic}
                  onChange={(e) => setDirectSubtopic(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Answer Format / Type</label>
                <select
                  value={directType}
                  onChange={(e) => setDirectType(e.target.value as QuestionType)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  {QUESTION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Difficulty</label>
                <select
                  value={directDifficulty}
                  onChange={(e) => setDirectDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="Foundation">Foundation</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Challenging">Challenging</option>
                  <option value="Olympiad">Olympiad</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Verified Answer Key *</label>
                <input
                  type="text"
                  value={directAnswer}
                  onChange={(e) => setDirectAnswer(e.target.value)}
                  placeholder="e.g. A, A,C, or 12.5"
                  className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  required
                />
              </div>
            </div>

            {(directType === 'mcq_single' ||
              directType === 'mcq_multi' ||
              directType === 'assertion_reason') && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['A', 'B', 'C', 'D'] as const).map((lbl, idx) => (
                  <input
                    key={lbl}
                    type="text"
                    value={directOptions[idx]}
                    onChange={(e) => {
                      const next = [...directOptions] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setDirectOptions(next);
                    }}
                    placeholder={`Option ${lbl} (optional)`}
                    className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Short Title / Optional Text Caption (helps search)
              </label>
              <input
                type="text"
                value={directCaptionText}
                onChange={(e) => setDirectCaptionText(e.target.value)}
                placeholder="e.g. Inclined plane pulley constraint from H.C. Verma Ch 5 Q.32"
                className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>

            <SourceMetadataFields
              value={directSourceMeta}
              onChange={setDirectSourceMeta}
              existingBooks={existingBooks}
              existingAuthors={existingAuthors}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Solution / Explanation (opt)</label>
                <textarea
                  rows={2}
                  value={directSolution}
                  onChange={(e) => setDirectSolution(e.target.value)}
                  placeholder="Optional verified solution steps..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Personal Notes (opt)</label>
                <textarea
                  rows={2}
                  value={directNotes}
                  onChange={(e) => setDirectNotes(e.target.value)}
                  placeholder="Important trick or formula reminder..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={directImportant}
                  onChange={(e) => setDirectImportant(e.target.checked)}
                />
                <span>Mark as Important Question</span>
              </label>

              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                Save Direct Image Question Offline
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB C: VARIATION & OLYMPIAD RESEARCH LAB */}
      {activeTab === 'research' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-5 max-w-4xl">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Concept Variation & Physics Olympiad Enrichment Lab
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Test true transfer mastery by generating a structurally twisted variation of any question in your bank. Saved variations link directly to the parent question’s Mastery record and are explicitly labelled AI-Generated (Unverified).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="var-base" className="block text-xs text-slate-500 mb-1">
                Base Question
              </label>
              <select
                id="var-base"
                value={baseQuestionId}
                onChange={(e) => setBaseQuestionId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.code} — {q.difficulty} ({q.question_text.slice(0, 65)}...)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="var-mode" className="block text-xs text-slate-500 mb-1">
                Research Mode
              </label>
              <select
                id="var-mode"
                value={enrichmentMode}
                onChange={(e) => setEnrichmentMode(e.target.value as 'variation' | 'olympiad')}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="variation">Concept Transfer Variation</option>
                <option value="olympiad">Physics Olympiad Enrichment</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateVariation()}
            disabled={varLoading || !baseQuestionId}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {varLoading ? 'Synthesizing Variation...' : 'Generate Variation'}
          </button>

          {varError && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
              {varError}
            </div>
          )}

          {generatedVar && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/25 p-5 space-y-3">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                AI-Generated Variation (Unverified) · {generatedVar.provider}/{generatedVar.model} · {generatedVar.data.difficulty}
              </p>
              <div className="text-sm text-slate-900 dark:text-slate-100">
                <MathText text={generatedVar.data.question_text} />
              </div>
              {generatedVar.data.options && generatedVar.data.options.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {generatedVar.data.options.map((o, idx) => (
                    <li key={idx}>
                      <strong>{String.fromCharCode(65 + idx)}.</strong> <MathText text={o} />
                    </li>
                  ))}
                </ul>
              )}
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-2 border-t border-amber-200/70 dark:border-amber-800/60">
                <p><strong>Proposed Key:</strong> {generatedVar.data.correct_answer}</p>
                <p><strong>Conceptual Twist:</strong> {generatedVar.data.twist_explanation}</p>
                <MathText text={generatedVar.data.solution_outline} />
              </div>
              {generatedVar.savedCode ? (
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Saved to Question Bank as {generatedVar.savedCode} (linked for Variation Mastery).
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSaveVariation()}
                  className="min-h-[40px] px-4 rounded-lg bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                >
                  Save Variation to Question Bank (Unverified)
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
