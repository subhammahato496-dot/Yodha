import React from 'react';

interface MathSymbolToolbarProps {
  onInsert: (snippet: string) => void;
}

const MATH_SNIPPETS: { label: string; snippet: string; title: string }[] = [
  { label: '$...$', snippet: '$ $', title: 'Inline math' },
  { label: 'a/b', snippet: '$\\frac{a}{b}$', title: 'Fraction' },
  { label: 'xⁿ', snippet: '$x^{2}$', title: 'Superscript / Power' },
  { label: 'xₙ', snippet: '$x_{0}$', title: 'Subscript' },
  { label: '√', snippet: '$\\sqrt{x}$', title: 'Square root' },
  { label: '→v', snippet: '$\\vec{v}$', title: 'Vector' },
  { label: '∫', snippet: '$\\int_{a}^{b} f(x)\\,dx$', title: 'Definite integral' },
  { label: '∑', snippet: '$\\sum_{i=1}^{n}$', title: 'Summation' },
  { label: 'θ', snippet: '$\\theta$', title: 'Theta' },
  { label: 'π', snippet: '$\\pi$', title: 'Pi' },
  { label: 'Δ', snippet: '$\\Delta$', title: 'Delta' },
  { label: '±', snippet: '$\\pm$', title: 'Plus-minus' },
  { label: '→', snippet: '$\\rightarrow$', title: 'Reaction / limit arrow' },
  { label: '⇌', snippet: '$\\rightleftharpoons$', title: 'Equilibrium arrow' },
  { label: 'Matrix', snippet: '$$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$$', title: '2x2 Matrix' },
];

export const MathSymbolToolbar: React.FC<MathSymbolToolbarProps> = ({ onInsert }) => {
  return (
    <div
      aria-label="Quick LaTeX equation toolbar"
      className="flex items-center gap-1.5 overflow-x-auto py-1.5 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 shrink-0 pr-1">
        Math / Chem:
      </span>
      {MATH_SNIPPETS.map((item) => (
        <button
          key={item.label}
          type="button"
          title={item.title}
          onClick={() => onInsert(item.snippet)}
          className="px-2 py-1 min-h-[30px] rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-800 dark:text-slate-200 hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-300 shrink-0 cursor-pointer"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
};
