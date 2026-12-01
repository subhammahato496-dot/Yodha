import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  FileText,
  Network,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useQIE } from '../../hooks/useQIEStore';
import { useQForge } from '../../hooks/useQForgeStore';
import { JEE_SYLLABUS_COVERAGE_MAP } from '../../qie/knowledge/jeeKnowledgeSeed';
import {
  getPriorityLabel,
  retrieveKnowledgeForQuery,
  type RetrievalSearchMode,
} from '../../qie/knowledge/knowledgeRetrieval';
import { MathText } from '../../components/common/MathText';
import type {
  KnowledgeResourceDocument,
  KnowledgeSourcePriority,
  SyllabusCoverageStatus,
} from '../../types/qie';

type KnowledgeTab = 'graph' | 'hierarchy' | 'coverage' | 'resources';

const COVERAGE_LABEL: Record<SyllabusCoverageStatus, string> = {
  verified_solver: 'Verified Offline Solver',
  formula_and_concepts: 'Formulas & Concept Graph',
  syllabus_mapped: 'Syllabus Mapped (Abstains on Complex)',
};

export const KnowledgeEnginePage: React.FC = () => {
  const navigate = useNavigate();
  const { concepts, resources, uploadedDocuments, addResourceDocument, deleteResourceDocument } = useQIE();
  const { questions, subjects, chapters } = useQForge();

  const [tab, setTab] = useState<KnowledgeTab>('graph');
  const [subjectFilter, setSubjectFilter] = useState<'All' | 'Physics' | 'Chemistry' | 'Mathematics'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [retrievalMode, setRetrievalMode] = useState<RetrievalSearchMode>('hybrid');

  // Resource upload / creation form
  const [resTitle, setResTitle] = useState('');
  const [resSubject, setResSubject] = useState<KnowledgeResourceDocument['subject']>('Physics');
  const [resChapter, setResChapter] = useState('');
  const [resPriority, setResPriority] = useState<KnowledgeSourcePriority>(3);
  const [resType, setResType] = useState<KnowledgeResourceDocument['source_type']>('reference_book');
  const [resAuthor, setResAuthor] = useState('');
  const [resContent, setResContent] = useState('');
  const [resFilename, setResFilename] = useState<string | undefined>(undefined);
  const [resStatus, setResStatus] = useState<string | null>(null);

  // Live retrieval sandbox query
  const [retrievalQuery, setRetrievalQuery] = useState('');

  const conceptById = useMemo(() => new Map(concepts.map((c) => [c.id, c])), [concepts]);

  const filteredConcepts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return concepts.filter((c) => {
      if (subjectFilter !== 'All' && c.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.chapter.toLowerCase().includes(q) ||
        c.topic.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.toLowerCase().includes(q)) ||
        c.formulas.some((f) => f.name.toLowerCase().includes(q))
      );
    });
  }, [concepts, subjectFilter, searchQuery]);

  const activeConcept = useMemo(() => {
    if (selectedConceptId && conceptById.has(selectedConceptId)) {
      return conceptById.get(selectedConceptId)!;
    }
    return filteredConcepts[0] ?? concepts[0] ?? null;
  }, [selectedConceptId, conceptById, filteredConcepts, concepts]);

  const coverageStats = useMemo(() => {
    const total = JEE_SYLLABUS_COVERAGE_MAP.length;
    const verified = JEE_SYLLABUS_COVERAGE_MAP.filter((e) => e.status === 'verified_solver').length;
    const formulaOnly = JEE_SYLLABUS_COVERAGE_MAP.filter((e) => e.status === 'formula_and_concepts').length;
    const mapped = JEE_SYLLABUS_COVERAGE_MAP.filter((e) => e.status === 'syllabus_mapped').length;
    return { total, verified, formulaOnly, mapped };
  }, []);

  const filteredCoverage = useMemo(() => {
    return JEE_SYLLABUS_COVERAGE_MAP.filter(
      (entry) => subjectFilter === 'All' || entry.subject === subjectFilter
    );
  }, [subjectFilter]);

  const retrievalResults = useMemo(() => {
    if (!retrievalQuery.trim()) return null;
    return retrieveKnowledgeForQuery(retrievalQuery, concepts, resources, undefined, 5, retrievalMode);
  }, [retrievalQuery, concepts, resources, retrievalMode]);

  const unifiedHierarchy = useMemo(() => {
    const subjectNames: ('Physics' | 'Chemistry' | 'Mathematics')[] = ['Physics', 'Chemistry', 'Mathematics'];
    return subjectNames.map((subName) => {
      const subRow = subjects.find((s) => s.name === subName);
      const subQuestions = subRow ? questions.filter((q) => q.subject_id === subRow.id && !q.deleted_at) : [];
      const subPyqs = subQuestions.filter((q) => q.exam_year !== null && q.exam_type !== 'Practice Set');
      const subConcepts = concepts.filter((c) => c.subject === subName);
      const subBooks = uploadedDocuments.filter((d) => d.subject === subName);
      const subResources = resources.filter((r) => r.subject === subName);
      const subChapters = subRow ? chapters.filter((ch) => ch.subject_id === subRow.id) : [];
      return {
        subject: subName,
        booksCount: subBooks.length + subResources.length,
        books: subBooks.map((b) => b.hierarchy.book_title),
        chaptersCount: subChapters.length,
        conceptsCount: subConcepts.length,
        questionsCount: subQuestions.length,
        pyqsCount: subPyqs.length,
        topChapters: subChapters.slice(0, 6).map((ch) => ({
          id: ch.id,
          name: ch.name,
          qCount: subQuestions.filter((q) => q.chapter_id === ch.id).length,
          cCount: subConcepts.filter((c) => c.chapter.toLowerCase().includes(ch.name.toLowerCase()) || ch.name.toLowerCase().includes(c.chapter.toLowerCase())).length,
        })),
      };
    });
  }, [subjects, chapters, questions, concepts, uploadedDocuments, resources]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResFilename(file.name);
    if (!resTitle.trim()) {
      setResTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setResContent(text.slice(0, 60000));
      setResStatus(`Loaded ${file.name} (${text.length.toLocaleString()} chars). Review priority and save to index.`);
    };
    reader.readAsText(file);
  };

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim() || !resContent.trim()) {
      setResStatus('Please provide both a resource title and text content to index.');
      return;
    }
    const created = await addResourceDocument({
      title: resTitle,
      subject: resSubject,
      chapter: resChapter,
      source_priority: resPriority,
      source_type: resType,
      author_or_publisher: resAuthor || 'Personal Study Material',
      filename: resFilename,
      raw_content: resContent,
    });
    setResTitle('');
    setResChapter('');
    setResAuthor('');
    setResContent('');
    setResFilename(undefined);
    setResStatus(`Indexed "${created.title}" into ${created.chunks.length} searchable knowledge chunk(s) at Priority P${created.source_priority}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Metrics */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-700 dark:text-[#D8A84E]">
            YODHA · योद्धा Knowledge Architecture
          </p>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white tracking-tight mt-0.5">
            YODHA Knowledge Library
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Priority-weighted JEE Knowledge Graph, formula library, honest syllabus coverage map, and personal textbook/note indexer.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Knowledge Engine sections"
          className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
        >
          {[
            { id: 'graph' as const, label: `Knowledge Graph (${concepts.length})` },
            { id: 'hierarchy' as const, label: 'Unified Hierarchy' },
            { id: 'coverage' as const, label: `Syllabus Map (${coverageStats.total})` },
            { id: 'resources' as const, label: `Semantic RAG (${resources.length})` },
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

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Knowledge Nodes</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {concepts.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {concepts.reduce((acc, c) => acc + c.formulas.length, 0)} verified LaTeX formulas
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Verified Offline Solvers</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {coverageStats.verified}/{coverageStats.total}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            chapters with deterministic math/science tools
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Indexed User Resources</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400 mt-1">
            {resources.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {resources.reduce((acc, r) => acc + r.chunks.length, 0)} searchable chunks in IndexedDB
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Source Priority Order</p>
          <p className="text-base font-bold font-mono text-slate-900 dark:text-white mt-2">
            P1 Syllabus → P6 AI
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            NCERT &amp; syllabus always outrank AI notes
          </p>
        </div>
      </div>

      {/* TAB 1: KNOWLEDGE GRAPH & CONCEPTS */}
      {tab === 'graph' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search concepts, formulas, and chapters"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search concepts, theorems, formulas (e.g. rolling, Nernst, Simpson, Carnot)..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0">
              {(['All', 'Physics', 'Chemistry', 'Mathematics'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubjectFilter(s)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    subjectFilter === s
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Concept List */}
            <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[640px] overflow-y-auto">
              {filteredConcepts.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No matching concepts found.</p>
              ) : (
                filteredConcepts.map((c) => {
                  const selected = activeConcept?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedConceptId(c.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-blue-50/70 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {c.subject} · {c.chapter}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                        {c.title}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                        {c.formulas.length} formula(s) · {COVERAGE_LABEL[c.coverage_status]}
                      </p>
                    </button>
                  );
                })
              )}
            </div>

            {/* Concept Node Inspector */}
            {activeConcept && (
              <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeConcept.subject} / {activeConcept.chapter} / {activeConcept.topic}
                    </p>
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white mt-1">
                      {activeConcept.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                      {getPriorityLabel(activeConcept.source_priority)} · {activeConcept.source_citation} · {activeConcept.exam_relevance.join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/professor?q=${encodeURIComponent(
                          activeConcept.worked_examples[0]?.statement ||
                            `Explain and solve a standard problem on ${activeConcept.title}`
                        )}&subject=${encodeURIComponent(activeConcept.subject)}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open in JEE Professor
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Definition & Core Principles */}
                <div className="space-y-3">
                  <MathText
                    text={activeConcept.definition}
                    className="text-sm text-slate-800 dark:text-slate-200"
                  />
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                      Core Principles &amp; Theorems
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {activeConcept.core_principles.map((p, i) => (
                        <li key={i}>
                          <MathText text={p} />
                        </li>
                      ))}
                      {activeConcept.theorems.map((t, i) => (
                        <li key={`t_${i}`}>
                          <MathText text={t} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Formulas */}
                {activeConcept.formulas.length > 0 && (
                  <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Verified Formulas &amp; Domain Limitations
                    </h4>
                    {activeConcept.formulas.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1"
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">{f.name}</p>
                        <MathText text={`$$${f.latex}$$`} className="text-sm" />
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Variables: {f.variables}
                        </p>
                        <p className="text-xs text-amber-800 dark:text-amber-300">
                          Limitation: {f.conditions_and_limitations}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Worked Examples & Common Mistakes */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Derivation Outline
                    </h4>
                    <MathText
                      text={activeConcept.derivation_outline}
                      className="text-xs text-slate-600 dark:text-slate-300"
                    />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Common JEE Traps
                    </h4>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-rose-800 dark:text-rose-300">
                      {activeConcept.common_mistakes.map((m, i) => (
                        <li key={i}>
                          <MathText text={m} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Knowledge Graph Links (Prerequisites -> Current -> Next) */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Network className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    Connected Knowledge Graph Links
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400 mb-1">Prerequisites:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {activeConcept.prerequisite_ids.length === 0 ? (
                          <span className="text-slate-400">Foundational entry node</span>
                        ) : (
                          activeConcept.prerequisite_ids.map((id) => {
                            const node = conceptById.get(id);
                            if (!node) return null;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setSelectedConceptId(node.id)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                              >
                                ← {node.title}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400 mb-1">Leads to / Next Concepts:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {activeConcept.next_concept_ids.length === 0 ? (
                          <span className="text-slate-400">Capstone syllabus topic</span>
                        ) : (
                          activeConcept.next_concept_ids.map((id) => {
                            const node = conceptById.get(id);
                            if (!node) return null;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setSelectedConceptId(node.id)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer"
                              >
                                {node.title} →
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1B: UNIFIED HIERARCHY BROWSER */}
      {tab === 'hierarchy' && (
        <section className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Unified JEE Knowledge Hierarchy
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Subjects → Books → Chapters → Topics → Subtopics → Concepts → Questions → Verified PYQs (live IndexedDB counts).
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/book-intelligence')}
              className="px-3.5 py-2 rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Book Intelligence →
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {unifiedHierarchy.map((node) => (
              <div
                key={node.subject}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-base font-display font-bold text-slate-900 dark:text-[#F2C96B]">
                    {node.subject}
                  </h4>
                  <span className="text-[11px] font-mono text-slate-500">
                    {node.booksCount} book/note · {node.pyqsCount} PYQ
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2 border border-slate-200 dark:border-slate-800">
                    <p className="text-base font-mono font-bold text-slate-900 dark:text-white">{node.conceptsCount}</p>
                    <p className="text-[10px] text-slate-500">Concepts</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2 border border-slate-200 dark:border-slate-800">
                    <p className="text-base font-mono font-bold text-slate-900 dark:text-white">{node.questionsCount}</p>
                    <p className="text-[10px] text-slate-500">Questions</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2 border border-slate-200 dark:border-slate-800">
                    <p className="text-base font-mono font-bold text-amber-700 dark:text-[#F2C96B]">{node.pyqsCount}</p>
                    <p className="text-[10px] text-slate-500">Verified PYQ</p>
                  </div>
                </div>

                {node.books.length > 0 && (
                  <div className="text-xs">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Uploaded Books:
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">{node.books.join(', ')}</p>
                  </div>
                )}

                <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Chapters in Bank &amp; Concept Graph
                  </p>
                  {node.topChapters.map((ch) => (
                    <div key={ch.id} className="flex items-center justify-between text-xs py-1">
                      <span className="text-slate-700 dark:text-slate-300 truncate">{ch.name}</span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">
                        {ch.qCount}Q · {ch.cCount}C
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: HONEST SYLLABUS COVERAGE MAP */}
      {tab === 'coverage' && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Honest Offline Syllabus Coverage Map (JEE Main · JEE Advanced · Olympiad)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transparent status of every chapter — verified deterministic solvers vs formula/concept guidance.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
              {(['All', 'Physics', 'Chemistry', 'Mathematics'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubjectFilter(s)}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    subjectFilter === s
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Subject</th>
                  <th className="py-2.5 px-4 font-medium">Chapter</th>
                  <th className="py-2.5 px-4 font-medium">Coverage Tier</th>
                  <th className="py-2.5 px-4 font-medium">Verified Offline Capabilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCoverage.map((row) => (
                  <tr key={`${row.subject}_${row.chapter}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.subject}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      {row.chapter}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono">
                      <span
                        className={
                          row.status === 'verified_solver'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : row.status === 'formula_and_concepts'
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {COVERAGE_LABEL[row.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                      {row.offline_solver_capabilities}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: RESOURCE LIBRARY & LIVE RETRIEVAL TESTER */}
      {tab === 'resources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Upload / Paste Resource Form */}
          <form
            onSubmit={(e) => void handleSaveResource(e)}
            className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Index Textbook Chapter, Coaching Module, or Personal Notes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Content is chunked locally in IndexedDB and retrieved automatically by QIE during problem analysis.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="res-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Resource Title *
                </label>
                <input
                  id="res-title"
                  type="text"
                  required
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="e.g. HC Verma Ch. 10 Rotational Mechanics Notes"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="res-author" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Author / Publisher
                </label>
                <input
                  id="res-author"
                  type="text"
                  value={resAuthor}
                  onChange={(e) => setResAuthor(e.target.value)}
                  placeholder="e.g. H.C. Verma / NCERT / Self"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="res-subject" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <select
                  id="res-subject"
                  value={resSubject}
                  onChange={(e) => setResSubject(e.target.value as KnowledgeResourceDocument['subject'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Mathematics">Mathematics</option>
                  <option value="General">General</option>
                </select>
              </div>
              <div>
                <label htmlFor="res-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Source Type
                </label>
                <select
                  id="res-type"
                  value={resType}
                  onChange={(e) => setResType(e.target.value as KnowledgeResourceDocument['source_type'])}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="official_syllabus">Official Syllabus</option>
                  <option value="ncert">NCERT PDF / Textbook</option>
                  <option value="coaching_module">ALLEN / Coaching Module</option>
                  <option value="reference_book">Reference Book</option>
                  <option value="handwritten_notes">Handwritten Notes</option>
                  <option value="formula_sheet">Formula Sheet</option>
                  <option value="pyq_collection">PYQ Collection</option>
                  <option value="solutions">Solutions</option>
                  <option value="personal_research">Personal Research</option>
                  <option value="personal_notes">Personal Notes</option>
                  <option value="pdf_text">Extracted PDF Text</option>
                </select>
              </div>
              <div>
                <label htmlFor="res-priority" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Priority Tier
                </label>
                <select
                  id="res-priority"
                  value={resPriority}
                  onChange={(e) => setResPriority(Number(e.target.value) as KnowledgeSourcePriority)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={1}>P1 · Official Syllabus</option>
                  <option value={2}>P2 · NCERT</option>
                  <option value={3}>P3 · Reference Book</option>
                  <option value={4}>P4 · Personal Notes</option>
                  <option value={5}>P5 · Verified Solution</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="res-content" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Markdown / Plain Text Content *
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Load .txt / .md file
                  <input
                    type="file"
                    accept=".txt,.md,.csv,.json"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                id="res-content"
                rows={6}
                required
                value={resContent}
                onChange={(e) => setResContent(e.target.value)}
                placeholder="[Page 14] # Rotational Dynamics&#10;Paste formulas, theorems, or study notes here. Use [Page N] markers and # headings for automatic page-level RAG citations."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            {resStatus && (
              <p className="text-xs text-blue-800 dark:text-blue-300">{resStatus}</p>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[40px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Chunk &amp; Index Resource Offline
            </button>
          </form>

          {/* Indexed Library + Retrieval Tester */}
          <div className="lg:col-span-6 space-y-5">
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Indexed Personal Resources ({resources.length})
              </h3>
              {resources.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No personal books or notes uploaded yet. Add a textbook summary or coaching note on the left to test priority-weighted retrieval.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {resources.map((res) => (
                    <div key={res.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{res.title}</span>
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {getPriorityLabel(res.source_priority)} · {res.subject} · {res.chunks.length} chunk(s) · {res.author_or_publisher}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete resource ${res.title}`}
                        onClick={() => void deleteResourceDocument(res.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Live Retrieval Debugger with Hybrid / Semantic Vector / Keyword Modes */}
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Hybrid Semantic &amp; Keyword Retrieval Tester
                </h3>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { id: 'hybrid', label: 'Hybrid' },
                      { id: 'semantic', label: 'Semantic Vector' },
                      { id: 'keyword', label: 'Keyword' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setRetrievalMode(m.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                        retrievalMode === m.id
                          ? 'bg-[#9E1B1B] text-[#F4EFE6]'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                aria-label="Test knowledge retrieval query"
                value={retrievalQuery}
                onChange={(e) => setRetrievalQuery(e.target.value)}
                placeholder="Type a conceptual query (e.g. rolling cylinder torque incline or Nernst cell potential)..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              {retrievalResults && (
                <div className="space-y-3 text-xs pt-1">
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Matched Concept Nodes ({retrievalResults.concepts.length}) · mode: {retrievalMode}
                    </p>
                    {retrievalResults.concepts.length === 0 ? (
                      <p className="text-slate-400">No concept matches.</p>
                    ) : (
                      retrievalResults.concepts.map((hit) => (
                        <div key={hit.concept.id} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="text-slate-900 dark:text-slate-100 font-medium">
                            {hit.concept.title} ({hit.concept.subject})
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            score {hit.score}
                            {hit.semanticScore !== undefined ? ` · cos ${Math.round(hit.semanticScore * 100)}%` : ''}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Matched Personal / Book Chunks ({retrievalResults.resources.length})
                    </p>
                    {retrievalResults.resources.length === 0 ? (
                      <p className="text-slate-400">No personal resource chunks matched.</p>
                    ) : (
                      retrievalResults.resources.map((hit) => (
                        <div key={`${hit.resource.id}_${hit.chunk.id}`} className="py-1.5 space-y-0.5">
                          <p className="font-medium text-amber-700 dark:text-[#F2C96B]">
                            {hit.resource.title} — {hit.chunk.heading}
                            {hit.chunk.page_ref ? ` · ${hit.chunk.page_ref}` : ''} (score {hit.score}
                            {hit.semanticScore !== undefined ? ` · cos ${Math.round(hit.semanticScore * 100)}%` : ''})
                          </p>
                          <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{hit.chunk.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
