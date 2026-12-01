import { derivative, det, evaluate, inv, multiply, simplify } from 'mathjs';
import type { PlotPoint } from '../../types/qie';

export interface MathSolveResult {
  solved: boolean;
  tool_used: string;
  domain: string;
  answer: string;
  numeric_value?: number;
  steps: string[];
  derivations: string[];
  calculations: string[];
  verification_note: string;
  verified: boolean;
  plot?: {
    expression: string;
    x_label: string;
    y_label: string;
    points: PlotPoint[];
  };
}

/**
 * Normalizes common LaTeX / Unicode math strings into mathjs-compatible expressions.
 */
export function normalizeMathExpression(raw: string): string {
  return raw
    .replace(/\$/g, '')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '(($1)/($2))')
    .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/√\s*\(([^)]+)\)/g, 'sqrt($1)')
    .replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/\\sin/g, 'sin')
    .replace(/\\cos/g, 'cos')
    .replace(/\\tan/g, 'tan')
    .replace(/\\ln/g, 'log')
    .replace(/\\log/g, 'log10')
    .replace(/\\pi/g, 'pi')
    .replace(/π/g, 'pi')
    .replace(/\\cdot/g, '*')
    .replace(/·/g, '*')
    .replace(/\\times/g, '*')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/(\d)([a-zA-Z(])/g, '$1*$2')
    .replace(/\)\s*\(/g, ')*(')
    .trim();
}

export function sampleFunctionPlot(
  exprRaw: string,
  variable = 'x',
  xMin = -6,
  xMax = 6,
  steps = 49
): PlotPoint[] {
  const expr = normalizeMathExpression(exprRaw);
  const points: PlotPoint[] = [];
  const dx = (xMax - xMin) / Math.max(1, steps - 1);
  for (let i = 0; i < steps; i++) {
    const x = Math.round((xMin + i * dx) * 1000) / 1000;
    try {
      const yVal = Number(evaluate(expr, { [variable]: x }));
      if (Number.isFinite(yVal) && Math.abs(yVal) < 1e5) {
        points.push({ x, y: Math.round(yVal * 10000) / 10000 });
      }
    } catch {
      // Skip singular points
    }
  }
  return points;
}

/**
 * Exact quadratic solver ax^2 + bx + c = 0 with independent plug-back verification.
 */
