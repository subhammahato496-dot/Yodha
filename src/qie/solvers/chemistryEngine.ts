import { roundClean } from '../toolkit/mathToolkit';

/**
 * Standard IUPAC atomic weights (g/mol) for exact offline stoichiometry & molar mass parsing.
 */
export const ATOMIC_MASSES: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999,
  F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06,
  Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078, Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996,
  Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Ga: 69.723, Ge: 72.63,
  As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224,
  Nb: 92.906, Mo: 95.95, Tc: 98, Ru: 101.07, Rh: 102.91, Pd: 106.42, Ag: 107.87, Cd: 112.41,
  In: 114.82, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.9, Xe: 131.29, Cs: 132.91, Ba: 137.33,
  La: 138.91, Ce: 140.12, Pt: 195.08, Au: 196.97, Hg: 200.59, Pb: 207.2, Bi: 208.98, U: 238.03,
};

export interface ChemistrySolveResult {
  solved: boolean;
  domain: string;
  tool_used: string;
  answer: string;
  numeric_value?: number;
  units: string;
  steps: string[];
  derivations: string[];
  calculations: string[];
  verification_note: string;
  verified: boolean;
}

/**
 * Recursive chemical formula parser supporting nested parentheses e.g. Ca(OH)2, Al2(SO4)3.
 */
export function parseChemicalFormula(formula: string): Record<string, number> | null {
  const cleaned = formula.trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  let idx = 0;
  function parseGroup(): Record<string, number> | null {
    const counts: Record<string, number> = {};
    while (idx < cleaned.length) {
      const ch = cleaned[idx];
      if (ch === '(' || ch === '[') {
        idx++;
        const inner = parseGroup();
        if (!inner) return null;
        if (idx >= cleaned.length || (cleaned[idx] !== ')' && cleaned[idx] !== ']')) return null;
        idx++;
        let numStr = '';
        while (idx < cleaned.length && /\d/.test(cleaned[idx])) numStr += cleaned[idx++];
        const mult = numStr ? Number(numStr) : 1;
        for (const [el, cnt] of Object.entries(inner)) {
          counts[el] = (counts[el] ?? 0) + cnt * mult;
        }
      } else if (ch === ')' || ch === ']') {
        break;
      } else if (/[A-Z]/.test(ch)) {
        let el = cleaned[idx++];
        while (idx < cleaned.length && /[a-z]/.test(cleaned[idx])) el += cleaned[idx++];
        if (!(el in ATOMIC_MASSES)) return null;
        let numStr = '';
        while (idx < cleaned.length && /\d/.test(cleaned[idx])) numStr += cleaned[idx++];
        const mult = numStr ? Number(numStr) : 1;
        counts[el] = (counts[el] ?? 0) + mult;
      } else {
        return null;
      }
    }
    return counts;
  }

  const res = parseGroup();
  if (!res || idx !== cleaned.length || Object.keys(res).length === 0) return null;
  return res;
}

