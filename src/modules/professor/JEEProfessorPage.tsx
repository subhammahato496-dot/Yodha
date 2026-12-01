import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  History,
  Layers,
  PlusCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useQIE } from '../../hooks/useQIEStore';
import { useQForge } from '../../hooks/useQForgeStore';
import {
  analyzeQuestionWithQIE,
  answerProfessorFollowUp,
  generateOfflineVariations,
} from '../../qie/qieOrchestrator';
import { getPriorityLabel } from '../../qie/knowledge/knowledgeRetrieval';
import { createQuestionWithDetails, generateUuid } from '../../database/local-db';
import { MathText } from '../../components/common/MathText';
import type {
  GeneratedVariationItem,
  ProfessorSessionRecord,
  QIEAnalysisResult,
} from '../../types/qie';

const SAMPLE_PROMPTS: {
  label: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  text: string;
}[] = [
  {
    label: 'Rolling Sphere Friction (JEE Adv)',
    subject: 'Physics',
    text: 'A solid sphere rolls without slipping down an inclined plane at angle 45°. Find the minimum coefficient of static friction mu required for pure rolling.',
  },
  {
    label: 'Quadratic & Plot (JEE Main)',
    subject: 'Mathematics',
    text: 'Solve the quadratic equation x^2 - 5x + 6 = 0.',
  },
  {
    label: 'Redox Balancer (Chemistry)',
    subject: 'Chemistry',
    text: 'Balance the equation: KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2',
  },
  {
    label: 'Definite Integral (Calculus)',
    subject: 'Mathematics',
    text: 'Integrate 3x^2 + 2x from 0 to 2.',
  },
  {
    label: 'Parallel Kinetics (JEE Adv)',
    subject: 'Chemistry',
    text: 'A reactant decays by two parallel first-order paths with k1 = 0.04 and k2 = 0.06 (use 0.693). Find the overall half-life.',
  },
  {
    label: 'Abstention Honesty Test (Olympiad)',
    subject: 'Physics',
    text: 'Prove that for an arbitrary non-linear triple pendulum in a rotating relativistic frame with variable damping, the Poincare section exhibits chaotic bifurcation above critical energy E_c.',
  },
];

const FOLLOW_UP_PROMPTS = [
  'Why does this concept apply?',
  'Show shorter method',
  'Common traps & assumptions',
  'Formulas & prerequisites',
  'Verification audit',
];