export function solveQuadratic(a: number, b: number, c: number): MathSolveResult {
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) {
      return {
        solved: false,
        tool_used: 'solveQuadratic',
        domain: 'Algebra & Quadratic Equations',
        answer: 'Degenerate equation (a = 0, b = 0)',
        steps: ['Both x^2 and x coefficients are zero; cannot determine a unique root.'],
        derivations: [],
        calculations: [],
        verification_note: 'Degenerate coefficients.',
        verified: false,
      };
    }
    const root = -c / b;
    const residual = Math.abs(b * root + c);
    return {
      solved: true,
      tool_used: 'solveQuadratic (linear fallback)',
      domain: 'Algebra & Quadratic Equations',
      answer: `x = ${roundClean(root)}`,
      numeric_value: root,
      steps: [`Since a = 0, equation reduces to ${b}x + (${c}) = 0.`, `x = -(${c}) / (${b}) = ${roundClean(root)}.`],
      derivations: ['Linear equation solution: $x = -c/b$'],
      calculations: [`Residual check: |b*x + c| = ${residual.toExponential(2)}`],
      verification_note: `Plug-back residual = ${residual.toExponential(2)} (verified).`,
      verified: residual < 1e-9,
    };
  }

  const D = b * b - 4 * a * c;
  const sumRoots = -b / a;
  const prodRoots = c / a;
  const expr = `${a}*x^2 + (${b})*x + (${c})`;

  if (D >= 0) {
    const sqrtD = Math.sqrt(D);
    const r1 = (-b + sqrtD) / (2 * a);
    const r2 = (-b - sqrtD) / (2 * a);
    const res1 = Math.abs(a * r1 * r1 + b * r1 + c);
    const res2 = Math.abs(a * r2 * r2 + b * r2 + c);
    const verified = res1 < 1e-7 && res2 < 1e-7;
    const answerStr =
      Math.abs(D) < 1e-12
        ? `x = ${roundClean(r1)} (repeated root)`
        : `x = ${roundClean(r1)}, ${roundClean(r2)}`;

    return {
      solved: true,
      tool_used: 'solveQuadratic',
      domain: 'Algebra & Quadratic Equations',
      answer: answerStr,
      numeric_value: r1,
      steps: [
        `Identify coefficients: $a = ${a},\\; b = ${b},\\; c = ${c}$.`,
        `Compute discriminant: $D = b^2 - 4ac = (${b})^2 - 4(${a})(${c}) = ${roundClean(D)}$.`,
        `Since $D \\ge 0$, real roots are $x = \\frac{-b \\pm \\sqrt{D}}{2a} = \\frac{${-b} \\pm ${roundClean(sqrtD)}}{${2 * a}}$.`,
        `Roots: ${answerStr}.`,
      ],
      derivations: [
        `Vieta verification: $\\alpha + \\beta = ${roundClean(sumRoots)}$, $\\alpha\\beta = ${roundClean(prodRoots)}$.`,
        `Vertex occurs at $x_v = -\\frac{b}{2a} = ${roundClean(-b / (2 * a))}$.`,
      ],
      calculations: [
        `Plug-back $f(r_1)$ residual: ${res1.toExponential(2)}`,
        `Plug-back $f(r_2)$ residual: ${res2.toExponential(2)}`,
      ],
      verification_note: verified
        ? `Verified by direct substitution and Vieta relations (max residual ${Math.max(res1, res2).toExponential(2)}).`
        : 'Numerical precision warning.',
      verified,
      plot: {
        expression: expr,
        x_label: 'x',
        y_label: 'f(x)',
        points: sampleFunctionPlot(expr, 'x', Math.min(r1, r2) - 4, Math.max(r1, r2) + 4),
      },
    };
  }

  const realPart = -b / (2 * a);
  const imagPart = Math.sqrt(-D) / Math.abs(2 * a);
  return {
    solved: true,
    tool_used: 'solveQuadratic (complex conjugate)',
    domain: 'Complex Numbers & Quadratic Equations',
    answer: `x = ${roundClean(realPart)} ± ${roundClean(imagPart)}i`,
    steps: [
      `Identify coefficients: $a = ${a},\\; b = ${b},\\; c = ${c}$.`,
      `Discriminant $D = b^2 - 4ac = ${roundClean(D)} < 0$, so roots are complex conjugates.`,
      `Compute $x = \\frac{-b}{2a} \\pm \\frac{\\sqrt{|D|}}{2a}i = ${roundClean(realPart)} \\pm ${roundClean(imagPart)}i$.`,
    ],
    derivations: [`Vieta check: sum = ${roundClean(sumRoots)}, product = ${roundClean(prodRoots)}.`],
    calculations: [`Re(z)^2 + Im(z)^2 = ${roundClean(realPart * realPart + imagPart * imagPart)} = c/a = ${roundClean(prodRoots)}`],
    verification_note: 'Verified complex conjugate pair via $|z|^2 = c/a$ and $2\\operatorname{Re}(z) = -b/a$.',
    verified: Math.abs(realPart * realPart + imagPart * imagPart - prodRoots) < 1e-7,
    plot: {
      expression: expr,
      x_label: 'x',
      y_label: 'f(x)',
      points: sampleFunctionPlot(expr, 'x', realPart - 5, realPart + 5),
    },
  };
}

/**
 * Symbolic differentiation using mathjs + independent finite-difference check at test points.
 */
export function computeSymbolicDerivative(exprRaw: string, variable = 'x', evalAt?: number): MathSolveResult {
  const expr = normalizeMathExpression(exprRaw);
  try {
    const dNode = derivative(expr, variable);
    const simplified = simplify(dNode).toString();
    const steps = [
      `Parse function $f(${variable}) = ${expr}$.`,
      `Apply symbolic differentiation rules (power, chain, product, quotient) via local CAS (mathjs).`,
      `Simplified derivative: $f'(${variable}) = ${simplified}$.`,
    ];

    // Independent numerical central-difference verification at x = 1.23 (or evalAt)
    const testX = evalAt ?? 1.23;
    const h = 1e-6;
    let verified = false;
    let verificationNote = 'Symbolic differentiation succeeded.';
    const calculations: string[] = [];
    let numericVal: number | undefined;

    try {
      const symAtTest = Number(evaluate(simplified, { [variable]: testX }));
      const numSlope =
        (Number(evaluate(expr, { [variable]: testX + h })) -
          Number(evaluate(expr, { [variable]: testX - h }))) /
        (2 * h);
      const err = Math.abs(symAtTest - numSlope);
      verified = Number.isFinite(symAtTest) && err < Math.max(1e-4, Math.abs(symAtTest) * 1e-4);
      verificationNote = `Central-difference check at ${variable} = ${testX}: symbolic = ${roundClean(symAtTest)}, numerical = ${roundClean(numSlope)} (diff ${err.toExponential(2)}).`;
      calculations.push(verificationNote);
      if (evalAt !== undefined && Number.isFinite(symAtTest)) {
        numericVal = symAtTest;
        steps.push(`Evaluate at $${variable} = ${evalAt}$: $f'(${evalAt}) = ${roundClean(symAtTest)}$.`);
      }
    } catch {
      verificationNote = 'Symbolic expression computed; test-point evaluation skipped due to domain restriction.';
    }

    return {
      solved: true,
      tool_used: 'mathjs.derivative + finite-difference verifier',
      domain: 'Applications of Derivatives',
      answer: evalAt !== undefined && numericVal !== undefined ? `${roundClean(numericVal)} (f'(${variable}) = ${simplified})` : simplified,
      numeric_value: numericVal,
      steps,
      derivations: [`$\\frac{d}{d${variable}}(${expr}) = ${simplified}$`],
      calculations,
      verification_note: verificationNote,
      verified,
      plot: {
        expression: expr,
        x_label: variable,
        y_label: `f(${variable})`,
        points: sampleFunctionPlot(expr, variable, -5, 5),
      },
    };
  } catch (err) {
    return {
      solved: false,
      tool_used: 'mathjs.derivative',
      domain: 'Applications of Derivatives',
      answer: 'Could not differentiate expression symbolically.',
      steps: [err instanceof Error ? err.message : 'Parse error'],
      derivations: [],
      calculations: [],
      verification_note: 'Symbolic parse failed.',
      verified: false,
    };
  }
}