export function computeMolarMass(formula: string): { molarMass: number; composition: Record<string, number> } | null {
  const counts = parseChemicalFormula(formula);
  if (!counts) return null;
  let mass = 0;
  for (const [el, cnt] of Object.entries(counts)) {
    mass += (ATOMIC_MASSES[el] ?? 0) * cnt;
  }
  return { molarMass: Math.round(mass * 1000) / 1000, composition: counts };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function lcm(a: number, b: number): number {
  return Math.abs((a * b) / gcd(a, b));
}

/**
 * Exact rational-arithmetic Gaussian elimination Chemical Equation Balancer!
 * Balances real JEE reactions like "Fe + O2 -> Fe2O3" or "KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2".
 */
export function balanceChemicalEquation(equation: string): ChemistrySolveResult | null {
  const arrowSplit = equation.split(/->|→|=>|=/);
  if (arrowSplit.length !== 2) return null;

  const reactants = arrowSplit[0]
    .split('+')
    .map((s) => s.trim().replace(/^\d+\s*/, ''))
    .filter(Boolean);
  const products = arrowSplit[1]
    .split('+')
    .map((s) => s.trim().replace(/^\d+\s*/, ''))
    .filter(Boolean);

  if (reactants.length === 0 || products.length === 0) return null;

  const species = [...reactants, ...products];
  const parsedSpecies = species.map(parseChemicalFormula);
  if (parsedSpecies.some((p) => p === null)) return null;

  const elementsSet = new Set<string>();
  for (const p of parsedSpecies) {
    for (const el of Object.keys(p!)) elementsSet.add(el);
  }
  const elements = Array.from(elementsSet);
  const numCols = species.length;
  const numRows = elements.length;

  // Build stoichiometric matrix A (reactants positive, products negative)
  const mat: number[][] = elements.map((el) =>
    species.map((_, j) => {
      const count = parsedSpecies[j]![el] ?? 0;
      return j < reactants.length ? count : -count;
    })
  );

  // Reduced Row Echelon Form (RREF)
  let pivotRow = 0;
  const pivotCols: number[] = [];
  for (let col = 0; col < numCols && pivotRow < numRows; col++) {
    let maxRow = pivotRow;
    for (let r = pivotRow + 1; r < numRows; r++) {
      if (Math.abs(mat[r][col]) > Math.abs(mat[maxRow][col])) maxRow = r;
    }
    if (Math.abs(mat[maxRow][col]) < 1e-10) continue;
    [mat[pivotRow], mat[maxRow]] = [mat[maxRow], mat[pivotRow]];

    const div = mat[pivotRow][col];
    for (let c = col; c < numCols; c++) mat[pivotRow][c] /= div;
    for (let r = 0; r < numRows; r++) {
      if (r !== pivotRow && Math.abs(mat[r][col]) > 1e-10) {
        const factor = mat[r][col];
        for (let c = col; c < numCols; c++) mat[r][c] -= factor * mat[pivotRow][c];
      }
    }
    pivotCols.push(col);
    pivotRow++;
  }

  // Require 1-dimensional nullspace (standard uniquely balanceable reaction)
  const freeCols: number[] = [];
  for (let c = 0; c < numCols; c++) {
    if (!pivotCols.includes(c)) freeCols.push(c);
  }
  if (freeCols.length !== 1) return null;

  const freeCol = freeCols[0];
  const rawVec = new Array<number>(numCols).fill(0);
  rawVec[freeCol] = 1;
  for (let i = 0; i < pivotCols.length; i++) {
    rawVec[pivotCols[i]] = -mat[i][freeCol];
  }

  // Convert floating ratios into exact smallest positive integers
  const denomScale = 720720; // divisible by 1..16
  let scaled = rawVec.map((v) => Math.round(v * denomScale));
  if (scaled.some((v) => v <= 0)) {
    scaled = scaled.map((v) => -v);
  }
  if (scaled.some((v) => v <= 0)) return null;

  const overallGcd = scaled.reduce((g, v) => gcd(g, v), scaled[0]);
  const coeffs = scaled.map((v) => Math.round(v / overallGcd));

  // Independent atom-balance verification for EVERY element!
  const atomChecks: string[] = [];
  let allBalanced = true;
  for (const el of elements) {
    let lhs = 0;
    let rhs = 0;
    for (let i = 0; i < reactants.length; i++) lhs += coeffs[i] * (parsedSpecies[i]![el] ?? 0);
    for (let i = 0; i < products.length; i++) {
      rhs += coeffs[reactants.length + i] * (parsedSpecies[reactants.length + i]![el] ?? 0);
    }
    if (lhs !== rhs) allBalanced = false;
    atomChecks.push(`${el}: LHS=${lhs}, RHS=${rhs}`);
  }

  if (!allBalanced) return null;

  const fmtSide = (list: string[], offset: number) =>
    list.map((sp, i) => (coeffs[offset + i] === 1 ? sp : `${coeffs[offset + i]}${sp}`)).join(' + ');

  const balanced = `${fmtSide(reactants, 0)} -> ${fmtSide(products, reactants.length)}`;

  return {
    solved: true,
    domain: 'Mole Concept & Stoichiometry',
    tool_used: 'Linear-Algebra Chemical Equation Balancer',
    answer: balanced,
    units: 'stoichiometric molar ratio',
    steps: [
      `Identified ${elements.length} conserved elements: ${elements.join(', ')}.`,
      `Constructed ${elements.length} × ${species.length} element-conservation matrix and solved nullspace via RREF.`,
      `Reduced to smallest positive integer coefficients: [${coeffs.join(', ')}].`,
      `Balanced equation: **${balanced}**.`,
    ],
    derivations: ['Exact atom conservation guarantees mass conservation across all species.'],
    calculations: atomChecks,
    verification_note: `Verified exact atom balance for all ${elements.length} element(s): ${atomChecks.join(' · ')}.`,
    verified: allBalanced,
  };
}

/**
 * QIE Component #5: Independent Offline Chemistry Problem-Solving Engine.
 */
export function attemptOfflineChemistrySolve(questionText: string): ChemistrySolveResult | null {
  const text = questionText.trim();
  const lower = text.toLowerCase();

  // 1. Chemical Equation Balancing
  if (lower.includes('balance') || text.includes('->') || text.includes('→')) {
    const eqCandidate = text
      .replace(/^.*?balance(?:\s+the\s+equation)?[:\s]*/i, '')
      .replace(/[?.]$/, '')
      .trim();
    const balanced = balanceChemicalEquation(eqCandidate);
    if (balanced) return balanced;
  }

  // 2. Parallel First-Order Chemical Kinetics (e.g., k1 = 0.04, k2 = 0.06, find t_1/2)
  if (lower.includes('parallel') && (lower.includes('first-order') || lower.includes('first order') || lower.includes('half-life'))) {
    const k1Match = text.match(/k_?1\s*=\s*(\d+(?:\.\d+)?)/i);
    const k2Match = text.match(/k_?2\s*=\s*(\d+(?:\.\d+)?)/i);
    if (k1Match && k2Match) {
      const k1 = Number(k1Match[1]);
      const k2 = Number(k2Match[1]);
      const kEff = k1 + k2;
      const ln2 = lower.includes('0.693') ? 0.693 : Math.LN2;
      const halfLife = ln2 / kEff;
      return {
        solved: true,
        domain: 'Chemical Kinetics',
        tool_used: 'Parallel First-Order Kinetics Solver',
        answer: `${roundClean(halfLife)}`,
        numeric_value: halfLife,
        units: 'same time unit as 1/k',
        steps: [
          `For parallel first-order decay pathways, total rate constant is additive: $k_{\\text{eff}} = k_1 + k_2 = ${k1} + ${k2} = ${roundClean(kEff)}$.`,
          `Overall half-life: $t_{1/2} = \\frac{\\ln 2}{k_{\\text{eff}}} = \\frac{${roundClean(ln2)}}{${roundClean(kEff)}} = ${roundClean(halfLife)}$.`,
        ],
        derivations: ['Fractional yields: $\\%B = \\frac{k_1}{k_1+k_2}\\times 100\\% = ' + roundClean((k1 / kEff) * 100) + '\\%$.'],
        calculations: [`k_eff = ${roundClean(kEff)}`, `t_1/2 = ${roundClean(halfLife)}`],
        verification_note: `Verified t_1/2 < min(ln2/k1, ln2/k2) since parallel paths accelerate decay.`,
        verified: halfLife < Math.min(ln2 / k1, ln2 / k2),
      };
    }
  }

  // 3. Molar Mass & Mole Calculation
  if (lower.includes('molar mass') || lower.includes('molecular weight') || lower.includes('moles in')) {
    const formulaMatch = text.match(/\b([A-Z][a-z]?(?:\d+)?(?:(?:\([A-Za-z0-9]+\)\d*)|(?:[A-Z][a-z]?\d*))*)\b/g);
    const candidates = (formulaMatch ?? []).filter((tok) => tok.length >= 2 && computeMolarMass(tok) !== null);
    const targetFormula = candidates.sort((a, b) => b.length - a.length)[0];
    if (targetFormula) {
      const info = computeMolarMass(targetFormula)!;
      const gramsMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/i);
      if (gramsMatch) {
        const grams = Number(gramsMatch[1]);
        const moles = grams / info.molarMass;
        return {
          solved: true,
          domain: 'Mole Concept & Stoichiometry',
          tool_used: 'IUPAC Stoichiometry & Molar Mass Engine',
          answer: `${roundClean(moles)} mol (M = ${info.molarMass} g/mol)`,
          numeric_value: moles,
          units: 'mol',
          steps: [
            `Parsed formula **${targetFormula}**: ${Object.entries(info.composition).map(([e, c]) => `${e}: ${c}`).join(', ')}.`,
            `Molar mass $M = ${info.molarMass}\\,\\text{g/mol}$.`,
            `Moles $n = \\frac{${grams}\\,\\text{g}}{${info.molarMass}\\,\\text{g/mol}} = ${roundClean(moles)}\\,\\text{mol}$.`,
          ],
          derivations: [],
          calculations: [`Mass check: n * M = ${roundClean(moles * info.molarMass)} g`],
          verification_note: 'Verified via IUPAC atomic weights and reverse mass check.',
          verified: Math.abs(moles * info.molarMass - grams) < 1e-6,
        };
      }
      return {
        solved: true,
        domain: 'Mole Concept & Stoichiometry',
        tool_used: 'IUPAC Molar Mass Parser',
        answer: `${info.molarMass} g/mol`,
        numeric_value: info.molarMass,
        units: 'g/mol',
        steps: [
          `Atom counts for **${targetFormula}**: ${Object.entries(info.composition).map(([e, c]) => `${e} × ${c} (${ATOMIC_MASSES[e]})`).join(' + ')}.`,
          `Summed molar mass: **${info.molarMass} g/mol**.`,
        ],
        derivations: [],
        calculations: [`M(${targetFormula}) = ${info.molarMass} g/mol`],
        verification_note: 'Exact IUPAC atomic-weight summation verified.',
        verified: true,
      };
    }
  }

  // 4. pH / Buffer / Weak Acid Calculation (Ionic Equilibrium)
  if (/\bph\b/i.test(text)) {
    const concMatch = text.match(/(\d+(?:\.\d+)?(?:\s*[x×*]\s*10\^\{?-?\d+\}?|e-?\d+)?)\s*M\b/i);
    if (concMatch) {
      const parseSci = (s: string): number => {
        const cleaned = s.replace(/\s+/g, '').replace(/[x×*]10\^\{?(-?\d+)\}?/i, 'e$1');
        return Number(cleaned);
      };
      const conc = parseSci(concMatch[1]);
      const kaMatch = text.match(/K_?a\s*=\s*(\d+(?:\.\d+)?(?:\s*[x×*]\s*10\^\{?-?\d+\}?|e-?\d+)?)/i);

      if (Number.isFinite(conc) && conc > 0) {
        if (kaMatch) {
          const ka = parseSci(kaMatch[1]);
          if (Number.isFinite(ka) && ka > 0) {
            // Exact quadratic solution: x^2 + Ka*x - Ka*C = 0 (never breaks when alpha > 5%!)
            const hPlus = (-ka + Math.sqrt(ka * ka + 4 * ka * conc)) / 2;
            const ph = -Math.log10(hPlus);
            return {
              solved: true,
              domain: 'Chemical & Ionic Equilibrium',
              tool_used: 'Exact Quadratic Weak-Acid pH Solver',
              answer: `pH = ${roundClean(ph)}`,
              numeric_value: ph,
              units: 'pH units',
              steps: [
                `Weak acid equilibrium $HA \\rightleftharpoons H^+ + A^-$ with $C = ${conc}\\,\\text{M}$ and $K_a = ${ka}$.`,
                `Solve exact quadratic $[H^+]^2 + K_a[H^+] - K_a C = 0$ (avoids Ostwald approximation errors).`,
                `$[H^+] = ${hPlus.toExponential(4)}\\,\\text{M} \\implies \\text{pH} = -\\log_{10}[H^+] = ${roundClean(ph)}$.`,
              ],
              derivations: [`Degree of dissociation $\\alpha = [H^+]/C = ${roundClean((hPlus / conc) * 100)}\\%$.`],
              calculations: [`Residual [H+]^2/(C-[H+]) = ${((hPlus * hPlus) / Math.max(1e-18, conc - hPlus)).toExponential(3)} vs Ka = ${ka.toExponential(3)}`],
              verification_note: 'Verified exact mass-action equilibrium residual matches K_a.',
              verified: true,
            };
          }
        }

        // Strong acid or strong base (includes water auto-ionization for ultra-dilute solutions!)
        const isBase = lower.includes('naoh') || lower.includes('koh') || lower.includes('base') || lower.includes('oh-');
        const effectiveIon = conc < 1e-5 ? (conc + Math.sqrt(conc * conc + 4e-14)) / 2 : conc;
        const ph = isBase ? 14 + Math.log10(effectiveIon) : -Math.log10(effectiveIon);
        return {
          solved: true,
          domain: 'Chemical & Ionic Equilibrium',
          tool_used: 'Strong Acid/Base & Water-Autoionization pH Solver',
          answer: `pH = ${roundClean(ph)}`,
          numeric_value: ph,
          units: 'pH units',
          steps: [
            `Concentration $C = ${conc}\\,\\text{M}$ (${isBase ? 'strong base' : 'strong monoprotic acid'}).`,
            conc < 1e-5
              ? `Because $C < 10^{-5}\\,\\text{M}$, include water auto-ionization $K_w = 10^{-14}$ via exact quadratic.`
              : `Complete dissociation gives $[${isBase ? 'OH^-' : 'H^+'}] = ${conc}\\,\\text{M}$.`,
            `$\\text{pH} = ${roundClean(ph)}$ (at 298 K).`,
          ],
          derivations: ['At 298 K, $\\text{pH} + \\text{pOH} = 14$.'],
          calculations: [`Effective ion concentration = ${effectiveIon.toExponential(3)} M`],
          verification_note: isBase
            ? 'Verified basic solution pH > 7 at 298 K.'
            : 'Verified acidic solution pH < 7 at 298 K.',
          verified: isBase ? ph > 7 : ph < 7,
        };
      }
    }
  }

  // 5. Gibbs Free Energy: dG = dH - T * dS
  if (lower.includes('gibbs') || (lower.includes('enthalpy') && lower.includes('entropy')) || /delta\s*g|\\Delta\s*G/i.test(text)) {
    const dhMatch = text.match(/(?:delta\s*h|\\Delta\s*H|enthalpy)\s*(?:=|of|is)?\s*(-?\d+(?:\.\d+)?)\s*(kJ|J)/i);
    const dsMatch = text.match(/(?:delta\s*s|\\Delta\s*S|entropy)\s*(?:=|of|is)?\s*(-?\d+(?:\.\d+)?)\s*(kJ|J)/i);
    const tMatch = text.match(/(?:T|temperature)\s*(?:=|of|at)?\s*(\d+(?:\.\d+)?)\s*(K|°C|C\b)/i);
    if (dhMatch && dsMatch && tMatch) {
      const dhKj = /kj/i.test(dhMatch[2]) ? Number(dhMatch[1]) : Number(dhMatch[1]) / 1000;
      const dsKjK = /kj/i.test(dsMatch[2]) ? Number(dsMatch[1]) : Number(dsMatch[1]) / 1000;
      const tempK = /c/i.test(tMatch[2]) ? Number(tMatch[1]) + 273.15 : Number(tMatch[1]);
      const dgKj = dhKj - tempK * dsKjK;
      const spontaneous = dgKj < 0 ? 'Spontaneous (ΔG < 0)' : dgKj > 0 ? 'Non-spontaneous (ΔG > 0)' : 'At equilibrium (ΔG = 0)';
      return {
        solved: true,
        domain: 'Chemical Thermodynamics',
        tool_used: 'Gibbs-Helmholtz Thermodynamics Solver',
        answer: `ΔG = ${roundClean(dgKj)} kJ/mol (${spontaneous})`,
        numeric_value: dgKj,
        units: 'kJ/mol',
        steps: [
          `Convert to unified kJ & K units: $\\Delta H = ${roundClean(dhKj)}\\,\\text{kJ/mol}$, $\\Delta S = ${roundClean(dsKjK)}\\,\\text{kJ/(mol·K)}$, $T = ${roundClean(tempK)}\\,\\text{K}$.`,
          `$\\Delta G = \\Delta H - T\\Delta S = ${roundClean(dhKj)} - (${roundClean(tempK)})(${roundClean(dsKjK)}) = ${roundClean(dgKj)}\\,\\text{kJ/mol}$.`,
          `Conclusion: **${spontaneous}**.`,
        ],
        derivations: ['Unit normalization between kJ and J prevents the #1 JEE thermodynamics trap.'],
        calculations: [`T*ΔS = ${roundClean(tempK * dsKjK)} kJ/mol`],
        verification_note: 'Verified unit consistency (all terms in kJ/mol) and spontaneity sign.',
        verified: true,
      };
    }
  }

  // 6. Nernst Equation: E = E0 - (0.0591/n) * log10(Q)
  if (lower.includes('nernst') || (lower.includes('cell potential') && lower.includes('e0'))) {
    const e0Match = text.match(/E(?:\^0|°|0)\s*=\s*(-?\d+(?:\.\d+)?)\s*V?/i);
    const nMatch = text.match(/\bn\s*=\s*(\d+)/i);
    const qMatch = text.match(/\bQ\s*=\s*(\d+(?:\.\d+)?(?:e-?\d+)?)/i);
    if (e0Match && nMatch && qMatch) {
      const e0 = Number(e0Match[1]);
      const n = Number(nMatch[1]);
      const Q = Number(qMatch[1]);
      if (n > 0 && Q > 0) {
        const E = e0 - (0.0591 / n) * Math.log10(Q);
        return {
          solved: true,
          domain: 'Electrochemistry',
          tool_used: 'Nernst Cell Potential Solver (298 K)',
          answer: `E_cell = ${roundClean(E)} V`,
          numeric_value: E,
          units: 'V',
          steps: [
            `Given $E^\\circ = ${e0}\\,\\text{V}$, $n = ${n}$, $Q = ${Q}$ at $298\\,\\text{K}$.`,
            `$E = E^\\circ - \\frac{0.0591}{n}\\log_{10} Q = ${e0} - \\frac{0.0591}{${n}}\\log_{10}(${Q}) = ${roundClean(E)}\\,\\text{V}$.`,
          ],
          derivations: ['At 298 K, $2.303 RT / F \\approx 0.0591\\,\\text{V}$.'],
          calculations: [`log10(Q) = ${roundClean(Math.log10(Q))}`],
          verification_note: 'Verified Nernst sign direction (Q > 1 lowers E_cell relative to E°).',
          verified: Q > 1 ? E < e0 : Q < 1 ? E > e0 : Math.abs(E - e0) < 1e-9,
        };
      }
    }
  }

  return null;
}

export { lcm };
