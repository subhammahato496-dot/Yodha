import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ChevronRight,
  FileSearch,
  FileText,
  FolderTree,
  Layers,
  Lock,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import { useQForge } from '../../hooks/useQForgeStore';
import { generateUuid } from '../../database/local-db';
import {
  computeFileSha256,
  extractPagesFromUploadedFile,
} from '../../qie/knowledge/pdfBrowserExtractor';
import {
  detectBookHierarchy,
  extractAcademicItemsFromDocument,
} from '../../qie/knowledge/bookIntelligenceEngine';
import { MathText } from '../../components/common/MathText';
import {
  VerificationCentre,
  verificationStatusBadgeClass,
} from './VerificationCentre';
import type {
  UploadedBookDocumentRecord,
  VerificationQueueItem,
  VerificationWorkflowStatus,
} from '../../types/qie';

type BookIntelTab = 'upload' | 'hierarchy' | 'verification';

const SAMPLE_BOOK_CHAPTER_TEXT = `[Page 1]
Concepts of Physics
Volume 1
H.C. Verma
Chapter 10: Rotational Mechanics
Exercise 10.1

Q1. A uniform solid sphere of mass $m = 2\\,\\text{kg}$ and radius $R = 0.5\\,\\text{m}$ rolls without slipping down a rough inclined plane of angle $30^\\circ$. Using torque and moment of inertia, find the linear acceleration of the centre of mass. (Take $g = 9.8\\,\\text{m/s}^2$).
Ans: 3.5 m/s^2

Q2. [JEE Main 2024, Jan 27 Shift 1] A solid cylinder of mass $M$ and radius $R$ rolls without slipping on a rough horizontal surface with velocity $v_0$ and compresses an ideal spring of stiffness $k$ attached to a rigid wall. Apply conservation of mechanical energy and rotational kinetic energy to find the maximum compression of the spring.
Ans: v_0 * sqrt(3M / 2k)

[Page 2]
Exercise 10.2

Q3. (JEE Advanced 2022 Paper 2) A uniform thin rod of mass $M$ and length $L$ is hinged smoothly at one end and released from rest from a horizontal position. Calculate the angular acceleration immediately after release and the hinge reaction force.
Ans: 3g / 2L

Q4. A uniform solid sphere of mass $m = 2\\,\\text{kg}$ and radius $R = 0.5\\,\\text{m}$ rolls without slipping down a rough inclined plane of angle $30^\\circ$. Using torque and moment of inertia, find the linear acceleration of the centre of mass. (Take $g = 9.8\\,\\text{m/s}^2$).
Ans: 3.5 m/s^2`;

