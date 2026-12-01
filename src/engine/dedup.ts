/**
 * Normalizes mathematical and prose question text for deterministic duplicate detection.
 * Works identically offline, in browser, and in Node unit tests.
 */
export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$\$|\$/g, '')
    .replace(/\\[a-z]+/g, (m) => m) // keep LaTeX commands normalized
    .replace(/[^a-z0-9\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic 64-bit hex fingerprint (dual FNV-1a) for fast offline duplicate detection.
 */
export function computeContentHash(text: string): string {
  const normalized = normalizeQuestionText(text);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `qf_${hex1}${hex2}`;
}

/**
 * Computes Jaccard token similarity (0..1) to catch near-duplicate OCR imports.
 */
export function computeTextSimilarity(a: string, b: string): number {
  const tokensA = new Set(normalizeQuestionText(a).split(' ').filter((w) => w.length > 2));
  const tokensB = new Set(normalizeQuestionText(b).split(' ').filter((w) => w.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
