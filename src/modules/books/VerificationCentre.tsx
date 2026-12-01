import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  FileCheck2,
  FileText,
  History,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import { useQForge } from '../../hooks/useQForgeStore';
import { createQuestionWithDetails, generateUuid } from '../../database/local-db';
import {
  applyVerificationEdit,
  detectBookHierarchy,
  extractAcademicItemsFromDocument,
} from '../../qie/knowledge/bookIntelligenceEngine';
import { computeFileSha256 } from '../../qie/knowledge/pdfBrowserExtractor';
import {
  buildMetadataCorrectionPatch,
  createAuditDraftFromItem,
  deriveDocumentVerificationSummary,
  filterVerificationItems,
  type VerificationAuditDraft,
} from '../../qie/knowledge/verificationCentreUtils';
import { requestMultimodalExtract } from '../../services/aiClient';
import { MathText } from '../../components/common/MathText';
import type { DifficultyLevel, QuestionType } from '../../types/qforge';
import type {
  DocumentPageRecord,
  UploadedBookDocumentRecord,
  VerificationQueueItem,
  VerificationWorkflowStatus,
} from '../../types/qie';

export const ALL_VERIFICATION_STATUSES: VerificationWorkflowStatus[] = [
  'Uploaded',
  'Processing',
  'Extracted',
  'AI Classified',
  'Needs Review',
  'Verified',
  'Rejected',
  'Duplicate',
];

const DIFFICULTY_OPTIONS: DifficultyLevel[] = [
  'Foundation',
  'Moderate',
  'Challenging',
  'Olympiad',
];

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'mcq_single', label: 'MCQ Single' },
  { value: 'mcq_multi', label: 'MCQ Multi' },
  { value: 'numerical', label: 'Numerical' },
  { value: 'integer', label: 'Integer' },
  { value: 'subjective', label: 'Subjective' },
  { value: 'assertion_reason', label: 'Assertion-Reason' },
  { value: 'match_column', label: 'Match Column' },
  { value: 'image_based', label: 'Image Based' },
];

export function verificationStatusBadgeClass(status: VerificationWorkflowStatus): string {
  switch (status) {
    case 'Verified':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300/60 dark:border-emerald-700/50';
    case 'Needs Review':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300/60 dark:border-amber-700/50';
    case 'AI Classified':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-300/60 dark:border-blue-700/50';
    case 'Extracted':
      return 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 border-cyan-300/60 dark:border-cyan-700/50';
    case 'Duplicate':
      return 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-300/60 dark:border-purple-700/50';
    case 'Rejected':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300/60 dark:border-rose-700/50';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300/60 dark:border-slate-700';
  }
}

export interface VerificationCentreProps {
  initialDocumentId?: string;
  initialItemId?: string;
  onRequestUploadTab?: () => void;
  onStatusMessage?: (msg: string) => void;
  onErrorMessage?: (msg: string) => void;
}