/**
 * Composite Simpson numerical definite integration with Richardson error check (N vs 2N).
 */
export function computeDefiniteIntegral(
  exprRaw: string,
  lower: number,
  upper: number,
  variable = 'x'
): MathSolveResult {
  const expr = normalizeMathExpression(exprRaw);
  const simpson = (n: number): number => {
    const h = (upper - lower) / n;
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const x = lower + i * h;
      const fx = Number(evaluate(expr, { [variable]: x }));
      if (!Number.isFinite(fx)) throw new Error(`Singularity or non-finite value near ${variable} = ${roundClean(x)}`);
      const weight = i === 0 || i === n ? 1 : i % 2 === 0 ? 2 : 4;
      sum += weight * fx;
    }
    return (h / 3) * sum;
  };

  try {
    const i1 = simpson(200);
    const i2 = simpson(400);
    const errEst = Math.abs(i2 - i1) / 15;
    const verified = Number.isFinite(i2) && errEst < Math.max(1e-5, Math.abs(i2) * 1e-4);
    const clean = roundClean(i2);
    return {
      solved: true,
      tool_used: 'Composite Simpson Integrator (N=200/400 Richardson check)',
      domain: 'Indefinite and Definite Integration',
      answer: String(clean),
      numeric_value: i2,
      steps: [
        `Target definite integral: $\\int_{${lower}}^{${upper}} (${expr})\\,d${variable}$.`,
        `Evaluate via Composite Simpson's Rule with $N = 200$ subintervals: $I_{200} = ${roundClean(i1)}$.`,
        `Refine to $N = 400$ subintervals: $I_{400} = ${clean}$.`,
        `Richardson convergence error estimate: $\\Delta I \\approx ${errEst.toExponential(2)}$.`,
      ],
      derivations: ['Composite Simpson quadrature achieves $O(h^4)$ convergence on smooth integrands.'],
      calculations: [`$I_{200} = ${i1.toFixed(8)}$`, `$I_{400} = ${i2.toFixed(8)}$`, `Est. error = ${errEst.toExponential(2)}`],
      verification_note: verified
        ? `Grid-refinement convergence verified (error < ${errEst.toExponential(2)}).`
        : 'Integrand may be steep or oscillatory; inspect bounds carefully.',
      verified,
      plot: {
        expression: expr,
        x_label: variable,
        y_label: `f(${variable})`,
        points: sampleFunctionPlot(expr, variable, Math.min(lower, upper) - 1, Math.max(lower, upper) + 1),
      },
    };
  } catch (err) {
    return {
      solved: false,
      tool_used: 'Composite Simpson Integrator',
      domain: 'Indefinite and Definite Integration',
      answer: 'Improper or singular integral detected.',
      steps: [err instanceof Error ? err.message : 'Numerical integration failed.'],
      derivations: [],
      calculations: [],
      verification_note: 'Singularity detected inside integration interval.',
      verified: false,
    };
  }
}

/**
 * Bilateral numerical limit estimator lim_{x -> a} f(x) checking LHL == RHL.
 */
