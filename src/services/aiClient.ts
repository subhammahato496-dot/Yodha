import type { QuestionXRayContent } from '../types/qforge';

export interface AIEnvelope<T> {
  provider: string;
  model: string;
  task_type: string;
  verification_status: 'ai_unverified';
  confidence_note: string;
  created_at: string;
  usage?: {
    prompt_tokens?: number;
    candidates_tokens?: number;
    total_tokens?: number;
  };
  data: T;
}

export interface AIStatusResponse {
  providers: {
    id: string;
    name: string;
    model: string;
    configured: boolean;
    primary: boolean;
  }[];
  usage: {
    total_requests: number;
    total_tokens: number;
  };
}

async function postAI<T>(endpoint: string, payload: Record<string, unknown>): Promise<AIEnvelope<T>> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You are currently offline. AI Intelligence requires an internet connection, while all saved questions and hints remain available offline.');
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error || `AI request failed (${res.status})`);
  }
  return json as AIEnvelope<T>;
}

export async function fetchAIStatus(): Promise<AIStatusResponse> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) throw new Error('Unable to reach AI gateway status endpoint.');
  return res.json();
}

export function requestQuestionXRay(payload: {
  question_text: string;
  subject?: string;
  topic?: string;
  difficulty?: string;
  options?: string[];
}) {
  return postAI<QuestionXRayContent>('/api/ai/xray', payload);
}

export function requestProgressiveHints(payload: {
  question_text: string;
  subject?: string;
  options?: string[];
}) {
  return postAI<{ hints: { level: number; label: string; content: string }[] }>('/api/ai/hints', payload);
}

export interface AISolutionPayload {
  derived_answer: string;
  detailed_derivation: string;
  concept_explanation: string;
  alternative_approach_title: string;
  alternative_approach: string;
  calculation_checks: string;
  common_mistakes: string;
  why_wrong_fails: string;
}

export function requestSolutionAnalysis(payload: {
  question_text: string;
  subject?: string;
  correct_answer?: string;
  options?: string[];
}) {
  return postAI<AISolutionPayload>('/api/ai/solution', payload);
}

export interface AIMistakeDiagnosis {
  suggested_category: string;
  root_cause_diagnosis: string;
  correction_rule: string;
  remedial_drill_prompt: string;
}

export function requestMistakeDiagnosis(payload: {
  question_text: string;
  user_answer: string;
  correct_answer: string;
  rough_notes?: string;
}) {
  return postAI<AIMistakeDiagnosis>('/api/ai/mistake-analysis', payload);
}

export interface AIVariationPayload {
  question_text: string;
  question_type: string;
  difficulty: string;
  options?: string[];
  correct_answer: string;
  twist_explanation: string;
  solution_outline: string;
}

export function requestVariation(payload: {
  question_text: string;
  subject?: string;
  difficulty?: string;
  enrichment_mode?: 'variation' | 'olympiad';
}) {
  return postAI<AIVariationPayload>('/api/ai/variation', payload);
}

export interface AIExtractPayload {
  question_text: string;
  question_type: string;
  options?: string[];
  suggested_subject: string;
  suggested_chapter?: string;
  suggested_topic?: string;
  suggested_difficulty: string;
  detected_answer?: string;
  has_diagram?: boolean;
  diagram_description?: string;
  confidence_score: number;
  uncertainty_notes: string[];
  uncertain_regions?: string[];
}

export function requestMultimodalExtract(payload: {
  image_base64?: string;
  mime_type?: string;
  images?: { base64: string; mime_type: string }[];
  raw_text?: string;
}) {
  return postAI<AIExtractPayload>('/api/ai/extract', payload);
}

export interface AIClassifyPayload {
  subject: string;
  chapter: string;
  topic: string;
  question_type: string;
  difficulty: string;
  reasoning: string;
}

export function requestQuestionClassify(payload: {
  question_text: string;
  options?: string[];
  available_subjects?: string[];
  available_chapters?: string[];
  available_topics?: string[];
}) {
  return postAI<AIClassifyPayload>('/api/ai/classify', payload);
}
