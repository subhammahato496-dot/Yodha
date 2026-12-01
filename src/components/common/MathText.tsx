import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

interface TextSegment {
  type: 'text' | 'inline_math' | 'display_math' | 'bold';
  content: string;
}

function tokenizeMathAndBold(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  // Matches $$...$$, $...$, or **...**
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\*\*[^*\n]+?\*\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: 'text', content: input.slice(lastIdx, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'display_math', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ type: 'inline_math', content: token.slice(1, -1).trim() });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', content: token.slice(2, -2) });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < input.length) {
    segments.push({ type: 'text', content: input.slice(lastIdx) });
  }
  return segments;
}

function renderLatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false, // Prevents any LaTeX href/html injection
    });
  } catch {
    return tex;
  }
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const paragraphs = useMemo(() => (text || '').split('\n'), [text]);

  return (
    <div className={`space-y-1.5 leading-relaxed break-words ${className}`}>
      {paragraphs.map((line, lineIdx) => {
        if (!line.trim()) {
          return <div key={lineIdx} className="h-1" />;
        }
        const segments = tokenizeMathAndBold(line);
        const hasDisplay = segments.some((s) => s.type === 'display_math');

        if (hasDisplay && segments.length === 1 && segments[0].type === 'display_math') {
          const html = renderLatexSafe(segments[0].content, true);
          return (
            <div
              key={lineIdx}
              className="katex-display-wrap"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <p key={lineIdx} className="m-0">
            {segments.map((seg, idx) => {
              if (seg.type === 'inline_math') {
                const html = renderLatexSafe(seg.content, false);
                return (
                  <span
                    key={idx}
                    className="inline align-baseline"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                );
              }
              if (seg.type === 'display_math') {
                const html = renderLatexSafe(seg.content, true);
                return (
                  <span
                    key={idx}
                    className="block katex-display-wrap"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                );
              }
              if (seg.type === 'bold') {
                return (
                  <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-100">
                    {seg.content}
                  </strong>
                );
              }
              return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
};
