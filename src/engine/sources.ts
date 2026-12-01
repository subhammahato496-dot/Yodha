import type { Question, SourceClassification, SourceRecord } from '../types/qforge';

export interface SourcePreset {
  id: SourceClassification;
  label: string;
  defaultSourceType: SourceRecord['source_type'];
  defaultBookName?: string;
  defaultAuthor?: string;
  isPyq: boolean;
  isBook: boolean;
}

export const SOURCE_CLASSIFICATION_PRESETS: SourcePreset[] = [
  { id: 'jee_main_pyq', label: 'JEE Main PYQ', defaultSourceType: 'official_exam', isPyq: true, isBook: false },
  { id: 'jee_advanced_pyq', label: 'JEE Advanced PYQ', defaultSourceType: 'official_exam', isPyq: true, isBook: false },
  { id: 'physics_olympiad', label: 'Physics Olympiad', defaultSourceType: 'official_exam', isPyq: true, isBook: false },
  { id: 'normal_practice', label: 'Normal Practice Question', defaultSourceType: 'practice_set', isPyq: false, isBook: false },
  { id: 'allen_module', label: 'ALLEN Module', defaultSourceType: 'coaching_module', defaultBookName: 'ALLEN Module', defaultAuthor: 'ALLEN Career Institute', isPyq: false, isBook: true },
  { id: 'coaching_material', label: 'Coaching Material', defaultSourceType: 'coaching_module', isPyq: false, isBook: true },
  { id: 'ncert', label: 'NCERT', defaultSourceType: 'textbook', defaultBookName: 'NCERT Textbook', defaultAuthor: 'NCERT', isPyq: false, isBook: true },
  { id: 'hc_verma', label: 'H.C. Verma', defaultSourceType: 'textbook', defaultBookName: 'Concepts of Physics', defaultAuthor: 'H.C. Verma', isPyq: false, isBook: true },
  { id: 'cengage', label: 'Cengage', defaultSourceType: 'textbook', defaultBookName: 'Cengage JEE Series', defaultAuthor: 'B.M. Sharma / G. Tewani', isPyq: false, isBook: true },
  { id: 'ie_irodov', label: 'I.E. Irodov', defaultSourceType: 'textbook', defaultBookName: 'Problems in General Physics', defaultAuthor: 'I.E. Irodov', isPyq: false, isBook: true },
  { id: 'other_book', label: 'Other Reference Book', defaultSourceType: 'textbook', isPyq: false, isBook: true },
  { id: 'custom', label: 'Custom Source', defaultSourceType: 'personal_note', isPyq: false, isBook: false },
];

export const SOURCE_PRESET_BY_ID: Record<SourceClassification, SourcePreset> = Object.fromEntries(
  SOURCE_CLASSIFICATION_PRESETS.map((p) => [p.id, p])
) as Record<SourceClassification, SourcePreset>;

export function getSourceClassificationLabel(cls?: SourceClassification): string {
  if (!cls) return 'Normal Practice Question';
  return SOURCE_PRESET_BY_ID[cls]?.label ?? 'Custom Source';
}

export function isPYQQuestion(
  question: Pick<Question, 'exam_year' | 'source_classification' | 'exam_type'>,
  source?: Pick<SourceRecord, 'source_type' | 'classification'> | null
): boolean {
  const cls = question.source_classification ?? source?.classification;
  if (cls === 'jee_main_pyq' || cls === 'jee_advanced_pyq' || cls === 'physics_olympiad') {
    return true;
  }
  if (source?.source_type === 'official_exam' && question.exam_year !== null) {
    return true;
  }
  return question.exam_year !== null && question.exam_type !== 'Practice Set';
}

export function getQuestionBookName(
  question: Pick<Question, 'book_name' | 'source_classification'>,
  source?: Pick<SourceRecord, 'book_name' | 'name' | 'classification' | 'source_type'> | null
): string {
  const direct = question.book_name?.trim() || source?.book_name?.trim();
  if (direct) return direct;
  const cls = question.source_classification ?? source?.classification;
  if (cls && SOURCE_PRESET_BY_ID[cls]?.defaultBookName) {
    return SOURCE_PRESET_BY_ID[cls].defaultBookName!;
  }
  if (source && (source.source_type === 'textbook' || source.source_type === 'coaching_module')) {
    return source.name;
  }
  return '';
}

export function getQuestionAuthor(
  question: Pick<Question, 'author' | 'source_classification'>,
  source?: Pick<SourceRecord, 'author' | 'classification'> | null
): string {
  const direct = question.author?.trim() || source?.author?.trim();
  if (direct) return direct;
  const cls = question.source_classification ?? source?.classification;
  if (cls && SOURCE_PRESET_BY_ID[cls]?.defaultAuthor) {
    return SOURCE_PRESET_BY_ID[cls].defaultAuthor!;
  }
  return '';
}

export function getQuestionExercise(
  question: Pick<Question, 'exercise'>,
  source?: Pick<SourceRecord, 'exercise'> | null
): string {
  return question.exercise?.trim() || source?.exercise?.trim() || '';
}

export function getQuestionNumberLabel(
  question: Pick<Question, 'question_number' | 'pyq_question_number'>,
  source?: Pick<SourceRecord, 'question_number' | 'pyq_question_number'> | null
): string {
  return (
    question.question_number?.trim() ||
    question.pyq_question_number?.trim() ||
    source?.question_number?.trim() ||
    source?.pyq_question_number?.trim() ||
    ''
  );
}

export function formatSourceSummary(
  question: Pick<
    Question,
    | 'source_classification'
    | 'book_name'
    | 'author'
    | 'exercise'
    | 'question_number'
    | 'page_number'
    | 'exam_type'
    | 'exam_year'
    | 'exam_session'
    | 'exam_paper'
    | 'pyq_question_number'
  >,
  source?: SourceRecord | null
): string {
  const book = getQuestionBookName(question, source);
  const author = getQuestionAuthor(question, source);
  const ex = getQuestionExercise(question, source);
  const qNum = getQuestionNumberLabel(question, source);

  if (isPYQQuestion(question, source)) {
    const parts = [
      question.exam_type,
      question.exam_year ? String(question.exam_year) : null,
      question.exam_session || source?.exam_session || null,
      question.exam_paper || source?.exam_paper || null,
      qNum ? `Q${qNum}` : null,
    ].filter(Boolean);
    return parts.join(' · ') || source?.name || 'Official PYQ';
  }

  if (book) {
    const parts = [
      book,
      author ? `by ${author}` : null,
      ex ? `Ex: ${ex}` : null,
      qNum ? `Q.${qNum}` : null,
      question.page_number ? `p.${question.page_number}` : null,
    ].filter(Boolean);
    return parts.join(' · ');
  }

  return source?.name || getSourceClassificationLabel(question.source_classification);
}
