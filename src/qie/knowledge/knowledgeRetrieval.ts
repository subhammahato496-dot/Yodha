import type {
  KnowledgeConceptNode,
  KnowledgeFormula,
  KnowledgeResourceDocument,
  KnowledgeSourcePriority,
} from '../../types/qie';
import {
  computeLocalSemanticEmbedding,
  cosineSimilarity,
} from './bookIntelligenceEngine';

export type RetrievalSearchMode = 'hybrid' | 'semantic' | 'keyword';

export interface RetrievedConceptHit {
  concept: KnowledgeConceptNode;
  score: number;
  semanticScore?: number;
  matchedTerms: string[];
}

export interface RetrievedResourceHit {
  resource: KnowledgeResourceDocument;
  chunk: KnowledgeResourceDocument['chunks'][number];
  score: number;
  semanticScore?: number;
  matchedTerms: string[];
}

export interface KnowledgeRetrievalBundle {
  concepts: RetrievedConceptHit[];
  resources: RetrievedResourceHit[];
  formulas: { formula: KnowledgeFormula; conceptTitle: string; citation: string }[];
  prerequisites: KnowledgeConceptNode[];
  nextConcepts: KnowledgeConceptNode[];
  mode?: RetrievalSearchMode;
}

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'of', 'for', 'to', 'in', 'with',
  'and', 'or', 'by', 'from', 'find', 'calculate', 'determine', 'what', 'when',
  'if', 'then', 'that', 'this', 'are', 'be', 'as', 'it', 'into', 'whose', 'value',
  'solve', 'equation', 'problem', 'question', 'given', 'using', 'compute',
]);

