import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  GitBranch,
  GraduationCap,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import { useQForge } from '../../hooks/useQForgeStore';
import { JEE_SYLLABUS_HIERARCHY } from '../../qie/dataset/jeeDatasetSeed';
import {
  analyzeDatasetPatterns,
  auditDatasetQuality,
  convertQuestionToDatasetRecord,
  exportDatasetSplitToJsonl,
  exportDatasetToJsonl,
  importDatasetFromJsonl,
} from '../../qie/dataset/jeeDatasetEngine';
import { MathText } from '../../components/common/MathText';
import type {
  DatasetSourceType,
  DatasetVerificationStatus,
  ExamTierTag,
  JEEDatasetRecord,
} from '../../types/qie';

type DatasetTab = 'syllabus' | 'records' | 'teaching' | 'audit';

export const DatasetWorkbenchPage: React.FC = () => {
  const {
    datasetRecords,
    teachingExamples,
    saveDatasetRecord,
    bulkImportDatasetRecords,
    deleteDatasetRecord,
  } = useQIE();
  const { questions, subjects, chapters, topics, solutions } = useQForge();

  const [tab, setTab] = useState<DatasetTab>('syllabus');

  // Syllabus filters
  const [sylSubject, setSylSubject] = useState<'All' | 'Physics' | 'Chemistry' | 'Mathematics'>('All');
  const [sylTier, setSylTier] = useState<'All' | ExamTierTag>('All');
  const [selectedSylId, setSelectedSylId] = useState<string>(JEE_SYLLABUS_HIERARCHY[3]?.id ?? JEE_SYLLABUS_HIERARCHY[0].id);

  // Records filters & selection
  const [recFilter, setRecFilter] = useState<'all' | 'verified' | 'pending' | 'ai_generated'>('all');
  const [recSubject, setRecSubject] = useState<'All' | 'Physics' | 'Chemistry' | 'Mathematics'>('All');
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');

  // New dataset record form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSubject, setNewSubject] = useState<'Physics' | 'Chemistry' | 'Mathematics'>('Physics');
  const [newChapter, setNewChapter] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<JEEDatasetRecord['difficulty']>('Moderate');
  const [newExamLevel, setNewExamLevel] = useState<ExamTierTag>('JEE Main');
  const [newSourceType, setNewSourceType] = useState<DatasetSourceType>('Original_Practice');
  const [newSourceRef, setNewSourceRef] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [newUnits, setNewUnits] = useState('');
  const [newSteps, setNewSteps] = useState('');
  const [newConcepts, setNewConcepts] = useState('');
  const [newStatus, setNewStatus] = useState<DatasetVerificationStatus>('Pending');

  // JSONL Import / Export status
  const [jsonlInput, setJsonlInput] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Teaching selection
  const [selectedTeachId, setSelectedTeachId] = useState<string>('');

  const filteredSyllabus = useMemo(() => {
    return JEE_SYLLABUS_HIERARCHY.filter((node) => {
      if (sylSubject !== 'All' && node.subject !== sylSubject) return false;
      if (sylTier !== 'All' && !node.exam_tiers.includes(sylTier)) return false;
      return true;
    });
  }, [sylSubject, sylTier]);

  const activeSylNode = useMemo(
    () =>
      filteredSyllabus.find((n) => n.id === selectedSylId) ??
      filteredSyllabus[0] ??
      JEE_SYLLABUS_HIERARCHY[0],
    [filteredSyllabus, selectedSylId]
  );

  const filteredRecords = useMemo(() => {
    return datasetRecords.filter((r) => {
      if (recSubject !== 'All' && r.subject !== recSubject) return false;
      if (recFilter === 'verified') return r.verification_status === 'Verified' && r.source_type !== 'AI_Generated';
      if (recFilter === 'pending') return r.verification_status === 'Pending' || r.verification_status === 'Uncertain';
      if (recFilter === 'ai_generated') return r.source_type === 'AI_Generated';
      return true;
    });
  }, [datasetRecords, recSubject, recFilter]);

  const activeRecord = useMemo(
    () => filteredRecords.find((r) => r.id === selectedRecordId) ?? filteredRecords[0] ?? null,
    [filteredRecords, selectedRecordId]
  );

  const activeTeaching = useMemo(
    () => teachingExamples.find((t) => t.id === selectedTeachId) ?? teachingExamples[0] ?? null,
    [teachingExamples, selectedTeachId]
  );

  const qcReport = useMemo(() => auditDatasetQuality(datasetRecords), [datasetRecords]);
  const patternReport = useMemo(() => analyzeDatasetPatterns(datasetRecords), [datasetRecords]);

  const splitStats = useMemo(() => {
    let train = 0;
    let trainUnverifiedBlocked = 0;
    let validation = 0;
    let hiddenTest = 0;
    for (const r of datasetRecords) {
      const sp = r.dataset_split ?? 'train';
      if (sp === 'validation') validation += 1;
      else if (sp === 'hidden_test') hiddenTest += 1;
      else {
        train += 1;
        if (r.verification_status !== 'Verified' || r.source_type === 'AI_Generated') {
          trainUnverifiedBlocked += 1;
        }
      }
    }
    return { train, trainUnverifiedBlocked, validation, hiddenTest };
  }, [datasetRecords]);

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapter.trim() || !newTopic.trim() || !newQuestion.trim() || !newAnswer.trim()) {
      setStatusBanner('Please fill Chapter, Topic, Question statement, and Final Answer.');
      return;
    }
    const prefix = newSubject === 'Physics' ? 'PHY' : newSubject === 'Chemistry' ? 'CHM' : 'MAT';
    const nextNum = String(datasetRecords.length + 1).padStart(3, '0');
    const record: JEEDatasetRecord = {
      id: `QF-DS-${prefix}-${nextNum}`,
      subject: newSubject,
      chapter: newChapter.trim(),
      topic: newTopic.trim(),
      exam_level: newExamLevel,
      exam_year: null,
      difficulty: newDifficulty,
      source_type: newSourceType,
      source_reference: newSourceRef.trim() || null,
      question_type: 'Numerical',
      question: newQuestion.trim(),
      concepts: newConcepts
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      prerequisites: [newChapter.trim()],
      solution_steps: newSteps
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      alternative_methods: [],
      final_answer: newAnswer.trim(),
      units: newUnits.trim() || undefined,
      verification_status: newStatus,
      common_mistakes: [],
      learning_objectives: [`Solve ${newTopic.trim()} rigorously`],
      related_concepts: [],
      copyright_status:
        newSourceType === 'AI_Generated'
          ? 'AI_Generated_Original'
          : newSourceType === 'User_Reference_Book' || newSourceType === 'User_Coaching_Module'
            ? 'User_Personal_Study_Only'
            : 'Original',
    };
    await saveDatasetRecord(record);
    setSelectedRecordId(record.id);
    setShowAddForm(false);
    setNewChapter('');
    setNewTopic('');
    setNewQuestion('');
    setNewAnswer('');
    setNewUnits('');
    setNewSteps('');
    setNewConcepts('');
    setNewSourceRef('');
    setStatusBanner(`Saved dataset record ${record.id} to IndexedDB (${record.verification_status}).`);
  };

  const handleSyncFromBank = async () => {
    const activeBank = questions.filter((q) => !q.deleted_at);
    const converted = activeBank.map((q) =>
      convertQuestionToDatasetRecord(q, subjects, chapters, topics, solutions)
    );
    const count = await bulkImportDatasetRecords(converted);
    setStatusBanner(`Synced ${count} question(s) from YODHA Question Bank into structured JSONL dataset format.`);
  };

  const handleExportJsonl = (filter: 'all' | 'verified' | 'pending' | 'ai_generated') => {
    const jsonl = exportDatasetToJsonl(datasetRecords, filter);
    const blob = new Blob([jsonl], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yodha-jee-dataset-${filter}-${new Date().toISOString().slice(0, 10)}.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
    const lineCount = jsonl ? jsonl.split('\n').length : 0;
    setStatusBanner(`Exported ${lineCount} structured JSONL record(s) (${filter}).`);
  };

  const handleExportSplitJsonl = (split: 'train' | 'validation' | 'hidden_test') => {
    const res = exportDatasetSplitToJsonl(datasetRecords, split);
    if (res.exportedCount > 0) {
      const blob = new Blob([res.jsonl], { type: 'application/x-ndjson' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `yodha-jee-${split}-${new Date().toISOString().slice(0, 10)}.jsonl`;
      a.click();
      URL.revokeObjectURL(url);
    }
    setStatusBanner(
      `Split export [${split}]: exported ${res.exportedCount} record(s).${
        res.blockedUnverifiedCount > 0
          ? ` Strict verification guard blocked ${res.blockedUnverifiedCount} unverified/AI-generated record(s) from leaking into ${split}.`
          : ' Zero unverified leakage.'
      }`
    );
  };

  const handleImportJsonl = async () => {
    if (!jsonlInput.trim()) return;
    const parsed = importDatasetFromJsonl(jsonlInput);
    if (parsed.records.length > 0) {
      await bulkImportDatasetRecords(parsed.records);
    }
    setStatusBanner(
      `Imported ${parsed.records.length} record(s) from JSONL.${
        parsed.errors.length > 0 ? ` Skipped ${parsed.errors.length} invalid line(s): ${parsed.errors[0]}` : ''
      }`
    );
    if (parsed.errors.length === 0) {
      setJsonlInput('');
      setShowImportBox(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
            YODHA · योद्धा Training Corpus
          </p>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white tracking-tight mt-0.5">
            YODHA Dataset Manager
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Curated JEE syllabus hierarchy, verified step-by-step reasoning records, 10-stage teaching examples, pattern audit, and valid JSONL export.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Dataset Workbench sections"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
        >
          {[
            { id: 'syllabus' as const, label: `Syllabus Map (${JEE_SYLLABUS_HIERARCHY.length})` },
            { id: 'records' as const, label: `Dataset JSONL (${datasetRecords.length})` },
            { id: 'teaching' as const, label: `Teaching (${teachingExamples.length})` },
            { id: 'audit' as const, label: 'Pattern & QC Audit' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Verified Accepted</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {qcReport.accepted_count}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{qcReport.verified_pct}% pass QC</p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Review</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {qcReport.pending_count}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">separated from verified</p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">AI-Generated</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {qcReport.ai_generated_count}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">explicitly labelled</p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Duplicates / Rejected</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {qcReport.duplicate_count} / {qcReport.rejected_count}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">auto-flagged by QC</p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pattern Links</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {patternReport.matches.length}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">5-tier structural classes</p>
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-3">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-blue-700 dark:text-blue-300 font-medium hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: PART 1 & 2 — SYLLABUS HIERARCHY & 15-FIELD CONCEPT CARDS */}
      {tab === 'syllabus' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(['All', 'Physics', 'Chemistry', 'Mathematics'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSylSubject(s)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    sylSubject === s
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(['All', 'JEE Main', 'JEE Advanced', 'Physics Olympiad'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setSylTier(tier)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    sylTier === tier
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Hierarchy List */}
            <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
              {filteredSyllabus.map((node) => {
                const isSelected = activeSylNode?.id === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedSylId(node.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-2 border-l-blue-700'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {node.subject} · {node.exam_tiers.join(' · ')}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                      {node.chapter}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {node.topic} → {node.subtopic}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Hierarchy Detail & 15-Field Concept Card */}
            {activeSylNode && (
              <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div className="space-y-1">
                  <p className="text-xs font-mono text-blue-700 dark:text-blue-400">
                    {activeSylNode.subject} → {activeSylNode.chapter} → {activeSylNode.topic}
                  </p>
                  <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                    {activeSylNode.concept}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Subtopic: {activeSylNode.subtopic} · Tiers: {activeSylNode.exam_tiers.join(', ')}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white mb-1.5 flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-slate-400" />
                      Prerequisites
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {activeSylNode.prerequisites.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white mb-1.5 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                      Cross-Topic Connections
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {activeSylNode.cross_topic_links.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {activeSylNode.concept_card ? (
                  <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <p className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wide">
                      Part 2 · Full 15-Field Concept Knowledge Card
                    </p>
                    <div className="space-y-2.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                      <p>
                        <strong className="text-slate-900 dark:text-white">Precise Definition:</strong>{' '}
                        {activeSylNode.concept_card.precise_definition}
                      </p>
                      <p>
                        <strong className="text-slate-900 dark:text-white">Intuitive Explanation:</strong>{' '}
                        {activeSylNode.concept_card.intuitive_explanation}
                      </p>
                      <p>
                        <strong className="text-slate-900 dark:text-white">Physical Interpretation:</strong>{' '}
                        {activeSylNode.concept_card.physical_interpretation}
                      </p>
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                        <p className="font-semibold text-slate-900 dark:text-white">Mathematical Formulation &amp; Important Formulas</p>
                        {activeSylNode.concept_card.important_formulas.map((f, idx) => (
                          <div key={idx} className="overflow-x-auto">
                            <MathText text={`$$${f}$$`} />
                          </div>
                        ))}
                      </div>
                      <p>
                        <strong className="text-slate-900 dark:text-white">Formula Derivation:</strong>{' '}
                        {activeSylNode.concept_card.formula_derivation}
                      </p>
                      <p>
                        <strong className="text-slate-900 dark:text-white">Conditions of Applicability:</strong>{' '}
                        {activeSylNode.concept_card.conditions_of_applicability}
                      </p>
                      <p>
                        <strong className="text-slate-900 dark:text-white">Limitations:</strong>{' '}
                        {activeSylNode.concept_card.limitations}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <p className="font-semibold text-rose-700 dark:text-rose-400 mb-1">Common Misconceptions</p>
                          <ul className="list-disc pl-4 space-y-1">
                            {activeSylNode.concept_card.common_misconceptions.map((m) => (
                              <li key={m}>{m}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Exam &amp; Olympiad Applications</p>
                          <ul className="list-disc pl-4 space-y-1">
                            {activeSylNode.concept_card.typical_exam_applications.map((a) => (
                              <li key={a}>{a}</li>
                            ))}
                            {activeSylNode.concept_card.advanced_applications.map((a) => (
                              <li key={a}>{a}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800">
                    Detailed formulas and worked examples for this syllabus branch are linked in the Knowledge Graph and QIE offline solvers. Select Rotational Mechanics, Units &amp; Dimensions, Chemical Thermodynamics, or Quadratic Equations to inspect complete 15-field Concept Cards.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PARTS 3, 4, 7 & 8 — VERIFIED DATASET RECORDS & JSONL WORKBENCH */}
      {tab === 'records' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'verified', label: 'Verified' },
                    { id: 'pending', label: 'Pending' },
                    { id: 'ai_generated', label: 'AI-Generated' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRecFilter(f.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                      recFilter === f.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter dataset by subject"
                value={recSubject}
                onChange={(e) => setRecSubject(e.target.value as typeof recSubject)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="All">All Subjects</option>
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Mathematics">Mathematics</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Dataset Record
              </button>
              <button
                type="button"
                onClick={() => void handleSyncFromBank()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Question Bank
              </button>
              <button
                type="button"
                onClick={() => setShowImportBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import JSONL
              </button>
              <button
                type="button"
                onClick={() => handleExportJsonl(recFilter)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSONL ({recFilter})
              </button>
            </div>
          </div>

          {/* Part 15 & 16: Strict Training / Validation / Hidden Test Split Isolation Bar */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-[#D8A84E]/25 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-slate-900 dark:text-[#F2C96B]">
                Strict Dataset Split Separation (Training · Validation · Hidden Test)
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Train: <strong className="font-mono text-slate-900 dark:text-white">{splitStats.train}</strong> ({splitStats.trainUnverifiedBlocked} unverified blocked on export) · Validation:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">{splitStats.validation}</strong> · Hidden Test:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">{splitStats.hiddenTest}</strong> (strictly isolated from Training)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleExportSplitJsonl('train')}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer"
              >
                Export Verified train.jsonl
              </button>
              <button
                type="button"
                onClick={() => handleExportSplitJsonl('validation')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                Export validation.jsonl
              </button>
              <button
                type="button"
                onClick={() => handleExportSplitJsonl('hidden_test')}
                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-[#D8A84E]/40 text-amber-800 dark:text-[#F2C96B] text-xs font-medium cursor-pointer"
              >
                Export hidden_test.jsonl
              </button>
            </div>
          </div>

          {/* Optional Add Record Form */}
          {showAddForm && (
            <form
              onSubmit={(e) => void handleCreateRecord(e)}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Add Structured JEE Training Record (Zero Fabricated PYQs Policy)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="ds-subj" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject
                  </label>
                  <select
                    id="ds-subj"
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value as typeof newSubject)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="Physics">Physics</option>
                    <option value="Chemistry">Chemistry</option>
                    <option value="Mathematics">Mathematics</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ds-chapter" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Chapter *
                  </label>
                  <input
                    id="ds-chapter"
                    type="text"
                    required
                    value={newChapter}
                    onChange={(e) => setNewChapter(e.target.value)}
                    placeholder="e.g. Electrostatics"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ds-topic" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Topic *
                  </label>
                  <input
                    id="ds-topic"
                    type="text"
                    required
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    placeholder="e.g. Gauss's Law"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ds-source" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Source Type
                  </label>
                  <select
                    id="ds-source"
                    value={newSourceType}
                    onChange={(e) => setNewSourceType(e.target.value as DatasetSourceType)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="Original_Practice">Original Practice</option>
                    <option value="Verified_Practice">Verified Practice</option>
                    <option value="Official_PYQ_User_Entered">Official PYQ (User Verified)</option>
                    <option value="User_Coaching_Module">User Coaching Module</option>
                    <option value="User_Reference_Book">User Reference Book</option>
                    <option value="AI_Generated">AI-Generated (Labelled)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="ds-diff" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Difficulty
                  </label>
                  <select
                    id="ds-diff"
                    value={newDifficulty}
                    onChange={(e) => setNewDifficulty(e.target.value as JEEDatasetRecord['difficulty'])}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="Foundation">Foundation</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Advanced">Advanced</option>
                    <option value="Olympiad">Olympiad</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ds-level" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Exam Level
                  </label>
                  <select
                    id="ds-level"
                    value={newExamLevel}
                    onChange={(e) => setNewExamLevel(e.target.value as ExamTierTag)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="JEE Main">JEE Main</option>
                    <option value="JEE Advanced">JEE Advanced</option>
                    <option value="Physics Olympiad">Physics Olympiad</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ds-status" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Verification Status
                  </label>
                  <select
                    id="ds-status"
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as DatasetVerificationStatus)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="Pending">Pending Verification</option>
                    <option value="Verified">Verified</option>
                    <option value="Uncertain">Uncertain</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ds-ref" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Source Reference (optional)
                  </label>
                  <input
                    id="ds-ref"
                    type="text"
                    value={newSourceRef}
                    onChange={(e) => setNewSourceRef(e.target.value)}
                    placeholder="null if original"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ds-question" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Question Statement (LaTeX $...$ supported) *
                </label>
                <textarea
                  id="ds-question"
                  rows={3}
                  required
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Enter exact original or permitted problem statement..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="ds-answer" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Final Answer *
                  </label>
                  <input
                    id="ds-answer"
                    type="text"
                    required
                    value={newAnswer}
                    onChange={(e) => setNewAnswer(e.target.value)}
                    placeholder="e.g. 12 N/C"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ds-units" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    SI Units
                  </label>
                  <input
                    id="ds-units"
                    type="text"
                    value={newUnits}
                    onChange={(e) => setNewUnits(e.target.value)}
                    placeholder="e.g. m/s^2 or dimensionless"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ds-concepts" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Concepts (comma-separated)
                  </label>
                  <input
                    id="ds-concepts"
                    type="text"
                    value={newConcepts}
                    onChange={(e) => setNewConcepts(e.target.value)}
                    placeholder="Gauss Law, Electric Flux"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ds-steps" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Verified Step-by-Step Solution (one step per line)
                </label>
                <textarea
                  id="ds-steps"
                  rows={4}
                  value={newSteps}
                  onChange={(e) => setNewSteps(e.target.value)}
                  placeholder="Step 1: Identify symmetry...&#10;Step 2: Apply governing conservation law..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
                >
                  Save Record to Dataset
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Optional JSONL Import Box */}
          {showImportBox && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <FileJson className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  Import JSONL Records (One valid JSON object per line)
                </h3>
              </div>
              <textarea
                aria-label="Paste JSONL dataset lines"
                rows={5}
                value={jsonlInput}
                onChange={(e) => setJsonlInput(e.target.value)}
                placeholder='{"id":"QF-DS-CUSTOM-1","subject":"Physics","chapter":"Kinematics","topic":"Projectile","question":"...","final_answer":"40 m","solution_steps":["..."],"verification_status":"Pending"}'
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleImportJsonl()}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
                >
                  Validate &amp; Import JSONL
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportBox(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Records Master-Detail */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
              {filteredRecords.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No dataset records match the active filter.</p>
              ) : (
                filteredRecords.map((rec) => {
                  const selected = activeRecord?.id === rec.id;
                  const verdict = qcReport.record_verdicts[rec.id];
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setSelectedRecordId(rec.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-2 border-l-blue-700'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-slate-500 dark:text-slate-400">
                          {rec.id} · {rec.subject}
                        </span>
                        <span
                          className={
                            verdict === 'Accepted'
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : verdict === 'Pending'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-rose-700 dark:text-rose-400 font-semibold'
                          }
                        >
                          {rec.source_type === 'AI_Generated' ? 'AI-Gen · ' : ''}
                          {rec.verification_status}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white mt-1">
                        {rec.chapter} — {rec.topic}
                      </p>
                      <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-1">
                        <MathText text={rec.question} />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {activeRecord && (
              <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500">
                      {activeRecord.id} · {activeRecord.subject} · {activeRecord.exam_level} · {activeRecord.difficulty} · {activeRecord.source_type}
                    </p>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1">
                      {activeRecord.chapter} — {activeRecord.topic}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label="Assign dataset split"
                      value={activeRecord.dataset_split ?? 'train'}
                      onChange={(e) =>
                        void saveDatasetRecord({
                          ...activeRecord,
                          dataset_split: e.target.value as 'train' | 'validation' | 'hidden_test',
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                    >
                      <option value="train">Split: Training</option>
                      <option value="validation">Split: Validation</option>
                      <option value="hidden_test">Split: Hidden Test</option>
                    </select>
                    {activeRecord.verification_status !== 'Verified' && (
                      <button
                        type="button"
                        onClick={() =>
                          void saveDatasetRecord({ ...activeRecord, verification_status: 'Verified' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Verified
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete dataset record ${activeRecord.id}`}
                      onClick={() => void deleteDatasetRecord(activeRecord.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                  <MathText text={activeRecord.question} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Verified Final Answer: <span className="font-mono">{activeRecord.final_answer}</span>
                  </span>
                  <span className="font-mono text-emerald-800 dark:text-emerald-300">
                    Units: {activeRecord.units ?? 'unspecified'} · Copyright: {activeRecord.copyright_status}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">Verified Step-by-Step Solution</p>
                  <ol className="list-decimal pl-5 space-y-1.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {activeRecord.solution_steps.map((step, i) => (
                      <li key={i}>
                        <MathText text={step} />
                      </li>
                    ))}
                  </ol>
                </div>

                {activeRecord.alternative_methods.length > 0 && (
                  <div className="space-y-1.5 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="font-semibold text-slate-900 dark:text-white">Alternative Method(s)</p>
                    {activeRecord.alternative_methods.map((m, i) => (
                      <div key={i} className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        <MathText text={m} />
                      </div>
                    ))}
                  </div>
                )}

                {activeRecord.reasoning && (
                  <div className="space-y-2 text-xs pt-3 border-t border-slate-100 dark:border-slate-800">
                    <p className="font-semibold text-blue-700 dark:text-blue-400">
                      Part 7 · Structured AI Reasoning Trace
                    </p>
                    <div className="text-slate-700 dark:text-slate-300 space-y-0.5">
                      <span className="font-semibold text-slate-900 dark:text-white">Interpretation:</span>
                      <MathText text={activeRecord.reasoning.problem_interpretation} />
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 space-y-0.5">
                      <span className="font-semibold text-slate-900 dark:text-white">Selected Approach Justification:</span>
                      <MathText text={activeRecord.reasoning.selected_approach_justification} />
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 space-y-0.5">
                      <span className="font-semibold text-slate-900 dark:text-white">Independent Verification:</span>
                      <MathText text={activeRecord.reasoning.verification_method} />
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 space-y-0.5">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">Limitations:</span>
                      <MathText text={activeRecord.reasoning.limitations} />
                    </div>
                  </div>
                )}

                <details className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <summary className="text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                    Inspect Raw JSONL Line (Part 8 Schema)
                  </summary>
                  <pre className="mt-2 rounded-lg bg-slate-950 text-slate-200 p-3 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap">
                    {exportDatasetToJsonl([activeRecord], 'all')}
                  </pre>
                </details>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PART 6 — 10-STAGE AI TEACHING DATASET */}
      {tab === 'teaching' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {teachingExamples.map((ex) => {
              const selected = activeTeaching?.id === ex.id;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelectedTeachId(ex.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-2 border-l-blue-700'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <p className="text-[11px] font-mono text-slate-500">
                    {ex.subject} · {ex.exam_level} · {ex.verification_status}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {ex.concept_name}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{ex.chapter}</p>
                </button>
              );
            })}
          </div>

          {activeTeaching && (
            <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-blue-700 dark:text-blue-400">
                    {activeTeaching.id} · 10-Stage JEE Professor Pedagogy Record
                  </p>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    {activeTeaching.concept_name}
                  </h3>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">1. Beginner-Level Explanation</p>
                  <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    <MathText text={activeTeaching.beginner_explanation} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">2. Prerequisite Diagnosis</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {activeTeaching.prerequisite_diagnosis.map((q, i) => (
                      <li key={i}>
                        <MathText text={q} />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-white">3. Rigorous Conceptual Explanation</p>
                <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  <MathText text={activeTeaching.conceptual_explanation} />
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <p className="font-semibold text-slate-900 dark:text-white">4. Guided Example</p>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  <MathText text={activeTeaching.guided_example.statement} />
                </div>
                <ol className="list-decimal pl-5 space-y-1 text-slate-700 dark:text-slate-300">
                  {activeTeaching.guided_example.walkthrough.map((w, i) => (
                    <li key={i}>
                      <MathText text={w} />
                    </li>
                  ))}
                </ol>
                <p className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                  Answer: {activeTeaching.guided_example.answer}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">5. Graduated Hints (L1 → L3)</p>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {activeTeaching.graduated_hints.map((h, i) => (
                      <li key={i}>
                        <MathText text={h} />
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-white">6. Independent Practice Prompt</p>
                  <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    <MathText text={activeTeaching.independent_practice_prompt} />
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 p-4 space-y-2">
                <p className="font-semibold text-rose-900 dark:text-rose-200">7. Error Diagnosis Case</p>
                <div className="text-slate-800 dark:text-slate-200 space-y-0.5">
                  <span className="font-semibold">Wrong Step:</span>
                  <MathText text={activeTeaching.error_diagnosis_case.student_wrong_step} />
                </div>
                <div className="text-slate-700 dark:text-slate-300 space-y-0.5">
                  <span className="font-semibold">Root Misconception:</span>
                  <MathText text={activeTeaching.error_diagnosis_case.root_misconception} />
                </div>
                <div className="text-slate-700 dark:text-slate-300 space-y-0.5">
                  <span className="font-semibold">Corrective Guidance:</span>
                  <MathText text={activeTeaching.error_diagnosis_case.corrective_guidance} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-white">8. Advanced Insight</p>
                  <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    <MathText text={activeTeaching.advanced_explanation} />
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-white">9. Delayed Revision Check</p>
                  <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    <MathText text={activeTeaching.delayed_revision_prompt} />
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-white">10. Mastery Criteria</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {activeTeaching.mastery_evaluation_criteria.map((c, i) => (
                      <li key={i}>
                        <MathText text={c} />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PARTS 5 & 9 — REPEATED QUESTION PATTERN ANALYSIS & QUALITY CONTROL REPORT */}
      {tab === 'audit' && (
        <div className="space-y-5">
          {/* Part 5: 5-Tier Pattern Breakdown */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Part 5 · Repeated Question &amp; Structural Pattern Analysis ({datasetRecords.length} records)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Never labels questions as duplicates merely for sharing a formula. All counts are computed strictly from the active dataset.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              {(Object.entries(patternReport.countsByClass) as [string, number][]).map(([cls, count]) => (
                <div key={cls} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500 dark:text-slate-400 leading-snug">{cls}</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {count}
                  </p>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Record Pair</th>
                    <th className="py-2.5 px-3 font-medium">Classification</th>
                    <th className="py-2.5 px-3 font-medium">Lexical Overlap</th>
                    <th className="py-2.5 px-3 font-medium">Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {patternReport.matches.slice(0, 12).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 px-3 font-mono text-slate-900 dark:text-white whitespace-nowrap">
                        {m.record_a_id} ↔ {m.record_b_id}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {m.relation_class}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {m.similarity_score}%
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{m.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Part 9: Quality Control Auditor Report */}
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Part 9 · Automated Quality Control Report
            </h3>

            {qcReport.issues.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Zero schema, unit, source-reliability, or duplicate errors detected across all {qcReport.total_records} records.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {qcReport.issues.map((issue, idx) => (
                  <div key={`${issue.record_id}_${idx}`} className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white mr-2">
                        {issue.record_id}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{issue.message}</span>
                    </div>
                    <span
                      className={`font-mono uppercase shrink-0 ${
                        issue.severity === 'error'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {issue.code}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
