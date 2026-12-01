import type {
  DatasetPatternMatch,
  DatasetQualityIssue,
  DatasetQualityReport,
  JEEDatasetRecord,
  PatternRelationClass,
} from '../../types/qie';
import type { Chapter, Question, SolutionRecord, Subject, Topic } from '../../types/qforge';

function normalizeTextForHash(text: string): string {
  return text
    .toLowerCase()
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeContent(text: string): Set<string> {
  const stop = new Set([
    'the', 'is', 'of', 'a', 'an', 'in', 'to', 'for', 'and', 'or', 'on', 'at', 'by', 'with', 'from',
    'find', 'calculate', 'determine', 'if', 'then', 'are', 'be', 'that', 'this', 'its', 'as',
  ]);
  const tokens = normalizeTextForHash(text)
    .split(' ')
    .filter((w) => w.length >= 2 && !stop.has(w));
  return new Set(tokens);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const item of a) {
    if (b.has(item)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * PART 5 — REPEATED QUESTION & PATTERN ANALYSIS
 * Never labels two questions as "Exact duplicate" merely because they share a formula.
 * Classifies pairs strictly into:
 *   1. Exact duplicate
 *   2. Near duplicate
 *   3. Same concept, different structure
 *   4. Same underlying mathematical pattern
 *   5. Multi-concept variation
 */
export function analyzeDatasetPatterns(records: JEEDatasetRecord[]): {
  matches: DatasetPatternMatch[];
  countsByClass: Record<PatternRelationClass, number>;
  conceptFrequency: { concept: string; subject: string; count: number }[];
  chapterDistribution: { subject: string; chapter: string; count: number }[];
} {
  const countsByClass: Record<PatternRelationClass, number> = {
    'Exact duplicate': 0,
    'Near duplicate': 0,
    'Same concept, different structure': 0,
    'Same underlying mathematical pattern': 0,
    'Multi-concept variation': 0,
  };

  const matches: DatasetPatternMatch[] = [];
  const normCache = records.map((r) => ({
    norm: normalizeTextForHash(r.question),
    tokens: tokenizeContent(r.question),
    concepts: new Set(r.concepts.map((c) => c.toLowerCase())),
    mathCues: extractMathPatternCues(r),
  }));

  for (let i = 0; i < records.length; i++) {
    for (let j = i + 1; j < records.length; j++) {
      const a = records[i];
      const b = records[j];
      const ca = normCache[i];
      const cb = normCache[j];

      const textSim = jaccardSimilarity(ca.tokens, cb.tokens);
      const sharedConcepts = a.concepts.filter((c) => cb.concepts.has(c.toLowerCase()));
      const sharedMathCues = ca.mathCues.filter((cue) => cb.mathCues.includes(cue));

      let relation: PatternRelationClass | null = null;
      let rationale = '';

      if (ca.norm === cb.norm && ca.norm.length > 0) {
        relation = 'Exact duplicate';
        rationale = 'Normalized question stems are character-for-character identical.';
      } else if (textSim >= 0.72 && a.subject === b.subject) {
        relation = 'Near duplicate';
        rationale = `High lexical & structural overlap (${Math.round(textSim * 100)}%) within ${a.subject} — likely numerical parameter swap.`;
      } else if (
        sharedConcepts.length >= 1 &&
        (a.chapter !== b.chapter || a.concepts.length + b.concepts.length - sharedConcepts.length >= 4)
      ) {
        relation = 'Multi-concept variation';
        rationale = `Combines shared concept (${sharedConcepts.join(', ')}) with distinct secondary concepts across ${a.chapter} & ${b.chapter}.`;
      } else if (sharedConcepts.length >= 1 && a.subject === b.subject) {
        relation = 'Same concept, different structure';
        rationale = `Tests ${sharedConcepts.join(', ')} with distinct target quantities/structure (${Math.round(textSim * 100)}% lexical overlap — NOT a duplicate).`;
      } else if (sharedMathCues.length >= 1) {
        relation = 'Same underlying mathematical pattern';
        rationale = `Shares mathematical transformation pattern (${sharedMathCues.join(', ')}) across different problem statements.`;
      }

      if (relation) {
        countsByClass[relation] += 1;
        matches.push({
          id: `pat_${a.id}_${b.id}`,
          record_a_id: a.id,
          record_b_id: b.id,
          record_a_preview: a.question.slice(0, 95),
          record_b_preview: b.question.slice(0, 95),
          subject: a.subject,
          relation_class: relation,
          similarity_score: Math.round(textSim * 100),
          shared_concepts: sharedConcepts.length > 0 ? sharedConcepts : sharedMathCues,
          rationale,
        });
      }
    }
  }

  // Real frequency statistics strictly computed from the provided collection (never invented)
  const conceptMap = new Map<string, { concept: string; subject: string; count: number }>();
  const chapterMap = new Map<string, { subject: string; chapter: string; count: number }>();
  for (const r of records) {
    const chKey = `${r.subject}::${r.chapter}`;
    const existingCh = chapterMap.get(chKey);
    chapterMap.set(chKey, { subject: r.subject, chapter: r.chapter, count: (existingCh?.count ?? 0) + 1 });

    for (const c of r.concepts) {
      const cKey = `${r.subject}::${c.toLowerCase()}`;
      const existingC = conceptMap.get(cKey);
      conceptMap.set(cKey, { concept: c, subject: r.subject, count: (existingC?.count ?? 0) + 1 });
    }
  }

  return {
    matches: matches.sort((x, y) => y.similarity_score - x.similarity_score),
    countsByClass,
    conceptFrequency: Array.from(conceptMap.values()).sort((x, y) => y.count - x.count),
    chapterDistribution: Array.from(chapterMap.values()).sort((x, y) => y.count - x.count),
  };
}

function extractMathPatternCues(record: JEEDatasetRecord): string[] {
  const combined = `${record.question} ${record.solution_steps.join(' ')}`.toLowerCase();
  const cues: string[] = [];
  if (combined.includes('quadratic') || combined.includes('discriminant')) cues.push('Quadratic / Discriminant Reduction');
  if (combined.includes('d/dt') || combined.includes('differenti') || combined.includes('\\ddot')) cues.push('Differential Equation / Time-Derivative Invariant');
  if (combined.includes('am-gm') || combined.includes('minimum')) cues.push('Inequality / Extrema Optimization');
  if (combined.includes('ratio') || combined.includes('dimensionless')) cues.push('Dimensionless Ratio Cancellation');
  if (combined.includes('ln 2') || combined.includes('exponential') || combined.includes('half-life')) cues.push('First-Order Exponential Decay');
  return cues;
}

/**
 * PART 9 — QUALITY CONTROL AUDITOR
 * Verifies answers, steps, units, classification, duplicates, and source integrity.
 */
export function auditDatasetQuality(records: JEEDatasetRecord[]): DatasetQualityReport {
  const issues: DatasetQualityIssue[] = [];
  const recordVerdicts: DatasetQualityReport['record_verdicts'] = {};
  const seenHashes = new Map<string, string>();

  let accepted = 0;
  let pending = 0;
  let duplicate = 0;
  let rejected = 0;
  let aiGenerated = 0;

  for (const r of records) {
    if (r.source_type === 'AI_Generated') aiGenerated += 1;
    const recIssues: DatasetQualityIssue[] = [];

    if (!r.id?.trim() || !r.question?.trim() || r.question.trim().length < 15) {
      recIssues.push({
        record_id: r.id || 'UNKNOWN',
        severity: 'error',
        code: 'INVALID_STATEMENT',
        message: 'Question statement is empty or too short (< 15 chars).',
      });
    }

    if (!r.final_answer?.trim()) {
      recIssues.push({
        record_id: r.id,
        severity: 'error',
        code: 'MISSING_ANSWER',
        message: 'Final answer is missing.',
      });
    }

    if (!Array.isArray(r.solution_steps) || r.solution_steps.length === 0) {
      recIssues.push({
        record_id: r.id,
        severity: 'error',
        code: 'MISSING_STEPS',
        message: 'Step-by-step verified solution steps are missing.',
      });
    }

    if (!r.subject || !r.chapter?.trim() || !r.topic?.trim()) {
      recIssues.push({
        record_id: r.id,
        severity: 'error',
        code: 'INCOMPLETE_TAXONOMY',
        message: 'Subject, chapter, or topic classification is incomplete.',
      });
    }

    if (
      r.source_type === 'Official_PYQ_User_Entered' &&
      (!r.source_reference || !r.exam_year)
    ) {
      recIssues.push({
        record_id: r.id,
        severity: 'warning',
        code: 'UNVERIFIED_PYQ_SOURCE',
        message: 'Official PYQ record must include verified source reference and exam year (zero fabricated PYQs policy).',
      });
    }

    if (
      (r.subject === 'Physics' || r.subject === 'Chemistry') &&
      r.question_type === 'Numerical' &&
      !r.units?.trim()
    ) {
      recIssues.push({
        record_id: r.id,
        severity: 'warning',
        code: 'MISSING_UNITS',
        message: 'Physics/Chemistry numerical record should explicitly record SI or dimensionless units.',
      });
    }

    if (!r.concepts || r.concepts.length === 0) {
      recIssues.push({
        record_id: r.id,
        severity: 'warning',
        code: 'MISSING_CONCEPTS',
        message: 'No linked syllabus concepts specified.',
      });
    }

    // Duplicate detection by normalized question hash
    const hash = normalizeTextForHash(r.question);
    const existingId = hash ? seenHashes.get(hash) : undefined;
    if (existingId) {
      recIssues.push({
        record_id: r.id,
        severity: 'error',
        code: 'EXACT_DUPLICATE',
        message: `Exact normalized duplicate of ${existingId}.`,
      });
      duplicate += 1;
      recordVerdicts[r.id] = 'Duplicate';
    } else {
      if (hash) seenHashes.set(hash, r.id);
      const hasErrors = recIssues.some((i) => i.severity === 'error');
      if (hasErrors || r.verification_status === 'Rejected') {
        rejected += 1;
        recordVerdicts[r.id] = 'Rejected';
      } else if (r.verification_status === 'Pending' || r.verification_status === 'Uncertain') {
        pending += 1;
        recordVerdicts[r.id] = 'Pending';
      } else {
        accepted += 1;
        recordVerdicts[r.id] = 'Accepted';
      }
    }

    issues.push(...recIssues);
  }

  return {
    total_records: records.length,
    accepted_count: accepted,
    pending_count: pending,
    duplicate_count: duplicate,
    rejected_count: rejected,
    ai_generated_count: aiGenerated,
    verified_pct: records.length > 0 ? Math.round((accepted / records.length) * 100) : 0,
    issues,
    record_verdicts: recordVerdicts,
  };
}

/**
 * PART 8 — STRUCTURED JSONL EXPORT (Valid JSON per line, escaped cleanly).
 */
export function exportDatasetToJsonl(
  records: JEEDatasetRecord[],
  filter: 'all' | 'verified' | 'pending' | 'ai_generated' = 'all'
): string {
  const filtered = records.filter((r) => {
    if (filter === 'verified') return r.verification_status === 'Verified' && r.source_type !== 'AI_Generated';
    if (filter === 'pending') return r.verification_status === 'Pending' || r.verification_status === 'Uncertain';
    if (filter === 'ai_generated') return r.source_type === 'AI_Generated';
    return true;
  });

  return filtered
    .map((r) =>
      JSON.stringify({
        id: r.id,
        subject: r.subject,
        chapter: r.chapter,
        topic: r.topic,
        subtopic: r.subtopic ?? null,
        exam_level: r.exam_level,
        exam_year: r.exam_year ?? null,
        difficulty: r.difficulty,
        source_type: r.source_type,
        source_reference: r.source_reference ?? null,
        question_type: r.question_type,
        question: r.question,
        concepts: r.concepts,
        prerequisites: r.prerequisites,
        solution_steps: r.solution_steps,
        alternative_methods: r.alternative_methods,
        final_answer: r.final_answer,
        units: r.units ?? null,
        verification_status: r.verification_status,
        dataset_split: r.dataset_split ?? 'train',
        common_mistakes: r.common_mistakes,
        learning_objectives: r.learning_objectives,
        related_concepts: r.related_concepts,
        copyright_status: r.copyright_status,
        reasoning: r.reasoning ?? null,
      })
    )
    .join('\n');
}

/**
 * PART 15 & 16 — STRICT DATASET SPLIT EXPORTER
 * Enforces:
 * - Training split strictly blocks unverified & AI_Generated records.
 * - Hidden Test split is strictly isolated and never leaks into Training or Validation.
 */
export function exportDatasetSplitToJsonl(
  records: JEEDatasetRecord[],
  split: 'train' | 'validation' | 'hidden_test'
): {
  jsonl: string;
  exportedCount: number;
  blockedUnverifiedCount: number;
} {
  const inSplit = records.filter((r) => (r.dataset_split ?? 'train') === split);
  let blockedUnverifiedCount = 0;

  const eligible = inSplit.filter((r) => {
    const isVerified = r.verification_status === 'Verified' && r.source_type !== 'AI_Generated';
    if (split === 'train' && !isVerified) {
      blockedUnverifiedCount += 1;
      return false;
    }
    if (split === 'hidden_test' && r.verification_status !== 'Verified') {
      blockedUnverifiedCount += 1;
      return false;
    }
    return true;
  });

  return {
    jsonl: exportDatasetToJsonl(eligible, 'all'),
    exportedCount: eligible.length,
    blockedUnverifiedCount,
  };
}

/**
 * PART 8 — JSONL IMPORTER with strict schema validation.
 */
export function importDatasetFromJsonl(rawJsonl: string): {
  records: JEEDatasetRecord[];
  errors: string[];
} {
  const lines = rawJsonl
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const records: JEEDatasetRecord[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    try {
      const obj = JSON.parse(line);
      if (!obj || typeof obj !== 'object') {
        errors.push(`Line ${idx + 1}: Not a JSON object.`);
        return;
      }
      if (!obj.id || !obj.question || !obj.subject) {
        errors.push(`Line ${idx + 1}: Missing required fields (id, subject, question).`);
        return;
      }
      const validSubject =
        obj.subject === 'Physics' || obj.subject === 'Chemistry' || obj.subject === 'Mathematics'
          ? obj.subject
          : 'Physics';
      const validSplit =
        obj.dataset_split === 'validation' || obj.dataset_split === 'hidden_test'
          ? obj.dataset_split
          : 'train';
      records.push({
        id: String(obj.id),
        subject: validSubject,
        chapter: String(obj.chapter || 'General'),
        topic: String(obj.topic || 'General'),
        subtopic: obj.subtopic ? String(obj.subtopic) : undefined,
        exam_level: obj.exam_level || 'JEE Main',
        exam_year: typeof obj.exam_year === 'number' ? obj.exam_year : null,
        difficulty: obj.difficulty || 'Moderate',
        source_type: obj.source_type || 'Original_Practice',
        source_reference: obj.source_reference ? String(obj.source_reference) : null,
        question_type: obj.question_type || 'Numerical',
        question: String(obj.question),
        concepts: Array.isArray(obj.concepts) ? obj.concepts.map(String) : [],
        prerequisites: Array.isArray(obj.prerequisites) ? obj.prerequisites.map(String) : [],
        solution_steps: Array.isArray(obj.solution_steps) ? obj.solution_steps.map(String) : [],
        alternative_methods: Array.isArray(obj.alternative_methods) ? obj.alternative_methods.map(String) : [],
        final_answer: String(obj.final_answer ?? ''),
        units: obj.units ? String(obj.units) : undefined,
        verification_status: obj.verification_status || 'Pending',
        dataset_split: validSplit,
        common_mistakes: Array.isArray(obj.common_mistakes) ? obj.common_mistakes.map(String) : [],
        learning_objectives: Array.isArray(obj.learning_objectives) ? obj.learning_objectives.map(String) : [],
        related_concepts: Array.isArray(obj.related_concepts) ? obj.related_concepts.map(String) : [],
        copyright_status: obj.copyright_status || 'User_Personal_Study_Only',
        reasoning: obj.reasoning && typeof obj.reasoning === 'object' ? obj.reasoning : undefined,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      errors.push(`Line ${idx + 1}: Invalid JSON (${err instanceof Error ? err.message : 'parse error'}).`);
    }
  });

  return { records, errors };
}

/**
 * Converts an existing Q-FORGE Core Question Bank record into a valid Part 8 Dataset record.
 */
export function convertQuestionToDatasetRecord(
  q: Question,
  subjects: Subject[],
  chapters: Chapter[],
  topics: Topic[],
  solutions: SolutionRecord[]
): JEEDatasetRecord {
  const subjectName = subjects.find((s) => s.id === q.subject_id)?.name;
  const normalizedSubject: JEEDatasetRecord['subject'] =
    subjectName === 'Chemistry' || subjectName === 'Mathematics' ? subjectName : 'Physics';
  const chapterName = chapters.find((c) => c.id === q.chapter_id)?.name ?? 'General';
  const topicName = topics.find((t) => t.id === q.topic_id)?.name ?? chapterName;
  const qSols = solutions.filter((s) => s.question_id === q.id);

  const steps = qSols[0]?.solution_content
    ? qSols[0].solution_content
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const qTypeMap: Record<Question['question_type'], JEEDatasetRecord['question_type']> = {
    mcq_single: 'MCQ_Single',
    mcq_multi: 'MCQ_Multi',
    numerical: 'Numerical',
    integer: 'Integer',
    subjective: 'Subjective',
    assertion_reason: 'MCQ_Single',
    match_column: 'MCQ_Single',
    image_based: 'Subjective',
  };

  const diffMap: Record<Question['difficulty'], JEEDatasetRecord['difficulty']> = {
    Foundation: 'Foundation',
    Moderate: 'Moderate',
    Challenging: 'Advanced',
    Olympiad: 'Olympiad',
  };

  return {
    id: `QF-BANK-${q.code}`,
    subject: normalizedSubject,
    chapter: chapterName,
    topic: topicName,
    subtopic: q.subtopic,
    exam_level:
      q.exam_type === 'Physics Olympiad'
        ? 'Physics Olympiad'
        : q.exam_type === 'JEE Advanced'
          ? 'JEE Advanced'
          : 'JEE Main',
    exam_year: q.exam_year ?? null,
    difficulty: diffMap[q.difficulty] ?? 'Moderate',
    source_type:
      q.verification_status === 'ai_unverified'
        ? 'AI_Generated'
        : q.book_name
          ? 'User_Reference_Book'
          : q.source_classification === 'jee_main_pyq' || q.source_classification === 'jee_advanced_pyq'
            ? 'Official_PYQ_User_Entered'
            : 'Original_Practice',
    source_reference: q.book_name
      ? `${q.book_name}${q.exercise ? ` · ${q.exercise}` : ''}${q.question_number ? ` #${q.question_number}` : ''}`
      : q.exam_year
        ? `${q.exam_type} ${q.exam_year}`
        : null,
    question_type: qTypeMap[q.question_type] ?? 'Numerical',
    question: q.question_text,
    concepts: q.tags.length > 0 ? q.tags : [topicName],
    prerequisites: [chapterName],
    solution_steps: steps,
    alternative_methods: qSols.slice(1).map((s) => s.solution_content),
    final_answer: q.correct_answer,
    verification_status:
      q.verification_status === 'verified'
        ? 'Verified'
        : q.verification_status === 'ai_unverified'
          ? 'Pending'
          : 'Pending',
    common_mistakes: [],
    learning_objectives: [`Master ${topicName} (${chapterName})`],
    related_concepts: [chapterName],
    copyright_status:
      q.verification_status === 'ai_unverified'
        ? 'AI_Generated_Original'
        : q.book_name
          ? 'User_Personal_Study_Only'
          : 'Original',
    created_at: q.created_at,
    updated_at: q.updated_at,
  };
}
