import React from 'react';
import {
  SOURCE_CLASSIFICATION_PRESETS,
  SOURCE_PRESET_BY_ID,
} from '../../engine/sources';
import type { ExamType, SourceClassification } from '../../types/qforge';

export interface SourceMetadataValue {
  sourceClassification: SourceClassification;
  sourceName: string;
  examType: ExamType;
  examYear: string;
  examSession: string;
  examPaper: string;
  pyqQuestionNumber: string;
  bookName: string;
  author: string;
  edition: string;
  volume: string;
  bookChapter: string;
  exercise: string;
  questionNumber: string;
  pageNumber: string;
}

export const EMPTY_SOURCE_METADATA: SourceMetadataValue = {
  sourceClassification: 'normal_practice',
  sourceName: 'Personal Practice Set',
  examType: 'Practice Set',
  examYear: '',
  examSession: '',
  examPaper: '',
  pyqQuestionNumber: '',
  bookName: '',
  author: '',
  edition: '',
  volume: '',
  bookChapter: '',
  exercise: '',
  questionNumber: '',
  pageNumber: '',
};

interface SourceMetadataFieldsProps {
  value: SourceMetadataValue;
  onChange: (next: SourceMetadataValue) => void;
  existingBooks?: string[];
  existingAuthors?: string[];
}

export const SourceMetadataFields: React.FC<SourceMetadataFieldsProps> = ({
  value,
  onChange,
  existingBooks = [],
  existingAuthors = [],
}) => {
  const preset = SOURCE_PRESET_BY_ID[value.sourceClassification] ?? SOURCE_PRESET_BY_ID.normal_practice;

  const handleClassificationChange = (cls: SourceClassification) => {
    const nextPreset = SOURCE_PRESET_BY_ID[cls];
    const nextExamType: ExamType =
      cls === 'jee_main_pyq'
        ? 'JEE Main'
        : cls === 'jee_advanced_pyq'
          ? 'JEE Advanced'
          : cls === 'physics_olympiad'
            ? 'Physics Olympiad'
            : 'Practice Set';

    onChange({
      ...value,
      sourceClassification: cls,
      examType: nextExamType,
      sourceName: nextPreset.defaultBookName || nextPreset.label,
      bookName: nextPreset.defaultBookName ?? (nextPreset.isBook ? value.bookName : ''),
      author: nextPreset.defaultAuthor ?? (nextPreset.isBook ? value.author : ''),
    });
  };

  const update = (patch: Partial<SourceMetadataValue>) => onChange({ ...value, ...patch });

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Question Source & Attribution Metadata
        </p>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Permanently linked to this question & all future attempts (leave unknown fields blank)
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
            Source Classification
          </label>
          <select
            value={value.sourceClassification}
            onChange={(e) => handleClassificationChange(e.target.value as SourceClassification)}
            className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
          >
            {SOURCE_CLASSIFICATION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
            Source / Collection Label
          </label>
          <input
            type="text"
            value={value.sourceName}
            onChange={(e) => update({ sourceName: e.target.value })}
            placeholder="e.g. ALLEN Nurture Sheet / JEE Main 2024 Shift 1"
            className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
          />
        </div>
      </div>

      {preset.isPyq ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Exam</label>
            <select
              value={value.examType}
              onChange={(e) => update({ examType: e.target.value as ExamType })}
              className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
            >
              <option value="JEE Main">JEE Main</option>
              <option value="JEE Advanced">JEE Advanced</option>
              <option value="Physics Olympiad">Physics Olympiad</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Year</label>
            <input
              type="number"
              value={value.examYear}
              onChange={(e) => update({ examYear: e.target.value })}
              placeholder="e.g. 2024"
              className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Session / Shift</label>
            <input
              type="text"
              value={value.examSession}
              onChange={(e) => update({ examSession: e.target.value })}
              placeholder="Jan S1 / Apr S2"
              className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Paper</label>
            <input
              type="text"
              value={value.examPaper}
              onChange={(e) => update({ examPaper: e.target.value })}
              placeholder="Paper 1 / 2"
              className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">PYQ Q. No.</label>
            <input
              type="text"
              value={value.pyqQuestionNumber}
              onChange={(e) => update({ pyqQuestionNumber: e.target.value })}
              placeholder="e.g. 14"
              className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-mono"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Book / Material Name</label>
              <input
                type="text"
                list="qforge-known-books"
                value={value.bookName}
                onChange={(e) => update({ bookName: e.target.value })}
                placeholder="e.g. Concepts of Physics"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
              {existingBooks.length > 0 && (
                <datalist id="qforge-known-books">
                  {existingBooks.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              )}
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Author / Institute</label>
              <input
                type="text"
                list="qforge-known-authors"
                value={value.author}
                onChange={(e) => update({ author: e.target.value })}
                placeholder="e.g. H.C. Verma / I.E. Irodov"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
              {existingAuthors.length > 0 && (
                <datalist id="qforge-known-authors">
                  {existingAuthors.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              )}
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Edition</label>
              <input
                type="text"
                value={value.edition}
                onChange={(e) => update({ edition: e.target.value })}
                placeholder="e.g. 2024 / 3rd"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Volume / Part</label>
              <input
                type="text"
                value={value.volume}
                onChange={(e) => update({ volume: e.target.value })}
                placeholder="e.g. Vol 1"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Book Chapter</label>
              <input
                type="text"
                value={value.bookChapter}
                onChange={(e) => update({ bookChapter: e.target.value })}
                placeholder="e.g. Ch 10 Rotation"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Exercise / Section</label>
              <input
                type="text"
                value={value.exercise}
                onChange={(e) => update({ exercise: e.target.value })}
                placeholder="e.g. Exercise O-2"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Question No.</label>
              <input
                type="text"
                value={value.questionNumber}
                onChange={(e) => update({ questionNumber: e.target.value })}
                placeholder="e.g. 1.142 or 24"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Page No.</label>
              <input
                type="text"
                value={value.pageNumber}
                onChange={(e) => update({ pageNumber: e.target.value })}
                placeholder="e.g. 196"
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-mono"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