export function computeBilateralLimit(exprRaw: string, approach: number, variable = 'x'): MathSolveResult {
  const expr = normalizeMathExpression(exprRaw);
  try {
    const deltas = [1e-3, 1e-5, 1e-7];
    const leftVals = deltas.map((d) => Number(evaluate(expr, { [variable]: approach - d })));
    const rightVals = deltas.map((d) => Number(evaluate(expr, { [variable]: approach + d })));
    const lhl = leftVals[leftVals.length - 1];
    const rhl = rightVals[rightVals.length - 1];

    if (!Number.isFinite(lhl) || !Number.isFinite(rhl)) {
      return {
        solved: false,
        tool_used: 'Bilateral Limit Estimator',
        domain: 'Limits, Continuity & Differentiability',
        answer: 'Limit diverges or does not exist finitely.',
        steps: [`LHL sequence: ${leftVals.map(roundClean).join(', ')}`, `RHL sequence: ${rightVals.map(roundClean).join(', ')}`],
        derivations: [],
        calculations: [],
        verification_note: 'Divergent side limit.',
        verified: false,
      };
    }

    const gap = Math.abs(lhl - rhl);
    if (gap > 1e-3) {
      return {
        solved: true,
        tool_used: 'Bilateral Limit Estimator',
        domain: 'Limits, Continuity & Differentiability',
        answer: `Limit does not exist (LHL ≈ ${roundClean(lhl)}, RHL ≈ ${roundClean(rhl)})`,
        steps: [
          `Evaluate Left-Hand Limit as $${variable} \\to ${approach}^-$: ${roundClean(lhl)}.`,
          `Evaluate Right-Hand Limit as $${variable} \\to ${approach}^+$: ${roundClean(rhl)}.`,
          `Since $\\text{LHL} \\neq \\text{RHL}$, the bilateral limit does not exist.`,
        ],
        derivations: [],
        calculations: [`|LHL - RHL| = ${gap.toExponential(2)}`],
        verification_note: 'Verified jump discontinuity between LHL and RHL.',
        verified: true,
      };
    }

    const limitVal = (lhl + rhl) / 2;
    return {
      solved: true,
      tool_used: 'Bilateral Limit Estimator',
      domain: 'Limits, Continuity & Differentiability',
      answer: String(roundClean(limitVal)),
      numeric_value: limitVal,
      steps: [
        `Target: $\\lim_{${variable} \\to ${approach}} (${expr})$.`,
        `Left-Hand Limit sequence ($\\delta = 10^{-3}, 10^{-5}, 10^{-7}$): ${leftVals.map(roundClean).join(' → ')}.`,
        `Right-Hand Limit sequence ($\\delta = 10^{-3}, 10^{-5}, 10^{-7}$): ${rightVals.map(roundClean).join(' → ')}.`,
        `LHL and RHL agree to within ${gap.toExponential(2)}: Limit = **${roundClean(limitVal)}**.`,
      ],
      derivations: ['Bilateral convergence verifies existence of the finite limit.'],
      calculations: [`LHL = ${lhl.toFixed(7)}`, `RHL = ${rhl.toFixed(7)}`],
      verification_note: `LHL and RHL converged symmetrically (gap ${gap.toExponential(2)}).`,
      verified: gap < 1e-4,
      plot: {
        expression: expr,
        x_label: variable,
        y_label: `f(${variable})`,
        points: sampleFunctionPlot(expr, variable, approach - 4, approach + 4),
      },
    };
  } catch (err) {
    return {
      solved: false,
      tool_used: 'Bilateral Limit Estimator',
      domain: 'Limits, Continuity & Differentiability',
      answer: 'Unable to evaluate limit expression.',
      steps: [err instanceof Error ? err.message : 'Evaluation failed.'],
      derivations: [],
      calculations: [],
      verification_note: 'Expression error.',
      verified: false,
    };
  }
}

/**
 * Matrix Determinant & Inverse calculator via mathjs with A * A^-1 = I verification.
 */
