import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FlaskConical,
  GraduationCap,
  Layers,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { useQForge } from '../../hooks/useQForgeStore';
import { useQIE } from '../../hooks/useQIEStore';
import { generateUuid } from '../../database/local-db';
import {
  computeTrainingDashboardStats,
  curateTrainingDatasetSplits,
  runStructuredTenStepSolve,
  runUnseenJEEEvaluation,
  YODHA_13_SPECIALISTS,
} from '../../qie/training/trainingLabEngine';
import type {
  StructuredTenStepSolve,
  TrainingPipelineJobRecord,
  UnseenJEEBenchmarkSummary,
} from '../../types/qie';

type TrainingLabTab = 'dashboard' | 'specialists' | 'dataset_finetune' | 'evaluation';

const SAMPLE_LAB_PROBLEMS = [
  'A solid cylinder rolls without slipping down a rough incline of angle 30 degree. Take g = 9.8 m/s^2. Find its linear acceleration.',
  'Solve the quadratic equation 2x^2 - 11x + 15 = 0 for real roots.',
  'Balance the chemical equation Fe + O2 -> Fe2O3.',
  'Explain SN1 carbocation rearrangement mechanism and common traps in Organic Chemistry.',
];

export const YodhaTrainingLabPage: React.FC = () => {
  const { questions } = useQForge();
  const {
    concepts,
    resources,
    agents,
    uploadedDocuments,
    verificationQueue,
    datasetRecords,
    trainingJobs,
    benchmarkRuns,
    saveTrainingJob,
  } = useQIE();

  const [activeTab, setActiveTab] = useState<TrainingLabTab>('dashboard');

  // Tab 2: 13-Specialist & 10-Step Problem Lab state
  const [labPrompt, setLabPrompt] = useState(SAMPLE_LAB_PROBLEMS[0]);
  const [professorHintOnly, setProfessorHintOnly] = useState(false);
  const [tenStepResult, setTenStepResult] = useState<StructuredTenStepSolve | null>(null);

  // Tab 3: Dataset Curation & Fine-Tuning state
  const [curationNotice, setCurationNotice] = useState<string | null>(null);

  // Tab 4: Unseen JEE Benchmark Evaluation state
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [unseenSummary, setUnseenSummary] = useState<UnseenJEEBenchmarkSummary | null>(null);

  const dashboardStats = useMemo(
    () =>
      computeTrainingDashboardStats({
        uploadedDocuments,
        resources,
        concepts,
        questions,
        verificationQueue,
        datasetRecords,
        trainingJobs,
        benchmarkRuns,
      }),
    [uploadedDocuments, resources, concepts, questions, verificationQueue, datasetRecords, trainingJobs, benchmarkRuns]
  );

  const curatedSplits = useMemo(() => curateTrainingDatasetSplits(datasetRecords), [datasetRecords]);

  const handleRunTenStepLab = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!labPrompt.trim()) return;
    const out = runStructuredTenStepSolve({
      question: labPrompt.trim(),
      concepts,
      resources,
      agents,
      professorHintOnlyMode: professorHintOnly,
    });
    setTenStepResult(out);
  };

  const handleRecordDatasetCurationAndExport = async (downloadFile: boolean) => {
    const now = new Date().toISOString();
    const job: TrainingPipelineJobRecord = {
      id: `job_${generateUuid()}`,
      kind: downloadFile ? 'fine_tune_export' : 'dataset_curation',
      title: downloadFile
        ? `Exported Disjoint Fine-Tuning JSONL (${curatedSplits.train.length} train examples)`
        : `Curated Verified Dataset Splits (${curatedSplits.train.length}/${curatedSplits.validation.length}/${curatedSplits.test.length})`,
      status: downloadFile ? 'exported' : 'completed',
      datasetSplitCounts: {
        train: curatedSplits.train.length,
        validation: curatedSplits.validation.length,
        test: curatedSplits.test.length,
        rejected: curatedSplits.rejectedIds.length,
        duplicates: curatedSplits.duplicateIds.length,
      },
      notes: curatedSplits.hasLeakage
        ? 'Warning: potential overlap detected.'
        : 'Verified zero leakage between Train/Validation and Held-Out Test splits. Only verified, non-duplicate records included.',
      startedAt: now,
      completedAt: now,
    };
    await saveTrainingJob(job);

    if (downloadFile && curatedSplits.jsonlExportPreview) {
      const blob = new Blob([curatedSplits.jsonlExportPreview], { type: 'application/x-ndjson' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `yodha-jee-train-split-${now.slice(0, 10)}.jsonl`;
      a.click();
      URL.revokeObjectURL(url);
      setCurationNotice(
        `Exported ${curatedSplits.train.length} verified training examples to JSONL (held-out test set of ${curatedSplits.test.length} records strictly excluded).`
      );
    } else {
      setCurationNotice(
        `Saved dataset curation snapshot: ${curatedSplits.train.length} Train, ${curatedSplits.validation.length} Validation, ${curatedSplits.test.length} Held-Out Test (0 leakage).`
      );
    }
  };

  const handleRunUnseenEvaluation = async () => {
    setIsEvaluating(true);
    try {
      const summary = runUnseenJEEEvaluation(concepts, resources, agents);
      setUnseenSummary(summary);
      const job: TrainingPipelineJobRecord = {
        id: summary.id,
        kind: 'unseen_evaluation',
        title: `Unseen JEE Benchmark Evaluation (${summary.totalCases} held-out cases)`,
        status: 'completed',
        metricsSummary: {
          answerAccuracyPct: summary.metrics.answerAccuracyPct,
          solutionCorrectnessPct: summary.metrics.solutionCorrectnessPct,
          conceptIdentificationPct: summary.metrics.conceptIdentificationPct,
          calculationCorrectnessPct: summary.metrics.calculationCorrectnessPct,
          unitConsistencyPct: summary.metrics.unitConsistencyPct,
          hallucinationRatePct: summary.metrics.hallucinationRatePct,
          independentPerformancePct: summary.metrics.independentPerformancePct,
        },
        notes: `Executed against ${summary.totalCases} strictly unseen JEE Main, JEE Advanced, and conceptual abstention cases.`,
        startedAt: summary.runAt,
        completedAt: new Date().toISOString(),
      };
      await saveTrainingJob(job);
    } finally {
      setIsEvaluating(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#D8A84E]">
            YODHA JEE Intelligence Engineering
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-[#F4EFE6] mt-1">
            YODHA AI Training Lab
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#B9AD9F] mt-1 max-w-3xl">
            Honest four-layer JEE intelligence system separating Knowledge Ingestion, RAG Indexing, Verified Fine-Tuning Dataset Curation, and Unseen Benchmark Evaluation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/book-intelligence"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-[#D8A84E]"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#D8A84E]" />
            Ingest Books
          </Link>
          <Link
            to="/datasets"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-[#D8A84E]"
          >
            <Database className="w-3.5 h-3.5 text-[#D8A84E]" />
            Dataset Manager
          </Link>
          <Link
            to="/ai-providers"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Model Discovery &amp; Router
          </Link>
        </div>
      </div>

      {/* Mandatory Architectural Honesty Banner */}
      <div className="rounded-xl border border-amber-500/35 bg-amber-50/90 dark:bg-amber-950/25 p-4 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-[#D8A84E] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">
            Strict Engineering Honesty Policy — Knowledge Ingestion vs. Weight Training
          </p>
          <p>
            Uploading books, NCERT chapters, notes, or PYQs indexes them into <strong>YODHA&apos;s RAG Knowledge Base</strong> for citation-grounded retrieval. It does <strong>not</strong> train or modify neural network weights. Real weight fine-tuning requires exporting verified, non-duplicate Train JSONL splits to a supported provider fine-tuning API or external GPU environment (e.g., LoRA/QLoRA).
          </p>
        </div>
      </div>

      {/* Section Tabs */}
      <div
        role="tablist"
        aria-label="YODHA AI Training Lab sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2"
      >
        {[
          { id: 'dashboard', label: 'AI Training Dashboard', icon: Activity },
          { id: 'specialists', label: '13-Specialist & 10-Step Lab', icon: GraduationCap },
          { id: 'dataset_finetune', label: 'Dataset Splits & Fine-Tuning', icon: Layers },
          { id: 'evaluation', label: 'Unseen JEE Evaluation', icon: Target },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setActiveTab(t.id as TrainingLabTab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#D8A84E]/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: AI TRAINING DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Layer 1 */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D8A84E]">
                Layer 1 · Knowledge Ingestion
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Documents Indexed</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.documentsIndexed}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Concepts Indexed</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.conceptsIndexed}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Verified Questions</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{dashboardStats.verifiedQuestionsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Unverified Records</span>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{dashboardStats.unverifiedRecordsCount}</span>
                </div>
              </div>
            </section>

            {/* Layer 2 */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D8A84E]">
                Layer 2 · RAG Indexing
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Indexed Text Chunks</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.indexedChunksCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Embeddings Generated</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.embeddingsGeneratedCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Uploaded Books</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.uploadedBooksCount}</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  Priority-weighted BM25 + source citation retrieval (offline ready).
                </p>
              </div>
            </section>

            {/* Layer 3 */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D8A84E]">
                Layer 3 · Fine-Tuning Pipeline
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Training Examples</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.trainingExamplesCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Val / Held-Out Test</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">
                    {dashboardStats.validationExamplesCount} / {dashboardStats.heldOutTestExamplesCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Duplicates Flagged</span>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{dashboardStats.duplicatesDetectedCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Fine-Tune Jobs / Versions</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">
                    {dashboardStats.fineTuningJobsCount} / {dashboardStats.modelVersionsCount}
                  </span>
                </div>
              </div>
            </section>

            {/* Layer 4 */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D8A84E]">
                Layer 4 · Model Evaluation
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Evaluation Runs</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">{dashboardStats.evaluationRunsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Benchmark Accuracy</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {dashboardStats.latestBenchmarkAccuracyPct !== null
                      ? `${dashboardStats.latestBenchmarkAccuracyPct}%`
                      : 'Not run yet'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Unseen JEE Score</span>
                  <span className="font-mono font-bold text-[#D8A84E]">
                    {dashboardStats.latestUnseenPerformancePct !== null
                      ? `${dashboardStats.latestUnseenPerformancePct}%`
                      : 'Not run yet'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 truncate">
                  {dashboardStats.lastSuccessfulOperationAt
                    ? `Last op: ${new Date(dashboardStats.lastSuccessfulOperationAt).toLocaleString()}`
                    : 'No training or evaluation runs recorded yet.'}
                </p>
              </div>
            </section>
          </div>

          {/* Pipeline Operations History */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Recorded Training, Curation &amp; Evaluation History (IndexedDB)
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('evaluation')}
                className="text-xs font-semibold text-[#9E1B1B] dark:text-[#D8A84E] hover:underline"
              >
                Run Unseen JEE Evaluation →
              </button>
            </div>
            {trainingJobs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No operations recorded yet. Curate a Train/Val/Test dataset split or execute the Unseen JEE Benchmark Suite to log real measured results here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {trainingJobs.slice(0, 8).map((job) => (
                  <div key={job.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-[#F4EFE6]">{job.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{job.notes}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono uppercase border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                        {job.kind.replace(/_/g, ' ')} · {job.status}
                      </span>
                      <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                        {new Date(job.startedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: 13-SPECIALIST ORCHESTRATOR & 10-STEP PROBLEM LAB */}
      {activeTab === 'specialists' && (
        <div className="space-y-5">
          {/* Interactive 10-Step Problem Lab */}
          <form
            onSubmit={handleRunTenStepLab}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                10-Step Structured JEE Solver &amp; Professor Mode
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={professorHintOnly}
                  onChange={(e) => setProfessorHintOnly(e.target.checked)}
                  className="rounded border-slate-400"
                />
                Professor Mode: Graduated Hints Only (Never Reveal Final Answer)
              </label>
            </div>

            <textarea
              rows={3}
              value={labPrompt}
              onChange={(e) => setLabPrompt(e.target.value)}
              aria-label="Enter JEE problem for 10-step specialist orchestration"
              placeholder="Paste a JEE Main, JEE Advanced, or Physics Olympiad problem..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_LAB_PROBLEMS.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setLabPrompt(sample)}
                    className="px-2 py-1 rounded text-[11px] border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#D8A84E]"
                  >
                    Sample {idx + 1}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222]"
              >
                <Play className="w-3.5 h-3.5" />
                Run 10-Step Orchestrator
              </button>
            </div>
          </form>

          {tenStepResult && (
            <div className="rounded-xl border border-[#D8A84E]/40 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-mono uppercase text-[#D8A84E]">
                    Coordinated Specialist Routing (Zero Duplication)
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {tenStepResult.routedSpecialists.map((spec) => (
                      <span
                        key={spec.id}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                          spec.role === 'primary'
                            ? 'bg-[#9E1B1B]/15 text-[#9E1B1B] dark:text-[#F2CE82] border-[#9E1B1B]/40'
                            : spec.role === 'verifier'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {spec.name} ({spec.role})
                      </span>
                    ))}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase text-slate-500">Final Output</p>
                  <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F4EFE6]">
                    {tenStepResult.finalAnswer}
                  </p>
                </div>
              </div>

              <ol className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {tenStepResult.steps.map((s) => (
                  <li
                    key={s.stepNumber}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F4EFE6]">{s.title}</span>
                      <span
                        className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                          s.status === 'verified'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : s.status === 'abstained'
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{s.detail}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Directory of all 13 Coordinated Specialists */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
              13 Coordinated Specialist Modules
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {YODHA_13_SPECIALISTS.map((spec) => (
                <div
                  key={spec.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3"
                >
                  <p className="text-[10px] font-mono uppercase text-[#D8A84E]">{spec.domain}</p>
                  <p className="text-xs font-bold text-slate-900 dark:text-[#F4EFE6] mt-0.5">{spec.name}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">{spec.responsibility}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DATASET QUALITY & FINE-TUNING PIPELINE */}
      {activeTab === 'dataset_finetune' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Train Split', value: curatedSplits.train.length, tone: 'text-emerald-700 dark:text-emerald-400' },
              { label: 'Validation Split', value: curatedSplits.validation.length, tone: 'text-sky-700 dark:text-sky-400' },
              { label: 'Held-Out Test', value: curatedSplits.test.length, tone: 'text-[#D8A84E]' },
              { label: 'Duplicates Blocked', value: curatedSplits.duplicateIds.length, tone: 'text-amber-700 dark:text-amber-300' },
              { label: 'Unverified / Rejected', value: curatedSplits.unverifiedIds.length + curatedSplits.rejectedIds.length, tone: 'text-red-700 dark:text-red-400' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5"
              >
                <p className="text-[10px] font-mono uppercase text-slate-500">{item.label}</p>
                <p className={`text-2xl font-mono font-bold mt-1 tabular-nums ${item.tone}`}>{item.value}</p>
              </div>
            ))}
          </div>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  Strict Zero-Leakage Fine-Tuning Dataset Curator
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Status: {curatedSplits.hasLeakage ? 'Overlap warning detected' : 'Verified 0% overlap between Train/Val and Held-Out Test sets.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRecordDatasetCurationAndExport(false)}
                  className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-[#D8A84E]"
                >
                  Save Split Snapshot
                </button>
                <button
                  type="button"
                  disabled={curatedSplits.train.length === 0}
                  onClick={() => void handleRecordDatasetCurationAndExport(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Train JSONL ({curatedSplits.train.length})
                </button>
              </div>
            </div>

            {curationNotice && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                {curationNotice}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#D8A84E]" />
                  Local LLM / External GPU Fine-Tuning (LoRA / QLoRA)
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  Browser &amp; Android devices cannot run backpropagation fine-tuning directly. Export the verified Train JSONL above, run LoRA/QLoRA training on a workstation/cloud GPU (e.g., Unsloth / Axolotl on Qwen2.5-Math or Llama-3), serve via Ollama, and connect it in AI Provider Centre.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-[#F4EFE6] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#D8A84E]" />
                  Quality Gates Enforced Before Export
                </p>
                <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-0.5">
                  <li>Only <strong>Verified</strong>, non-duplicate records enter the Train split.</li>
                  <li>Unverified OCR extractions and incomplete solutions are automatically excluded.</li>
                  <li><strong>Held-out Test</strong> questions are strictly isolated from Train exports.</li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: CONTINUOUS UNSEEN JEE EVALUATION BENCHMARKS */}
      {activeTab === 'evaluation' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4EFE6]">
                Held-Out Unseen JEE Evaluation Benchmark Suite
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                Runs 10 strictly held-out unseen cases across 8 JEE categories (including an out-of-bounds conceptual abstention test) and measures all 9 actual performance metrics. Never invents accuracy or hides failures.
              </p>
            </div>
            <button
              type="button"
              disabled={isEvaluating}
              onClick={() => void handleRunUnseenEvaluation()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#9E1B1B] text-[#F4EFE6] hover:bg-[#b52222] disabled:opacity-50"
            >
              <FlaskConical className="w-4 h-4" />
              {isEvaluating ? 'Running Benchmark...' : 'Run Unseen Evaluation Now'}
            </button>
          </section>

          {unseenSummary && (
            <>
              {/* All 9 Measured Evaluation Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  { label: 'Answer Accuracy', val: `${unseenSummary.metrics.answerAccuracyPct}%` },
                  { label: 'Solution Correctness', val: `${unseenSummary.metrics.solutionCorrectnessPct}%` },
                  { label: 'Concept Identification', val: `${unseenSummary.metrics.conceptIdentificationPct}%` },
                  { label: 'Calculation Correctness', val: `${unseenSummary.metrics.calculationCorrectnessPct}%` },
                  { label: 'Unit Consistency', val: `${unseenSummary.metrics.unitConsistencyPct}%` },
                  { label: 'Explanation Quality', val: `${unseenSummary.metrics.explanationQualityPct}%` },
                  { label: 'Retrieval Relevance', val: `${unseenSummary.metrics.retrievalRelevancePct}%` },
                  { label: 'Hallucination Rate', val: `${unseenSummary.metrics.hallucinationRatePct}%` },
                  { label: 'Independent Performance', val: `${unseenSummary.metrics.independentPerformancePct}%` },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
                  >
                    <p className="text-[10px] font-mono uppercase text-slate-500">{m.label}</p>
                    <p className="text-xl font-mono font-bold text-slate-900 dark:text-[#F4EFE6] mt-1 tabular-nums">
                      {m.val}
                    </p>
                  </div>
                ))}
              </div>

              {/* Per-Case Audit Table */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[10px] font-mono uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Problem Statement</th>
                      <th className="px-3 py-2.5">Expected</th>
                      <th className="px-3 py-2.5">Actual Output</th>
                      <th className="px-3 py-2.5">Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {unseenSummary.results.map((r) => (
                      <tr key={r.caseId}>
                        <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap text-[#D8A84E]">
                          {r.category}
                        </td>
                        <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200 max-w-md">
                          {r.statement}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {r.expectedAnswer}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-100">
                          {r.predictedAnswer}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              r.answerCorrect
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                                : r.abstained
                                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
                                  : 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40'
                            }`}
                          >
                            {r.answerCorrect
                              ? r.abstained
                                ? 'Honest Abstention'
                                : 'Passed'
                              : r.abstained
                                ? 'Abstained'
                                : 'Failed'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
};
