import { GoogleGenAI, Type } from '@google/genai';
import {
  discoverProviderModels,
  getCachedModelCatalogue,
  listPublicProviders,
} from './provider-hub';
import { sanitizeUntrustedDocumentText } from '../src/ecosystem/securityGuard';

export interface AIGatewayEnvelope<T> {
  provider: 'gemini' | 'openai';
  model: string;
  task_type: string;
  verification_status: 'ai_unverified';
  confidence_note: string;
  created_at: string;
  usage: {
    prompt_tokens?: number;
    candidates_tokens?: number;
    total_tokens?: number;
  };
  data: T;
}

const gatewayUsageStats = {
  total_requests: 0,
  total_tokens: 0,
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function resolveDynamicGeminiModel(): Promise<string> {
  const providers = listPublicProviders();
  const geminiProv = providers.find((p) => p.providerType === 'gemini');
  if (geminiProv?.defaultModel) {
    return geminiProv.defaultModel;
  }

  let catalogue = getCachedModelCatalogue().models.filter(
    (m) => m.providerType === 'gemini' && m.isAvailable
  );

  if (catalogue.length === 0 && geminiProv) {
    try {
      await discoverProviderModels(geminiProv.id);
      catalogue = getCachedModelCatalogue().models.filter(
        (m) => m.providerType === 'gemini' && m.isAvailable
      );
    } catch {
      // Handled honestly below without falling back to hardcoded model strings
    }
  }

  const preferred =
    catalogue.find((m) => m.capabilities.structuredOutput === 'supported' && m.capabilities.textGeneration === 'supported') ||
    catalogue.find((m) => m.capabilities.textGeneration === 'supported') ||
    catalogue[0];

  if (!preferred) {
    throw new Error(
      'No live Gemini model discovered for this account. Open External AI Provider Centre and click Refresh Models (zero hardcoded models).'
    );
  }
  return preferred.modelId;
}

export function getGatewayStatus() {
  const providers = listPublicProviders();
  const gemini = providers.find((p) => p.providerType === 'gemini');
  const openai = providers.find((p) => p.providerType === 'openai');
  return {
    providers: [
      {
        id: 'gemini',
        name: 'Google Gemini',
        model: gemini?.defaultModel || 'Dynamic (discover via Provider Centre)',
        configured: Boolean(gemini?.hasApiKey),
        primary: true,
      },
      {
        id: 'openai',
        name: 'OpenAI Adapter',
        model: openai?.defaultModel || 'Dynamic (discover via Provider Centre)',
        configured: Boolean(openai?.hasApiKey),
        primary: false,
      },
    ],
    usage: { ...gatewayUsageStats },
  };
}

function clampString(input: unknown, maxLen = 6000): string {
  if (typeof input !== 'string') return '';
  return sanitizeUntrustedDocumentText(input).trim().slice(0, maxLen);
}

async function callGeminiStructured<T>(params: {
  taskType: string;
  systemInstruction: string;
  contents: string | { parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> };
  responseSchema: Record<string, unknown>;
  confidenceNote: string;
}): Promise<AIGatewayEnvelope<T>> {
  const ai = getGeminiClient();
  const activeModel = await resolveDynamicGeminiModel();
  const response = await ai.models.generateContent({
    model: activeModel,
    contents: params.contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: params.responseSchema as Record<string, unknown>,
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('AI provider returned an empty structured payload.');
  }

  let parsed: T;
  try {
    parsed = JSON.parse(rawText) as T;
  } catch {
    throw new Error('Failed to parse structured JSON output from AI provider.');
  }

  const usageMeta = response.usageMetadata;
  const totalTokens = usageMeta?.totalTokenCount ?? 0;
  gatewayUsageStats.total_requests += 1;
  gatewayUsageStats.total_tokens += totalTokens;

  return {
    provider: 'gemini',
    model: activeModel,
    task_type: params.taskType,
    verification_status: 'ai_unverified',
    confidence_note: params.confidenceNote,
    created_at: new Date().toISOString(),
    usage: {
      prompt_tokens: usageMeta?.promptTokenCount,
      candidates_tokens: usageMeta?.candidatesTokenCount,
      total_tokens: totalTokens,
    },
    data: parsed,
  };
}

export async function runQuestionXRay(body: {
  question_text: string;
  subject?: string;
  topic?: string;
  difficulty?: string;
  options?: string[];
}) {
  const qText = clampString(body.question_text, 4000);
  if (!qText) throw new Error('question_text is required.');

  const prompt = [
    `Subject: ${clampString(body.subject, 80) || 'STEM'}`,
    `Topic: ${clampString(body.topic, 120) || 'General'}`,
    `Difficulty: ${clampString(body.difficulty, 40) || 'Moderate'}`,
    `Question:\n${qText}`,
    Array.isArray(body.options) && body.options.length > 0
      ? `Options:\n${body.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${clampString(o, 300)}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return callGeminiStructured({
    taskType: 'question_xray',
    systemInstruction:
      'You are Q-FORGE Question X-Ray Analyst for JEE Main, JEE Advanced, and Physics Olympiad. Analyze the problem deeply without inventing fake past-year exam references. Use clean LaTeX wrapped in $...$ for math expressions. Return concise, rigorous bullet items.',
    contents: prompt,
    confidenceNote: 'AI-generated conceptual decomposition. Verify all physical and mathematical claims independently.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        core_concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        prerequisite_concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        hidden_observations: { type: Type.ARRAY, items: { type: Type.STRING } },
        mathematical_principles: { type: Type.ARRAY, items: { type: Type.STRING } },
        difficulty_explanation: { type: Type.STRING },
        common_traps: { type: Type.ARRAY, items: { type: Type.STRING } },
        solving_strategy: { type: Type.ARRAY, items: { type: Type.STRING } },
        related_concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        potential_variations: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'core_concepts',
        'prerequisite_concepts',
        'hidden_observations',
        'mathematical_principles',
        'difficulty_explanation',
        'common_traps',
        'solving_strategy',
        'related_concepts',
        'potential_variations',
      ],
    },
  });
}

export async function runProgressiveHints(body: {
  question_text: string;
  subject?: string;
  options?: string[];
}) {
  const qText = clampString(body.question_text, 4000);
  if (!qText) throw new Error('question_text is required.');

  return callGeminiStructured({
    taskType: 'progressive_hints',
    systemInstruction:
      'Generate exactly 4 progressive hints for this JEE / Olympiad problem. Hint 1: identify the relevant concept only (do NOT spoil the formula or answer). Hint 2: suggest a key physical or mathematical observation. Hint 3: outline a clear solving approach. Hint 4: provide the specific penultimate step without stating the final option letter or final numeric answer directly. Use $...$ LaTeX.',
    contents: `Subject: ${clampString(body.subject, 80)}\nQuestion: ${qText}`,
    confidenceNote: 'AI-generated progressive hints — strictly staged from conceptual nudge to penultimate step.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        hints: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              level: { type: Type.INTEGER },
              label: { type: Type.STRING },
              content: { type: Type.STRING },
            },
            required: ['level', 'label', 'content'],
          },
        },
      },
      required: ['hints'],
    },
  });
}

export async function runSolutionAnalysis(body: {
  question_text: string;
  subject?: string;
  correct_answer?: string;
  options?: string[];
}) {
  const qText = clampString(body.question_text, 4000);
  if (!qText) throw new Error('question_text is required.');

  return callGeminiStructured({
    taskType: 'solution_analysis',
    systemInstruction:
      'Provide a thorough, pedagogically rigorous solution analysis for a JEE / Physics Olympiad student. Include step-by-step derivation, an alternative approach (e.g., energy, symmetry, geometric, or limiting-case approach), dimensional/sanity calculation checks, common student mistakes, and why incorrect approaches fail. Use $...$ and $$...$$ LaTeX. Do NOT claim to be an official exam key.',
    contents: `Subject: ${clampString(body.subject, 80)}\nKnown Key (if any): ${clampString(body.correct_answer, 120)}\nQuestion:\n${qText}`,
    confidenceNote: 'AI-generated explanation (Unverified). Review every derivation step before marking verified.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        derived_answer: { type: Type.STRING },
        detailed_derivation: { type: Type.STRING },
        concept_explanation: { type: Type.STRING },
        alternative_approach_title: { type: Type.STRING },
        alternative_approach: { type: Type.STRING },
        calculation_checks: { type: Type.STRING },
        common_mistakes: { type: Type.STRING },
        why_wrong_fails: { type: Type.STRING },
      },
      required: [
        'derived_answer',
        'detailed_derivation',
        'concept_explanation',
        'alternative_approach_title',
        'alternative_approach',
        'calculation_checks',
        'common_mistakes',
        'why_wrong_fails',
      ],
    },
  });
}

export async function runMistakeDiagnosis(body: {
  question_text: string;
  user_answer: string;
  correct_answer: string;
  rough_notes?: string;
}) {
  const qText = clampString(body.question_text, 3000);
  if (!qText) throw new Error('question_text is required.');

  return callGeminiStructured({
    taskType: 'mistake_analysis',
    systemInstruction:
      'Diagnose why a student missed this STEM problem. Classify into one of: Conceptual error, Formula error, Calculation error, Logical error, Interpretation error, Strategy error, Time-management error. Provide specific remediation advice and a targeted drill check.',
    contents: `Question: ${qText}\nCorrect Answer: ${clampString(body.correct_answer, 200)}\nStudent Answer: ${clampString(body.user_answer, 200)}\nStudent Notes: ${clampString(body.rough_notes, 2000)}`,
    confidenceNote: 'AI diagnostic suggestion — confirm accuracy against your actual rough work.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        suggested_category: { type: Type.STRING },
        root_cause_diagnosis: { type: Type.STRING },
        correction_rule: { type: Type.STRING },
        remedial_drill_prompt: { type: Type.STRING },
      },
      required: ['suggested_category', 'root_cause_diagnosis', 'correction_rule', 'remedial_drill_prompt'],
    },
  });
}

export async function runVariationGeneration(body: {
  question_text: string;
  subject?: string;
  difficulty?: string;
  enrichment_mode?: 'variation' | 'olympiad';
}) {
  const qText = clampString(body.question_text, 3500);
  if (!qText) throw new Error('question_text is required.');
  const mode = body.enrichment_mode === 'olympiad' ? 'Olympiad Enrichment' : 'Concept Variation';

  return callGeminiStructured({
    taskType: 'variation_generation',
    systemInstruction:
      `Create one original ${mode} problem inspired by the core principle of the input question. Change the physical/mathematical constraint or add a subtle twist so memorized formulas fail and genuine reasoning is tested. NEVER invent a past examination year or claim it is an official PYQ. Provide clean LaTeX ($...$), answer, and derivation.`,
    contents: `Subject: ${clampString(body.subject, 80)}\nCurrent Difficulty: ${clampString(body.difficulty, 40)}\nBase Question:\n${qText}`,
    confidenceNote: 'AI-generated variation (Unverified). Inspect math and answer key carefully before saving to Question Bank.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        question_text: { type: Type.STRING },
        question_type: { type: Type.STRING },
        difficulty: { type: Type.STRING },
        options: { type: Type.ARRAY, items: { type: Type.STRING } },
        correct_answer: { type: Type.STRING },
        twist_explanation: { type: Type.STRING },
        solution_outline: { type: Type.STRING },
      },
      required: ['question_text', 'question_type', 'difficulty', 'correct_answer', 'twist_explanation', 'solution_outline'],
    },
  });
}

export async function runMultimodalExtract(body: {
  image_base64?: string;
  mime_type?: string;
  images?: { base64: string; mime_type: string }[];
  raw_text?: string;
}) {
  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
  const rawText = clampString(body.raw_text, 12000);
  const imageList: { base64: string; mime_type: string }[] = [];

  if (Array.isArray(body.images) && body.images.length > 0) {
    for (const img of body.images.slice(0, 5)) {
      if (typeof img?.base64 === 'string' && img.base64.trim()) {
        imageList.push({
          base64: img.base64.trim(),
          mime_type: typeof img.mime_type === 'string' ? img.mime_type.trim() : 'image/png',
        });
      }
    }
  } else if (typeof body.image_base64 === 'string' && body.image_base64.trim()) {
    imageList.push({
      base64: body.image_base64.trim(),
      mime_type: typeof body.mime_type === 'string' ? body.mime_type.trim() : 'image/png',
    });
  }

  if (!rawText && imageList.length === 0) {
    throw new Error('Provide either an uploaded file/image or extracted text.');
  }

  let totalB64Len = 0;
  for (const img of imageList) {
    totalB64Len += img.base64.length;
    if (!allowedMimes.has(img.mime_type)) {
      throw new Error('Unsupported file MIME type. Use PNG, JPEG, WEBP, or PDF.');
    }
  }
  if (totalB64Len > 12_000_000) {
    throw new Error('Uploaded files exceed the 9 MB combined server processing limit.');
  }

  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
  for (const img of imageList) {
    parts.push({ inlineData: { mimeType: img.mime_type, data: img.base64 } });
  }
  parts.push({
    text: rawText
      ? `Extract the STEM question and convert all mathematical expressions, fractions, powers, subscripts, superscripts, matrices, vectors, Greek symbols, and chemical equations into faithful LaTeX ($...$). Never alter equations or invent missing text. Report uncertain regions honestly.\n\nSource Text:\n${rawText}`
      : `Extract this printed/handwritten STEM question (across all provided page image(s)) into clean editable text. Preserve fractions, powers, subscripts, superscripts, matrices, vectors, Greek symbols, and chemical equations in faithful LaTeX ($...$). Extract MCQ options if present. Detect whether any diagram/figure exists. Suggest subject, chapter, topic, and difficulty. Report any illegible or uncertain regions honestly in uncertainty_notes and uncertain_regions. NEVER fabricate exam years, book names, or missing text.`,
  });

  return callGeminiStructured({
    taskType: 'ocr_extraction',
    systemInstruction:
      'You are an academic OCR and LaTeX extraction engine for JEE Main, JEE Advanced, and Physics Olympiad. Extract question text faithfully without altering math or inventing missing text. Convert math and chemistry formulas cleanly to LaTeX ($...$). Detect diagrams honestly. Report uncertain symbols/regions explicitly.',
    contents: { parts },
    confidenceNote: 'OCR Draft — Unverified. Human review and editing is mandatory before saving to the Question Bank.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        question_text: { type: Type.STRING },
        question_type: { type: Type.STRING },
        options: { type: Type.ARRAY, items: { type: Type.STRING } },
        suggested_subject: { type: Type.STRING },
        suggested_chapter: { type: Type.STRING },
        suggested_topic: { type: Type.STRING },
        suggested_difficulty: { type: Type.STRING },
        detected_answer: { type: Type.STRING },
        has_diagram: { type: Type.BOOLEAN },
        diagram_description: { type: Type.STRING },
        confidence_score: { type: Type.NUMBER },
        uncertainty_notes: { type: Type.ARRAY, items: { type: Type.STRING } },
        uncertain_regions: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'question_text',
        'question_type',
        'suggested_subject',
        'suggested_difficulty',
        'has_diagram',
        'confidence_score',
        'uncertainty_notes',
      ],
    },
  });
}

export async function runQuestionClassify(body: {
  question_text: string;
  options?: string[];
  available_subjects?: string[];
  available_chapters?: string[];
  available_topics?: string[];
}) {
  const qText = clampString(body.question_text, 4000);
  if (!qText) throw new Error('question_text is required.');

  const prompt = [
    `Question:\n${qText}`,
    Array.isArray(body.options) && body.options.length > 0
      ? `Options:\n${body.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${clampString(o, 250)}`).join('\n')}`
      : '',
    Array.isArray(body.available_chapters) && body.available_chapters.length > 0
      ? `Known Chapters: ${body.available_chapters.slice(0, 40).join(', ')}`
      : '',
    Array.isArray(body.available_topics) && body.available_topics.length > 0
      ? `Known Topics: ${body.available_topics.slice(0, 60).join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return callGeminiStructured({
    taskType: 'question_classification',
    systemInstruction:
      'Classify this STEM question for JEE / Physics Olympiad. Identify Subject (Physics, Chemistry, or Mathematics), best matching Chapter, Topic, Question Type (mcq_single, mcq_multi, numerical, integer, subjective, assertion_reason, match_column), and Difficulty (Foundation, Moderate, Challenging, Olympiad) with concise reasoning. Never invent exam years or book attributions.',
    contents: prompt,
    confidenceNote: 'AI classification suggestion — review before applying.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        subject: { type: Type.STRING },
        chapter: { type: Type.STRING },
        topic: { type: Type.STRING },
        question_type: { type: Type.STRING },
        difficulty: { type: Type.STRING },
        reasoning: { type: Type.STRING },
      },
      required: ['subject', 'chapter', 'topic', 'question_type', 'difficulty', 'reasoning'],
    },
  });
}
