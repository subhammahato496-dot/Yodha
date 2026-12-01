/**
 * Phase 3: 4-Layer Unified Memory Coordinator & Knowledge Graph Engine
 * Enforces strict separation between:
 *  - student_memory   (mastery, mistake patterns, pace, goals)
 *  - academic_memory  (verified concepts, formulas, theorems, citations)
 *  - reasoning_memory (validated problem-solving strategies, traps, debate rules)
 *  - system_memory    (hardware profile, routing latency, plugin policies)
 *
 * CRITICAL SAFETY INVARIANT:
 * Unverified student mistakes or raw hypotheses are BLOCKED from corrupting
 * `academic` memory as `verified_fact`.
 */

import type { KGEdge, KGNode, MemoryLayer, UnifiedMemoryRecord } from '../types/ecosystem';
import { sanitizeUntrustedDocumentText } from './securityGuard';

export interface CreateMemoryInput {
  layer: MemoryLayer;
  title: string;
  content: string;
  subject: UnifiedMemoryRecord['subject'];
  tags?: string[];
  trustLevel: UnifiedMemoryRecord['trustLevel'];
  sourceCitation?: string;
}

export function validateMemoryIsolation(input: CreateMemoryInput): { ok: boolean; error?: string } {
  if (!input.title.trim() || !input.content.trim()) {
    return { ok: false, error: 'Title and content are required.' };
  }
  if (input.layer === 'academic' && input.trustLevel === 'student_observation') {
    return {
      ok: false,
      error:
        'Memory isolation violation: student observations/mistakes cannot be written into Academic Memory. Store them in Student Memory instead.',
    };
  }
  if (input.layer === 'academic' && input.trustLevel === 'verified_fact' && !input.sourceCitation?.trim()) {
    return {
      ok: false,
      error:
        'Academic Memory verified facts require an explicit source citation (e.g., NCERT page, Irodov problem, or verified derivation ID).',
    };
  }
  return { ok: true };
}