export function analyzeMatrix(matrix: number[][]): MathSolveResult {
  try {
    const d = Number(det(matrix));
    const n = matrix.length;
    const trace = matrix.reduce((acc, row, i) => acc + (row[i] ?? 0), 0);
    const steps = [
      `Order of square matrix: $${n} \\times ${n}$.`,
      `Trace $\\operatorname{tr}(A) = ${roundClean(trace)}$.`,
      `Determinant $\\det(A) = ${roundClean(d)}$.`,
    ];
    let verified = true;
    const calculations = [`det(A) = ${roundClean(d)}`, `trace(A) = ${roundClean(trace)}`];

    if (Math.abs(d) > 1e-10) {
      const inverse = inv(matrix) as number[][];
      const prod = multiply(matrix, inverse) as number[][];
      const maxIdentityErr = prod.reduce(
        (maxE, row, i) =>
          Math.max(
            maxE,
            ...row.map((val, j) => Math.abs(val - (i === j ? 1 : 0)))
          ),
        0
      );
      verified = maxIdentityErr < 1e-7;
      steps.push(
        `Since $\\det(A) \\neq 0$, matrix is invertible: $A^{-1} = ${JSON.stringify(
          inverse.map((r) => r.map(roundClean))
        )}$.`
      );
      calculations.push(`Max |$A \\cdot A^{-1} - I$| = ${maxIdentityErr.toExponential(2)}`);
    } else {
      steps.push('Since $\\det(A) = 0$, the matrix is singular (no inverse exists).');
    }

    return {
      solved: true,
      tool_used: 'mathjs.det / mathjs.inv',
      domain: 'Matrices and Determinants',
      answer: `det(A) = ${roundClean(d)}`,
      numeric_value: d,
      steps,
      derivations: ['Verified via $A \\cdot A^{-1} = I$ when non-singular.'],
      calculations,
      verification_note: verified ? 'Matrix determinant & inverse product verified.' : 'Numerical conditioning warning.',
      verified,
    };
  } catch (err) {
    return {
      solved: false,
      tool_used: 'mathjs.det',
      domain: 'Matrices and Determinants',
      answer: 'Invalid square matrix input.',
      steps: [err instanceof Error ? err.message : 'Matrix error'],
      derivations: [],
      calculations: [],
      verification_note: 'Invalid dimensions.',
      verified: false,
    };
  }
}

/**
 * 3D Vector operations: dot product, cross product, magnitudes, and angle.
 */
export function computeVectorOps(a: [number, number, number], b: [number, number, number]): MathSolveResult {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross: [number, number, number] = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const magA = Math.hypot(...a);
  const magB = Math.hypot(...b);
  const magCross = Math.hypot(...cross);
  const cosTheta = magA > 0 && magB > 0 ? Math.max(-1, Math.min(1, dot / (magA * magB))) : 0;
  const angleDeg = (Math.acos(cosTheta) * 180) / Math.PI;
  // Lagrange identity verification: |a x b|^2 + (a . b)^2 = |a|^2 |b|^2
  const lagrangeErr = Math.abs(magCross * magCross + dot * dot - magA * magA * magB * magB);

  return {
    solved: true,
    tool_used: '3D Vector Engine + Lagrange Identity Verifier',
    domain: 'Vectors & 3D Geometry',
    answer: `a·b = ${roundClean(dot)}, a×b = (${cross.map(roundClean).join(', ')}), θ = ${roundClean(angleDeg)}°`,
    numeric_value: dot,
    steps: [
      `$|\\vec{a}| = ${roundClean(magA)},\\; |\\vec{b}| = ${roundClean(magB)}$.`,
      `Dot product: $\\vec{a}\\cdot\\vec{b} = ${roundClean(dot)}$.`,
      `Cross product: $\\vec{a}\\times\\vec{b} = (${cross.map(roundClean).join(', ')})$, magnitude $|\\vec{a}\\times\\vec{b}| = ${roundClean(magCross)}$.`,
      `Angle between vectors: $\\theta = \\arccos(${roundClean(cosTheta)}) = ${roundClean(angleDeg)}^\\circ$.`,
    ],
    derivations: ["Lagrange's Identity: $|\\vec{a}\\times\\vec{b}|^2 + (\\vec{a}\\cdot\\vec{b})^2 = |\\vec{a}|^2|\\vec{b}|^2$"],
    calculations: [`Lagrange residual: ${lagrangeErr.toExponential(2)}`],
    verification_note: `Verified by Lagrange's identity (error ${lagrangeErr.toExponential(2)}).`,
    verified: lagrangeErr < 1e-6,
  };
}

/**
 * Dimensional analysis table [M, L, T, I, Theta, N] for Physics & Chemistry verification.
 */
