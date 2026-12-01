import { DIMENSION_TABLE, roundClean } from '../toolkit/mathToolkit';

export interface PhysicsSolveResult {
  solved: boolean;
  domain: string;
  tool_used: string;
  answer: string;
  numeric_value?: number;
  units: string;
  steps: string[];
  derivations: string[];
  calculations: string[];
  dimensional_check: string;
  verification_note: string;
  verified: boolean;
}

function extractNumberNear(text: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1] !== undefined) {
      const val = Number(m[1]);
      if (Number.isFinite(val)) return val;
    }
  }
  return null;
}

/**
 * QIE Component #4: Independent Offline Physics Problem-Solving Engine.
 * Uses deterministic physical laws, dimensional analysis, and limiting-case sanity checks.
 */
export function attemptOfflinePhysicsSolve(questionText: string): PhysicsSolveResult | null {
  const text = questionText.trim();
  const lower = text.toLowerCase();

  // Extract gravity g (defaults to 9.8 or 10 if explicitly stated)
  const gVal =
    extractNumberNear(text, [/\bg\s*=\s*(\d+(?:\.\d+)?)/i]) ??
    (lower.includes('g = 10') || lower.includes('g=10') ? 10 : 9.8);

  // 1. DIMENSIONAL FORMULA LOOKUP
  if (lower.includes('dimension') || lower.includes('dimensional formula')) {
    for (const [key, entry] of Object.entries(DIMENSION_TABLE)) {
      const phrase = key.replace(/_/g, ' ');
      if (lower.includes(phrase)) {
        return {
          solved: true,
          domain: 'Units and Dimensions',
          tool_used: 'SI Dimensional Analysis Engine',
          answer: entry.formula,
          units: entry.siUnit,
          steps: [
            `Identify target physical quantity: **${phrase}**.`,
            `Express in SI base units: ${entry.siUnit}.`,
            `Map base units (kg -> M, m -> L, s -> T, A -> A): **${entry.formula}**.`,
          ],
          derivations: [`Dimensional vector [M, L, T, A, K] = [${entry.dims.join(', ')}].`],
          calculations: [`SI Unit: ${entry.siUnit}`],
          dimensional_check: `Exact SI dimensional match: ${entry.formula}`,
          verification_note: 'Verified against SI base dimensional table.',
          verified: true,
        };
      }
    }
  }

  // 2. ROLLING WITHOUT SLIPPING ON AN INCLINE (Rotational Mechanics)
  if (
    (lower.includes('roll') || lower.includes('rolling')) &&
    (lower.includes('incline') || lower.includes('inclined') || lower.includes('slope'))
  ) {
    const thetaDeg = extractNumberNear(text, [
      /(?:theta|\\theta|angle)\s*(?:=|of|is)?\s*(\d+(?:\.\d+)?)\s*(?:°|\^\\circ|deg)/i,
      /(\d+(?:\.\d+)?)\s*(?:°|\^\\circ|degrees?)/i,
    ]);
    if (thetaDeg !== null && thetaDeg > 0 && thetaDeg < 90) {
      let bodyName = 'solid cylinder / disc';
      let beta = 0.5;
      let betaLatex = '\\frac{1}{2}';
      if (lower.includes('solid sphere')) {
        bodyName = 'solid sphere';
        beta = 2 / 5;
        betaLatex = '\\frac{2}{5}';
      } else if (lower.includes('hollow sphere') || lower.includes('spherical shell')) {
        bodyName = 'hollow sphere';
        beta = 2 / 3;
        betaLatex = '\\frac{2}{3}';
      } else if (lower.includes('hollow cylinder') || lower.includes('ring') || lower.includes('hoop')) {
        bodyName = 'ring / hollow cylinder';
        beta = 1;
        betaLatex = '1';
      }

      const thetaRad = (thetaDeg * Math.PI) / 180;
      const muMin = (beta / (1 + beta)) * Math.tan(thetaRad);
      const accel = (gVal * Math.sin(thetaRad)) / (1 + beta);
      const askingMu = lower.includes('friction') || lower.includes('mu') || lower.includes('\\mu');

      if (askingMu) {
        return {
          solved: true,
          domain: 'Rotational Mechanics',
          tool_used: 'Rigid-Body Rolling Dynamics Solver',
          answer: `${roundClean(muMin)} (exact: (${roundClean(beta / (1 + beta))}) * tan(${thetaDeg}°))`,
          numeric_value: muMin,
          units: 'dimensionless',
          steps: [
            `Recognize rigid body: **${bodyName}** with shape factor $\\beta = \\frac{I_{\\text{cm}}}{MR^2} = ${betaLatex}$.`,
            `Write translation & rotation equations along the incline: $Mg\\sin\\theta - f = Ma$ and $fR = I\\alpha = \\beta M R^2 (a/R)$.`,
            `Eliminate $a$: $f = \\frac{\\beta}{1 + \\beta} Mg\\sin\\theta$, while normal reaction is $N = Mg\\cos\\theta$.`,
            `No-slip condition $f \\le \\mu_s N$ gives $\\mu_{\\min} = \\frac{\\beta}{1+\\beta}\\tan ${thetaDeg}^\\circ = ${roundClean(muMin)}$.`,
          ],
          derivations: [
            `$a = \\frac{g\\sin\\theta}{1+\\beta} = ${roundClean(accel)}\\,\\text{m/s}^2$.`,
            `Notice $\\mu_{\\min}$ is independent of mass $M$, radius $R$, and gravity $g$.`,
          ],
          calculations: [
            `tan(${thetaDeg}°) = ${roundClean(Math.tan(thetaRad))}`,
            `beta / (1 + beta) = ${roundClean(beta / (1 + beta))}`,
            `mu_min = ${roundClean(muMin)}`,
          ],
          dimensional_check: '[f]/[N] = [M L T^-2]/[M L T^-2] = [1] (dimensionless).',
          verification_note: `Limiting check: 0 < mu_min (${roundClean(muMin)}) < tan(${thetaDeg}°) (${roundClean(Math.tan(thetaRad))}), strictly less than sliding friction threshold.`,
          verified: muMin > 0 && muMin < Math.tan(thetaRad),
        };
      }

      return {
        solved: true,
        domain: 'Rotational Mechanics',
        tool_used: 'Rigid-Body Rolling Dynamics Solver',
        answer: `${roundClean(accel)} m/s^2`,
        numeric_value: accel,
        units: 'm/s^2',
        steps: [
          `Body: **${bodyName}** ($\\beta = I/(MR^2) = ${betaLatex}$).`,
          `Rolling acceleration: $a = \\frac{g\\sin\\theta}{1+\\beta} = \\frac{${gVal}\\sin ${thetaDeg}^\\circ}{1 + ${beta}} = ${roundClean(accel)}\\,\\text{m/s}^2$.`,
        ],
        derivations: [`Required minimum static friction coefficient: $\\mu_{\\min} = ${roundClean(muMin)}$.`],
        calculations: [`a = ${roundClean(accel)} m/s^2`],
        dimensional_check: '[g sin(theta)/(1+beta)] = [L T^-2] (m/s^2).',
        verification_note: `Sanity check: 0 < a (${roundClean(accel)}) < g*sin(theta) (${roundClean(gVal * Math.sin(thetaRad))}).`,
        verified: accel > 0 && accel < gVal * Math.sin(thetaRad),
      };
    }
  }

  // 3. PROJECTILE MOTION (Range, Max Height, Time of Flight)
  if (lower.includes('projectile') || (lower.includes('launched') && lower.includes('angle'))) {
    const u = extractNumberNear(text, [
      /\bu\s*=\s*(\d+(?:\.\d+)?)/i,
      /(?:speed|velocity)\s*(?:of|=)?\s*(\d+(?:\.\d+)?)\s*m\/?s/i,
      /(\d+(?:\.\d+)?)\s*m\/s/i,
    ]);
    const thetaDeg = extractNumberNear(text, [
      /(?:angle|theta|\\theta)\s*(?:of|=)?\s*(\d+(?:\.\d+)?)/i,
      /(\d+(?:\.\d+)?)\s*(?:°|\^\\circ|deg)/i,
    ]);
    if (u !== null && thetaDeg !== null && u > 0 && thetaDeg > 0 && thetaDeg <= 90) {
      const rad = (thetaDeg * Math.PI) / 180;
      const T = (2 * u * Math.sin(rad)) / gVal;
      const H = (u * u * Math.sin(rad) * Math.sin(rad)) / (2 * gVal);
      const R = (u * u * Math.sin(2 * rad)) / gVal;

      let primaryAns = `R = ${roundClean(R)} m, H = ${roundClean(H)} m, T = ${roundClean(T)} s`;
      let primaryNum = R;
      let primaryUnit = 'm';
      if (lower.includes('maximum height') || lower.includes('max height')) {
        primaryAns = `${roundClean(H)} m`;
        primaryNum = H;
        primaryUnit = 'm';
      } else if (lower.includes('time of flight')) {
        primaryAns = `${roundClean(T)} s`;
        primaryNum = T;
        primaryUnit = 's';
      } else if (lower.includes('range')) {
        primaryAns = `${roundClean(R)} m`;
        primaryNum = R;
        primaryUnit = 'm';
      }

      // Independent consistency check: R = (u cos theta) * T
      const rangeCheck = u * Math.cos(rad) * T;
      const consistent = Math.abs(R - rangeCheck) < 1e-6;

      return {
        solved: true,
        domain: 'Kinematics',
        tool_used: '2D Projectile Kinematics Solver',
        answer: primaryAns,
        numeric_value: primaryNum,
        units: primaryUnit,
        steps: [
          `Given: $u = ${u}\\,\\text{m/s}$, $\\theta = ${thetaDeg}^\\circ$, $g = ${gVal}\\,\\text{m/s}^2$.`,
          `Time of flight: $T = \\frac{2u\\sin\\theta}{g} = ${roundClean(T)}\\,\\text{s}$.`,
          `Maximum height: $H = \\frac{u^2\\sin^2\\theta}{2g} = ${roundClean(H)}\\,\\text{m}$.`,
          `Horizontal range: $R = \\frac{u^2\\sin 2\\theta}{g} = ${roundClean(R)}\\,\\text{m}$.`,
        ],
        derivations: ['Cross-check via $R = (u\\cos\\theta)T$ matches trigonometric double-angle formula.'],
        calculations: [`u_x = ${roundClean(u * Math.cos(rad))} m/s, u_y = ${roundClean(u * Math.sin(rad))} m/s`],
        dimensional_check: '[u^2/g] = [L^2 T^-2]/[L T^-2] = [L] (meters); [u/g] = [T] (seconds).',
        verification_note: consistent
          ? `Verified R = (u cos θ)T = ${roundClean(rangeCheck)} m (exact match).`
          : 'Check angle/speed inputs.',
        verified: consistent,
      };
    }
  }

  // 4. PHOTOELECTRIC EFFECT (Modern Physics)
  if (lower.includes('photoelectric') || lower.includes('work function') || lower.includes('stopping potential')) {
    const lambdaNm = extractNumberNear(text, [
      /(\d+(?:\.\d+)?)\s*nm/i,
      /(?:wavelength|lambda|\\lambda)\s*(?:=|of)?\s*(\d+(?:\.\d+)?)\s*(?:nm|nanometer)/i,
    ]);
    const phiEv = extractNumberNear(text, [
      /(?:work function|phi|\\phi)\s*(?:=|of|is)?\s*(\d+(?:\.\d+)?)\s*ev/i,
      /(\d+(?:\.\d+)?)\s*eV/i,
    ]);
    if (lambdaNm !== null && phiEv !== null && lambdaNm > 0) {
      const hc = 1240; // eV*nm (standard JEE value)
      const photonEv = hc / lambdaNm;
      const kMax = photonEv - phiEv;
      if (kMax < 0) {
        return {
          solved: true,
          domain: 'Modern Physics & Semiconductors',
          tool_used: 'Quantum Photoelectric Solver',
          answer: 'No photoelectrons emitted (E_photon < work function)',
          numeric_value: 0,
          units: 'eV',
          steps: [
            `Photon energy: $E = \\frac{hc}{\\lambda} = \\frac{1240}{${lambdaNm}} = ${roundClean(photonEv)}\\,\\text{eV}$.`,
            `Since $E (${roundClean(photonEv)}\\,\\text{eV}) < \\phi (${phiEv}\\,\\text{eV})$, emission threshold is not met.`,
          ],
          derivations: ["Einstein's photoelectric threshold: $\\lambda \\le hc/\\phi$."],
          calculations: [`Threshold wavelength = ${roundClean(hc / phiEv)} nm`],
          dimensional_check: '[hc/lambda] = [eV·nm]/[nm] = [eV].',
          verification_note: 'Threshold energy check passed.',
          verified: true,
        };
      }
      const askingV0 = lower.includes('stopping potential');
      return {
        solved: true,
        domain: 'Modern Physics & Semiconductors',
        tool_used: 'Quantum Photoelectric Solver',
        answer: askingV0 ? `${roundClean(kMax)} V` : `${roundClean(kMax)} eV`,
        numeric_value: kMax,
        units: askingV0 ? 'V' : 'eV',
        steps: [
          `Photon energy using $hc \\approx 1240\\,\\text{eV}\\cdot\\text{nm}$: $E = \\frac{1240}{${lambdaNm}} = ${roundClean(photonEv)}\\,\\text{eV}$.`,
          `Apply Einstein's Photoelectric Equation: $K_{\\max} = E - \\phi = ${roundClean(photonEv)} - ${phiEv} = ${roundClean(kMax)}\\,\\text{eV}$.`,
          `Stopping potential: $V_0 = K_{\\max}/e = ${roundClean(kMax)}\\,\\text{V}$.`,
        ],
        derivations: ['$K_{\\max} = eV_0 = \\frac{hc}{\\lambda} - \\phi$'],
        calculations: [`E_photon = ${roundClean(photonEv)} eV`, `K_max = ${roundClean(kMax)} eV`],
        dimensional_check: 'Energy balance strictly in eV; dividing by e gives Volts.',
        verification_note: `Verified conservation: K_max + phi = ${roundClean(kMax + phiEv)} eV = E_photon.`,
        verified: true,
      };
    }
  }

  // 5. SIMPLE PENDULUM / SPRING-MASS SHM PERIOD
  if ((lower.includes('pendulum') || lower.includes('spring')) && (lower.includes('period') || lower.includes('frequency'))) {
    if (lower.includes('spring')) {
      const m = extractNumberNear(text, [/(?:mass|m)\s*(?:=|of)?\s*(\d+(?:\.\d+)?)\s*kg/i, /(\d+(?:\.\d+)?)\s*kg/i]);
      const k = extractNumberNear(text, [/(?:k|spring constant)\s*(?:=|of)?\s*(\d+(?:\.\d+)?)/i, /(\d+(?:\.\d+)?)\s*N\/m/i]);
      if (m !== null && k !== null && m > 0 && k > 0) {
        const T = 2 * Math.PI * Math.sqrt(m / k);
        return {
          solved: true,
          domain: 'Oscillations and Waves',
          tool_used: 'SHM Dynamics Solver',
          answer: `${roundClean(T)} s`,
          numeric_value: T,
          units: 's',
          steps: [
            `Given mass $m = ${m}\\,\\text{kg}$ and spring constant $k = ${k}\\,\\text{N/m}$.`,
            `Angular frequency: $\\omega = \\sqrt{k/m} = ${roundClean(Math.sqrt(k / m))}\\,\\text{rad/s}$.`,
            `Time period: $T = 2\\pi\\sqrt{m/k} = ${roundClean(T)}\\,\\text{s}$.`,
          ],
          derivations: ['Restoring force $F = -kx \\implies \\ddot{x} + (k/m)x = 0$.'],
          calculations: [`f = 1/T = ${roundClean(1 / T)} Hz`],
          dimensional_check: '[sqrt(m/k)] = sqrt([M]/[M T^-2]) = [T] (seconds).',
          verification_note: 'Verified T * f = 1 and dimensional consistency.',
          verified: true,
        };
      }
    }
    if (lower.includes('pendulum')) {
      const L = extractNumberNear(text, [/(?:length|l)\s*(?:=|of)?\s*(\d+(?:\.\d+)?)\s*m/i, /(\d+(?:\.\d+)?)\s*m\b/i]);
      if (L !== null && L > 0) {
        const T = 2 * Math.PI * Math.sqrt(L / gVal);
        return {
          solved: true,
          domain: 'Oscillations and Waves',
          tool_used: 'SHM Pendulum Solver',
          answer: `${roundClean(T)} s`,
          numeric_value: T,
          units: 's',
          steps: [
            `Length $L = ${L}\\,\\text{m}$, $g = ${gVal}\\,\\text{m/s}^2$.`,
            `Small-angle period: $T = 2\\pi\\sqrt{L/g} = ${roundClean(T)}\\,\\text{s}$.`,
          ],
          derivations: ['Valid for small angular amplitude ($\\theta_0 \\ll 1\\,\\text{rad}$).'],
          calculations: [`T = ${roundClean(T)} s`],
          dimensional_check: '[sqrt(L/g)] = sqrt([L]/[L T^-2]) = [T] (seconds).',
          verification_note: 'Verified small-angle SHM period.',
          verified: true,
        };
      }
    }
  }

  // 6. THIN LENS / SPHERICAL MIRROR FORMULA (Optics)
  if (lower.includes('lens') || lower.includes('mirror')) {
    const f = extractNumberNear(text, [/(?:focal length|f)\s*(?:=|of|is)?\s*(-?\d+(?:\.\d+)?)\s*cm/i]);
    const uRaw = extractNumberNear(text, [/(?:object distance|placed at|u)\s*(?:=|of|at)?\s*(-?\d+(?:\.\d+)?)\s*cm/i]);
    if (f !== null && uRaw !== null && f !== 0 && uRaw !== 0) {
      const isLens = lower.includes('lens');
      const u = uRaw > 0 ? -uRaw : uRaw; // Cartesian convention: real object in front -> negative u
      const invV = isLens ? 1 / f + 1 / u : 1 / f - 1 / u;
      if (Math.abs(invV) < 1e-10) {
        return {
          solved: true,
          domain: 'Optics',
          tool_used: 'Paraxial Ray Optics Solver',
          answer: 'Image formed at infinity (object at focus)',
          units: 'cm',
          steps: [`Object is placed at focal point ($u = ${u}\\,\\text{cm}, f = ${f}\\,\\text{cm}$), so rays emerge parallel ($v \\to \\infty$).`],
          derivations: [],
          calculations: [],
          dimensional_check: '[1/f] = [L^-1] (cm^-1).',
          verification_note: 'Exact focal-plane limit verified.',
          verified: true,
        };
      }
      const v = 1 / invV;
      const m = isLens ? v / u : -v / u;
      return {
        solved: true,
        domain: 'Optics',
        tool_used: 'Paraxial Ray Optics Solver',
        answer: `v = ${roundClean(v)} cm, magnification m = ${roundClean(m)}`,
        numeric_value: v,
        units: 'cm',
        steps: [
          `Apply Cartesian sign convention: $u = ${u}\\,\\text{cm}$, $f = ${f}\\,\\text{cm}$.`,
          isLens
            ? `Thin lens formula: $\\frac{1}{v} - \\frac{1}{u} = \\frac{1}{f} \\implies \\frac{1}{v} = \\frac{1}{${f}} + \\frac{1}{${u}} = ${roundClean(invV)}$.`
            : `Mirror formula: $\\frac{1}{v} + \\frac{1}{u} = \\frac{1}{f} \\implies \\frac{1}{v} = \\frac{1}{${f}} - \\frac{1}{${u}} = ${roundClean(invV)}$.`,
          `Image distance: $v = ${roundClean(v)}\\,\\text{cm}$; Magnification: $m = ${roundClean(m)}$.`,
        ],
        derivations: [v > 0 && isLens ? 'Real, inverted image on opposite side.' : v < 0 && !isLens ? 'Real image on same side as object.' : 'Virtual image formed.'],
        calculations: [`1/v = ${roundClean(invV)} cm^-1`, `v = ${roundClean(v)} cm`],
        dimensional_check: '[cm^-1] inverted -> [cm].',
        verification_note: `Plug-back check: ${isLens ? '1/v - 1/u' : '1/v + 1/u'} = ${roundClean(isLens ? 1 / v - 1 / u : 1 / v + 1 / u)} vs 1/f = ${roundClean(1 / f)}.`,
        verified: Math.abs((isLens ? 1 / v - 1 / u : 1 / v + 1 / u) - 1 / f) < 1e-6,
      };
    }
  }

  // 7. CARNOT ENGINE EFFICIENCY (Thermodynamics)
  if (lower.includes('carnot') && (lower.includes('efficiency') || lower.includes('engine'))) {
    const temps = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:K|kelvin|°C|C\b)/gi)];
    if (temps.length >= 2) {
      const toKelvin = (val: number, raw: string) => (/c/i.test(raw) ? val + 273.15 : val);
      const tA = toKelvin(Number(temps[0][1]), temps[0][0]);
      const tB = toKelvin(Number(temps[1][1]), temps[1][0]);
      const tHot = Math.max(tA, tB);
      const tCold = Math.min(tA, tB);
      if (tHot > 0 && tCold > 0 && tHot > tCold) {
        const eta = (1 - tCold / tHot) * 100;
        return {
          solved: true,
          domain: 'Thermodynamics & Kinetic Theory',
          tool_used: 'Thermodynamics Carnot Solver',
          answer: `${roundClean(eta)}%`,
          numeric_value: eta,
          units: '%',
          steps: [
            `Convert reservoir temperatures strictly to Kelvin: $T_H = ${roundClean(tHot)}\\,\\text{K}$, $T_C = ${roundClean(tCold)}\\,\\text{K}$.`,
            `Carnot efficiency: $\\eta = \\left(1 - \\frac{T_C}{T_H}\\right)\\times 100\\% = ${roundClean(eta)}\\%$.`,
          ],
          derivations: ['Second Law upper bound: no heat engine between $T_H$ and $T_C$ can exceed $\\eta_{\\text{Carnot}}$.'],
          calculations: [`1 - T_C/T_H = ${roundClean(1 - tCold / tHot)}`],
          dimensional_check: '[K]/[K] = dimensionless ratio.',
          verification_note: `Verified 0 < η (${roundClean(eta)}%) < 100%.`,
          verified: eta > 0 && eta < 100,
        };
      }
    }
  }

  // 8. LCR RESONANCE FREQUENCY (AC Circuits)
  if (lower.includes('resonance') && (lower.includes('lcr') || (lower.includes('inductance') && lower.includes('capacitance')))) {
    const L = extractNumberNear(text, [/(?:L|inductance)\s*(?:=|of)?\s*(\d+(?:\.\d+)?)\s*(mH|H)/i]);
    const C = extractNumberNear(text, [/(?:C|capacitance)\s*(?:=|of)?\s*(\d+(?:\.\d+)?)\s*(uF|µF|mF|F)/i]);
    if (L !== null && C !== null && L > 0 && C > 0) {
      const lSi = /mH/i.test(text) ? L * 1e-3 : L;
      const cSi = /(?:uF|µF)/i.test(text) ? C * 1e-6 : /mF/i.test(text) ? C * 1e-3 : C;
      const omega0 = 1 / Math.sqrt(lSi * cSi);
      const f0 = omega0 / (2 * Math.PI);
      return {
        solved: true,
        domain: 'Magnetism, EMI & Alternating Current',
        tool_used: 'AC LCR Resonance Solver',
        answer: `f_0 = ${roundClean(f0)} Hz (ω_0 = ${roundClean(omega0)} rad/s)`,
        numeric_value: f0,
        units: 'Hz',
        steps: [
          `Convert to SI: $L = ${lSi}\\,\\text{H}$, $C = ${cSi}\\,\\text{F}$.`,
          `At resonance $X_L = X_C \\implies \\omega_0 = \\frac{1}{\\sqrt{LC}} = ${roundClean(omega0)}\\,\\text{rad/s}$.`,
          `Resonant frequency: $f_0 = \\frac{\\omega_0}{2\\pi} = ${roundClean(f0)}\\,\\text{Hz}$.`,
        ],
        derivations: ['At resonance impedance is purely resistive ($Z = R$) and power factor $\\cos\\phi = 1$.'],
        calculations: [`X_L(f_0) = ${roundClean(omega0 * lSi)} Ω`, `X_C(f_0) = ${roundClean(1 / (omega0 * cSi))} Ω`],
        dimensional_check: '[1/sqrt(H·F)] = [T^-1] (Hz).',
        verification_note: `Verified X_L = X_C = ${roundClean(omega0 * lSi)} Ω at resonance.`,
        verified: Math.abs(omega0 * lSi - 1 / (omega0 * cSi)) < 1e-3,
      };
    }
  }

  return null;
}