export const JEEProfessorPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    concepts,
    resources,
    agents,
    modelConfig,
    professorSessions,
    saveProfessorSession,
    deleteProfessorSession,
    appendModelLog,
  } = useQIE();
  const { subjects, chapters, topics, refresh } = useQForge();

  const [questionText, setQuestionText] = useState(SAMPLE_PROMPTS[0].text);
  const [subjectHint, setSubjectHint] = useState<'Auto' | 'Physics' | 'Chemistry' | 'Mathematics'>('Auto');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<QIEAnalysisResult | null>(null);
  const [messages, setMessages] = useState<ProfessorSessionRecord['messages']>([]);
  const [followUpInput, setFollowUpInput] = useState('');
  const [variations, setVariations] = useState<GeneratedVariationItem[]>([]);
  const [savedVariationIds, setSavedVariationIds] = useState<Record<string, string>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [showSessions, setShowSessions] = useState(false);

  // Allow deep-linking from Practice Workspace or Knowledge Engine via ?q=...&subject=...
  useEffect(() => {
    const qParam = searchParams.get('q');
    const subjParam = searchParams.get('subject');
    if (qParam && qParam.trim()) {
      setQuestionText(qParam.trim());
      if (subjParam === 'Physics' || subjParam === 'Chemistry' || subjParam === 'Mathematics') {
        setSubjectHint(subjParam);
      }
    }
  }, [searchParams]);

  // Load most recent session on initial open if none active and no ?q param
  useEffect(() => {
    if (!analysis && !searchParams.get('q') && professorSessions.length > 0) {
      const latest = professorSessions[0];
      setActiveSessionId(latest.id);
      setQuestionText(latest.question_text);
      setAnalysis(latest.last_analysis);
      setMessages(latest.messages);
    }
  }, [professorSessions, analysis, searchParams]);

  const handleAnalyze = async (overrideText?: string, overrideSubject?: 'Auto' | 'Physics' | 'Chemistry' | 'Mathematics') => {
    const textToRun = (overrideText ?? questionText).trim();
    if (!textToRun) return;
    const subj = overrideSubject ?? subjectHint;

    const result = analyzeQuestionWithQIE(textToRun, {
      concepts,
      resources,
      agents,
      modelConfig,
      subjectHint: subj === 'Auto' ? undefined : subj,
    });

    const sessionId = `prof_${generateUuid()}`;
    const initialMessages: ProfessorSessionRecord['messages'] = [
      {
        id: `msg_${generateUuid()}`,
        sender: 'professor',
        text: result.solution.solved
          ? `Analyzed offline via **${result.solution.verification.independent_check_method}** in ${result.latency_ms} ms. Final verified answer: **${result.solution.final_answer}** (${result.confidence.score}% confidence). Ask any follow-up below.`
          : `Honest abstention triggered (${result.confidence.score}% confidence). No deterministic offline solver matched this statement, so no answer was guessed. Review the retrieved concept & formula framework above or ask a follow-up question.`,
        timestamp: new Date().toISOString(),
        action_tag: result.solution.solved ? 'Verified Offline' : 'Abstained Safely',
      },
    ];

    setActiveSessionId(sessionId);
    setAnalysis(result);
    setMessages(initialMessages);
    setVariations([]);
    setSavedVariationIds({});
    setFeedbackBanner(null);

    const titlePreview = textToRun.length > 64 ? `${textToRun.slice(0, 64)}...` : textToRun;
    await saveProfessorSession({
      id: sessionId,
      title: `${result.identification.subject}: ${titlePreview}`,
      concept_id: result.identification.matched_concept_ids[0],
      question_text: textToRun,
      last_analysis: result,
      messages: initialMessages,
      updated_at: new Date().toISOString(),
    });

    await appendModelLog({
      task: `${result.identification.subject} Analysis`,
      mode: result.inference_mode_used,
      duration_ms: result.latency_ms,
      success: true,
      message: result.solution.solved
        ? `Solved (${result.confidence.score}% conf): ${result.solution.final_answer}`
        : `Honest abstention (${result.confidence.score}% conf) with ${result.concept_explanation.formulas.length} formula(s) retrieved`,
    });
  };

  const handleFollowUp = async (promptText?: string) => {
    const query = (promptText ?? followUpInput).trim();
    if (!query || !analysis) return;

    const reply = answerProfessorFollowUp(query, analysis, concepts);
    const now = new Date().toISOString();
    const updatedMessages: ProfessorSessionRecord['messages'] = [
      ...messages,
      { id: `msg_${generateUuid()}`, sender: 'user', text: query, timestamp: now },
      { id: `msg_${generateUuid()}`, sender: 'professor', text: reply, timestamp: now },
    ];
    setMessages(updatedMessages);
    setFollowUpInput('');

    if (activeSessionId) {
      const existing = professorSessions.find((s) => s.id === activeSessionId);
      await saveProfessorSession({
        id: activeSessionId,
        title: existing?.title ?? `${analysis.identification.subject}: ${questionText.slice(0, 56)}`,
        concept_id: analysis.identification.matched_concept_ids[0],
        question_text: questionText,
        last_analysis: analysis,
        messages: updatedMessages,
        updated_at: now,
      });
    }
  };

  const handleGenerateVariations = () => {
    if (!analysis) return;
    const generated = generateOfflineVariations(analysis);
    setVariations(generated);
    setFeedbackBanner(
      `Generated ${generated.length} consistency-checked practice variation(s) offline. Explicitly labeled as AI-Generated (never official PYQs).`
    );
  };

  const handleSaveVariationToBank = async (item: GeneratedVariationItem) => {
    if (!analysis) return;
    const subjName = analysis.identification.subject;
    const matchedSubject =
      subjects.find((s) => s.name.toLowerCase() === subjName.toLowerCase()) ?? subjects[0];
    const matchedChapter =
      chapters.find((c) => c.subject_id === matchedSubject?.id) ?? chapters[0];
    const matchedTopic =
      topics.find((t) => t.chapter_id === matchedChapter?.id) ?? topics[0];

    if (!matchedSubject || !matchedChapter || !matchedTopic) return;

    const created = await createQuestionWithDetails({
      subject_id: matchedSubject.id,
      chapter_id: matchedChapter.id,
      topic_id: matchedTopic.id,
      source_name: 'Q-FORGE QIE Practice Variations',
      source_type: 'ai_variation',
      source_classification: 'normal_practice',
      question_text: item.statement,
      question_type: item.question_type,
      difficulty: item.difficulty,
      exam_type:
        item.variation_type === 'Olympiad-style'
          ? 'Physics Olympiad'
          : item.variation_type === 'JEE Advanced-level'
            ? 'JEE Advanced'
            : 'JEE Main',
      exam_year: null,
      correct_answer: item.correct_answer,
      numerical_tolerance: 0.05,
      verification_status: 'ai_unverified',
      personal_notes: `${item.ai_generated_label} · ${item.consistency_note}`,
      tags: ['qie-variation', item.variation_type.toLowerCase().replace(/\s+/g, '-')],
      verified_solution: item.solution_steps.join('\n'),
    });

    await refresh();
    setSavedVariationIds((prev) => ({
      ...prev,
      [item.id]: created.isDuplicate
        ? `Already in bank (${created.existingCode ?? created.question.code})`
        : `Saved as ${created.question.code}`,
    }));
  };

  const confidenceColorClass = useMemo(() => {
    if (!analysis) return '';
    if (analysis.confidence.band === 'High') return 'text-emerald-700 dark:text-emerald-400';
    if (analysis.confidence.band === 'Moderate') return 'text-amber-700 dark:text-amber-400';
    return 'text-rose-700 dark:text-rose-400';
  }, [analysis]);

  return (
    <div className="space-y-6">
      {/* Header Row — YODHA INTELLIGENCE */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
            YODHA INTELLIGENCE · योद्धा
          </p>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white tracking-tight mt-0.5">
            AI Professor &amp; Verified QIE Solver
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Offline-first 7-stage JEE Main, JEE Advanced &amp; Physics Olympiad reasoning engine (zero external API required).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/ai-studio')}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5 text-blue-700 dark:text-[#D8A84E]" />
            YODHA AI Studio
          </button>
          <button
            type="button"
            onClick={() => setShowSessions((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            Saved Sessions ({professorSessions.length})
          </button>
        </div>
      </div>

      {/* YODHA INTELLIGENCE Quick Action Modes (Part 8 #6) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {[
          {
            label: 'Solve Question',
            action: () => void handleAnalyze(),
          },
          {
            label: 'Explain Concept',
            action: () => {
              const prompt = SAMPLE_PROMPTS[0].text;
              setQuestionText(prompt);
              void handleAnalyze(prompt, 'Physics');
            },
          },
          {
            label: 'Olympiad Solver',
            action: () => {
              const prompt = SAMPLE_PROMPTS[5].text;
              setQuestionText(prompt);
              setSubjectHint('Physics');
              void handleAnalyze(prompt, 'Physics');
            },
          },
          {
            label: 'Analyse Mistakes',
            action: () => navigate('/mistakes'),
          },
          {
            label: 'Generate Practice',
            action: () => {
              if (analysis) {
                handleGenerateVariations();
              } else {
                void handleAnalyze();
              }
            },
          },
          {
            label: 'Personalised Revision',
            action: () => navigate('/revision'),
          },
        ].map((mode) => (
          <button
            key={mode.label}
            type="button"
            onClick={mode.action}
            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-700/60 dark:hover:border-[#D8A84E]/60 text-xs font-medium text-slate-800 dark:text-slate-200 text-center transition-colors cursor-pointer"
          >
            {mode.label}
          </button>
        ))}
      </div>

      {/* Collapsible Saved Sessions Drawer */}
      {showSessions && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent Professor Sessions (IndexedDB)
            </h3>
            <button
              type="button"
              onClick={() => setShowSessions(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Close
            </button>
          </div>
          {professorSessions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No saved sessions yet. Analyze a problem below to start persisting sessions locally.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {professorSessions.slice(0, 8).map((sess) => (
                <div
                  key={sess.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSessionId(sess.id);
                      setQuestionText(sess.question_text);
                      setAnalysis(sess.last_analysis);
                      setMessages(sess.messages);
                      setVariations([]);
                      setShowSessions(false);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sess.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {new Date(sess.updated_at).toLocaleString()} · {sess.last_analysis.confidence.score}% ({sess.last_analysis.confidence.band}) · {sess.messages.length} msg
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete session ${sess.title}`}
                    onClick={() => void deleteProfessorSession(sess.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Problem Input Card */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label
            htmlFor="professor-question-input"
            className="text-sm font-semibold text-slate-900 dark:text-white"
          >
            Enter JEE Main, JEE Advanced, or Physics Olympiad Problem
          </label>
          <div className="flex items-center gap-2">
            <label htmlFor="professor-subject-select" className="text-xs text-slate-500 dark:text-slate-400">
              Subject routing:
            </label>
            <select
              id="professor-subject-select"
              value={subjectHint}
              onChange={(e) => setSubjectHint(e.target.value as typeof subjectHint)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="Auto">Auto-Detect</option>
              <option value="Physics">Physics</option>
              <option value="Chemistry">Chemistry</option>
              <option value="Mathematics">Mathematics</option>
            </select>
          </div>
        </div>

        <textarea
          id="professor-question-input"
          rows={3}
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          placeholder="Type or paste a Physics, Chemistry, or Mathematics question (supports LaTeX like $x^2 - 5x + 6 = 0$)..."
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />

        {/* Quick Sample Loaders */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Try verified examples:</span>
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setQuestionText(sample.text);
                setSubjectHint('Auto');
                void handleAnalyze(sample.text, 'Auto');
              }}
              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors cursor-pointer"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            Mode: {modelConfig.default_mode} · Zero-hallucination abstention guard active
          </p>
          <button
            type="button"
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Cpu className="w-4 h-4" />
            Analyze with QIE (Offline)
          </button>
        </div>
      </section>

      {/* Structured 7-Part JEE Professor Output */}
      {analysis && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Primary 7-Stage Reasoning Column */}
          <div className="xl:col-span-2 space-y-5">
            {/* Summary Banner: Verified Result OR Honest Abstention */}
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {analysis.identification.subject} · {analysis.identification.chapter} · {analysis.identification.exam_level} · {analysis.latency_ms} ms
                  </p>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                    {analysis.solution.solved ? 'Verified Offline Solution' : 'Honest Abstention — Concept Framework Provided'}
                  </h3>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className={`text-sm font-semibold font-mono tabular-nums ${confidenceColorClass}`}>
                    {analysis.confidence.score}% Confidence · {analysis.confidence.band}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {analysis.engine_version}
                  </p>
                </div>
              </div>

              {analysis.solution.solved ? (
                <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      Final Answer ({analysis.solution.units})
                    </p>
                    <p className="text-base font-bold font-mono text-slate-900 dark:text-white break-words">
                      {analysis.solution.final_answer}
                    </p>
                    <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90">
                      {analysis.solution.verification.checks_passed[0]}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-4 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                    <p className="font-semibold text-sm">
                      QIE Abstained (Zero-Hallucination Policy)
                    </p>
                    <p>{analysis.solution.abstention_explanation}</p>
                  </div>
                </div>
              )}

              {/* Part A: Question Identification */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  A. Question Identification &amp; Extracted Parameters
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Topic / Subtopic: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {analysis.identification.topic} / {analysis.identification.subtopic}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Difficulty / Type: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100 capitalize">
                      {analysis.identification.difficulty} · {analysis.identification.question_type.replace('_', ' ')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Extracted Givens: </span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {analysis.identification.given_items.join(' · ')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Target Unknown: </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {analysis.identification.required_items.join('; ')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Part B: Concept Explanation & Formulas */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  B. Concept Explanation &amp; Governing Formulas
                </h4>
                <div className="text-sm text-slate-700 dark:text-slate-300 space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {analysis.concept_explanation.fundamental_concept}
                  </p>
                  <MathText text={analysis.concept_explanation.why_it_applies} className="text-sm" />
                  <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {analysis.concept_explanation.principles.map((p, idx) => (
                      <li key={idx}>
                        <MathText text={p} />
                      </li>
                    ))}
                  </ul>
                </div>

                {analysis.concept_explanation.formulas.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {analysis.concept_explanation.formulas.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1"
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">{f.name}</p>
                        <MathText text={`$$${f.latex}$$`} className="text-sm text-slate-900 dark:text-slate-100" />
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Variables: {f.variables} · Limit: {f.conditions_and_limitations}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Part C: Step-by-Step Solution & Verification */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  C. Step-by-Step Derivation &amp; Independent Verification
                </h4>
                <ol className="space-y-2 text-sm text-slate-800 dark:text-slate-200">
                  {analysis.solution.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400 mt-1 shrink-0">
                        {String(i + 1).padStart(2, '0')}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <MathText text={step} />
                      </div>
                    </li>
                  ))}
                </ol>

                {analysis.solution.derivations.length > 0 && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
                    {analysis.solution.derivations.map((d, i) => (
                      <MathText key={i} text={d} />
                    ))}
                  </div>
                )}

                {analysis.solution.verification.checks_passed.length > 0 && (
                  <div className="pt-2 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      Independent Verification Checks
                    </p>
                    {analysis.solution.verification.checks_passed.map((chk, idx) => (
                      <p key={idx} className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        ✓ {chk}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Interactive Mathematical Function Plot (when generated by mathToolkit) */}
              {analysis.related_learning.graph_plot && analysis.related_learning.graph_plot.points.length > 2 && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Interactive Function Plot
                    </h4>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      y = {analysis.related_learning.graph_plot.expression}
                    </span>
                  </div>
                  <div className="h-56 w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={analysis.related_learning.graph_plot.points}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
                        <XAxis dataKey="x" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="y"
                          stroke="#1d4ed8"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Parts D, E, F, G */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    D. Alternative Approaches
                  </h4>
                  {analysis.alternative_approaches.map((alt, i) => (
                    <div key={i} className="space-y-1">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {alt.method_type}: {alt.title}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        {alt.steps.join(' ')}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    E. Hidden Assumptions &amp; Traps
                  </h4>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {analysis.hidden_concepts.assumptions.slice(0, 2).map((a, i) => (
                      <li key={`a_${i}`}>{a}</li>
                    ))}
                    {analysis.hidden_concepts.common_misconceptions.slice(0, 2).map((m, i) => (
                      <li key={`m_${i}`}>
                        <MathText text={m} />
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    F. Exam Intelligence
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong className="text-slate-900 dark:text-slate-100">Why challenging: </strong>
                    {analysis.exam_intelligence.why_challenging}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong className="text-slate-900 dark:text-slate-100">Under exam clock: </strong>
                    {analysis.exam_intelligence.time_pressure_approach}
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    G. Prerequisites &amp; Citations
                  </h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong className="text-slate-900 dark:text-slate-100">Prerequisites: </strong>
                    {analysis.identification.prerequisites.join(' · ')}
                  </p>
                  {analysis.knowledge_citations.length > 0 && (
                    <div className="space-y-0.5 text-slate-500 dark:text-slate-400">
                      {analysis.knowledge_citations.slice(0, 3).map((cit, i) => (
                        <p key={i}>
                          {getPriorityLabel(cit.priority)} · {cit.citation}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Offline Practice Variation Generator */}
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Practice Variation Generator (Offline Verified)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Generates consistency-checked drill variations clearly distinguished from official PYQs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateVariations}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  Generate Variations
                </button>
              </div>

              {feedbackBanner && (
                <p className="text-xs text-blue-800 dark:text-blue-300">{feedbackBanner}</p>
              )}

              {variations.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {variations.map((item) => (
                    <div key={item.id} className="py-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {item.variation_type} · {item.difficulty} · {item.ai_generated_label}
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(savedVariationIds[item.id])}
                          onClick={() => void handleSaveVariationToBank(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 disabled:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          {savedVariationIds[item.id] ?? 'Save to Question Bank'}
                        </button>
                      </div>
                      <MathText text={item.statement} className="text-sm text-slate-900 dark:text-slate-100" />
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        Verified Answer: {item.correct_answer} · {item.consistency_note}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Interactive Professor Follow-Up + Agent Execution Trace */}
          <div className="space-y-5">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  Interactive Professor Dialogue
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Ask conceptual follow-ups grounded strictly in this analysis.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {FOLLOW_UP_PROMPTS.map((fp) => (
                  <button
                    key={fp}
                    type="button"
                    onClick={() => void handleFollowUp(fp)}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {fp}
                  </button>
                ))}
              </div>

              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-3 text-xs leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-slate-900 dark:text-slate-100 ml-4'
                        : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <p className="text-[11px] font-mono text-slate-400 mb-1">
                      {m.sender === 'user' ? 'You' : 'QIE Professor'}
                      {m.action_tag ? ` · ${m.action_tag}` : ''}
                    </p>
                    <MathText text={m.text} />
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleFollowUp();
                }}
                className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
              >
                <input
                  type="text"
                  aria-label="Ask JEE Professor a follow-up question"
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  placeholder="Ask about shortcuts, traps, prerequisites..."
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  aria-label="Send follow-up question"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-blue-700 hover:bg-blue-800 text-white cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </section>

            {/* Agent & Tool Orchestration Trace */}
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-500" />
                QIE Agent &amp; Tool Execution Trace
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {analysis.agents_invoked.map((ag, idx) => (
                  <div key={`${ag.agent_id}_${idx}`} className="py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {ag.agent_name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">{ag.duration_ms} ms</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{ag.summary}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