export function tokenizeForSearch(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s^_+-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Priority boost multiplier honoring the Knowledge Source Hierarchy:
 * 1 (Official Syllabus) > 2 (NCERT) > 3 (Books/Coaching) > 4 (Personal Notes) > 5 (Verified Sol) > 6 (AI)
 */
export function getSourcePriorityWeight(priority: KnowledgeSourcePriority): number {
  switch (priority) {
    case 1:
      return 1.35;
    case 2:
      return 1.25;
    case 3:
      return 1.15;
    case 4:
      return 1.08;
    case 5:
      return 1.02;
    case 6:
    default:
      return 0.9;
  }
}

export function getPriorityLabel(priority: KnowledgeSourcePriority): string {
  switch (priority) {
    case 1:
      return 'P1 · Official Syllabus';
    case 2:
      return 'P2 · NCERT Foundational';
    case 3:
      return 'P3 · Reference Book / Coaching';
    case 4:
      return 'P4 · Personal Notes';
    case 5:
      return 'P5 · Verified Solution';
    case 6:
      return 'P6 · AI Supplementary';
  }
}

/**
 * Splits uploaded textbook chapters / PDF text / personal notes into indexed knowledge chunks
 * with deterministic local semantic vectors for offline Hybrid/Semantic RAG.
 */
export function chunkResourceText(
  rawContent: string,
  fallbackTitle: string
): KnowledgeResourceDocument['chunks'] {
  const normalized = rawContent.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const chunks: KnowledgeResourceDocument['chunks'] = [];
  let currentHeading = fallbackTitle;
  let currentPageRef: string | undefined = undefined;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (!text) {
      buffer = [];
      return;
    }
    const keywords = Array.from(new Set(tokenizeForSearch(`${currentHeading} ${text}`))).slice(0, 24);
    chunks.push({
      id: `chunk_${chunks.length + 1}`,
      heading: currentHeading,
      page_ref: currentPageRef,
      text,
      keywords,
      semantic_vector: computeLocalSemanticEmbedding(`${currentHeading} ${text}`),
    });
    buffer = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const pageMatch = trimmed.match(/^\[?\s*(?:page|p\.?)\s*(\d+[a-z]?)\s*\]?[:\-\s]*(.*)$/i);
    if (pageMatch) {
      flush();
      currentPageRef = `Page ${pageMatch[1]}`;
      if (pageMatch[2]?.trim()) {
        buffer.push(pageMatch[2].trim());
      }
    } else if (/^#{1,3}\s+/.test(trimmed)) {
      flush();
      currentHeading = trimmed.replace(/^#{1,3}\s+/, '').trim() || fallbackTitle;
    } else if (!trimmed) {
      if (buffer.join('\n').length >= 420) {
        flush();
      } else if (buffer.length > 0) {
        buffer.push('');
      }
    } else {
      buffer.push(rawLine);
      if (buffer.join('\n').length >= 680) {
        flush();
      }
    }
  }
  flush();

  // Guarantee non-empty content always produces at least one searchable chunk
  if (chunks.length === 0) {
    const cleaned = normalized.replace(/^#{1,3}\s+/gm, '').trim();
    chunks.push({
      id: 'chunk_1',
      heading: currentHeading,
      page_ref: currentPageRef,
      text: cleaned,
      keywords: Array.from(new Set(tokenizeForSearch(`${currentHeading} ${cleaned}`))).slice(0, 24),
      semantic_vector: computeLocalSemanticEmbedding(`${currentHeading} ${cleaned}`),
    });
  }

  return chunks;
}

/**
 * QIE Components #6, #8, #9: Priority-weighted Concept, Formula & Resource Retrieval Engine
 * supporting Hybrid (Semantic + Keyword), Semantic Vector, and Exact Keyword modes offline.
 */
export function retrieveKnowledgeForQuery(
  query: string,
  concepts: KnowledgeConceptNode[],
  resources: KnowledgeResourceDocument[],
  subjectHint?: 'Physics' | 'Chemistry' | 'Mathematics',
  limit = 4,
  mode: RetrievalSearchMode = 'hybrid'
): KnowledgeRetrievalBundle {
  const queryLower = query.toLowerCase();
  const tokens = Array.from(new Set(tokenizeForSearch(query)));
  const queryVec = mode !== 'keyword' ? computeLocalSemanticEmbedding(query) : null;
  const conceptById = new Map(concepts.map((c) => [c.id, c]));

  // Score concept nodes (strictly isolate to subjectHint when provided to avoid cross-subject noise)
  const candidateConcepts = subjectHint
    ? concepts.filter((c) => c.subject === subjectHint)
    : concepts;

  const scorePool = (pool: KnowledgeConceptNode[]): RetrievedConceptHit[] => {
    const hits: RetrievedConceptHit[] = [];
    for (const concept of pool) {
      let keywordScore = 0;
      const matchedTerms = new Set<string>();

      const haystack = [
        concept.title,
        concept.chapter,
        concept.topic,
        concept.subtopic ?? '',
        concept.definition,
        ...concept.keywords,
        ...concept.core_principles,
        ...concept.formulas.map((f) => `${f.name} ${f.latex}`),
      ]
        .join(' ')
        .toLowerCase();

      if (mode !== 'semantic') {
        // Exact multi-word keyword phrase matches (highest signal)
        for (const kw of concept.keywords) {
          const kwLower = kw.toLowerCase();
          if (kwLower.length >= 2 && queryLower.includes(kwLower)) {
            keywordScore += kwLower.includes(' ') ? 7 : 4.5;
            matchedTerms.add(kw);
          }
        }

        for (const tok of tokens) {
          if (concept.title.toLowerCase().includes(tok) || concept.chapter.toLowerCase().includes(tok)) {
            keywordScore += 3;
            matchedTerms.add(tok);
          } else if (haystack.includes(tok)) {
            keywordScore += 1.2;
            matchedTerms.add(tok);
          }
        }
      }

      let semSim = 0;
      if (queryVec) {
        const conceptVec = computeLocalSemanticEmbedding(
          `${concept.title} ${concept.chapter} ${concept.topic} ${concept.keywords.join(' ')} ${concept.definition}`
        );
        semSim = Math.max(0, cosineSimilarity(queryVec, conceptVec));
      }

      const combinedRaw =
        mode === 'keyword'
          ? keywordScore
          : mode === 'semantic'
            ? semSim * 12
            : keywordScore + (semSim >= 0.24 ? semSim * 5.2 : 0);

      const threshold = mode === 'semantic' ? 2.6 : 3.0;
      if (combinedRaw >= threshold && (mode === 'semantic' || matchedTerms.size > 0 || semSim >= 0.36)) {
        if (matchedTerms.size === 0 && semSim >= 0.24) {
          matchedTerms.add(`semantic:${Math.round(semSim * 100)}%`);
        }
        hits.push({
          concept,
          score: Math.round(combinedRaw * getSourcePriorityWeight(concept.source_priority) * 100) / 100,
          semanticScore: queryVec ? Math.round(semSim * 100) / 100 : undefined,
          matchedTerms: Array.from(matchedTerms).slice(0, 8),
        });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return hits;
  };

  let scoredConcepts = scorePool(candidateConcepts);
  if (scoredConcepts.length === 0 && subjectHint) {
    scoredConcepts = scorePool(concepts);
  }
  // Keep top hit plus any secondary concepts with at least 45% of the top score
  const topScore = scoredConcepts[0]?.score ?? 0;
  const topConcepts = scoredConcepts
    .filter((hit, idx) => idx === 0 || hit.score >= topScore * 0.45)
    .slice(0, limit);

  // Score uploaded resource chunks
  const scoredResources: RetrievedResourceHit[] = [];
  for (const res of resources) {
    if (subjectHint && res.subject !== 'General' && res.subject !== subjectHint) {
      continue;
    }
    const weight = getSourcePriorityWeight(res.source_priority);
    for (const chunk of res.chunks) {
      let keywordScore = 0;
      const matched = new Set<string>();
      const chunkLower = `${res.title} ${chunk.heading} ${chunk.text}`.toLowerCase();

      if (mode !== 'semantic') {
        for (const tok of tokens) {
          if (chunk.keywords.includes(tok)) {
            keywordScore += 2.6;
            matched.add(tok);
          } else if (chunkLower.includes(tok)) {
            keywordScore += 1.1;
            matched.add(tok);
          }
        }
      }

      let semSim = 0;
      if (queryVec) {
        const chunkVec =
          chunk.semantic_vector && chunk.semantic_vector.length > 0
            ? chunk.semantic_vector
            : computeLocalSemanticEmbedding(`${res.title} ${chunk.heading} ${chunk.text}`);
        semSim = Math.max(0, cosineSimilarity(queryVec, chunkVec));
      }

      const combinedRaw =
        mode === 'keyword'
          ? keywordScore
          : mode === 'semantic'
            ? semSim * 10
            : keywordScore + (semSim >= 0.24 ? semSim * 4.5 : 0);

      const threshold = mode === 'semantic' ? 2.2 : 2.2;
      if (combinedRaw >= threshold && (mode === 'semantic' || matched.size > 0 || semSim >= 0.34)) {
        if (matched.size === 0 && semSim >= 0.24) {
          matched.add(`semantic:${Math.round(semSim * 100)}%`);
        }
        scoredResources.push({
          resource: res,
          chunk,
          score: Math.round(combinedRaw * weight * 100) / 100,
          semanticScore: queryVec ? Math.round(semSim * 100) / 100 : undefined,
          matchedTerms: Array.from(matched).slice(0, 6),
        });
      }
    }
  }
  scoredResources.sort((a, b) => b.score - a.score);
  const topResources = scoredResources.slice(0, 4);

  // Deduplicate formulas & build prerequisite/next chains
  const formulas: KnowledgeRetrievalBundle['formulas'] = [];
  const seenFormulaIds = new Set<string>();
  const prereqSet = new Map<string, KnowledgeConceptNode>();
  const nextSet = new Map<string, KnowledgeConceptNode>();

  for (const hit of topConcepts) {
    for (const f of hit.concept.formulas) {
      if (!seenFormulaIds.has(f.id)) {
        seenFormulaIds.add(f.id);
        formulas.push({
          formula: f,
          conceptTitle: hit.concept.title,
          citation: hit.concept.source_citation,
        });
      }
    }
    for (const pid of hit.concept.prerequisite_ids) {
      const node = conceptById.get(pid);
      if (node) prereqSet.set(node.id, node);
    }
    for (const nid of hit.concept.next_concept_ids) {
      const node = conceptById.get(nid);
      if (node) nextSet.set(node.id, node);
    }
  }

  return {
    concepts: topConcepts,
    resources: topResources,
    formulas: formulas.slice(0, 6),
    prerequisites: Array.from(prereqSet.values()),
    nextConcepts: Array.from(nextSet.values()),
    mode,
  };
}