export function createUnifiedMemoryRecord(input: CreateMemoryInput): UnifiedMemoryRecord {
  const validation = validateMemoryIsolation(input);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const now = new Date().toISOString();
  const safeContent = sanitizeUntrustedDocumentText(input.content.trim());
  const safeTitle = sanitizeUntrustedDocumentText(input.title.trim()).slice(0, 140);

  return {
    id: `mem_${input.layer}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    layer: input.layer,
    title: safeTitle,
    content: safeContent,
    subject: input.subject,
    tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 8),
    trustLevel: input.trustLevel,
    sourceCitation: input.sourceCitation?.trim() || undefined,
    version: 1,
    history: [
      {
        version: 1,
        content: safeContent,
        updatedAt: now,
        reason: 'Initial record created',
      },
    ],
    locked: input.layer === 'academic' && input.trustLevel === 'verified_fact',
    createdAt: now,
    updatedAt: now,
  };
}

export function updateMemoryRecordVersioned(
  record: UnifiedMemoryRecord,
  newContent: string,
  reason: string
): UnifiedMemoryRecord {
  const safeContent = sanitizeUntrustedDocumentText(newContent.trim());
  if (!safeContent) throw new Error('Updated memory content cannot be empty.');
  const now = new Date().toISOString();
  const nextVersion = record.version + 1;
  return {
    ...record,
    content: safeContent,
    version: nextVersion,
    history: [
      ...record.history,
      {
        version: nextVersion,
        content: safeContent,
        updatedAt: now,
        reason: reason.trim() || 'User edit',
      },
    ].slice(-20),
    updatedAt: now,
  };
}

export function rollbackMemoryRecordToVersion(
  record: UnifiedMemoryRecord,
  targetVersion: number
): UnifiedMemoryRecord {
  const entry = record.history.find((h) => h.version === targetVersion);
  if (!entry) {
    throw new Error(`Version v${targetVersion} not found in memory history.`);
  }
  return updateMemoryRecordVersioned(record, entry.content, `Rolled back to v${targetVersion}`);
}

/**
 * Traverses Knowledge Graph prerequisite edges backwards from a target node
 * to build an ordered Absolute-Zero -> Advanced study prerequisite path.
 */
export function getPrerequisiteChain(
  targetNodeId: string,
  nodes: KGNode[],
  edges: KGEdge[]
): KGNode[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const visited = new Set<string>();
  const chain: KGNode[] = [];

  const dfs = (currentId: string) => {
    if (visited.has(currentId)) return;
    visited.add(currentId);
    const prereqEdges = edges.filter(
      (e) => e.toNodeId === currentId && (e.edgeType === 'prerequisite' || e.edgeType === 'derivation')
    );
    for (const edge of prereqEdges) {
      dfs(edge.fromNodeId);
    }
    const node = nodeMap.get(currentId);
    if (node) chain.push(node);
  };

  dfs(targetNodeId);
  return chain;
}

export function findContradictionEdges(nodes: KGNode[], edges: KGEdge[]): Array<{
  edge: KGEdge;
  from: KGNode;
  to: KGNode;
}> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  return edges
    .filter((e) => e.edgeType === 'contradicts')
    .map((edge) => {
      const from = nodeMap.get(edge.fromNodeId);
      const to = nodeMap.get(edge.toNodeId);
      return from && to ? { edge, from, to } : null;
    })
    .filter((x): x is { edge: KGEdge; from: KGNode; to: KGNode } => x !== null);
}

/**
 * Deterministic initial seed for 4-Layer Unified Memory and Knowledge Graph
 * so users can immediately inspect prerequisite chains, verified citations, and isolation rules offline.
 */
export function buildSeedEcosystemMemoryAndGraph(): {
  memory: UnifiedMemoryRecord[];
  nodes: KGNode[];
  edges: KGEdge[];
} {
  const now = new Date().toISOString();

  const memory: UnifiedMemoryRecord[] = [
    {
      id: 'mem_student_seed_1',
      layer: 'student',
      title: 'Rotational Mechanics sign-convention trap',
      content: 'Frequently flips static friction direction when pure rolling occurs on an accelerating incline. Always assume f up the plane, solve torque about COM, and verify |f| <= mu_s N.',
      subject: 'Physics',
      tags: ['rolling', 'friction', 'mistake-pattern'],
      trustLevel: 'student_observation',
      version: 1,
      history: [{ version: 1, content: 'Initial mistake observation logged from practice.', updatedAt: now, reason: 'Seed' }],
      locked: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_academic_seed_1',
      layer: 'academic',
      title: 'Pure Rolling Acceleration on Fixed Incline',
      content: 'For a symmetric rigid body of moment of inertia I = k m R^2 rolling without slipping down an incline of angle theta: a = g sin(theta) / (1 + k), with required static friction mu_s >= (k / (1 + k)) tan(theta).',
      subject: 'Physics',
      tags: ['mechanics', 'rolling', 'verified-formula'],
      trustLevel: 'verified_fact',
      sourceCitation: 'NCERT Physics Class XI Ch. 7 + H.C. Verma Vol. 1 Ch. 10',
      version: 1,
      history: [{ version: 1, content: 'Verified pure rolling formula with friction inequality.', updatedAt: now, reason: 'Verified Seed' }],
      locked: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_academic_seed_2',
      layer: 'academic',
      title: 'Gibbs Free Energy & Equilibrium Constant',
      content: 'At constant T and P, Delta G^0 = -RT ln(K). Spontaneity requires Delta G < 0 (not merely Delta H < 0).',
      subject: 'Chemistry',
      tags: ['thermodynamics', 'equilibrium'],
      trustLevel: 'verified_fact',
      sourceCitation: 'NCERT Chemistry Class XI Thermodynamics',
      version: 1,
      history: [{ version: 1, content: 'Verified thermodynamic relation.', updatedAt: now, reason: 'Verified Seed' }],
      locked: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_academic_seed_3',
      layer: 'academic',
      title: 'ATP Yield in Aerobic Cellular Respiration (NEET/Olympiad)',
      content: 'Complete oxidation of one glucose molecule yields 30 to 32 ATP depending on the shuttle system (Malate-Aspartate vs Glycerol-3-Phosphate), replacing older 38 ATP textbook estimates.',
      subject: 'Biology',
      tags: ['respiration', 'biochemistry', 'cell-biology'],
      trustLevel: 'verified_fact',
      sourceCitation: 'NCERT Biology Class XI Ch. 14 + Lehninger Principles of Biochemistry',
      version: 1,
      history: [{ version: 1, content: 'Verified shuttle-dependent ATP yield.', updatedAt: now, reason: 'Verified Seed' }],
      locked: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_reasoning_seed_1',
      layer: 'reasoning',
      title: 'Limiting-Case Verification Rule',
      content: 'Before accepting any symbolic Physics or Math result, test extreme limits (theta -> 0, theta -> 90 deg, m1 = m2, friction -> 0) and confirm SI dimensions match.',
      subject: 'General',
      tags: ['verification', 'olympiad-strategy'],
      trustLevel: 'verified_fact',
      sourceCitation: 'YODHA Reasoning Protocol v1',
      version: 1,
      history: [{ version: 1, content: 'Core limiting-case strategy.', updatedAt: now, reason: 'Seed' }],
      locked: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_system_seed_1',
      layer: 'system',
      title: 'Zero-Cloud Local-First Operating Policy',
      content: 'All primary study records, SQLite server persistence, and local deterministic solvers operate without cloud storage or external telemetry. External AI models remain strictly opt-in.',
      subject: 'System',
      tags: ['privacy', 'offline-first'],
      trustLevel: 'system_metric',
      version: 1,
      history: [{ version: 1, content: 'System architecture invariant.', updatedAt: now, reason: 'Seed' }],
      locked: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const nodes: KGNode[] = [
    {
      id: 'kg_vectors',
      label: 'Vectors & Decomposition',
      subject: 'Physics',
      nodeType: 'concept',
      summary: 'Resolving forces along orthogonal axes (incline parallel & perpendicular components).',
      formulaLatex: 'F_{\\parallel} = mg\\sin\\theta,\\; F_{\\perp} = mg\\cos\\theta',
      sourceRef: 'NCERT Physics XI Ch. 4',
      verificationStatus: 'Verified',
      masteryWeight: 0.9,
      createdAt: now,
    },
    {
      id: 'kg_newton_friction',
      label: 'Newton Laws & Static Friction',
      subject: 'Physics',
      nodeType: 'concept',
      summary: 'Translational equilibrium and self-adjusting static friction bound f_s <= mu_s N.',
      formulaLatex: 'f_s \\le \\mu_s N',
      sourceRef: 'NCERT Physics XI Ch. 5',
      verificationStatus: 'Verified',
      masteryWeight: 0.82,
      createdAt: now,
    },
    {
      id: 'kg_torque_inertia',
      label: 'Torque & Moment of Inertia',
      subject: 'Physics',
      nodeType: 'concept',
      summary: 'Rotational analogue of Newton Second Law about center of mass or instantaneous axis.',
      formulaLatex: '\\tau_{\\text{cm}} = I_{\\text{cm}}\\alpha',
      sourceRef: 'H.C. Verma Vol. 1 Ch. 10',
      verificationStatus: 'Verified',
      masteryWeight: 0.74,
      createdAt: now,
    },
    {
      id: 'kg_pure_rolling',
      label: 'Pure Rolling on Incline',
      subject: 'Physics',
      nodeType: 'formula',
      summary: 'Coupled translation-rotation with no-slip constraint a = alpha R.',
      formulaLatex: 'a = \\frac{g\\sin\\theta}{1 + I/(mR^2)}',
      sourceRef: 'Irodov Problem 1.262 / HCV Ch. 10',
      verificationStatus: 'Verified',
      masteryWeight: 0.61,
      createdAt: now,
    },
    {
      id: 'kg_am_gm',
      label: 'AM-GM Inequality',
      subject: 'Mathematics',
      nodeType: 'theorem',
      summary: 'For positive reals, arithmetic mean is greater than or equal to geometric mean, with equality iff all terms are equal.',
      formulaLatex: '\\frac{a_1 + \\dots + a_n}{n} \\ge (a_1 \\cdots a_n)^{1/n}',
      sourceRef: 'JEE Advanced Algebra Core',
      verificationStatus: 'Verified',
      masteryWeight: 0.85,
      createdAt: now,
    },
    {
      id: 'kg_atp_legacy',
      label: 'Legacy 38 ATP Claim',
      subject: 'Biology',
      nodeType: 'trap',
      summary: 'Older textbooks state 38 ATP per glucose assuming 3 ATP/NADH and 2 ATP/FADH2.',
      sourceRef: 'Pre-2000 Textbook Convention',
      verificationStatus: 'Disputed',
      masteryWeight: 0.5,
      createdAt: now,
    },
    {
      id: 'kg_atp_modern',
      label: 'Modern 30-32 ATP Stoichiometry',
      subject: 'Biology',
      nodeType: 'concept',
      summary: 'Modern chemiosmotic stoichiometry uses ~2.5 ATP/NADH and ~1.5 ATP/FADH2 giving 30–32 ATP.',
      sourceRef: 'Lehninger Biochemistry / Updated NCERT Notes',
      verificationStatus: 'Verified',
      masteryWeight: 0.88,
      createdAt: now,
    },
  ];

  const edges: KGEdge[] = [
    { id: 'kge_1', fromNodeId: 'kg_vectors', toNodeId: 'kg_newton_friction', edgeType: 'prerequisite', weight: 1, createdAt: now },
    { id: 'kge_2', fromNodeId: 'kg_newton_friction', toNodeId: 'kg_torque_inertia', edgeType: 'prerequisite', weight: 0.9, createdAt: now },
    { id: 'kge_3', fromNodeId: 'kg_torque_inertia', toNodeId: 'kg_pure_rolling', edgeType: 'derivation', weight: 1, note: 'Combine tau = I alpha with a = alpha R', createdAt: now },
    { id: 'kge_4', fromNodeId: 'kg_atp_modern', toNodeId: 'kg_atp_legacy', edgeType: 'contradicts', weight: 1, note: 'Updated P/O ratio (2.5 vs 3.0 per NADH) supersedes legacy 38 ATP total.', createdAt: now },
  ];

  return { memory, nodes, edges };
}