export const VerificationCentre: React.FC<VerificationCentreProps> = ({
  initialDocumentId,
  initialItemId,
  onRequestUploadTab,
  onStatusMessage,
  onErrorMessage,
}) => {
  const navigate = useNavigate();
  const {
    uploadedDocuments,
    verificationQueue,
    saveUploadedDocument,
    saveVerificationItems,
    updateVerificationItem,
    deleteVerificationItem,
    saveDatasetRecord,
  } = useQIE();
  const { questions, subjects, chapters, topics, refresh } = useQForge();

  const [selectedDocumentId, setSelectedDocumentId] = useState<string>(initialDocumentId || 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | VerificationWorkflowStatus>('all');
  const [ocrOnly, setOcrOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>(initialItemId || '');
  const [editDraft, setEditDraft] = useState<VerificationAuditDraft | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [localBanner, setLocalBanner] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDocumentId) setSelectedDocumentId(initialDocumentId);
  }, [initialDocumentId]);

  useEffect(() => {
    if (initialItemId) {
      setSelectedItemId(initialItemId);
      const found = verificationQueue.find((v) => v.id === initialItemId);
      if (found) setEditDraft(createAuditDraftFromItem(found));
    }
  }, [initialItemId, verificationQueue]);

  const emitStatus = (msg: string) => {
    setLocalError(null);
    setLocalBanner(msg);
    onStatusMessage?.(msg);
  };

  const emitError = (msg: string) => {
    setLocalError(msg);
    onErrorMessage?.(msg);
  };

  const documentSummaries = useMemo(() => {
    return uploadedDocuments.map((doc) => ({
      doc,
      summary: deriveDocumentVerificationSummary(doc, verificationQueue),
    }));
  }, [uploadedDocuments, verificationQueue]);

  const docScopedItems = useMemo(() => {
    if (selectedDocumentId === 'all') return verificationQueue;
    return verificationQueue.filter((item) => item.document_id === selectedDocumentId);
  }, [verificationQueue, selectedDocumentId]);

  const statusCounts = useMemo(() => {
    const map: Record<VerificationWorkflowStatus, number> = {
      Uploaded: 0,
      Processing: 0,
      Extracted: 0,
      'AI Classified': 0,
      'Needs Review': 0,
      Verified: 0,
      Rejected: 0,
      Duplicate: 0,
    };
    for (const item of docScopedItems) {
      map[item.status] = (map[item.status] ?? 0) + 1;
    }
    return map;
  }, [docScopedItems]);

  const ocrUncertainScopedCount = useMemo(
    () =>
      docScopedItems.filter(
        (i) => i.ocr_uncertain || i.quality_checks.ocr_accuracy !== 'pass'
      ).length,
    [docScopedItems]
  );

  const filteredQueue = useMemo(
    () =>
      filterVerificationItems(verificationQueue, {
        documentId: selectedDocumentId,
        status: statusFilter,
        ocrOnly,
        query: searchQuery,
      }),
    [verificationQueue, selectedDocumentId, statusFilter, ocrOnly, searchQuery]
  );

  const activeItem = useMemo(
    () => filteredQueue.find((i) => i.id === selectedItemId) ?? filteredQueue[0] ?? null,
    [filteredQueue, selectedItemId]
  );

  // Keep draft synchronized whenever the active item changes
  useEffect(() => {
    if (activeItem) {
      setEditDraft(createAuditDraftFromItem(activeItem));
    } else {
      setEditDraft(null);
    }
  }, [activeItem?.id, activeItem?.updated_at]);

  const syncParentDocumentStatus = async (updatedItem: VerificationQueueItem) => {
    const parentDoc = uploadedDocuments.find((d) => d.id === updatedItem.document_id);
    if (!parentDoc) return;
    const nextQueue = verificationQueue.map((i) => (i.id === updatedItem.id ? updatedItem : i));
    const sum = deriveDocumentVerificationSummary(parentDoc, nextQueue);
    const nextDocStatus: UploadedBookDocumentRecord['processing_status'] =
      sum.effectiveStatus === 'Needs Review'
        ? 'Needs Review'
        : sum.effectiveStatus === 'Verified'
          ? 'Completed'
          : sum.effectiveStatus === 'Extracted'
            ? 'Extracted'
            : parentDoc.processing_status;
    if (nextDocStatus !== parentDoc.processing_status) {
      await saveUploadedDocument({
        ...parentDoc,
        processing_status: nextDocStatus,
        updated_at: new Date().toISOString(),
      });
    }
  };

  const handleLoadSampleAuditDocuments = async () => {
    setSampleBusy(true);
    setLocalError(null);
    try {
      const now = new Date().toISOString();

      // Document 1: Text-extracted H.C. Verma + JEE PYQ chapter (AI Classified + Duplicate)
      const doc1Text = `Concepts of Physics
Volume 1
H.C. Verma
Chapter 10: Rotational Mechanics
Exercise 10.1

Q1. [JEE Main 2024, Jan 27 Shift 1] A solid cylinder of mass $M$ and radius $R$ rolls without slipping on a rough horizontal surface with velocity $v_0$ and compresses an ideal spring of stiffness $k$. Find the maximum compression of the spring.
Ans: v_0 * sqrt(3M / 2k)

Q2. (JEE Advanced 2022 Paper 2) A uniform thin rod of mass $M$ and length $L$ is hinged smoothly at one end and released from rest from a horizontal position. Find the angular acceleration immediately after release.
Ans: 3g / 2L`;

      const doc1File = new File([doc1Text], 'HC_Verma_Ch10_Rotational_Mechanics.txt', {
        type: 'text/plain',
      });
      const doc1Hash = await computeFileSha256(doc1File);
      const doc1Id = `doc_${generateUuid()}`;
      const doc1Pages: DocumentPageRecord[] = [
        { page_number: 1, text: doc1Text, char_count: doc1Text.length, is_scanned_candidate: false },
      ];
      const doc1Hierarchy = detectBookHierarchy(doc1File.name, doc1Text);
      const existingHashes = new Set(verificationQueue.map((v) => v.content_hash));
      const doc1Items = extractAcademicItemsFromDocument({
        documentId: doc1Id,
        documentName: doc1File.name,
        pages: doc1Pages,
        hierarchy: doc1Hierarchy,
        existingQuestions: questions,
        existingQueueHashes: existingHashes,
      });

      const doc1Record: UploadedBookDocumentRecord = {
        id: doc1Id,
        filename: doc1File.name,
        mime_type: 'text/plain',
        file_size_bytes: doc1File.size,
        sha256_hash: doc1Hash,
        page_count: 1,
        pages_processed: 1,
        subject: doc1Hierarchy.subject,
        hierarchy: doc1Hierarchy,
        pages: doc1Pages,
        processing_status: 'Completed',
        processing_history: [
          {
            timestamp: now,
            stage: 'Uploaded & Hashed',
            detail: `SHA-256 ${doc1Hash.slice(0, 12)}…`,
          },
          {
            timestamp: now,
            stage: 'AI Classified',
            detail: `Extracted ${doc1Items.length} JEE questions with book hierarchy & PYQ metadata`,
          },
        ],
        extracted_question_count: doc1Items.length,
        extracted_concept_count: 0,
        copyright_private_only: true,
        created_at: now,
        updated_at: now,
      };

      // Document 2: Scanned OCR PDF candidate requiring manual OCR audit (Needs Review)
      const doc2Text = `I.E. Irodov — Problems in General Physics
Chapter 3: Electrodynamics
Exercise 3.1

Q1. A point charge $q = 2\\,\\mu\\text{C}$ is placed at distance $d$ from an infinite grounded conducting plane?? Find the electrostatic force acting on the charge using method of images.
Ans: q^2 / (16 * pi * epsilon_0 * d^2)`;

      const doc2File = new File([doc2Text], 'Irodov_Ch3_Electrodynamics_Scan.pdf', {
        type: 'application/pdf',
      });
      const doc2Hash = await computeFileSha256(doc2File);
      const doc2Id = `doc_${generateUuid()}`;
      const doc2Pages: DocumentPageRecord[] = [
        { page_number: 1, text: doc2Text, char_count: doc2Text.length, is_scanned_candidate: true },
      ];
      const doc2Hierarchy = detectBookHierarchy(doc2File.name, doc2Text);
      const doc2Items = extractAcademicItemsFromDocument({
        documentId: doc2Id,
        documentName: doc2File.name,
        pages: doc2Pages,
        hierarchy: doc2Hierarchy,
        existingQuestions: questions,
        existingQueueHashes: new Set([...existingHashes, ...doc1Items.map((i) => i.content_hash)]),
      });

      const doc2Record: UploadedBookDocumentRecord = {
        id: doc2Id,
        filename: doc2File.name,
        mime_type: 'application/pdf',
        file_size_bytes: doc2File.size,
        sha256_hash: doc2Hash,
        page_count: 1,
        pages_processed: 1,
        subject: 'Physics',
        hierarchy: doc2Hierarchy,
        pages: doc2Pages,
        processing_status: 'Needs Review',
        processing_history: [
          {
            timestamp: now,
            stage: 'Uploaded & Hashed',
            detail: `SHA-256 ${doc2Hash.slice(0, 12)}…`,
          },
          {
            timestamp: now,
            stage: 'OCR Needs Review',
            detail: 'Detected uncertain OCR symbols on scanned page — queued for manual verification',
          },
        ],
        extracted_question_count: doc2Items.length,
        extracted_concept_count: 0,
        copyright_private_only: true,
        created_at: now,
        updated_at: now,
      };

      await saveUploadedDocument(doc1Record);
      await saveUploadedDocument(doc2Record);
      const combinedItems = [...doc2Items, ...doc1Items];
      if (combinedItems.length > 0) {
        await saveVerificationItems(combinedItems);
        setSelectedDocumentId('all');
        setSelectedItemId(combinedItems[0].id);
        setEditDraft(createAuditDraftFromItem(combinedItems[0]));
      }
      emitStatus(
        `Loaded 2 sample uploaded documents (${combinedItems.length} records: AI Classified & OCR Needs Review) for manual verification.`
      );
    } catch (err) {
      emitError(err instanceof Error ? err.message : 'Failed to load sample audit documents.');
    } finally {
      setSampleBusy(false);
    }
  };

  const handleSaveManualAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem || !editDraft) return;

    const { patch, summary } = buildMetadataCorrectionPatch(activeItem, editDraft);
    const updated = applyVerificationEdit(
      activeItem,
      patch,
      `Audit Saved (${editDraft.status})`,
      summary
    );

    await updateVerificationItem(updated);
    await syncParentDocumentStatus(updated);
    setEditDraft(createAuditDraftFromItem(updated));
    emitStatus(`Saved OCR audit & academic metadata fixes (${updated.audit_history.length} audit entry/entries).`);
  };

  const handleQuickStatusChange = async (
    item: VerificationQueueItem,
    nextStatus: VerificationWorkflowStatus,
    note: string
  ) => {
    const updated = applyVerificationEdit(
      item,
      { status: nextStatus },
      `Status → ${nextStatus}`,
      note
    );
    await updateVerificationItem(updated);
    await syncParentDocumentStatus(updated);
    setEditDraft(createAuditDraftFromItem(updated));
    emitStatus(`Updated record status to "${nextStatus}".`);
  };

  const handleApproveAndPublishToBank = async (item: VerificationQueueItem) => {
    // Apply any unsaved edits in editDraft before publishing so nothing is lost
    let itemToPublish = item;
    if (editDraft) {
      const { patch, changedFields, summary } = buildMetadataCorrectionPatch(item, {
        ...editDraft,
        ocr_audited: true,
        status: 'Verified',
      });
      if (changedFields.length > 0) {
        itemToPublish = applyVerificationEdit(
          item,
          patch,
          'Pre-Publish Audit Applied',
          summary
        );
      }
    }

    const subj =
      subjects.find((s) => s.name.toLowerCase() === itemToPublish.subject.toLowerCase()) ??
      subjects[0];
    const matchingChapter =
      chapters.find(
        (c) =>
          c.subject_id === subj.id &&
          (c.name.toLowerCase().includes(itemToPublish.chapter.toLowerCase()) ||
            itemToPublish.chapter.toLowerCase().includes(c.name.toLowerCase()))
      ) ??
      chapters.find((c) => c.subject_id === subj.id) ??
      chapters[0];
    const matchingTopic =
      topics.find((t) => t.chapter_id === matchingChapter.id) ?? topics[0];

    const examType =
      itemToPublish.is_pyq && itemToPublish.pyq_exam ? itemToPublish.pyq_exam : 'Practice Set';

    const res = await createQuestionWithDetails({
      subject_id: subj.id,
      chapter_id: matchingChapter.id,
      topic_id: matchingTopic.id,
      subtopic: itemToPublish.subtopic,
      source_name:
        itemToPublish.book_title ||
        (itemToPublish.is_pyq
          ? `${examType} ${itemToPublish.pyq_year ?? ''}`.trim()
          : 'Verification Centre Upload'),
      source_type: itemToPublish.is_pyq ? 'official_exam' : 'textbook',
      source_classification:
        itemToPublish.is_pyq && itemToPublish.pyq_exam === 'JEE Main'
          ? 'jee_main_pyq'
          : itemToPublish.is_pyq && itemToPublish.pyq_exam === 'JEE Advanced'
            ? 'jee_advanced_pyq'
            : itemToPublish.is_pyq && itemToPublish.pyq_exam === 'Physics Olympiad'
              ? 'physics_olympiad'
              : 'other_book',
      book_name: itemToPublish.book_title,
      author: itemToPublish.author,
      edition: itemToPublish.edition,
      volume: itemToPublish.volume,
      book_chapter: itemToPublish.book_chapter || itemToPublish.chapter,
      exercise: itemToPublish.exercise,
      question_number: itemToPublish.question_number,
      page_number: itemToPublish.page_number ? String(itemToPublish.page_number) : undefined,
      exam_session:
        [itemToPublish.pyq_session, itemToPublish.pyq_shift].filter(Boolean).join(' · ') ||
        undefined,
      exam_paper: itemToPublish.pyq_paper,
      pyq_question_number: itemToPublish.is_pyq
        ? itemToPublish.pyq_question_number ?? itemToPublish.question_number
        : undefined,
      question_text: itemToPublish.statement,
      question_type: itemToPublish.question_type,
      difficulty: itemToPublish.difficulty,
      exam_type: examType,
      exam_year: itemToPublish.is_pyq ? itemToPublish.pyq_year ?? null : null,
      correct_answer: itemToPublish.answer || 'Pending Answer Key',
      verification_status: 'verified',
      tags: itemToPublish.concept_tags,
      images: itemToPublish.source_image_data_url
        ? [{ dataUrl: itemToPublish.source_image_data_url, caption: `Page ${itemToPublish.page_number ?? 1}` }]
        : undefined,
      allowDuplicate: itemToPublish.status === 'Duplicate',
    });

    const verifiedItem = applyVerificationEdit(
      itemToPublish,
      {
        status: 'Verified',
        ocr_uncertain: false,
        quality_checks: {
          ...itemToPublish.quality_checks,
          ocr_accuracy: 'pass',
        },
        published_question_id: res.question.id,
      },
      'Approved & Published',
      res.isDuplicate
        ? `Linked to existing Question Bank record ${res.existingCode}`
        : `Verified and published to Question Bank as ${res.question.code}`
    );

    await updateVerificationItem(verifiedItem);
    await syncParentDocumentStatus(verifiedItem);
    await refresh();
    setEditDraft(createAuditDraftFromItem(verifiedItem));
    emitStatus(
      res.isDuplicate
        ? `Matched existing Question Bank record ${res.existingCode}. Verification status updated.`
        : `Published verified question ${res.question.code} to YODHA Question Bank with ${verifiedItem.concept_tags.length} concept tag(s).`
    );
  };

  const handleSendToDataset = async (item: VerificationQueueItem) => {
    await saveDatasetRecord({
      id: `QF-BOOK-${item.id.slice(-6).toUpperCase()}`,
      subject: item.subject,
      chapter: item.chapter,
      topic: item.topic,
      subtopic: item.subtopic,
      exam_level:
        item.pyq_exam === 'Physics Olympiad'
          ? 'Physics Olympiad'
          : item.pyq_exam === 'JEE Advanced'
            ? 'JEE Advanced'
            : 'JEE Main',
      exam_year: item.is_pyq ? item.pyq_year ?? null : null,
      difficulty: item.difficulty === 'Challenging' ? 'Advanced' : item.difficulty,
      source_type: item.is_pyq ? 'Official_PYQ_User_Entered' : 'User_Reference_Book',
      source_reference: `${item.book_title ?? item.document_name} · p.${item.page_number ?? 1}`,
      question_type:
        item.question_type === 'mcq_single'
          ? 'MCQ_Single'
          : item.question_type === 'mcq_multi'
            ? 'MCQ_Multi'
            : item.question_type === 'subjective'
              ? 'Subjective'
              : 'Numerical',
      question: item.statement,
      concepts: item.concept_tags,
      prerequisites: [item.chapter],
      solution_steps: [],
      alternative_methods: [],
      final_answer: item.answer || 'Pending verification',
      verification_status: item.status === 'Verified' ? 'Verified' : 'Pending',
      dataset_split: item.status === 'Verified' ? 'train' : 'validation',
      common_mistakes: [],
      learning_objectives: [`Master ${item.topic}`],
      related_concepts: item.concept_tags,
      copyright_status: 'User_Personal_Study_Only',
    });
    emitStatus(
      `Added item to YODHA Dataset Manager (${item.status === 'Verified' ? 'Verified · Train split' : 'Pending · Validation split'}).`
    );
  };

  const handleRunOnlineOcrForItem = async (item: VerificationQueueItem) => {
    if (!item.source_image_data_url) return;
    setOcrBusy(true);
    setLocalError(null);
    try {
      const dataUrl = item.source_image_data_url;
      const mimeMatch = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      const mimeType = mimeMatch?.[1] ?? 'image/jpeg';
      const base64Body = mimeMatch?.[2] ?? dataUrl;
      const res = await requestMultimodalExtract({
        image_base64: base64Body,
        mime_type: mimeType,
      });
      if (res.data?.question_text) {
        const updated = applyVerificationEdit(
          item,
          {
            statement: res.data.question_text,
            ocr_uncertain: false,
            quality_checks: {
              ...item.quality_checks,
              ocr_accuracy: 'pass',
            },
            status: 'AI Classified',
          },
          'Online OCR Applied',
          'Extracted statement from scanned page image via optional OCR endpoint'
        );
        await updateVerificationItem(updated);
        await syncParentDocumentStatus(updated);
        setEditDraft(createAuditDraftFromItem(updated));
        emitStatus('Online OCR extracted text from scanned page image. Review and verify accuracy.');
      }
    } catch (err) {
      emitError(
        err instanceof Error
          ? `Online OCR unavailable (${err.message}). Scanned page image remains safely stored offline for manual transcription.`
          : 'Online OCR unavailable offline.'
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const draftHasUnbalancedLatex = editDraft
    ? (editDraft.statement.match(/\$/g)?.length ?? 0) % 2 !== 0
    : false;

  return (
    <div className="space-y-5" data-testid="verification-centre-root">
      {/* Local notifications (used when rendered standalone without parent banner) */}
      {!onStatusMessage && localBanner && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{localBanner}</span>
          <button
            type="button"
            onClick={() => setLocalBanner(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {!onErrorMessage && localError && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {localError}
          </span>
          <button
            type="button"
            onClick={() => setLocalError(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. UPLOADED DOCUMENTS STATUS DECK */}
      <section
        aria-label="Uploaded documents processing status"
        className="rounded-xl bg-white dark:bg-[#141012]/95 border border-slate-200 dark:border-[#D8A84E]/20 p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#9E1B1B] dark:text-[#D8A84E]" />
              Uploaded Documents &amp; Processing Status ({uploadedDocuments.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#B6ACA0] mt-0.5">
              Select a document to scope the OCR audit queue, or inspect all extracted JEE records together.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={sampleBusy}
              onClick={() => void handleLoadSampleAuditDocuments()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-[#D8A84E]/35 bg-amber-50/70 dark:bg-[#1F1714] text-amber-900 dark:text-[#F2C96B] text-xs font-medium hover:bg-amber-100 dark:hover:bg-[#2A1F1B] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {sampleBusy ? 'Loading...' : 'Load Sample Audit Docs'}
            </button>
            {onRequestUploadTab ? (
              <button
                type="button"
                onClick={onRequestUploadTab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
              >
                Upload New Document
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/book-intelligence')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
              >
                Open Book Upload Centre
              </button>
            )}
          </div>
        </div>

        {uploadedDocuments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#D8A84E]/25 bg-slate-50/60 dark:bg-[#0E0B0C]/70 p-6 text-center space-y-2">
            <BookOpen className="w-6 h-6 mx-auto text-[#D8A84E]" />
            <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
              No uploaded documents in your local study vault yet.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#B6ACA0] max-w-md mx-auto">
              Upload a JEE textbook PDF, scanned question sheet, or notes—or click &ldquo;Load Sample Audit Docs&rdquo; above to test OCR auditing and academic metadata verification immediately.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {/* All Documents card */}
            <button
              type="button"
              onClick={() => setSelectedDocumentId('all')}
              aria-pressed={selectedDocumentId === 'all'}
              className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                selectedDocumentId === 'all'
                  ? 'bg-[#9E1B1B]/10 dark:bg-[#9E1B1B]/25 border-[#9E1B1B] dark:border-[#D8A84E]'
                  : 'bg-slate-50/80 dark:bg-[#0E0B0C] border-slate-200 dark:border-[#D8A84E]/15 hover:border-[#D8A84E]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
                  All Uploaded Documents
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#221A1D] text-slate-700 dark:text-[#F2C96B]">
                  {verificationQueue.length} items
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-[#B6ACA0] mt-1">
                {uploadedDocuments.length} document{uploadedDocuments.length === 1 ? '' : 's'} ·{' '}
                {verificationQueue.filter((i) => i.status === 'Verified').length} verified ·{' '}
                {verificationQueue.filter((i) => i.ocr_uncertain).length} OCR uncertain
              </p>
            </button>

            {documentSummaries.map(({ doc, summary }) => {
              const isSelected = selectedDocumentId === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDocumentId(doc.id)}
                  aria-pressed={isSelected}
                  data-testid={`doc-status-card-${doc.id}`}
                  className={`text-left rounded-lg border p-3 transition-colors cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-[#9E1B1B]/10 dark:bg-[#9E1B1B]/25 border-[#9E1B1B] dark:border-[#D8A84E]'
                      : 'bg-slate-50/80 dark:bg-[#0E0B0C] border-slate-200 dark:border-[#D8A84E]/15 hover:border-[#D8A84E]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6] truncate">
                        {doc.hierarchy.book_title || doc.filename}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-[#9E9183] truncate mt-0.5">
                        {doc.filename} · {doc.page_count}p · SHA {doc.sha256_hash.slice(0, 8)}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${verificationStatusBadgeClass(summary.effectiveStatus)}`}
                    >
                      {summary.effectiveStatus}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-600 dark:text-[#B6ACA0]">
                    <span>{doc.subject}</span>
                    <span>·</span>
                    <span>
                      {summary.verifiedCount}/{summary.totalItems} verified
                    </span>
                    {summary.ocrUncertainCount > 0 && (
                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                        · {summary.ocrUncertainCount} OCR review
                      </span>
                    )}
                    {summary.duplicateCount > 0 && (
                      <span className="text-purple-700 dark:text-purple-300">
                        · {summary.duplicateCount} dup
                      </span>
                    )}
                  </div>

                  {/* Verified progress rail */}
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#231B1E] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#9E1B1B] to-[#D8A84E] transition-all"
                      style={{ width: `${summary.verifiedPct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. STATUS FILTER STRIP + SEARCH + OCR UNCERTAIN FILTER */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by verification status">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[#9E1B1B] text-[#F4EFE6] border-[#9E1B1B]'
                : 'bg-white dark:bg-[#141012] text-slate-600 dark:text-[#B6ACA0] border-slate-200 dark:border-[#D8A84E]/20'
            }`}
          >
            All ({docScopedItems.length})
          </button>
          {ALL_VERIFICATION_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#9E1B1B] text-[#F4EFE6] border-[#9E1B1B]'
                  : 'bg-white dark:bg-[#141012] text-slate-600 dark:text-[#B6ACA0] border-slate-200 dark:border-[#D8A84E]/20'
              }`}
            >
              {st} ({statusCounts[st]})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search verification queue"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search statement, topic, PYQ..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#141012] text-xs text-slate-900 dark:text-[#F4EFE6]"
            />
          </div>
          <button
            type="button"
            aria-pressed={ocrOnly}
            onClick={() => setOcrOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              ocrOnly
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-[#141012] text-amber-800 dark:text-[#F2C96B] border-amber-300/70 dark:border-[#D8A84E]/30'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            OCR Uncertain ({ocrUncertainScopedCount})
          </button>
        </div>
      </div>

      {/* 3. QUEUE LIST + OCR AUDIT & ACADEMIC METADATA EDITOR */}
      {filteredQueue.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 p-8 text-center space-y-3">
          <ShieldCheck className="w-8 h-8 mx-auto text-[#D8A84E]" />
          <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
            No extracted records match your current document and status filters.
          </p>
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">
            Switch status filters, clear search/OCR filters, or load sample audit documents above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Verification Queue */}
          <div className="lg:col-span-4 rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 divide-y divide-slate-100 dark:divide-[#D8A84E]/12 max-h-[820px] overflow-y-auto">
            {filteredQueue.map((item) => {
              const selected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedItemId(item.id);
                    setEditDraft(createAuditDraftFromItem(item));
                  }}
                  className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#9E1B1B]/10 dark:bg-[#9E1B1B]/25 border-l-2 border-l-[#9E1B1B] dark:border-l-[#D8A84E]'
                      : 'hover:bg-slate-50 dark:hover:bg-[#1B1517]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-600 dark:text-[#B6ACA0] truncate">
                      {item.question_number ? `Q${item.question_number}` : 'Item'} · p.{item.page_number ?? 1} · {item.subject}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${verificationStatusBadgeClass(item.status)}`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6] mt-1 truncate">
                    {item.chapter} — {item.topic}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#B6ACA0] line-clamp-2 mt-0.5">
                    {item.statement}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-mono">
                    <span className="text-amber-700 dark:text-[#D8A84E]">
                      Conf. est.: {item.confidence_estimate}%
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-[#9E9183]">
                      {item.concept_tags.length} concept(s)
                    </span>
                    {item.ocr_uncertain && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold">
                        OCR Audit
                      </span>
                    )}
                    {item.is_pyq && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-semibold">
                        {item.pyq_exam} {item.pyq_year ?? ''}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Side-by-Side OCR Audit Workbench & JEE Academic Metadata Editor */}
          {activeItem && editDraft && (
            <div className="lg:col-span-8 rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 p-5 space-y-5">
              {/* Record Action Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#D8A84E]/15">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border text-xs font-semibold ${verificationStatusBadgeClass(activeItem.status)}`}
                    >
                      {activeItem.status}
                    </span>
                    <span className="text-xs font-mono text-amber-700 dark:text-[#F2C96B]">
                      Est. Confidence: {activeItem.confidence_estimate}%
                    </span>
                    {activeItem.published_question_id && (
                      <button
                        type="button"
                        onClick={() => navigate(`/question/${activeItem.published_question_id}`)}
                        className="text-xs font-medium text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
                      >
                        Published in Question Bank →
                      </button>
                    )}
                  </div>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-1.5">
                    {activeItem.book_title || activeItem.document_name} · Page {activeItem.page_number ?? 1}
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-[#9E9183] mt-0.5">
                    File: {activeItem.document_name}
                    {activeItem.exercise ? ` · ${activeItem.exercise}` : ''}
                    {activeItem.question_number ? ` · Q${activeItem.question_number}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleApproveAndPublishToBank(activeItem)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify &amp; Publish to Bank
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickStatusChange(
                        activeItem,
                        'Needs Review',
                        'Flagged for deeper academic or OCR review'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-amber-300 dark:border-amber-700/60 text-amber-800 dark:text-amber-300 text-xs font-medium hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Needs Review
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleQuickStatusChange(
                        activeItem,
                        'Rejected',
                        'Rejected during manual verification audit'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendToDataset(activeItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 text-xs font-medium text-slate-700 dark:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#1D1618] cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    Add to Dataset
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete verification item ${activeItem.id}`}
                    onClick={() => void deleteVerificationItem(activeItem.id)}
                    className="p-2 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Quality Checks Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="rounded-lg bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 p-2.5">
                  <span className="text-slate-500 dark:text-[#9E9183]">OCR Accuracy</span>
                  <p
                    className={`font-semibold mt-0.5 capitalize ${
                      activeItem.quality_checks.ocr_accuracy === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {activeItem.quality_checks.ocr_accuracy.replace('_', ' ')}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 p-2.5">
                  <span className="text-slate-500 dark:text-[#9E9183]">Math Notation</span>
                  <p
                    className={`font-semibold mt-0.5 capitalize ${
                      draftHasUnbalancedLatex
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {draftHasUnbalancedLatex ? 'Unbalanced $' : activeItem.quality_checks.math_notation}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 p-2.5">
                  <span className="text-slate-500 dark:text-[#9E9183]">Duplicate Check</span>
                  <p className="font-semibold text-slate-900 dark:text-[#F4EFE6] mt-0.5 capitalize">
                    {activeItem.quality_checks.duplicate_status.replace('_', ' ')}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 p-2.5">
                  <span className="text-slate-500 dark:text-[#9E9183]">PYQ Metadata</span>
                  <p className="font-semibold text-slate-900 dark:text-[#F4EFE6] mt-0.5 capitalize">
                    {activeItem.quality_checks.pyq_metadata.replace('_', ' ')}
                  </p>
                </div>
              </div>

              {activeItem.quality_checks.notes.length > 0 && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 px-3 py-2 text-xs text-amber-900 dark:text-amber-300 space-y-0.5">
                  {activeItem.quality_checks.notes.map((w: string, idx: number) => (
                    <p key={idx}>• {w}</p>
                  ))}
                </div>
              )}

              {/* Side-by-Side OCR Audit Preview */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#D8A84E]">
                      Live KaTeX Audited Preview
                    </p>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                        editDraft.ocr_audited
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {editDraft.ocr_audited ? 'OCR Audited' : 'OCR Pending'}
                    </span>
                  </div>
                  <div className="text-sm text-slate-900 dark:text-[#F4EFE6] leading-relaxed">
                    <MathText text={editDraft.statement} />
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#D8A84E]">
                      Original Source / Raw OCR
                    </p>
                    {activeItem.source_image_data_url && (
                      <button
                        type="button"
                        disabled={ocrBusy}
                        onClick={() => void handleRunOnlineOcrForItem(activeItem)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#9E1B1B] text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      >
                        <ScanLine className="w-3 h-3" />
                        {ocrBusy ? 'Running OCR...' : 'Online OCR Assist'}
                      </button>
                    )}
                  </div>
                  {activeItem.source_image_data_url ? (
                    <img
                      src={activeItem.source_image_data_url}
                      alt={`Scanned source page ${activeItem.page_number ?? 1}`}
                      className="w-full max-h-44 object-contain rounded border border-slate-200 dark:border-slate-800 bg-black"
                    />
                  ) : (
                    <pre className="text-[11px] font-mono text-slate-600 dark:text-[#B6ACA0] whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {activeItem.source_excerpt}
                    </pre>
                  )}
                </div>
              </div>

              {/* Manual OCR Audit & JEE Academic Metadata Correction Form */}
              <form
                onSubmit={(e) => void handleSaveManualAudit(e)}
                className="space-y-4 pt-2 border-t border-slate-100 dark:border-[#D8A84E]/15"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-[#D8A84E]" />
                    Manual OCR Audit &amp; JEE Academic Metadata Editor
                  </p>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#E2D6C5] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editDraft.ocr_audited}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, ocr_audited: e.target.checked })
                      }
                      className="rounded border-slate-300 dark:border-[#D8A84E]/40 text-emerald-600 focus:ring-emerald-500"
                    />
                    Mark OCR Text Audited (Pass)
                  </label>
                </div>

                {/* OCR Statement */}
                <div>
                  <label htmlFor="vc-statement" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                    Audited Question Statement (LaTeX $...$ supported)
                  </label>
                  <textarea
                    id="vc-statement"
                    rows={3}
                    value={editDraft.statement}
                    onChange={(e) => setEditDraft({ ...editDraft, statement: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
                  />
                </div>

                {/* Syllabus Classification Row */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="vc-subject" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Subject
                    </label>
                    <select
                      id="vc-subject"
                      value={editDraft.subject}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          subject: e.target.value as VerificationAuditDraft['subject'],
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    >
                      <option value="Physics">Physics</option>
                      <option value="Chemistry">Chemistry</option>
                      <option value="Mathematics">Mathematics</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vc-chapter" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Chapter
                    </label>
                    <input
                      id="vc-chapter"
                      type="text"
                      value={editDraft.chapter}
                      onChange={(e) => setEditDraft({ ...editDraft, chapter: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-topic" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Topic
                    </label>
                    <input
                      id="vc-topic"
                      type="text"
                      value={editDraft.topic}
                      onChange={(e) => setEditDraft({ ...editDraft, topic: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-subtopic" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Subtopic
                    </label>
                    <input
                      id="vc-subtopic"
                      type="text"
                      value={editDraft.subtopic}
                      onChange={(e) => setEditDraft({ ...editDraft, subtopic: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Difficulty, Question Type, Concepts & Answer */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="vc-difficulty" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Difficulty
                    </label>
                    <select
                      id="vc-difficulty"
                      value={editDraft.difficulty}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          difficulty: e.target.value as DifficultyLevel,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    >
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vc-qtype" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Question Type
                    </label>
                    <select
                      id="vc-qtype"
                      value={editDraft.question_type}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          question_type: e.target.value as QuestionType,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    >
                      {QUESTION_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vc-concepts" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Multi-Concept Tags
                    </label>
                    <input
                      id="vc-concepts"
                      type="text"
                      value={editDraft.conceptTagsText}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, conceptTagsText: e.target.value })
                      }
                      placeholder="Comma-separated concepts"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-answer" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Verified Answer
                    </label>
                    <input
                      id="vc-answer"
                      type="text"
                      value={editDraft.answer}
                      onChange={(e) => setEditDraft({ ...editDraft, answer: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Book Hierarchy Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="vc-book" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Book / Source Title
                    </label>
                    <input
                      id="vc-book"
                      type="text"
                      value={editDraft.book_title}
                      onChange={(e) => setEditDraft({ ...editDraft, book_title: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-book-chapter" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Original Book Chapter
                    </label>
                    <input
                      id="vc-book-chapter"
                      type="text"
                      value={editDraft.book_chapter}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, book_chapter: e.target.value })
                      }
                      placeholder="e.g. Chapter 10"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-exercise" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Exercise / Section
                    </label>
                    <input
                      id="vc-exercise"
                      type="text"
                      value={editDraft.exercise}
                      onChange={(e) => setEditDraft({ ...editDraft, exercise: e.target.value })}
                      placeholder="e.g. Exercise 10.1"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-qnum" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Question Number
                    </label>
                    <input
                      id="vc-qnum"
                      type="text"
                      value={editDraft.question_number}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, question_number: e.target.value })
                      }
                      placeholder="e.g. 14"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Official PYQ & Workflow Row */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label htmlFor="vc-status" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Workflow Status
                    </label>
                    <select
                      id="vc-status"
                      value={editDraft.status}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          status: e.target.value as VerificationWorkflowStatus,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    >
                      {ALL_VERIFICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vc-exam" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Exam Type
                    </label>
                    <select
                      id="vc-exam"
                      value={editDraft.pyq_exam}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          pyq_exam: e.target.value as VerificationAuditDraft['pyq_exam'],
                          is_pyq: e.target.value !== 'Practice Set',
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    >
                      <option value="Practice Set">Book / Practice Set</option>
                      <option value="JEE Main">JEE Main PYQ</option>
                      <option value="JEE Advanced">JEE Advanced PYQ</option>
                      <option value="Physics Olympiad">Physics Olympiad</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vc-year" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Official Year
                    </label>
                    <input
                      id="vc-year"
                      type="number"
                      value={editDraft.pyq_year}
                      onChange={(e) => setEditDraft({ ...editDraft, pyq_year: e.target.value })}
                      placeholder="Blank if non-PYQ"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-session" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Session / Shift
                    </label>
                    <input
                      id="vc-session"
                      type="text"
                      value={editDraft.pyq_session}
                      onChange={(e) => setEditDraft({ ...editDraft, pyq_session: e.target.value })}
                      placeholder="Jan 27 Shift 1"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="vc-paper" className="block text-[11px] text-slate-500 dark:text-[#B6ACA0] mb-1">
                      Paper (Adv)
                    </label>
                    <input
                      id="vc-paper"
                      type="text"
                      value={editDraft.pyq_paper}
                      onChange={(e) => setEditDraft({ ...editDraft, pyq_paper: e.target.value })}
                      placeholder="Paper 1 / 2"
                      className="w-full rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Reviewer Note + Save */}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    aria-label="Audit trail reviewer note"
                    value={editDraft.review_note}
                    onChange={(e) => setEditDraft({ ...editDraft, review_note: e.target.value })}
                    placeholder="Optional audit note (e.g. Fixed OCR typo & verified JEE Main 2024 answer key)..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#0D0A0B] px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Save Audit &amp; Metadata Fixes
                  </button>
                </div>
              </form>

              {/* Immutable Verification Audit Trail */}
              <div className="pt-3 border-t border-slate-100 dark:border-[#D8A84E]/15 space-y-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#D8A84E]" />
                  Verification Audit Trail ({activeItem.audit_history.length})
                </h4>
                <ul className="space-y-1.5 text-[11px] font-mono">
                  {activeItem.audit_history.map((entry, idx) => (
                    <li
                      key={`${entry.timestamp}_${idx}`}
                      className="rounded-md bg-slate-50 dark:bg-[#0E0B0C] border border-slate-200 dark:border-[#D8A84E]/15 px-3 py-2"
                    >
                      <span className="text-amber-700 dark:text-[#F2C96B]">
                        {entry.timestamp.slice(0, 19).replace('T', ' ')}
                      </span>{' '}
                      · <strong>{entry.actor}</strong> · [{entry.action}] — {entry.changes_summary}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Standalone page wrapper for `/verification-centre` route.
 */
export const VerificationCentrePage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
            YODHA · योद्धा Academic Quality Control
          </p>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4EFE6] tracking-tight mt-0.5">
            Verification Centre
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0] mt-0.5">
            Track uploaded JEE books and question papers by processing status, audit raw OCR extractions side-by-side with KaTeX, and verify academic metadata before publishing.
          </p>
        </div>
      </div>

      <VerificationCentre />
    </div>
  );
};