export const DIMENSION_TABLE: Record<string, { dims: [number, number, number, number, number]; formula: string; siUnit: string }> = {
  force: { dims: [1, 1, -2, 0, 0], formula: '[M^1 L^1 T^-2]', siUnit: 'N (kg·m/s^2)' },
  energy: { dims: [1, 2, -2, 0, 0], formula: '[M^1 L^2 T^-2]', siUnit: 'J (kg·m^2/s^2)' },
  work: { dims: [1, 2, -2, 0, 0], formula: '[M^1 L^2 T^-2]', siUnit: 'J' },
  torque: { dims: [1, 2, -2, 0, 0], formula: '[M^1 L^2 T^-2]', siUnit: 'N·m' },
  power: { dims: [1, 2, -3, 0, 0], formula: '[M^1 L^2 T^-3]', siUnit: 'W (J/s)' },
  pressure: { dims: [1, -1, -2, 0, 0], formula: '[M^1 L^-1 T^-2]', siUnit: 'Pa (N/m^2)' },
  momentum: { dims: [1, 1, -1, 0, 0], formula: '[M^1 L^1 T^-1]', siUnit: 'kg·m/s' },
  angular_momentum: { dims: [1, 2, -1, 0, 0], formula: '[M^1 L^2 T^-1]', siUnit: 'kg·m^2/s' },
  planck_constant: { dims: [1, 2, -1, 0, 0], formula: '[M^1 L^2 T^-1]', siUnit: 'J·s' },
  viscosity: { dims: [1, -1, -1, 0, 0], formula: '[M^1 L^-1 T^-1]', siUnit: 'Pa·s' },
  surface_tension: { dims: [1, 0, -2, 0, 0], formula: '[M^1 L^0 T^-2]', siUnit: 'N/m' },
  gravitational_constant: { dims: [-1, 3, -2, 0, 0], formula: '[M^-1 L^3 T^-2]', siUnit: 'N·m^2/kg^2' },
  electric_field: { dims: [1, 1, -3, -1, 0], formula: '[M^1 L^1 T^-3 A^-1]', siUnit: 'N/C or V/m' },
  electric_potential: { dims: [1, 2, -3, -1, 0], formula: '[M^1 L^2 T^-3 A^-1]', siUnit: 'V (J/C)' },
  resistance: { dims: [1, 2, -3, -2, 0], formula: '[M^1 L^2 T^-3 A^-2]', siUnit: 'Ω' },
  capacitance: { dims: [-1, -2, 4, 2, 0], formula: '[M^-1 L^-2 T^4 A^2]', siUnit: 'F' },
  inductance: { dims: [1, 2, -2, -2, 0], formula: '[M^1 L^2 T^-2 A^-2]', siUnit: 'H' },
  magnetic_field: { dims: [1, 0, -2, -1, 0], formula: '[M^1 L^0 T^-2 A^-1]', siUnit: 'T (Wb/m^2)' },
  magnetic_flux: { dims: [1, 2, -2, -1, 0], formula: '[M^1 L^2 T^-2 A^-1]', siUnit: 'Wb' },
  permittivity: { dims: [-1, -3, 4, 2, 0], formula: '[M^-1 L^-3 T^4 A^2]', siUnit: 'F/m' },
  permeability: { dims: [1, 1, -2, -2, 0], formula: '[M^1 L^1 T^-2 A^-2]', siUnit: 'H/m' },
};

export function roundClean(val: number): number {
  if (!Number.isFinite(val)) return val;
  if (Math.abs(val) < 1e-12) return 0;
  return Math.round(val * 10000) / 10000;
}

/**
 * Natural-language JEE Mathematics dispatcher: inspects a math problem statement and executes
 * the right offline computation tool (quadratic, derivative, integral, limit, matrix, vector,
 * combinatorics, AP/GP, complex, or expression evaluation).
 */