export const BookIntelligencePage: React.FC = () => {
  const {
    uploadedDocuments,
    verificationQueue,
    saveUploadedDocument,
    deleteUploadedDocument,
    saveVerificationItems,
    addResourceDocument,
  } = useQIE();
  const { questions } = useQForge();

  const [tab, setTab] = useState<BookIntelTab>('upload');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [indexToKnowledge, setIndexToKnowledge] = useState(true);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const activeDoc = useMemo(
    () => uploadedDocuments.find((d) => d.id === selectedDocId) ?? uploadedDocuments[0] ?? null,
    [uploadedDocuments, selectedDocId]
  );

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
    for (const item of verificationQueue) {
      map[item.status] = (map[item.status] ?? 0) + 1;
    }
    return map;
  }, [verificationQueue]);

  const openEditorForItem = (item: VerificationQueueItem) => {
    setSelectedDocId(item.document_id);
    setSelectedItemId(item.id);
  };

  const ingestFileObject = async (file: File) => {
    setProgressMsg(`Computing SHA-256 digest for ${file.name}...`);
    const sha256Hash = await computeFileSha256(file);
    const extracted = await extractPagesFromUploadedFile(file, {
      maxPagesPerBatch: 40,
      onProgress: (done, total, stage) => {
        setProgressPct(Math.round((done / Math.max(1, total)) * 80));
        setProgressMsg(`${file.name} — ${stage}`);
      },
    });

    const docId = `doc_${generateUuid()}`;
    const now = new Date().toISOString();
    const combinedRawText = extracted.pages.map((p) => p.text).join('\n\n');
    const hierarchy = detectBookHierarchy(file.name, combinedRawText);
    const existingQueueHashes = new Set(verificationQueue.map((v) => v.content_hash));
    const items = extractAcademicItemsFromDocument({
      documentId: docId,
      documentName: file.name,
      pages: extracted.pages,
      hierarchy,
      existingQuestions: questions,
      existingQueueHashes,
    });

    const scannedCount = extracted.pages.filter((p) => p.is_scanned_candidate).length;
    const dupCount = items.filter((i) => i.status === 'Duplicate').length;
    const reviewCount = items.filter((i) => i.status === 'Needs Review').length;
    const questionCount = items.filter((i) => i.item_kind === 'question').length;
    const conceptCount = items.filter((i) => i.item_kind === 'concept').length;

    let linkedResourceId: string | undefined;
    if (indexToKnowledge) {
      const combinedMarked = extracted.pages
        .filter((p) => p.text.trim().length > 0)
        .map((p) => `[Page ${p.page_number}]\n${p.text}`)
        .join('\n\n');
      if (combinedMarked.trim().length > 0) {
        const resDoc = await addResourceDocument({
          title: hierarchy.book_title || file.name,
          subject: hierarchy.subject,
          chapter: hierarchy.chapter,
          source_priority: 3,
          source_type: file.name.toLowerCase().endsWith('.pdf') ? 'pdf_text' : 'reference_book',
          author_or_publisher: hierarchy.author || 'Personal Upload',
          filename: file.name,
          raw_content: combinedMarked.slice(0, 80000),
        });
        linkedResourceId = resDoc.id;
      }
    }

    const docRecord: UploadedBookDocumentRecord = {
      id: docId,
      filename: file.name,
      mime_type: file.type || 'application/octet-stream',
      file_size_bytes: file.size,
      sha256_hash: sha256Hash,
      page_count: extracted.pageCount,
      pages_processed: extracted.pagesProcessed,
      subject: hierarchy.subject,
      hierarchy,
      pages: extracted.pages,
      processing_status: reviewCount > 0 ? 'Needs Review' : 'Completed',
      processing_history: [
        {
          timestamp: now,
          stage: 'Uploaded & Hashed',
          detail: `${file.name} (${(file.size / 1024).toFixed(1)} KB, SHA-256 ${sha256Hash.slice(0, 12)}…)`,
        },
        {
          timestamp: now,
          stage: 'Page Extraction',
          detail: `Processed ${extracted.pagesProcessed}/${extracted.pageCount} page(s) (${scannedCount} scanned image candidate(s))`,
        },
        {
          timestamp: now,
          stage: 'Hierarchy & Multi-Concept Classification',
          detail: `${hierarchy.book_title} (${hierarchy.subject}) · ${questionCount} question(s), ${conceptCount} concept(s), ${dupCount} duplicate(s) flagged`,
        },
      ],
      error_report: extracted.warningNote,
      extracted_question_count: questionCount,
      extracted_concept_count: conceptCount,
      copyright_private_only: true,
      linked_resource_id: linkedResourceId,
      created_at: now,
      updated_at: now,
    };

    await saveUploadedDocument(docRecord);
    if (items.length > 0) {
      await saveVerificationItems(items);
    }

    setSelectedDocId(docId);
    if (items[0]) {
      openEditorForItem(items[0]);
    }
    return { docRecord, items };
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setIsProcessing(true);
    setErrorBanner(null);
    setBanner(null);
    setProgressPct(5);

    try {
      let totalItems = 0;
      for (let i = 0; i < files.length; i++) {
        const res = await ingestFileObject(files[i]);
        totalItems += res.items.length;
        setProgressPct(Math.round(((i + 1) / files.length) * 100));
      }
      setBanner(
        `Processed ${files.length} document(s) locally into ${totalItems} queued verification item(s). Review & verify before publishing to Question Bank.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to process uploaded document.'
      );
    } finally {
      setIsProcessing(false);
      setProgressMsg('');
      e.target.value = '';
    }
  };

  const handleLoadSampleChapter = async () => {
    setIsProcessing(true);
    setErrorBanner(null);
    setBanner(null);
    try {
      const sampleFile = new File(
        [SAMPLE_BOOK_CHAPTER_TEXT],
        'HC_Verma_Vol1_Ch10_Rotational_Mechanics.txt',
        { type: 'text/plain' }
      );
      const res = await ingestFileObject(sampleFile);
      setBanner(
        `Ingested "${res.docRecord.filename}" (SHA-256 ${res.docRecord.sha256_hash.slice(0, 12)}…) into ${res.items.length} verification items (including 2 PYQ candidates and 1 exact duplicate flagged without merging).`
      );
      setTab('hierarchy');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not ingest sample chapter.');
    } finally {
      setIsProcessing(false);
      setProgressMsg('');
    }
  };

  const docItems = useMemo(
    () => (activeDoc ? verificationQueue.filter((q) => q.document_id === activeDoc.id) : []),
    [activeDoc, verificationQueue]
  );

  const groupedByChapterAndExercise = useMemo(() => {
    const chapterMap = new Map<string, Map<string, VerificationQueueItem[]>>();
    for (const item of docItems) {
      const chKey = item.book_chapter || item.chapter || 'Unassigned Chapter (Needs Review)';
      const exKey = item.exercise || 'General / Unnumbered Section';
      if (!chapterMap.has(chKey)) chapterMap.set(chKey, new Map());
      const exMap = chapterMap.get(chKey)!;
      if (!exMap.has(exKey)) exMap.set(exKey, []);
      exMap.get(exKey)!.push(item);
    }
    return Array.from(chapterMap.entries()).map(([chapterTitle, exMap]) => ({
      chapterTitle,
      exercises: Array.from(exMap.entries()).map(([exerciseTitle, items]) => ({
        exerciseTitle,
        items,
      })),
    }));
  }, [docItems]);

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
            YODHA · योद्धा Knowledge Intelligence Engine
          </p>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4EFE6] tracking-tight mt-0.5">
            Book Intelligence &amp; Verification Centre
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#B6ACA0] mt-0.5">
            Upload personal PDFs, scanned pages, notes, and JSONL sets — automatically extract structure, tag multiple JEE concepts, verify accuracy, and publish cleanly.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Book Intelligence sections"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 shrink-0"
        >
          {[
            { id: 'upload' as const, label: `Upload Centre (${uploadedDocuments.length})` },
            { id: 'hierarchy' as const, label: 'Book Hierarchy' },
            { id: 'verification' as const, label: `Verification Centre (${verificationQueue.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#9E1B1B] text-[#F4EFE6] shadow-xs'
                  : 'text-slate-600 dark:text-[#B6ACA0] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Privacy & Academic Honesty Banner */}
      <div className="rounded-xl bg-amber-50/80 dark:bg-[#1C1410]/90 border border-amber-200 dark:border-[#D8A84E]/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-start gap-2.5 text-amber-950 dark:text-[#E9D7B7]">
          <Lock className="w-4 h-4 text-amber-700 dark:text-[#D8A84E] shrink-0 mt-0.5" />
          <p>
            <strong>Private Study Vault &amp; Academic Integrity:</strong> Uploaded books remain strictly local in your browser&apos;s IndexedDB with SHA-256 verification. Unverified AI classifications never auto-publish as truth, duplicates are never silently merged, and uploading a book indexes it for retrieval without falsely claiming automatic model fine-tuning.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/15 p-4">
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Uploaded Documents</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-[#F4EFE6] mt-1">
            {uploadedDocuments.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#9E9183] mt-0.5">
            {uploadedDocuments.reduce((acc, d) => acc + d.pages_processed, 0)} pages processed
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/15 p-4">
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Needs Review / AI Classified</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-amber-700 dark:text-[#F2C96B] mt-1">
            {statusCounts['Needs Review'] + statusCounts['AI Classified'] + statusCounts['Extracted']}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#9E9183] mt-0.5">
            awaiting human verification
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/15 p-4">
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Verified &amp; Approved</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {statusCounts['Verified']}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#9E9183] mt-0.5">
            ready for Question Bank &amp; Train split
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/15 p-4">
          <p className="text-xs text-slate-500 dark:text-[#B6ACA0]">Duplicates Flagged</p>
          <p className="text-2xl font-mono font-bold tabular-nums text-purple-700 dark:text-purple-400 mt-1">
            {statusCounts['Duplicate']}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#9E9183] mt-0.5">
            never auto-merged silently
          </p>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-semibold hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorBanner}
          </span>
          <button type="button" onClick={() => setErrorBanner(null)} className="font-semibold hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: DOCUMENT UPLOAD CENTRE & BATCH PROCESSOR */}
      {tab === 'upload' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#9E1B1B] dark:text-[#D8A84E]" />
                Multi-Format Document Upload Centre
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#B6ACA0] mt-1">
                Supports digital PDFs (via offline PDF.js), scanned PDFs/images (rendered page preview + optional OCR), Markdown/Text notes, and JSON/JSONL question archives.
              </p>
            </div>

            <label className="block rounded-xl border-2 border-dashed border-slate-300 dark:border-[#D8A84E]/35 bg-slate-50/70 dark:bg-[#0D0A0B]/70 p-6 text-center hover:border-[#9E1B1B] dark:hover:border-[#D8A84E] transition-colors cursor-pointer">
              <Upload className="w-7 h-7 mx-auto text-[#9E1B1B] dark:text-[#D8A84E]" />
              <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Select Books, PDFs, Scanned Pages, or Notes
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#B6ACA0]">
                .pdf · .png · .jpg · .webp · .txt · .md · .json · .jsonl (multi-file batch supported)
              </p>
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.json,.jsonl"
                onChange={(e) => void handleFileInput(e)}
                disabled={isProcessing}
                className="sr-only"
              />
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-[#D9CEBE] cursor-pointer">
              <input
                type="checkbox"
                checked={indexToKnowledge}
                onChange={(e) => setIndexToKnowledge(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#9E1B1B]"
              />
              <span>Automatically chunk &amp; compute local semantic vectors in Knowledge Library</span>
            </label>

            {isProcessing && (
              <div className="space-y-1.5 rounded-lg bg-slate-100 dark:bg-[#0D0A0B] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-[#F4EFE6] font-medium truncate">
                    {progressMsg || 'Processing document...'}
                  </span>
                  <span className="font-mono text-[#9E1B1B] dark:text-[#F2C96B]">{progressPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#9E1B1B] dark:bg-[#D8A84E] transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-[#D8A84E]/12 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => void handleLoadSampleChapter()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] border border-[#D8A84E]/30 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Load Sample H.C. Verma + PYQ Chapter
              </button>
              <button
                type="button"
                onClick={() => setTab('verification')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 text-xs font-medium text-slate-700 dark:text-[#F4EFE6] hover:bg-slate-50 dark:hover:bg-[#1C1517] cursor-pointer"
              >
                Open Verification Centre
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>

          {/* Processing History & Integrity Log */}
          <section className="lg:col-span-6 rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 p-5 space-y-4">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-[#9E1B1B] dark:text-[#D8A84E]" />
              Document Processing History ({uploadedDocuments.length})
            </h3>

            {uploadedDocuments.length === 0 ? (
              <div className="rounded-lg bg-slate-50 dark:bg-[#0D0A0B] border border-slate-200 dark:border-[#D8A84E]/15 p-5 text-xs text-slate-500 dark:text-[#B6ACA0] space-y-2">
                <p className="font-semibold text-slate-700 dark:text-[#F4EFE6]">No books or PDFs ingested yet.</p>
                <p>
                  Upload your own NCERT/reference PDFs, coaching sheets, or click <strong>Load Sample H.C. Verma + PYQ Chapter</strong> to inspect SHA-256 verification, book hierarchy preservation, multi-concept tagging, and the 8-status Verification Centre.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#D8A84E]/12 max-h-[480px] overflow-y-auto">
                {uploadedDocuments.map((doc) => (
                  <div key={doc.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6] truncate flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-[#D8A84E] shrink-0" />
                          <span className="truncate">{doc.filename}</span>
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-[#B6ACA0] mt-0.5">
                          {doc.hierarchy.book_title} · {doc.subject} · {doc.pages_processed}/{doc.page_count} page(s) · {doc.extracted_question_count}Q / {doc.extracted_concept_count}C
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 dark:text-[#9E9183]">
                          SHA-256: {doc.sha256_hash.slice(0, 20)}…
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDocId(doc.id);
                            setTab('hierarchy');
                          }}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-[#D8A84E]/25 text-xs font-medium text-slate-700 dark:text-[#F2C96B] hover:bg-slate-50 dark:hover:bg-[#1E1719] cursor-pointer"
                        >
                          Tree
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete uploaded document ${doc.filename}`}
                          onClick={() => void deleteUploadedDocument(doc.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {doc.error_report && (
                      <div className="rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 px-2.5 py-1.5 text-[11px] text-rose-800 dark:text-rose-300">
                        {doc.error_report}
                      </div>
                    )}

                    <details className="text-[11px] text-slate-500 dark:text-[#B6ACA0]">
                      <summary className="cursor-pointer hover:text-slate-800 dark:hover:text-[#F4EFE6]">
                        Processing History ({doc.processing_history.length} stages)
                      </summary>
                      <ul className="mt-1.5 space-y-0.5 font-mono text-[10px] pl-3 list-disc">
                        {doc.processing_history.map((entry, i) => (
                          <li key={i}>
                            [{entry.stage}] {entry.detail}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: BOOK HIERARCHY EXPLORER */}
      {tab === 'hierarchy' && (
        <div className="space-y-4">
          {uploadedDocuments.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 p-8 text-center space-y-3">
              <FolderTree className="w-8 h-8 mx-auto text-[#D8A84E]" />
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                No Book Hierarchy Indexed Yet
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#B6ACA0] max-w-md mx-auto">
                Upload a book chapter or load the sample H.C. Verma chapter in Upload Centre to inspect preserved Subject → Book → Volume → Chapter → Exercise → Concept → Question structure.
              </p>
              <button
                type="button"
                onClick={() => void handleLoadSampleChapter()}
                className="px-4 py-2 rounded-lg bg-[#9E1B1B] text-[#F4EFE6] text-xs font-semibold cursor-pointer"
              >
                Load Sample H.C. Verma Chapter
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Document selector */}
              <div className="lg:col-span-4 rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 divide-y divide-slate-100 dark:divide-[#D8A84E]/12">
                <div className="p-3.5">
                  <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
                    Uploaded Books ({uploadedDocuments.length})
                  </p>
                </div>
                {uploadedDocuments.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      activeDoc?.id === doc.id
                        ? 'bg-[#9E1B1B]/10 dark:bg-[#9E1B1B]/25 border-l-2 border-l-[#9E1B1B] dark:border-l-[#D8A84E]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1B1517]'
                    }`}
                  >
                    <p className="text-xs font-mono text-amber-700 dark:text-[#D8A84E]">
                      {doc.subject} {doc.hierarchy.volume ? `· ${doc.hierarchy.volume}` : ''}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6] mt-0.5">
                      {doc.hierarchy.book_title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#B6ACA0] mt-0.5">
                      {doc.hierarchy.author || 'Author needs review'} · {doc.extracted_question_count + doc.extracted_concept_count} extracted items
                    </p>
                  </button>
                ))}
              </div>

              {/* Preserved Book Tree */}
              {activeDoc && (
                <div className="lg:col-span-8 rounded-xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/20 p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#D8A84E]/12">
                    <div>
                      <p className="text-xs font-mono text-amber-700 dark:text-[#D8A84E]">
                        {activeDoc.subject} → {activeDoc.hierarchy.book_title}
                        {activeDoc.hierarchy.volume ? ` → ${activeDoc.hierarchy.volume}` : ''}
                      </p>
                      <h3 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-0.5">
                        {activeDoc.hierarchy.book_title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-[#B6ACA0] mt-0.5">
                        Author: {activeDoc.hierarchy.author || 'Not detected (flagged for review)'} · Source file: {activeDoc.filename} · {activeDoc.page_count} page(s)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('verification')}
                      className="px-3.5 py-2 rounded-lg bg-[#9E1B1B] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Verify Extracted Items
                    </button>
                  </div>

                  {activeDoc.hierarchy.needs_review_fields.length > 0 && (
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-300">
                      <strong>Uncertain metadata flagged (never invented):</strong>{' '}
                      {activeDoc.hierarchy.needs_review_fields.join(', ')}
                    </div>
                  )}

                  <div className="space-y-4">
                    {groupedByChapterAndExercise.map((ch) => (
                      <div
                        key={ch.chapterTitle}
                        className="rounded-xl border border-slate-200 dark:border-[#D8A84E]/20 bg-slate-50/70 dark:bg-[#0E0B0C]/80 p-4 space-y-3"
                      >
                        <h4 className="text-sm font-display font-semibold text-slate-900 dark:text-[#F2C96B] flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-[#9E1B1B] dark:text-[#D8A84E]" />
                          {ch.chapterTitle}
                        </h4>

                        <div className="space-y-3 pl-3 border-l-2 border-[#D8A84E]/30">
                          {ch.exercises.map((ex) => (
                            <div key={ex.exerciseTitle} className="space-y-2">
                              <p className="text-xs font-mono font-semibold text-slate-700 dark:text-[#E2D6C5] flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-[#D8A84E]" />
                                {ex.exerciseTitle} ({ex.items.length} item{ex.items.length === 1 ? '' : 's'})
                              </p>
                              <div className="space-y-2">
                                {ex.items.map((item) => (
                                  <div
                                    key={item.id}
                                    className="rounded-lg bg-white dark:bg-[#161113] border border-slate-200 dark:border-[#D8A84E]/15 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                  >
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                                        <span className="font-semibold text-slate-900 dark:text-[#F4EFE6]">
                                          {item.question_number ? `Q${item.question_number}` : 'Item'} · p.{item.page_number ?? 1}
                                        </span>
                                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${verificationStatusBadgeClass(item.status)}`}>
                                          {item.status}
                                        </span>
                                        {item.is_pyq && (
                                          <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-[#F2C96B] text-[10px] font-semibold">
                                            {item.pyq_exam} {item.pyq_year ?? ''} {item.pyq_session ?? ''} {item.pyq_paper ?? ''}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs text-slate-700 dark:text-[#DDD4C7] line-clamp-2">
                                        <MathText text={item.statement} />
                                      </div>
                                      <p className="text-[11px] text-slate-500 dark:text-[#B6ACA0]">
                                        Topic: <strong>{item.topic}</strong> · Concepts:{' '}
                                        {item.concept_tags.join(', ')}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        openEditorForItem(item);
                                        setTab('verification');
                                      }}
                                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#D8A84E]/30 text-xs font-medium text-slate-700 dark:text-[#F2C96B] hover:bg-slate-50 dark:hover:bg-[#221A1D] shrink-0 cursor-pointer"
                                    >
                                      Inspect &amp; Verify
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DEDICATED MODULAR VERIFICATION CENTRE */}
      {tab === 'verification' && (
        <VerificationCentre
          initialDocumentId={selectedDocId || 'all'}
          initialItemId={selectedItemId}
          onRequestUploadTab={() => setTab('upload')}
          onStatusMessage={(msg) => {
            setErrorBanner(null);
            setBanner(msg);
          }}
          onErrorMessage={(err) => setErrorBanner(err)}
        />
      )}
    </div>
  );
};
