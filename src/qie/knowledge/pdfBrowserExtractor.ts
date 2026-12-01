import type { DocumentPageRecord } from '../../types/qie';

/**
 * Computes real SHA-256 hex digest in the browser via Web Crypto API for file integrity checks (Part 19).
 */
export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Safe deterministic fallback if crypto.subtle unavailable in non-secure context
  const bytes = new Uint8Array(buffer);
  let acc = 2166136261;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 4096))) {
    acc ^= bytes[i];
    acc = Math.imul(acc, 16777619);
  }
  return `fallback_${(acc >>> 0).toString(16).padStart(8, '0')}_${bytes.length}`;
}

export interface ExtractedDocumentPagesResult {
  pageCount: number;
  pagesProcessed: number;
  pages: DocumentPageRecord[];
  warningNote?: string;
}

/**
 * Extracts real per-page text (and renders scanned-page preview thumbnails when text layer is sparse)
 * from PDF, Image, Text/Markdown, or JSON/JSONL files in non-blocking batches suitable for Android devices.
 */
export async function extractPagesFromUploadedFile(
  file: File,
  options: {
    maxPagesPerBatch?: number;
    onProgress?: (processed: number, total: number, stage: string) => void;
  } = {}
): Promise<ExtractedDocumentPagesResult> {
  const maxPages = options.maxPagesPerBatch ?? 40;
  const nameLower = file.name.toLowerCase();

  // 1. PDF Extraction via real pdfjs-dist
  if (file.type === 'application/pdf' || nameLower.endsWith('.pdf')) {
    options.onProgress?.(0, 1, 'Loading PDF structure...');
    const pdfjsLib = await import('pdfjs-dist');
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;
    const limit = Math.min(totalPages, maxPages);
    const pages: DocumentPageRecord[] = [];

    for (let p = 1; p <= limit; p++) {
      options.onProgress?.(p, limit, `Extracting page ${p} of ${limit}...`);
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const text = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      const isScanned = text.length < 35;
      let previewDataUrl: string | undefined;

      // Render a compressed JPEG preview for scanned pages (or first 2 pages) so OCR/manual verification has the exact source visual
      if ((isScanned || p <= 2) && typeof document !== 'undefined') {
        try {
          const viewport = page.getViewport({ scale: isScanned ? 1.15 : 0.75 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(1100, Math.floor(viewport.width));
          canvas.height = Math.min(1500, Math.floor(viewport.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            previewDataUrl = canvas.toDataURL('image/jpeg', 0.72);
          }
        } catch {
          // Non-fatal if canvas rendering fails in constrained headless contexts
        }
      }

      pages.push({
        page_number: p,
        text,
        char_count: text.length,
        is_scanned_candidate: isScanned,
        preview_data_url: previewDataUrl,
      });

      // Yield to browser main thread between pages so Android UI stays responsive
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const warningNote =
      totalPages > limit
        ? `Large PDF (${totalPages} pages): processed first ${limit} pages smoothly to protect mobile memory. Upload chapter-split PDFs or raise batch limit for full book processing.`
        : undefined;

    return { pageCount: totalPages, pagesProcessed: limit, pages, warningNote };
  }

  // 2. Image files (scanned book pages / handwritten notes)
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(nameLower)) {
    options.onProgress?.(0, 1, 'Preparing image for OCR & source archiving...');
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Failed to read image ${file.name}`));
      reader.readAsDataURL(file);
    });
    options.onProgress?.(1, 1, 'Image ready');
    return {
      pageCount: 1,
      pagesProcessed: 1,
      pages: [
        {
          page_number: 1,
          text: '',
          char_count: 0,
          is_scanned_candidate: true,
          preview_data_url: dataUrl,
        },
      ],
    };
  }

  // 3. Text, Markdown, JSON, JSONL documents
  options.onProgress?.(0, 1, 'Reading document text...');
  const rawText = await file.text();

  if (nameLower.endsWith('.jsonl') || nameLower.endsWith('.json')) {
    const pages: DocumentPageRecord[] = [];
    const lines = nameLower.endsWith('.jsonl')
      ? rawText.split(/\r?\n/).filter((l) => l.trim())
      : (() => {
          const parsed = JSON.parse(rawText);
          const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.questions) ? parsed.questions : [parsed];
          return arr.map((item: unknown) => JSON.stringify(item));
        })();

    const formattedBlocks = lines.slice(0, 120).map((line: string, i: number) => {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        const qText = String(obj.question ?? obj.question_text ?? obj.statement ?? line);
        const ans = obj.final_answer ?? obj.correct_answer ?? obj.answer;
        const exam = obj.exam_level ?? obj.exam_type;
        const yr = obj.exam_year;
        return `Q${i + 1}. ${exam && yr ? `[${exam} ${yr}] ` : ''}${qText}${ans ? `\nAnswer: ${ans}` : ''}`;
      } catch {
        return `Q${i + 1}. ${line}`;
      }
    });

    const chunkSize = 8;
    for (let i = 0; i < formattedBlocks.length; i += chunkSize) {
      const text = formattedBlocks.slice(i, i + chunkSize).join('\n\n');
      pages.push({
        page_number: Math.floor(i / chunkSize) + 1,
        text,
        char_count: text.length,
        is_scanned_candidate: false,
      });
    }
    options.onProgress?.(pages.length, pages.length, 'Parsed structured dataset');
    return { pageCount: pages.length, pagesProcessed: pages.length, pages };
  }

  // Split Markdown/Text by explicit [Page N] markers if present, otherwise by ~2400-char logical pages
  const pageSections = rawText.split(/(?=\[\s*Page\s+\d+\s*\])/i).filter((s) => s.trim().length > 0);
  const pages: DocumentPageRecord[] = [];

  if (pageSections.length > 1) {
    pageSections.forEach((sec, idx) => {
      const m = sec.match(/^\[\s*Page\s+(\d+)\s*\]\s*/i);
      const pageNum = m ? Number(m[1]) : idx + 1;
      const body = sec.replace(/^\[\s*Page\s+(\d+)\s*\]\s*/i, '').trim();
      pages.push({
        page_number: pageNum,
        text: body,
        char_count: body.length,
        is_scanned_candidate: false,
      });
    });
  } else {
    const chunkLen = 2600;
    for (let i = 0; i < rawText.length; i += chunkLen) {
      const slice = rawText.slice(i, i + chunkLen).trim();
      if (slice) {
        pages.push({
          page_number: pages.length + 1,
          text: slice,
          char_count: slice.length,
          is_scanned_candidate: false,
        });
      }
    }
  }

  options.onProgress?.(pages.length, pages.length, 'Text extracted');
  return {
    pageCount: Math.max(1, pages.length),
    pagesProcessed: Math.max(1, pages.length),
    pages:
      pages.length > 0
        ? pages
        : [{ page_number: 1, text: rawText.trim(), char_count: rawText.trim().length, is_scanned_candidate: false }],
  };
}