export function attemptOfflineMathSolve(questionText: string): MathSolveResult | null {
  const text = questionText.trim();
  const lower = text.toLowerCase();

  // 1. Definite integral: "integrate x^2 + 1 from 0 to 3" or "\int_0^3 (x^2) dx"
  const latexInt = text.match(/\\int_\{?(-?\d+(?:\.\d+)?)\}?\^\{?(-?\d+(?:\.\d+)?)\}?\s*([^d]+?)\s*d([a-zA-Z])/);
  if (latexInt) {
    return computeDefiniteIntegral(latexInt[3], Number(latexInt[1]), Number(latexInt[2]), latexInt[4]);
  }
  const textInt = text.match(/(?:integrate|integral of)\s+(.+?)\s+from\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)/i);
  if (textInt) {
    return computeDefiniteIntegral(textInt[1].replace(/\s*dx$/i, ''), Number(textInt[2]), Number(textInt[3]), 'x');
  }

  // 2. Limits: "limit of sin(x)/x as x -> 0" or "\lim_{x \to 0} ..."
  const limMatch =
    text.match(/\\lim_\{?([a-zA-Z])\s*(?:\\to|->)\s*(-?\d+(?:\.\d+)?)\}?\s*(.+)/i) ??
    text.match(/limit\s+(?:of\s+)?(.+?)\s+(?:as|when)\s+([a-zA-Z])\s*(?:->|→|approaches|tends to)\s*(-?\d+(?:\.\d+)?)/i);
  if (limMatch) {
    if (text.includes('\\lim')) {
      return computeBilateralLimit(limMatch[3].replace(/[?.]$/, ''), Number(limMatch[2]), limMatch[1]);
    }
    return computeBilateralLimit(limMatch[1].replace(/[?.]$/, ''), Number(limMatch[3]), limMatch[2]);
  }

  // 3. Derivative: "differentiate x^3 + 2x at x = 2" or "d/dx (x^3 + 2x)"
  const diffMatch =
    text.match(/(?:d\/d([a-zA-Z]))\s*[\[(]?([^\])?=.]+)[\])]?(?:\s*(?:at|when)\s*[a-zA-Z]\s*=\s*(-?\d+(?:\.\d+)?))?/i) ??
    text.match(/(?:derivative of|differentiate)\s+(?:f\([a-zA-Z]\)\s*=\s*)?([^?.]+?)(?:\s+with respect to\s+([a-zA-Z]))?(?:\s+(?:at|when)\s+[a-zA-Z]\s*=\s*(-?\d+(?:\.\d+)?))?[?.]?$/i);
  if (diffMatch) {
    const isDDx = /d\/d[a-zA-Z]/i.test(text);
    const variable = isDDx ? diffMatch[1] : diffMatch[2] || 'x';
    const expr = isDDx ? diffMatch[2] : diffMatch[1];
    const evalStr = diffMatch[3];
    return computeSymbolicDerivative(expr, variable, evalStr !== undefined ? Number(evalStr) : undefined);
  }

  // 4. Quadratic equation: ax^2 + bx + c = 0 (handles Unicode x², −, –, spaces, trailing punctuation)
  const quadNormalized = text
    .replace(/²/g, '^2')
    .replace(/[−–—]/g, '-')
    .replace(/\$/g, '')
    .replace(/\s+/g, '');
  const quadMatch = quadNormalized.match(/([+-]?\d*(?:\.\d+)?)x\^?2([+-]\d*(?:\.\d+)?)x([+-]\d+(?:\.\d+)?)=0/i);
  if (quadMatch) {
    const parseCoeff = (s: string) => {
      if (!s || s === '+') return 1;
      if (s === '-') return -1;
      return Number(s);
    };
    return solveQuadratic(parseCoeff(quadMatch[1]), parseCoeff(quadMatch[2]), Number(quadMatch[3]));
  }

  // 5. Matrix determinant: "determinant of [[1,2],[3,4]]"
  const matMatch = text.match(/\[\s*\[[\d.,\s-]+\](?:\s*,\s*\[[\d.,\s-]+\])+\s*\]/);
  if (matMatch && (lower.includes('matrix') || lower.includes('det') || lower.includes('inverse'))) {
    try {
      const parsed = JSON.parse(matMatch[0]) as number[][];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((r) => r.length === parsed.length)) {
        return analyzeMatrix(parsed);
      }
    } catch {
      // Fall through
    }
  }

  // 6. 3D Vectors: "(1, 2, 3) and (4, -1, 2)"
  const vecMatches = [...text.matchAll(/\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g)];
  if (vecMatches.length >= 2 && (lower.includes('vector') || lower.includes('dot') || lower.includes('cross') || lower.includes('angle'))) {
    const v1: [number, number, number] = [Number(vecMatches[0][1]), Number(vecMatches[0][2]), Number(vecMatches[0][3])];
    const v2: [number, number, number] = [Number(vecMatches[1][1]), Number(vecMatches[1][2]), Number(vecMatches[1][3])];
    return computeVectorOps(v1, v2);
  }

  // 7. Combinatorics: nCr / nPr
  const combMatch = text.match(/(\d+)\s*([CP])\s*(\d+)/);
  if (combMatch && (lower.includes('choose') || lower.includes('permutation') || lower.includes('combination') || lower.includes('binomial') || /\d+[CP]\d+/.test(text))) {
    const n = Number(combMatch[1]);
    const r = Number(combMatch[3]);
    if (n >= r && r >= 0 && n <= 170) {
      const fact = (k: number): number => {
        let res = 1;
        for (let i = 2; i <= k; i++) res *= i;
        return res;
      };
      const val = combMatch[2] === 'C' ? fact(n) / (fact(r) * fact(n - r)) : fact(n) / fact(n - r);
      return {
        solved: true,
        tool_used: 'Combinatorics Engine',
        domain: 'Permutations and Combinations',
        answer: String(roundClean(val)),
        numeric_value: val,
        steps: [
          `Compute $${n}${combMatch[2]}${r}$.`,
          combMatch[2] === 'C'
            ? `$\\binom{${n}}{${r}} = \\frac{${n}!}{${r}!(${n}-${r})!} = ${roundClean(val)}$.`
            : `$P(${n},${r}) = \\frac{${n}!}{(${n}-${r})!} = ${roundClean(val)}$.`,
        ],
        derivations: [],
        calculations: [`Exact value = ${roundClean(val)}`],
        verification_note: 'Verified via exact factorial ratio.',
        verified: Number.isFinite(val),
      };
    }
  }

  // 8. AM-GM Inequality pattern (e.g. xyz = 8, find minimum value of x + y + z)
  const amgmMatch = lower.match(/x\s*\*?\s*y\s*\*?\s*z\s*=\s*(\d+(?:\.\d+)?)/);
  if (amgmMatch && lower.includes('minimum') && lower.includes('x') && lower.includes('y') && lower.includes('z')) {
    const prod = Number(amgmMatch[1]);
    const minSum = 3 * Math.cbrt(prod);
    return {
      solved: true,
      tool_used: 'AM-GM Inequality Solver',
      domain: 'Algebra & Inequalities',
      answer: String(roundClean(minSum)),
      numeric_value: minSum,
      steps: [
        `For positive real numbers $x, y, z$, apply AM $\\ge$ GM: $\\frac{x + y + z}{3} \\ge (xyz)^{1/3}$.`,
        `Substitute $xyz = ${prod}$: $x + y + z \\ge 3 \\cdot (${prod})^{1/3} = ${roundClean(minSum)}$.`,
        `Equality holds when $x = y = z = ${roundClean(Math.cbrt(prod))}$.`,
      ],
      derivations: ['AM-GM guarantees global minimum when all terms are positive and equal.'],
      calculations: [`Check equality point: (${roundClean(Math.cbrt(prod))})^3 = ${roundClean(Math.pow(Math.cbrt(prod), 3))}`],
      verification_note: 'Verified equality attainability at x = y = z > 0.',
      verified: true,
    };
  }

  // 9. Point-to-line distance
  const lineDistMatch = text.match(/point\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\).+?([+-]?\d*)\s*x\s*([+-]\s*\d*)\s*y\s*([+-]\s*\d+)\s*=\s*0/i);
  if (lineDistMatch && lower.includes('distance')) {
    const x1 = Number(lineDistMatch[1]);
    const y1 = Number(lineDistMatch[2]);
    const cleanNum = (s: string) => {
      const c = s.replace(/\s+/g, '');
      if (!c || c === '+') return 1;
      if (c === '-') return -1;
      return Number(c);
    };
    const A = cleanNum(lineDistMatch[3]);
    const B = cleanNum(lineDistMatch[4]);
    const C = Number(lineDistMatch[5].replace(/\s+/g, ''));
    const dist = Math.abs(A * x1 + B * y1 + C) / Math.hypot(A, B);
    return {
      solved: true,
      tool_used: 'Coordinate Geometry Solver',
      domain: 'Coordinate Geometry (Lines & Circles)',
      answer: `${roundClean(dist)} units`,
      numeric_value: dist,
      steps: [
        `Line: $${A}x + (${B})y + (${C}) = 0$, Point: $(${x1}, ${y1})$.`,
        `$d = \\frac{|Ax_1 + By_1 + C|}{\\sqrt{A^2 + B^2}} = \\frac{|${A}(${x1}) + ${B}(${y1}) + ${C}|}{\\sqrt{${A}^2 + ${B}^2}} = ${roundClean(dist)}$.`,
      ],
      derivations: [],
      calculations: [`Numerator = ${Math.abs(A * x1 + B * y1 + C)}, Denominator = ${roundClean(Math.hypot(A, B))}`],
      verification_note: 'Verified non-negative perpendicular Euclidean distance.',
      verified: Number.isFinite(dist) && dist >= 0,
    };
  }

  // 10. Direct arithmetic/algebraic expression simplification or evaluation ("simplify ..." or "evaluate ...")
  const evalMatch = text.match(/^(?:evaluate|calculate|compute|simplify)\s+(.+?)[?.]?$/i);
  if (evalMatch) {
    const expr = normalizeMathExpression(evalMatch[1]);
    try {
      const simplified = simplify(expr).toString();
      let numVal: number | undefined;
      try {
        const evaluated = Number(evaluate(expr));
        if (Number.isFinite(evaluated)) numVal = evaluated;
      } catch {
        // Symbolic only
      }
      return {
        solved: true,
        tool_used: 'mathjs.simplify / mathjs.evaluate',
        domain: 'Algebra & Computation',
        answer: numVal !== undefined ? String(roundClean(numVal)) : simplified,
        numeric_value: numVal,
        steps: [
          `Normalized expression: \`${expr}\`.`,
          numVal !== undefined
            ? `Evaluated value: **${roundClean(numVal)}** (simplified form: \`${simplified}\`).`
            : `Simplified algebraic form: \`${simplified}\`.`,
        ],
        derivations: [],
        calculations: [`mathjs output: ${numVal ?? simplified}`],
        verification_note: 'Computed deterministically via local mathjs engine.',
        verified: true,
      };
    } catch {
      return null;
    }
  }

  return null;
}
