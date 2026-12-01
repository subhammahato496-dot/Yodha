import { computeContentHash, computeTextSimilarity } from '../../engine/dedup';
import type { DifficultyLevel, Question, QuestionType } from '../../types/qforge';
import type {
  DetectedBookHierarchy,
  DocumentPageRecord,
  VerificationAuditEntry,
  VerificationQualityChecks,
  VerificationQueueItem,
  VerificationWorkflowStatus,
} from '../../types/qie';

// ============================================================
// 1. LOCAL OFFLINE SEMANTIC VECTOR EMBEDDING ENGINE (PART 13)
// Deterministic 64-dim hashed TF + char-trigram + JEE concept synonym vectors
// ============================================================

const EMBEDDING_DIMS = 64;

const JEE_SEMANTIC_SYNONYMS: Record<string, string[]> = {
  discriminant: ['roots', 'quadratic', 'real', 'equal', 'complex', 'vieta'],
  quadratic: ['roots', 'discriminant', 'parabola', 'coefficients'],
  rolling: ['torque', 'friction', 'moment', 'inertia', 'incline', 'angular', 'rotation'],
  torque: ['angular', 'rotation', 'moment', 'inertia', 'equilibrium'],
  projectile: ['kinematics', 'trajectory', 'range', 'parabola', 'velocity'],
  work: ['energy', 'conservation', 'kinetic', 'potential', 'power'],
  circular: ['centripetal', 'centrifugal', 'banking', 'angular', 'tension'],
  newton: ['force', 'acceleration', 'friction', 'tension', 'pulley', 'constraint'],
  thermodynamics: ['carnot', 'entropy', 'enthalpy', 'adiabatic', 'isothermal', 'gibbs'],
  kinetics: ['order', 'halflife', 'arrhenius', 'rate', 'decay', 'parallel'],
  redox: ['oxidation', 'reduction', 'stoichiometry', 'balance', 'molar', 'equivalent'],
  electrochemistry: ['nernst', 'cell', 'emf', 'faraday', 'conductance'],
  integral: ['integration', 'definite', 'area', 'calculus', 'antiderivative'],
  derivative: ['differentiation', 'tangent', 'maxima', 'minima', 'calculus'],
  matrix: ['determinant', 'eigenvalue', 'inverse', 'adjoint', 'linear'],
  probability: ['bayes', 'conditional', 'binomial', 'permutation', 'combination'],
  complex: ['argand', 'modulus', 'argument', 'euler', 'demoivre', 'roots'],
  electrostatics: ['gauss', 'flux', 'dipole', 'potential', 'capacitor', 'coulomb'],
  magnetism: ['lorentz', 'biot', 'ampere', 'faraday', 'lenz', 'inductance'],
  optics: ['lens', 'mirror', 'snell', 'interference', 'diffraction', 'ydse'],
  modern: ['photoelectric', 'bohr', 'debroglie', 'nuclear', 'radioactive'],
};

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function computeLocalSemanticEmbedding(text: string, dims = EMBEDDING_DIMS): number[] {
  const vec = new Float64Array(dims);
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return Array.from(vec);

  const tokens = cleaned.split(' ').filter((t) => t.length >= 2);
  for (const tok of tokens) {
    // Word feature
    const hWord = fnv1aHash(`w:${tok}`);
    const signW = (hWord & 1) === 0 ? 1 : -1;
    vec[hWord % dims] += signW * 1.4;

    // Semantic synonym expansion for JEE domain concepts
    const syns = JEE_SEMANTIC_SYNONYMS[tok];
    if (syns) {
      for (const syn of syns) {
        const hSyn = fnv1aHash(`w:${syn}`);
        const signS = (hSyn & 1) === 0 ? 1 : -1;
        vec[hSyn % dims] += signS * 0.72;
      }
    }

    // Character trigrams capture morphological similarity (e.g., differentiate / differentiation)
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        const tri = tok.slice(i, i + 3);
        const hTri = fnv1aHash(`t:${tri}`);
        const signT = (hTri & 1) === 0 ? 1 : -1;
        vec[hTri % dims] += signT * 0.35;
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < dims; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  return Array.from(vec, (v) => Math.round((v / norm) * 10000) / 10000);
}

export function cosineSimilarity(a: number[] | undefined, b: number[] | undefined): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

// ============================================================
// 2. BOOK INTELLIGENCE HIERARCHY EXTRACTOR (PART 7B)
// Preserves original book chapter & exercise numbering — never invents numbering.
// ============================================================

const KNOWN_JEE_BOOKS: {
  pattern: RegExp;
  book_title: string;
  author: string;
  subject: 'Physics' | 'Chemistry' | 'Mathematics' | 'General';
}[] = [
  { pattern: /h\.?\s*c\.?\s*verma|concepts\s+of\s+physics/i, book_title: 'Concepts of Physics', author: 'H.C. Verma', subject: 'Physics' },
  { pattern: /irodov|problems\s+in\s+general\s+physics/i, book_title: 'Problems in General Physics', author: 'I.E. Irodov', subject: 'Physics' },
  { pattern: /krotov|aptitude\s+test\s+problems\s+in\s+physics/i, book_title: 'Aptitude Test Problems in Physics', author: 'S.S. Krotov', subject: 'Physics' },
  { pattern: /pathfinder.*physics|arvind\s+tiwari/i, book_title: 'Pathfinder for Olympiad and JEE Advanced Physics', author: 'Arvind Tiwari & Sachin Singh', subject: 'Physics' },
  { pattern: /d\.?\s*c\.?\s*pandey|understanding\s+physics/i, book_title: 'Understanding Physics', author: 'D.C. Pandey', subject: 'Physics' },
  { pattern: /cengage.*physics|b\.?\s*m\.?\s*sharma/i, book_title: 'Cengage Physics Series', author: 'B.M. Sharma', subject: 'Physics' },
  { pattern: /cengage.*math|g\.?\s*tewani/i, book_title: 'Cengage Mathematics Series', author: 'G. Tewani', subject: 'Mathematics' },
  { pattern: /black\s+book|vikas\s+gupta/i, book_title: 'Advanced Problems in Mathematics (Black Book)', author: 'Vikas Gupta & Pankaj Joshi', subject: 'Mathematics' },
  { pattern: /sl\s*loney|s\.?\s*l\.?\s*loney/i, book_title: 'Plane Trigonometry / Coordinate Geometry', author: 'S.L. Loney', subject: 'Mathematics' },
  { pattern: /m\.?\s*s\.?\s*chouhan|ms\s+chauhan/i, book_title: 'Advanced Problems in Organic Chemistry', author: 'M.S. Chouhan', subject: 'Chemistry' },
  { pattern: /narendra\s+awasthi|n\.?\s*avasthi/i, book_title: 'Problems in Physical Chemistry', author: 'Narendra Awasthi', subject: 'Chemistry' },
  { pattern: /p\.?\s*bahadur/i, book_title: 'Numerical Chemistry', author: 'P. Bahadur', subject: 'Chemistry' },
  { pattern: /j\.?\s*d\.?\s*lee/i, book_title: 'Concise Inorganic Chemistry', author: 'J.D. Lee', subject: 'Chemistry' },
  { pattern: /ncert/i, book_title: 'NCERT Textbook', author: 'NCERT', subject: 'General' },
];

export function detectBookHierarchy(filename: string, rawText: string): DetectedBookHierarchy {
  const sample = `${filename}\n${rawText.slice(0, 4500)}`;
  const needsReview: string[] = [];

  let matchedBook: (typeof KNOWN_JEE_BOOKS)[number] | undefined;
  for (const entry of KNOWN_JEE_BOOKS) {
    if (entry.pattern.test(sample)) {
      matchedBook = entry;
      break;
    }
  }

  const subjectClassification = classifyAcademicText(sample);
  const subject: DetectedBookHierarchy['subject'] =
    matchedBook && matchedBook.subject !== 'General'
      ? matchedBook.subject
      : subjectClassification.confidence_estimate >= 45
        ? subjectClassification.subject
        : 'General';

  if (subject === 'General') {
    needsReview.push('subject');
  }

  // Book title
  const cleanFileTitle = filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const bookTitle = matchedBook?.book_title || cleanFileTitle || 'Untitled Study Document';

  // Author detection
  let author = matchedBook?.author || '';
  if (!author) {
    const authorMatch = sample.match(/(?:author|by)\s*[:\-]\s*([A-Z][a-zA-Z.\s&]{2,48})/i);
    if (authorMatch?.[1]) {
      author = authorMatch[1].trim().replace(/[.,;]+$/, '');
    } else {
      author = 'Unknown (Needs Review)';
      needsReview.push('author');
    }
  }

  // Preserve original Edition, Volume, Chapter, Exercise, Section (never invent numbers)
  const editionMatch = sample.match(/\b(\d+(?:st|nd|rd|th)\s+edition|edition\s*[:#]?\s*\d{1,4})\b/i);
  const volumeMatch = sample.match(/\b((?:volume|vol\.?)\s*(?:[IVX]+|\d+))\b/i);
  const chapterMatch = sample.match(
    /(?:^|\n)\s*(?:#{1,3}\s*)?((?:chapter|ch\.?|unit)\s*\d+[a-z]?(?:\s*[:\-–]\s*[^\n]{2,70})?)/i
  );
  const exerciseMatch = sample.match(
    /\b((?:exercise|ex\.?|level|part|solved\s+examples?|practice\s+set)\s*[\dIVX]+(?:[.\-]\d+)?[A-Za-z]?)\b/i
  );
  const sectionMatch = sample.match(
    /(?:^|\n)\s*(?:section\s*[\d.]+(?:\s*[:\-–]\s*[^\n]{2,60})?)/i
  );

  if (!chapterMatch) {
    needsReview.push('chapter');
  }

  const confidence = Math.min(
    96,
    Math.max(
      35,
      45 +
        (matchedBook ? 24 : 0) +
        (subject !== 'General' ? 12 : 0) +
        (chapterMatch ? 10 : 0) +
        (exerciseMatch ? 5 : 0)
    )
  );

  return {
    subject,
    book_title: bookTitle,
    author,
    edition: editionMatch?.[1]?.trim(),
    volume: volumeMatch?.[1]?.trim(),
    chapter: chapterMatch?.[1]?.trim(),
    exercise: exerciseMatch?.[1]?.trim(),
    section: sectionMatch?.[0]?.trim(),
    needs_review_fields: needsReview,
    confidence_estimate: confidence,
  };
}

// ============================================================
// 3. AUTOMATIC SUBJECT, CHAPTER, TOPIC, SUBTOPIC & MULTI-CONCEPT CLASSIFIER (PART 7C & 8E)
// Allows ONE question to connect to MULTIPLE concepts — never forces single-concept tagging.
// ============================================================

interface TaxonomyRule {
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic: string;
  concept: string;
  keywords: string[];
}

const JEE_TAXONOMY_RULES: TaxonomyRule[] = [
  // Mathematics
  {
    subject: 'Mathematics',
    chapter: 'Quadratic Equations',
    topic: 'Nature of Roots',
    subtopic: 'Discriminant & Real/Equal Roots',
    concept: 'Discriminant',
    keywords: ['discriminant', 'b^2 - 4ac', 'real roots', 'equal roots', 'distinct roots', 'complex roots', 'quadratic'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Quadratic Equations',
    topic: 'Relations Between Roots and Coefficients',
    subtopic: 'Symmetric Functions of Roots',
    concept: "Vieta's Formulas",
    keywords: ['sum of roots', 'product of roots', 'alpha + beta', 'alpha*beta', 'vieta', 'roots and coefficients', 'formation of quadratic'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Calculus',
    topic: 'Definite Integration',
    subtopic: 'Properties & Fundamental Theorem',
    concept: 'Definite Integrals',
    keywords: ['integrate', 'integral', 'definite integral', 'dx', 'king property', 'leibniz', 'area under curve'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Calculus',
    topic: 'Differential Calculus',
    subtopic: 'Limits, Continuity & Maxima-Minima',
    concept: 'Derivatives & Optimization',
    keywords: ['derivative', 'differentiate', 'dy/dx', 'limit', 'l hospital', 'maxima', 'minima', 'tangent', 'normal', 'monotonic'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Complex Numbers',
    topic: 'Argand Plane & Geometry',
    subtopic: 'Modulus, Argument & De Moivre Theorem',
    concept: 'Complex Numbers',
    keywords: ['complex number', 'argand', 'modulus', 'iota', 'de moivre', 'cube root of unity', 'omega'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Matrices & Determinants',
    topic: 'Linear Systems & Properties',
    subtopic: 'Adjoint, Inverse & Cramer Rule',
    concept: 'Matrices & Determinants',
    keywords: ['matrix', 'matrices', 'determinant', 'adjoint', 'singular', 'eigenvalue', 'cayley'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Probability & Combinatorics',
    topic: 'Conditional Probability & Bayes Theorem',
    subtopic: 'Permutations, Combinations & Distributions',
    concept: 'Probability Theory',
    keywords: ['probability', 'bayes', 'conditional', 'binomial distribution', 'permutation', 'combination', 'dice', 'urn'],
  },
  {
    subject: 'Mathematics',
    chapter: 'Coordinate Geometry',
    topic: 'Conic Sections & Straight Lines',
    subtopic: 'Circle, Parabola, Ellipse & Hyperbola',
    concept: 'Conic Sections',
    keywords: ['parabola', 'ellipse', 'hyperbola', 'eccentricity', 'focus', 'directrix', 'circle', 'chord of contact'],
  },
  // Physics
  {
    subject: 'Physics',
    chapter: 'Rotational Mechanics',
    topic: 'Rolling Motion & Torque',
    subtopic: 'Pure Rolling on Incline & Friction',
    concept: 'Rolling Without Slipping',
    keywords: ['rolls without slipping', 'pure rolling', 'moment of inertia', 'torque', 'angular momentum', 'solid sphere', 'cylinder', 'rigid body'],
  },
  {
    subject: 'Physics',
    chapter: 'Laws of Motion',
    topic: "Newton's Laws & Friction",
    subtopic: 'Constraint Relations & Wedge-Block Systems',
    concept: "Newton's Laws of Motion",
    keywords: ['newton', 'incline', 'pulley', 'tension', 'normal reaction', 'static friction', 'kinetic friction', 'wedge', 'acceleration'],
  },
  {
    subject: 'Physics',
    chapter: 'Work, Energy & Power',
    topic: 'Work-Energy Theorem',
    subtopic: 'Conservation of Mechanical Energy & Potential',
    concept: 'Work-Energy Theorem',
    keywords: ['work-energy', 'work energy', 'kinetic energy', 'potential energy', 'conservation of energy', 'spring', 'power'],
  },
  {
    subject: 'Physics',
    chapter: 'Circular Motion',
    topic: 'Centripetal Dynamics',
    subtopic: 'Vertical Circular Motion & Banking',
    concept: 'Circular Motion',
    keywords: ['circular motion', 'centripetal', 'vertical circle', 'angular velocity', 'banking', 'loop the loop'],
  },
  {
    subject: 'Physics',
    chapter: 'Kinematics',
    topic: 'Projectile & Relative Motion',
    subtopic: 'Range, Time of Flight & Trajectory',
    concept: 'Projectile Motion',
    keywords: ['projectile', 'trajectory', 'horizontal range', 'time of flight', 'relative velocity', 'river boat'],
  },
  {
    subject: 'Physics',
    chapter: 'Electrostatics & Capacitance',
    topic: "Gauss's Law & Electric Potential",
    subtopic: 'Flux, Dipoles & Dielectric Capacitors',
    concept: 'Electrostatics',
    keywords: ['gauss', 'electric field', 'electric flux', 'capacitor', 'dielectric', 'electrostatic', 'dipole', 'coulomb'],
  },
  {
    subject: 'Physics',
    chapter: 'Electromagnetism',
    topic: 'Magnetic Force & EMI',
    subtopic: 'Lorentz Force, Faraday & Lenz Law',
    concept: 'Electromagnetic Induction',
    keywords: ['magnetic field', 'lorentz', 'faraday', 'lenz', 'inductance', 'solenoid', 'biot-savart', 'ampere', 'emf'],
  },
  {
    subject: 'Physics',
    chapter: 'Thermodynamics & KTG',
    topic: 'Laws of Thermodynamics & Carnot Engine',
    subtopic: 'Adiabatic, Isothermal & Heat Engines',
    concept: 'Thermodynamic Processes',
    keywords: ['carnot', 'adiabatic', 'isothermal', 'ideal gas', 'heat engine', 'efficiency', 'molar heat capacity', 'kelvin'],
  },
  {
    subject: 'Physics',
    chapter: 'Modern Physics',
    topic: 'Photoelectric Effect & Atomic Structure',
    subtopic: 'Stopping Potential, Bohr Model & Nuclear Decay',
    concept: 'Quantum & Nuclear Physics',
    keywords: ['photoelectric', 'work function', 'stopping potential', 'de broglie', 'bohr', 'binding energy', 'radioactive'],
  },
  // Chemistry
  {
    subject: 'Chemistry',
    chapter: 'Chemical Kinetics',
    topic: 'Order of Reaction & Parallel Paths',
    subtopic: 'Half-Life, Arrhenius & Rate Laws',
    concept: 'Chemical Kinetics',
    keywords: ['first-order', 'first order', 'half-life', 'half life', 'rate constant', 'arrhenius', 'activation energy', 'parallel reaction', 'kinetics'],
  },
  {
    subject: 'Chemistry',
    chapter: 'Redox & Stoichiometry',
    topic: 'Balancing Redox Reactions',
    subtopic: 'Oxidation Number, Equivalents & Mole Concept',
    concept: 'Redox Stoichiometry',
    keywords: ['kmno4', 'redox', 'oxidation', 'reduction', 'molarity', 'molality', 'stoichiometry', 'limiting reagent', 'equivalent weight'],
  },
  {
    subject: 'Chemistry',
    chapter: 'Chemical Thermodynamics',
    topic: 'Enthalpy, Entropy & Gibbs Free Energy',
    subtopic: 'Spontaneity & Equilibrium Constant',
    concept: 'Chemical Thermodynamics',
    keywords: ['gibbs', 'enthalpy', 'entropy', 'hess law', 'delta g', 'delta h', 'spontaneous', 'bond energy'],
  },
  {
    subject: 'Chemistry',
    chapter: 'Electrochemistry',
    topic: 'Nernst Equation & Conductance',
    subtopic: 'Cell Potential & Faraday Electrolysis',
    concept: 'Electrochemistry',
    keywords: ['nernst', 'electrode potential', 'galvanic', 'electrolysis', 'kohlrausch', 'cell emf'],
  },
  {
    subject: 'Chemistry',
    chapter: 'Chemical & Ionic Equilibrium',
    topic: 'Acids, Bases, Buffers & Solubility',
    subtopic: 'pH, Ka/Kb, Buffer & Ksp Calculations',
    concept: 'Ionic Equilibrium',
    keywords: ['ph', 'pka', 'buffer', 'ksp', 'solubility product', 'le chatelier', 'equilibrium constant', 'hydrolysis'],
  },
  {
    subject: 'Chemistry',
    chapter: 'Organic Chemistry',
    topic: 'Reaction Mechanisms & Stereochemistry',
    subtopic: 'SN1/SN2, E1/E2, Aldol & Rearrangements',
    concept: 'Organic Reaction Mechanisms',
    keywords: ['carbocation', 'sn1', 'sn2', 'aldol', 'cannizzaro', 'grignard', 'enantiomer', 'stereoisomer', 'aromatic', 'electrophilic'],
  },
];

export interface AcademicClassificationResult {
  subject: 'Physics' | 'Chemistry' | 'Mathematics';
  chapter: string;
  topic: string;
  subtopic: string;
  concept_tags: string[];
  difficulty: DifficultyLevel;
  question_type: QuestionType;
  confidence_estimate: number;
}

export function classifyAcademicText(
  text: string,
  subjectHint?: 'Physics' | 'Chemistry' | 'Mathematics'
): AcademicClassificationResult {
  const lower = text.toLowerCase();
  const scored: { rule: TaxonomyRule; score: number }[] = [];

  for (const rule of JEE_TAXONOMY_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(' ') ? 3.5 : 2;
      }
    }
    if (subjectHint && rule.subject === subjectHint && score > 0) {
      score += 1.5;
    }
    if (score > 0) {
      scored.push({ rule, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const primary = scored[0]?.rule;
  const subject: 'Physics' | 'Chemistry' | 'Mathematics' =
    primary?.subject ?? subjectHint ?? 'Physics';

  // Multi-concept tagging: collect ALL matching concepts in the winning subject (or cross-subject if strong)
  const conceptTags = Array.from(
    new Set(
      scored
        .filter((s) => s.rule.subject === subject || s.score >= 4)
        .slice(0, 5)
        .map((s) => s.rule.concept)
    )
  );
  if (conceptTags.length === 0) {
    conceptTags.push(`${subject} Core Concept`);
  }

  // Detect question type
  let questionType: QuestionType = 'numerical';
  if (/multiple\s+correct|more\s+than\s+one/i.test(text)) {
    questionType = 'mcq_multi';
  } else if (/\(A\)[\s\S]+\(B\)[\s\S]+\(C\)/i.test(text) || /\n\s*A\.\s+[\s\S]+\n\s*B\.\s+/i.test(text)) {
    questionType = 'mcq_single';
  } else if (/assertion[\s\S]+reason/i.test(text)) {
    questionType = 'assertion_reason';
  } else if (/match\s+the\s+column|list\s+i[\s\S]+list\s+ii/i.test(text)) {
    questionType = 'match_column';
  } else if (/integer\s+type|nearest\s+integer/i.test(text)) {
    questionType = 'integer';
  } else if (/prove\s+that|show\s+that|derive/i.test(text)) {
    questionType = 'subjective';
  }

  // Difficulty estimate
  let difficulty: DifficultyLevel = 'Moderate';
  if (/olympiad|irodov|krotov|pathfinder|inpho|ipho/i.test(text)) {
    difficulty = 'Olympiad';
  } else if (/jee\s+advanced|more\s+than\s+one|multi-concept|prove\s+that/i.test(text) || conceptTags.length >= 3) {
    difficulty = 'Challenging';
  } else if (/ncert|basic|foundation|define/i.test(text)) {
    difficulty = 'Foundation';
  }

  const topScore = scored[0]?.score ?? 0;
  const confidence = topScore >= 6 ? 88 : topScore >= 3.5 ? 76 : topScore > 0 ? 62 : 38;

  return {
    subject,
    chapter: primary?.chapter ?? 'General (Needs Review)',
    topic: primary?.topic ?? 'Unclassified Topic',
    subtopic: primary?.subtopic ?? 'Needs Review',
    concept_tags: conceptTags,
    difficulty,
    question_type: questionType,
    confidence_estimate: confidence,
  };
}

// ============================================================
// 4. PYQ METADATA DETECTOR (PART 8A–D)
// Strictly detects explicit PYQ tags from text — NEVER fabricates exam years.
// ============================================================

export interface DetectedPyqMetadata {
  is_pyq: boolean;
  pyq_exam?: 'JEE Main' | 'JEE Advanced' | 'Physics Olympiad';
  pyq_year?: number | null;
  pyq_session?: string;
  pyq_shift?: string;
  pyq_paper?: string;
  pyq_question_number?: string;
}

export function detectPyqMetadata(text: string): DetectedPyqMetadata {
  const advMatch = text.match(/\b(JEE\s+Adv(?:anced)?|IIT[\s-]JEE)\b[^\n]{0,45}?\b(19\d{2}|20[0-2]\d)\b/i);
  const mainMatch = text.match(/\b(JEE\s+Main(?:s)?)\b[^\n]{0,55}?\b(20[1-2]\d)\b/i);
  const olyMatch = text.match(/\b(INPhO|IPhO|Physics\s+Olympiad)\b[^\n]{0,40}?\b(19\d{2}|20[0-2]\d)\b/i);

  if (!advMatch && !mainMatch && !olyMatch) {
    return { is_pyq: false };
  }

  let pyq_exam: DetectedPyqMetadata['pyq_exam'] = 'JEE Main';
  let pyq_year: number | null = null;
  if (advMatch) {
    pyq_exam = 'JEE Advanced';
    pyq_year = Number(advMatch[2]);
  } else if (mainMatch) {
    pyq_exam = 'JEE Main';
    pyq_year = Number(mainMatch[2]);
  } else if (olyMatch) {
    pyq_exam = 'Physics Olympiad';
    pyq_year = Number(olyMatch[2]);
  }

  const sessionMatch = text.match(/\b((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?)\s*(?:\d{1,2})?(?:\s+Session)?|Session\s*[12])\b/i);
  const shiftMatch = text.match(/\b(Shift\s*[12]|Morning\s+Shift|Evening\s+Shift)\b/i);
  const paperMatch = text.match(/\b(Paper\s*[12])\b/i);
  const qNumMatch = text.match(/\b(?:Q\.?\s*No\.?|Question\s*#?)\s*(\d+[a-z]?)\b/i);

  return {
    is_pyq: true,
    pyq_exam,
    pyq_year,
    pyq_session: sessionMatch?.[1]?.trim(),
    pyq_shift: shiftMatch?.[1]?.trim(),
    pyq_paper: paperMatch?.[1]?.trim(),
    pyq_question_number: qNumMatch?.[1]?.trim(),
  };
}

// ============================================================
// 5. DOCUMENT SEGMENTER, QUALITY CHECKER & VERIFICATION QUEUE BUILDER (PART 9 & 11)
// ============================================================

export function extractAcademicItemsFromDocument(params: {
  documentId: string;
  documentName: string;
  hierarchy: DetectedBookHierarchy;
  pages: DocumentPageRecord[];
  existingQuestions: Pick<Question, 'code' | 'question_text' | 'content_hash'>[];
  existingQueueHashes?: Set<string>;
}): VerificationQueueItem[] {
  const { documentId, documentName, hierarchy, pages, existingQuestions, existingQueueHashes } = params;
  const now = new Date().toISOString();
  const items: VerificationQueueItem[] = [];
  const seenHashes = new Set<string>(existingQueueHashes ?? []);

  let activeChapter = hierarchy.chapter;
  let activeExercise = hierarchy.exercise;
  let activeSection = hierarchy.section;

  for (const page of pages) {
    const rawPage = page.text.replace(/\r\n/g, '\n').trim();
    if (!rawPage) {
      // Scanned page with no text layer: create explicit Needs Review item linked to image
      if (page.is_scanned_candidate) {
        const placeholderText = `[Scanned Page ${page.page_number} from ${documentName} — OCR extraction required before verification]`;
        items.push({
          id: `vq_${documentId}_p${page.page_number}_scan`,
          document_id: documentId,
          document_name: documentName,
          item_kind: 'question',
          status: 'Needs Review',
          confidence_estimate: 25,
          subject: hierarchy.subject === 'General' ? 'Physics' : hierarchy.subject,
          chapter: activeChapter || 'Needs Review',
          topic: 'Scanned Page Pending OCR',
          subtopic: 'Needs Review',
          concept_tags: ['Scanned OCR Pending'],
          difficulty: 'Moderate',
          question_type: 'image_based',
          statement: placeholderText,
          book_title: hierarchy.book_title,
          author: hierarchy.author,
          edition: hierarchy.edition,
          volume: hierarchy.volume,
          book_chapter: activeChapter,
          exercise: activeExercise,
          section: activeSection,
          page_number: page.page_number,
          is_pyq: false,
          source_excerpt: placeholderText,
          source_image_data_url: page.preview_data_url,
          ocr_uncertain: true,
          content_hash: computeContentHash(`${documentId}_p${page.page_number}`),
          quality_checks: {
            ocr_accuracy: 'needs_review',
            math_notation: 'warning',
            subject_classification: 'needs_review',
            chapter_classification: 'needs_review',
            source_metadata: hierarchy.needs_review_fields.length > 0 ? 'needs_review' : 'pass',
            pyq_metadata: 'not_pyq',
            unit_consistency: 'warning',
            duplicate_status: 'unique',
            notes: ['Low or zero embedded text layer detected — original page image preserved for OCR/manual review.'],
          },
          audit_history: [
            {
              timestamp: now,
              actor: 'YODHA Engine',
              action: 'Queued Scanned Page',
              changes_summary: `Page ${page.page_number} flagged as scanned image candidate; no text fabricated.`,
            },
          ],
          created_at: now,
          updated_at: now,
        });
      }
      continue;
    }

    // Track original chapter/exercise headings as we walk pages
    const chapHit = rawPage.match(/(?:^|\n)\s*(?:#{1,3}\s*)?((?:chapter|ch\.?|unit)\s*\d+[a-z]?(?:\s*[:\-–]\s*[^\n]{2,70})?)/i);
    if (chapHit?.[1]) activeChapter = chapHit[1].trim();
    const exHit = rawPage.match(/\b((?:exercise|ex\.?|level|solved\s+examples?)\s*[\dIVX]+(?:[.\-]\d+)?[A-Za-z]?)\b/i);
    if (exHit?.[1]) activeExercise = exHit[1].trim();
    const secHit = rawPage.match(/(?:^|\n)\s*(section\s*[\d.]+(?:\s*[:\-–]\s*[^\n]{2,60})?)/i);
    if (secHit?.[1]) activeSection = secHit[1].trim();

    // Split page into candidate blocks by numbered questions (Q1., Q.1, 1., Problem 1:) or Concept/Theorem headers
    const rawBlocks = rawPage
      .split(/(?=(?:^|\n)\s*(?:Q\.?\s*\d+[.)\s:]|Question\s+\d+[.):\s]|Problem\s+\d+[.):\s]|\d{1,3}[.)]\s+[A-Z($]|Concept\s*:|Definition\s*:|Theorem\s*:))/i)
      .map((b) => b.trim())
      .filter((b) => b.length >= 24);

    const hasExplicitItemBlock = rawBlocks.some((b) =>
      /^(?:Q\.?\s*\d+[.)\s:]|Question\s+\d+[.):\s]|Problem\s+\d+[.):\s]|\d{1,3}[.)]\s+[A-Z($]|Concept\s*:|Definition\s*:|Theorem\s*:)/i.test(b)
    );

    const blocks = rawBlocks.filter((b) => {
      if (!hasExplicitItemBlock) return true;
      const startsLikeItem = /^(?:Q\.?\s*\d+[.)\s:]|Question\s+\d+[.):\s]|Problem\s+\d+[.):\s]|\d{1,3}[.)]\s+[A-Z($]|Concept\s*:|Definition\s*:|Theorem\s*:)/i.test(b);
      if (startsLikeItem) return true;
      // Drop pure book/chapter/exercise heading preambles when numbered questions follow on the same page
      const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
      const looksLikeHeadingPreamble =
        lines.length <= 7 &&
        lines.every((l) => l.length <= 75) &&
        !/(?:find|calculate|determine|prove|show|solve|\?|\(A\))/i.test(b);
      return !looksLikeHeadingPreamble;
    });

    const candidateBlocks = blocks.length > 0 ? blocks : [rawPage];

    candidateBlocks.forEach((block, idx) => {
      // Skip pure TOC / tiny header blocks
      if (block.length < 28 && !/[?=]/.test(block)) return;

      const isConcept = /^(?:concept|definition|theorem|law|principle)\s*[:\-]/i.test(block) ||
        (!/(?:find|calculate|determine|prove|show|solve|what\s+is|\(A\)|\?)/i.test(block) &&
          /(?:defined\s+as|states\s+that|theorem|formula|principle)/i.test(block));

      const qNumMatch = block.match(/^(?:Q\.?\s*|Question\s+|Problem\s+)?(\d{1,3})[.):]/i);
      const questionNumber = qNumMatch?.[1];

      // Extract answer line if present without modifying statement
      const ansMatch = block.match(/(?:^|\n)\s*(?:Ans(?:wer)?|Key)\s*[:\-]\s*([^\n]{1,60})/i);
      const answer = ansMatch?.[1]?.trim();

      // Extract options (A)...(D) if present
      const optMatches = Array.from(block.matchAll(/\(([A-D])\)\s*([^\n(]{1,120})/g)).map(
        (m) => `(${m[1]}) ${m[2].trim()}`
      );

      const statementClean = block
        .replace(/(?:^|\n)\s*(?:Ans(?:wer)?|Key)\s*[:\-]\s*[^\n]+/i, '')
        .trim();

      const bodyForHash = statementClean
        .replace(/^(?:Q\.?\s*|Question\s+|Problem\s+)?\d{1,3}[.):]\s*/i, '')
        .trim();

      const subjectHint = hierarchy.subject === 'General' ? undefined : hierarchy.subject;
      const cls = classifyAcademicText(statementClean, subjectHint);
      const pyq = detectPyqMetadata(block);
      const contentHash = computeContentHash(bodyForHash || statementClean);

      // Duplicate detection against existing Question Bank & already-seen items in this batch
      // NEVER merges different questions merely because wording is similar!
      let duplicateStatus: VerificationQualityChecks['duplicate_status'] = 'unique';
      let duplicateCode: string | undefined;
      let duplicateSimPct: number | undefined;

      const exactBankMatch = existingQuestions.find((q) => q.content_hash === contentHash);
      if (exactBankMatch || seenHashes.has(contentHash)) {
        duplicateStatus = 'exact_duplicate';
        duplicateCode = exactBankMatch?.code ?? 'Batch Duplicate';
        duplicateSimPct = 100;
      } else {
        for (const q of existingQuestions) {
          const sim = computeTextSimilarity(statementClean, q.question_text);
          if (sim >= 0.78 && (!duplicateSimPct || Math.round(sim * 100) > duplicateSimPct)) {
            duplicateStatus = 'near_duplicate';
            duplicateCode = q.code;
            duplicateSimPct = Math.round(sim * 100);
          }
        }
      }
      seenHashes.add(contentHash);

      const hasSuspiciousOcrArtifacts = /[□▯]|\?\?\?|[^\x00-\x7F]{5,}/.test(statementClean) && !/[\u0900-\u097FαβγδεθλμπρστωφψΩ°±×÷≤≥≠≈∞∫√∑]/.test(statementClean);
      const hasUnbalancedLatex = (statementClean.match(/\$/g)?.length ?? 0) % 2 !== 0;

      const notes: string[] = [];
      if (hasSuspiciousOcrArtifacts) notes.push('Possible OCR symbol noise detected — inspect original source page.');
      if (hasUnbalancedLatex) notes.push('Unbalanced LaTeX $ delimiter — verify mathematical notation.');
      if (cls.confidence_estimate < 65) notes.push('Low classification confidence — verify subject/chapter/topic.');
      if (duplicateStatus === 'exact_duplicate') notes.push(`Exact hash match with ${duplicateCode}.`);
      if (duplicateStatus === 'near_duplicate') {
        notes.push(`Near-similar wording (${duplicateSimPct}%) to ${duplicateCode} — kept separate for manual review (never auto-merged).`);
      }

      const qualityChecks: VerificationQualityChecks = {
        ocr_accuracy: page.is_scanned_candidate || hasSuspiciousOcrArtifacts ? 'needs_review' : 'pass',
        math_notation: hasUnbalancedLatex ? 'warning' : 'pass',
        subject_classification: cls.confidence_estimate >= 60 ? 'pass' : 'needs_review',
        chapter_classification: cls.chapter.includes('Needs Review') ? 'needs_review' : 'pass',
        source_metadata: hierarchy.needs_review_fields.length > 0 ? 'needs_review' : 'pass',
        pyq_metadata: pyq.is_pyq ? 'detected' : 'not_pyq',
        unit_consistency: /\d/.test(statementClean) && !/(m\/s|kg|N|J|K|mol|Hz|Ω|V|A|cm|mm|km|s|rad|°|degree|dimensionless)/i.test(statementClean) && cls.subject === 'Physics'
          ? 'warning'
          : 'pass',
        duplicate_status: duplicateStatus,
        notes,
      };

      let status: VerificationWorkflowStatus = 'AI Classified';
      if (duplicateStatus === 'exact_duplicate') {
        status = 'Duplicate';
      } else if (
        qualityChecks.ocr_accuracy === 'needs_review' ||
        qualityChecks.subject_classification === 'needs_review' ||
        qualityChecks.chapter_classification === 'needs_review' ||
        duplicateStatus === 'near_duplicate'
      ) {
        status = 'Needs Review';
      }

      items.push({
        id: `vq_${documentId}_p${page.page_number}_${idx + 1}`,
        document_id: documentId,
        document_name: documentName,
        item_kind: isConcept ? 'concept' : 'question',
        status,
        confidence_estimate: cls.confidence_estimate,
        subject: cls.subject,
        chapter: cls.chapter,
        topic: cls.topic,
        subtopic: cls.subtopic,
        concept_tags: cls.concept_tags,
        difficulty: cls.difficulty,
        question_type: cls.question_type,
        statement: statementClean,
        options: optMatches.length >= 2 ? optMatches : undefined,
        answer,
        book_title: hierarchy.book_title,
        author: hierarchy.author,
        edition: hierarchy.edition,
        volume: hierarchy.volume,
        book_chapter: activeChapter,
        exercise: activeExercise,
        section: activeSection,
        page_number: page.page_number,
        question_number: questionNumber,
        is_pyq: pyq.is_pyq,
        pyq_exam: pyq.pyq_exam,
        pyq_year: pyq.pyq_year,
        pyq_session: pyq.pyq_session,
        pyq_shift: pyq.pyq_shift,
        pyq_paper: pyq.pyq_paper,
        pyq_question_number: pyq.pyq_question_number ?? questionNumber,
        source_excerpt: block.slice(0, 600),
        source_image_data_url: page.preview_data_url,
        ocr_uncertain: qualityChecks.ocr_accuracy === 'needs_review' || hasUnbalancedLatex,
        content_hash: contentHash,
        duplicate_of_code: duplicateCode,
        duplicate_similarity_pct: duplicateSimPct,
        quality_checks: qualityChecks,
        audit_history: [
          {
            timestamp: now,
            actor: 'YODHA Engine',
            action: `Initial ${status}`,
            changes_summary: `Extracted from Page ${page.page_number} · Classified as ${cls.subject} / ${cls.chapter} (${cls.confidence_estimate}% estimate) · Tags: ${cls.concept_tags.join(', ')}`,
          },
        ],
        created_at: now,
        updated_at: now,
      });
    });
  }

  return items;
}

export function applyVerificationEdit(
  item: VerificationQueueItem,
  patch: Partial<VerificationQueueItem>,
  actionLabel: string,
  summary: string
): VerificationQueueItem {
  const now = new Date().toISOString();
  const entry: VerificationAuditEntry = {
    timestamp: now,
    actor: 'User',
    action: actionLabel,
    changes_summary: summary,
  };
  return {
    ...item,
    ...patch,
    content_hash: patch.statement ? computeContentHash(patch.statement) : item.content_hash,
    audit_history: [entry, ...item.audit_history],
    updated_at: now,
  };
}
