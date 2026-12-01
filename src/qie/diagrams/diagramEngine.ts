import type { DiagramSubject } from '../../types/qie';

export type DiagramKind =
  // Physics
  | 'inclined_plane'
  | 'pulley_system'
  | 'free_body_diagram'
  | 'circular_motion'
  | 'optics_ray'
  | 'electric_circuit'
  | 'magnetic_field'
  | 'wave_motion'
  // Mathematics
  | 'function_plot'
  | 'circle_geometry'
  | 'conic_section'
  | 'coordinate_geometry'
  | 'vector_diagram'
  | 'complex_plane'
  | 'geometric_construction'
  // Chemistry
  | 'energy_profile'
  | 'molecular_geometry'
  | 'orbital_diagram'
  | 'reaction_scheme'
  | 'molecular_structure'
  | 'chemical_apparatus';

export interface DiagramLabelOverrides {
  title?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  angleOrParam?: string;
  auxiliaryLabel?: string;
}

export interface GeneratedDiagramResult {
  subject: DiagramSubject;
  diagramKind: DiagramKind;
  diagramKindLabel: string;
  title: string;
  notToScaleNote: string;
  extractedQuantities: string[];
  labels: Required<DiagramLabelOverrides>;
  svgMarkup: string;
  svgDataUrl: string;
  notes: string[];
}

export const NOT_TO_SCALE_NOTE = 'Schematic — Not Drawn to Scale';

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function svgToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
}

/**
 * Extracts ONLY explicitly stated physical/mathematical values from the question text.
 * Never fabricates or assumes unstated dimensions.
 */
export function extractExplicitDiagramQuantities(text: string): {
  quantities: string[];
  angle?: string;
  mass?: string;
  friction?: string;
  radius?: string;
  focalLength?: string;
  resistance?: string;
  voltage?: string;
} {
  const quantities: string[] = [];
  const angleMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:°|deg(?:ree)?s?)/i);
  const massMatch = text.match(/(?:mass\s*(?:of\s*)?(?:m\s*=\s*)?|\bm\s*=\s*)(\d+(?:\.\d+)?\s*(?:kg|g)\b)/i)
    ?? text.match(/(\d+(?:\.\d+)?\s*kg)\b/i);
  const muMatch = text.match(/(?:μ|mu)\s*=\s*(\d+(?:\.\d+)?)/i);
  const radiusMatch = text.match(/(?:radius\s*(?:of\s*)?(?:[rR]\s*=\s*)?|\b[rR]\s*=\s*)(\d+(?:\.\d+)?\s*(?:cm|m|mm)?)/i);
  const focalMatch = text.match(/(?:focal\s+length\s*(?:of\s*)?(?:f\s*=\s*)?|\bf\s*=\s*)(-?\d+(?:\.\d+)?\s*(?:cm|m))/i);
  const resMatch = text.match(/(\d+(?:\.\d+)?\s*(?:Ω|ohm|kΩ))/i);
  const voltMatch = text.match(/(\d+(?:\.\d+)?\s*V)\b/);

  const angle = angleMatch ? `${angleMatch[1]}°` : undefined;
  const mass = massMatch ? massMatch[1].trim() : undefined;
  const friction = muMatch ? `μ = ${muMatch[1]}` : undefined;
  const radius = radiusMatch ? `R = ${radiusMatch[1].trim()}` : undefined;
  const focalLength = focalMatch ? `f = ${focalMatch[1].trim()}` : undefined;
  const resistance = resMatch ? resMatch[1].trim() : undefined;
  const voltage = voltMatch ? voltMatch[1].trim() : undefined;

  if (mass) quantities.push(`m = ${mass}`);
  if (angle) quantities.push(`θ = ${angle}`);
  if (friction) quantities.push(friction);
  if (radius) quantities.push(radius);
  if (focalLength) quantities.push(focalLength);
  if (resistance) quantities.push(`R = ${resistance}`);
  if (voltage) quantities.push(`V = ${voltage}`);

  return { quantities, angle, mass, friction, radius, focalLength, resistance, voltage };
}

export function detectDiagramSubjectAndKind(
  text: string,
  subjectHint?: DiagramSubject
): { subject: DiagramSubject; kind: DiagramKind; label: string } {
  const lower = text.toLowerCase();

  // Chemistry patterns
  const isChem =
    subjectHint === 'Chemistry' ||
    /\b(enthalpy|activation energy|reaction coordinate|vsepr|hybridization|orbital|molecular geometry|titration|distillation|benzene|alkene|sn1|sn2|transition state|exothermic|endothermic|lewis)\b/i.test(
      lower
    );

  if (isChem) {
    if (/(activation energy|reaction coordinate|transition state|exothermic|endothermic|energy profile|enthalpy)/i.test(lower)) {
      return { subject: 'Chemistry', kind: 'energy_profile', label: 'Reaction Energy Profile' };
    }
    if (/(vsepr|tetrahedral|trigonal|octahedral|bond angle|molecular geometry|hybridization)/i.test(lower)) {
      return { subject: 'Chemistry', kind: 'molecular_geometry', label: 'VSEPR Molecular Geometry' };
    }
    if (/(orbital|1s|2p|3d|aufbau|hund|molecular orbital|mo diagram)/i.test(lower)) {
      return { subject: 'Chemistry', kind: 'orbital_diagram', label: 'Orbital Energy Diagram' };
    }
    if (/(titration|burette|flask|distillation|apparatus|galvanic|electrochemical cell|salt bridge)/i.test(lower)) {
      return { subject: 'Chemistry', kind: 'chemical_apparatus', label: 'Laboratory Apparatus Schematic' };
    }
    if (/(->|→|reagent|synthesis|sn1|sn2|aldol|mechanism|product)/i.test(lower)) {
      return { subject: 'Chemistry', kind: 'reaction_scheme', label: 'Chemical Reaction Scheme' };
    }
    return { subject: 'Chemistry', kind: 'molecular_structure', label: 'Molecular Structure Schematic' };
  }

  // Mathematics patterns
  const isMath =
    subjectHint === 'Mathematics' ||
    /\b(parabola|ellipse|hyperbola|conic|circle|tangent|chord|argand|complex number|z\s*=|vector|dot product|cross product|plot|graph|f\(x\)|y\s*=|triangle|bisector|locus|coordinate)\b/i.test(
      lower
    );

  if (isMath && subjectHint !== 'Physics') {
    if (/(argand|complex number|modulus|argument|\|z|re\(z\)|im\(z\))/i.test(lower)) {
      return { subject: 'Mathematics', kind: 'complex_plane', label: 'Complex (Argand) Plane' };
    }
    if (/(parabola|ellipse|hyperbola|focus|directrix|eccentricity|conic)/i.test(lower)) {
      return { subject: 'Mathematics', kind: 'conic_section', label: 'Conic Section Schematic' };
    }
    if (/(circle|tangent|secant|chord|inscribed|circumcircle)/i.test(lower)) {
      return { subject: 'Mathematics', kind: 'circle_geometry', label: 'Circle & Tangent Geometry' };
    }
    if (/(vector|resultant|dot product|cross product|position vector)/i.test(lower)) {
      return { subject: 'Mathematics', kind: 'vector_diagram', label: 'Vector Addition & Projection' };
    }
    if (/(triangle|bisector|median|altitude|orthocenter|centroid|construction)/i.test(lower)) {
      return { subject: 'Mathematics', kind: 'geometric_construction', label: 'Triangle & Geometric Construction' };
    }
    if (/(f\(x\)|y\s*=|function|curve|derivative|integral|area under|maxima|minima)/i.test(lower)) {
      return { subject: 'Mathematics', kind: 'function_plot', label: 'Function & Curve Schematic' };
    }
    return { subject: 'Mathematics', kind: 'coordinate_geometry', label: 'Coordinate Geometry Plane' };
  }

  // Physics patterns
  if (/(incline|inclined plane|wedge|ramp|rolls down|sliding down)/i.test(lower)) {
    return { subject: 'Physics', kind: 'inclined_plane', label: 'Inclined Plane & Forces' };
  }
  if (/(pulley|atwood|string|tension|two blocks)/i.test(lower)) {
    return { subject: 'Physics', kind: 'pulley_system', label: 'Pulley & Tension System' };
  }
  if (/(circular|centripetal|banked|conical pendulum|vertical circle|orbit|angular velocity)/i.test(lower)) {
    return { subject: 'Physics', kind: 'circular_motion', label: 'Circular Motion & Centripetal Force' };
  }
  if (/(lens|mirror|focal|ray|refraction|prism|snell|optics|convex|concave)/i.test(lower)) {
    return { subject: 'Physics', kind: 'optics_ray', label: 'Ray Optics Schematic' };
  }
  if (/(circuit|resistor|capacitor|inductor|emf|battery|kirchhoff|wheatstone|lcr|ohm)/i.test(lower)) {
    return { subject: 'Physics', kind: 'electric_circuit', label: 'Electric Circuit Diagram' };
  }
  if (/(magnetic|solenoid|lorentz|flux|faraday|cyclotron|wire carrying current|biot)/i.test(lower)) {
    return { subject: 'Physics', kind: 'magnetic_field', label: 'Magnetic Field & Lorentz Force' };
  }
  if (/(wave|shm|standing wave|harmonic|frequency|wavelength|interference|doppler)/i.test(lower)) {
    return { subject: 'Physics', kind: 'wave_motion', label: 'Wave & Harmonic Motion' };
  }
  return { subject: subjectHint ?? 'Physics', kind: 'free_body_diagram', label: 'Free Body Diagram (FBD)' };
}

function renderSvgShell(
  title: string,
  subject: DiagramSubject,
  bodySvg: string,
  footerNote: string
): string {
  const safeTitle = escapeXml(title);
  const safeSub = escapeXml(`${subject.toUpperCase()} · ${NOT_TO_SCALE_NOTE}`);
  const safeFooter = escapeXml(footerNote);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400" role="img" aria-label="${safeTitle}">`,
    `<defs>`,
    `<marker id="arrowGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
    `<path d="M 0 1 L 10 5 L 0 9 z" fill="#D8A84E" />`,
    `</marker>`,
    `<marker id="arrowCrimson" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
    `<path d="M 0 1 L 10 5 L 0 9 z" fill="#E05252" />`,
    `</marker>`,
    `<marker id="arrowCyan" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`,
    `<path d="M 0 1 L 10 5 L 0 9 z" fill="#5CC8FF" />`,
    `</marker>`,
    `</defs>`,
    `<rect x="0" y="0" width="640" height="400" rx="14" fill="#0F0C0E" stroke="#3A2D28" stroke-width="1.5" />`,
    // Subtle engineering grid
    `<g stroke="#221C1E" stroke-width="1">`,
    `<line x1="0" y1="80" x2="640" y2="80" /><line x1="0" y1="160" x2="640" y2="160" />`,
    `<line x1="0" y1="240" x2="640" y2="240" /><line x1="0" y1="320" x2="640" y2="320" />`,
    `<line x1="128" y1="48" x2="128" y2="364" /><line x1="256" y1="48" x2="256" y2="364" />`,
    `<line x1="384" y1="48" x2="384" y2="364" /><line x1="512" y1="48" x2="512" y2="364" />`,
    `</g>`,
    // Header bar
    `<rect x="16" y="14" width="608" height="32" rx="8" fill="#181214" stroke="#D8A84E" stroke-opacity="0.35" />`,
    `<text x="28" y="34" fill="#F4EFE6" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" font-weight="700">${safeTitle}</text>`,
    `<text x="612" y="34" text-anchor="end" fill="#D8A84E" font-family="ui-monospace, monospace" font-size="10.5">${safeSub}</text>`,
    bodySvg,
    // Footer disclaimer
    `<rect x="16" y="362" width="608" height="24" rx="6" fill="#181214" />`,
    `<text x="28" y="378" fill="#B9AD9F" font-family="ui-monospace, monospace" font-size="10.5">${safeFooter}</text>`,
    `</svg>`,
  ].join('');
}

export function generateQuestionDiagram(
  questionText: string,
  subjectHint?: DiagramSubject,
  overrides?: DiagramLabelOverrides,
  explicitKind?: DiagramKind
): GeneratedDiagramResult {
  const detected = detectDiagramSubjectAndKind(questionText, subjectHint);
  const kind = explicitKind ?? detected.kind;
  const subject = subjectHint ?? detected.subject;
  const q = extractExplicitDiagramQuantities(questionText);

  const labels: Required<DiagramLabelOverrides> = {
    title: overrides?.title?.trim() || detected.label,
    primaryLabel:
      overrides?.primaryLabel?.trim() ||
      (q.mass ? `m = ${q.mass}` : q.resistance ? `R = ${q.resistance}` : q.radius || 'Primary Body / Element'),
    secondaryLabel:
      overrides?.secondaryLabel?.trim() ||
      (q.friction || q.voltage || q.focalLength || 'Given Condition'),
    angleOrParam: overrides?.angleOrParam?.trim() || (q.angle ? `θ = ${q.angle}` : 'θ'),
    auxiliaryLabel: overrides?.auxiliaryLabel?.trim() || 'Axis / Reference',
  };

  const p1 = escapeXml(labels.primaryLabel);
  const p2 = escapeXml(labels.secondaryLabel);
  const pAngle = escapeXml(labels.angleOrParam);
  const pAux = escapeXml(labels.auxiliaryLabel);

  let body = '';

  switch (kind) {
    case 'inclined_plane':
      body = `
        <line x1="70" y1="320" x2="560" y2="320" stroke="#7E726A" stroke-width="2.5" />
        <polygon points="120,320 500,320 500,130" fill="#1E1719" stroke="#D8A84E" stroke-width="2" />
        <path d="M 185 320 A 65 65 0 0 0 176 292" fill="none" stroke="#D8A84E" stroke-width="2" />
        <text x="196" y="310" fill="#F2CE82" font-size="13" font-family="ui-monospace, monospace">${pAngle}</text>
        <g transform="translate(315,222) rotate(-26.5)">
          <rect x="-28" y="-42" width="56" height="42" rx="4" fill="#9E1B1B" fill-opacity="0.72" stroke="#F4EFE6" stroke-width="2" />
          <text x="0" y="-17" text-anchor="middle" fill="#F4EFE6" font-size="12" font-weight="700">${p1}</text>
          <line x1="0" y1="-42" x2="0" y2="-100" stroke="#5CC8FF" stroke-width="2.4" marker-end="url(#arrowCyan)" />
          <text x="10" y="-88" fill="#5CC8FF" font-size="12" font-weight="700">N</text>
          <line x1="28" y1="-21" x2="86" y2="-21" stroke="#D8A84E" stroke-width="2.2" marker-end="url(#arrowGold)" />
          <text x="48" y="-29" fill="#F2CE82" font-size="11.5">f (${p2})</text>
          <line x1="-28" y1="-21" x2="-92" y2="-21" stroke="#E05252" stroke-width="2.4" marker-end="url(#arrowCrimson)" />
          <text x="-96" y="-30" fill="#FCA5A5" font-size="11.5">mg sin θ</text>
        </g>
        <line x1="315" y1="205" x2="315" y2="296" stroke="#E05252" stroke-width="2.4" marker-end="url(#arrowCrimson)" />
        <text x="324" y="294" fill="#FCA5A5" font-size="12.5" font-weight="700">mg</text>
      `;
      break;

    case 'pulley_system':
      body = `
        <line x1="220" y1="76" x2="420" y2="76" stroke="#9B8E82" stroke-width="4" />
        <line x1="320" y1="76" x2="320" y2="122" stroke="#D8A84E" stroke-width="3" />
        <circle cx="320" cy="148" r="30" fill="#1B1618" stroke="#D8A84E" stroke-width="3" />
        <circle cx="320" cy="148" r="5" fill="#F2CE82" />
        <line x1="290" y1="148" x2="290" y2="245" stroke="#F4EFE6" stroke-width="2" />
        <line x1="350" y1="148" x2="350" y2="270" stroke="#F4EFE6" stroke-width="2" />
        <rect x="262" y="245" width="56" height="44" rx="5" fill="#9E1B1B" fill-opacity="0.75" stroke="#F4EFE6" stroke-width="2" />
        <text x="290" y="272" text-anchor="middle" fill="#F4EFE6" font-size="12" font-weight="700">${p1}</text>
        <rect x="322" y="270" width="56" height="44" rx="5" fill="#2A2225" stroke="#D8A84E" stroke-width="2" />
        <text x="350" y="297" text-anchor="middle" fill="#F2CE82" font-size="12" font-weight="700">m₂</text>
        <line x1="274" y1="228" x2="274" y2="188" stroke="#5CC8FF" stroke-width="2" marker-end="url(#arrowCyan)" />
        <text x="252" y="210" fill="#5CC8FF" font-size="12">T</text>
        <line x1="366" y1="252" x2="366" y2="212" stroke="#5CC8FF" stroke-width="2" marker-end="url(#arrowCyan)" />
        <text x="374" y="232" fill="#5CC8FF" font-size="12">T</text>
        <text x="430" y="160" fill="#B9AD9F" font-size="12">Condition: ${p2}</text>
      `;
      break;

    case 'circular_motion':
      body = `
        <circle cx="320" cy="206" r="110" fill="none" stroke="#D8A84E" stroke-width="2" stroke-dasharray="6 5" />
        <circle cx="320" cy="206" r="4" fill="#F2CE82" />
        <text x="328" y="210" fill="#F2CE82" font-size="12">O</text>
        <line x1="320" y1="206" x2="412" y2="146" stroke="#B9AD9F" stroke-width="1.8" />
        <text x="364" y="168" fill="#F2CE82" font-size="12">${p1}</text>
        <circle cx="412" cy="146" r="11" fill="#9E1B1B" stroke="#F4EFE6" stroke-width="2" />
        <line x1="412" y1="146" x2="352" y2="185" stroke="#E05252" stroke-width="2.5" marker-end="url(#arrowCrimson)" />
        <text x="330" y="170" fill="#FCA5A5" font-size="12" font-weight="700">a_c = v²/R</text>
        <line x1="412" y1="146" x2="458" y2="215" stroke="#5CC8FF" stroke-width="2.5" marker-end="url(#arrowCyan)" />
        <text x="466" y="218" fill="#5CC8FF" font-size="12" font-weight="700">v (tangential)</text>
        <text x="64" y="334" fill="#B9AD9F" font-size="12">Param: ${pAngle} · ${p2}</text>
      `;
      break;

    case 'optics_ray':
      body = `
        <line x1="50" y1="208" x2="590" y2="208" stroke="#9B8E82" stroke-width="1.8" stroke-dasharray="6 4" />
        <path d="M 320 96 Q 344 208 320 320 Q 296 208 320 96 Z" fill="#5CC8FF" fill-opacity="0.16" stroke="#5CC8FF" stroke-width="2.2" />
        <circle cx="220" cy="208" r="3.5" fill="#D8A84E" /><text x="214" y="226" fill="#F2CE82" font-size="12">F₁</text>
        <circle cx="420" cy="208" r="3.5" fill="#D8A84E" /><text x="414" y="226" fill="#F2CE82" font-size="12">F₂</text>
        <line x1="140" y1="208" x2="140" y2="132" stroke="#F4EFE6" stroke-width="3" marker-end="url(#arrowGold)" />
        <text x="112" y="126" fill="#F4EFE6" font-size="12">Object</text>
        <line x1="140" y1="132" x2="320" y2="132" stroke="#E05252" stroke-width="2" marker-end="url(#arrowCrimson)" />
        <line x1="320" y1="132" x2="500" y2="269" stroke="#E05252" stroke-width="2" marker-end="url(#arrowCrimson)" />
        <line x1="140" y1="132" x2="500" y2="284" stroke="#D8A84E" stroke-width="1.8" />
        <line x1="486" y1="208" x2="486" y2="264" stroke="#5CC8FF" stroke-width="3" marker-end="url(#arrowCyan)" />
        <text x="494" y="256" fill="#5CC8FF" font-size="12">Image</text>
        <text x="60" y="344" fill="#B9AD9F" font-size="12">${p2} · ${p1}</text>
      `;
      break;

    case 'electric_circuit':
      body = `
        <rect x="140" y="106" width="360" height="200" rx="6" fill="none" stroke="#F4EFE6" stroke-width="2.2" />
        <!-- Battery on left -->
        <rect x="124" y="182" width="32" height="46" fill="#0F0C0E" />
        <line x1="120" y1="194" x2="160" y2="194" stroke="#D8A84E" stroke-width="3.2" />
        <line x1="128" y1="214" x2="152" y2="214" stroke="#D8A84E" stroke-width="2.2" />
        <text x="72" y="208" fill="#F2CE82" font-size="12.5" font-weight="700">${p2}</text>
        <!-- Resistor on top -->
        <rect x="266" y="92" width="108" height="28" fill="#0F0C0E" />
        <polyline points="268,106 280,94 294,118 308,94 322,118 336,94 350,118 362,106 372,106" fill="none" stroke="#E05252" stroke-width="2.6" />
        <text x="320" y="84" text-anchor="middle" fill="#FCA5A5" font-size="12.5" font-weight="700">${p1}</text>
        <!-- Capacitor / Load on right -->
        <rect x="484" y="186" width="32" height="36" fill="#0F0C0E" />
        <line x1="482" y1="196" x2="518" y2="196" stroke="#5CC8FF" stroke-width="3" />
        <line x1="482" y1="212" x2="518" y2="212" stroke="#5CC8FF" stroke-width="3" />
        <text x="526" y="208" fill="#5CC8FF" font-size="12">Load / C</text>
        <!-- Current arrow -->
        <line x1="185" y1="106" x2="235" y2="106" stroke="#D8A84E" stroke-width="2.5" marker-end="url(#arrowGold)" />
        <text x="206" y="96" fill="#F2CE82" font-size="12">I</text>
      `;
      break;

    case 'magnetic_field':
      body = `
        <rect x="130" y="82" width="380" height="240" rx="10" fill="#171214" stroke="#5CC8FF" stroke-opacity="0.5" stroke-dasharray="6 4" />
        <g fill="#5CC8FF" font-size="16" font-family="ui-monospace, monospace" opacity="0.72">
          <text x="165" y="120">×</text><text x="245" y="120">×</text><text x="325" y="120">×</text><text x="405" y="120">×</text><text x="470" y="120">×</text>
          <text x="165" y="200">×</text><text x="245" y="200">×</text><text x="325" y="200">×</text><text x="405" y="200">×</text><text x="470" y="200">×</text>
          <text x="165" y="280">×</text><text x="245" y="280">×</text><text x="325" y="280">×</text><text x="405" y="280">×</text><text x="470" y="280">×</text>
        </g>
        <text x="448" y="102" fill="#5CC8FF" font-size="12" font-weight="700">B (into page)</text>
        <path d="M 100 230 L 210 230 A 78 78 0 0 0 288 152" fill="none" stroke="#D8A84E" stroke-width="2.8" marker-end="url(#arrowGold)" />
        <circle cx="210" cy="230" r="8" fill="#9E1B1B" stroke="#F4EFE6" stroke-width="2" />
        <line x1="210" y1="230" x2="210" y2="176" stroke="#E05252" stroke-width="2.4" marker-end="url(#arrowCrimson)" />
        <text x="218" y="176" fill="#FCA5A5" font-size="12" font-weight="700">F = q(v × B)</text>
        <text x="72" y="250" fill="#F2CE82" font-size="12">q, v (${p1})</text>
      `;
      break;

    case 'wave_motion':
      body = `
        <line x1="60" y1="208" x2="580" y2="208" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <line x1="88" y1="322" x2="88" y2="92" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <path d="M 88 208 C 128 110, 168 110, 208 208 C 248 306, 288 306, 328 208 C 368 110, 408 110, 448 208 C 488 306, 528 306, 568 208" fill="none" stroke="#D8A84E" stroke-width="3" />
        <line x1="148" y1="208" x2="148" y2="134" stroke="#5CC8FF" stroke-width="2" marker-end="url(#arrowCyan)" />
        <text x="156" y="168" fill="#5CC8FF" font-size="12">A</text>
        <line x1="148" y1="112" x2="388" y2="112" stroke="#E05252" stroke-width="2" marker-start="url(#arrowCrimson)" marker-end="url(#arrowCrimson)" />
        <text x="256" y="103" fill="#FCA5A5" font-size="12" font-weight="700">λ (Wavelength)</text>
        <text x="556" y="226" fill="#B9AD9F" font-size="12">x / t</text>
        <text x="98" y="102" fill="#B9AD9F" font-size="12">y (${p1})</text>
      `;
      break;

    case 'function_plot':
      body = `
        <line x1="70" y1="230" x2="570" y2="230" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <line x1="250" y1="335" x2="250" y2="82" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <path d="M 110 296 Q 220 96 320 220 T 520 112" fill="none" stroke="#D8A84E" stroke-width="3" />
        <circle cx="222" cy="173" r="5" fill="#E05252" />
        <line x1="168" y1="173" x2="276" y2="173" stroke="#E05252" stroke-width="1.6" stroke-dasharray="5 4" />
        <text x="234" y="162" fill="#FCA5A5" font-size="12">f'(x) = 0 (Local Extremum)</text>
        <text x="548" y="248" fill="#B9AD9F" font-size="12">x</text>
        <text x="260" y="92" fill="#B9AD9F" font-size="12">y = f(x)</text>
        <text x="82" y="334" fill="#F2CE82" font-size="12">${p1} · ${p2}</text>
      `;
      break;

    case 'circle_geometry':
      body = `
        <circle cx="280" cy="208" r="102" fill="#1A1416" stroke="#D8A84E" stroke-width="2.5" />
        <circle cx="280" cy="208" r="4" fill="#F2CE82" />
        <text x="264" y="224" fill="#F2CE82" font-size="12">O</text>
        <line x1="280" y1="208" x2="365" y2="152" stroke="#5CC8FF" stroke-width="2" />
        <text x="314" y="172" fill="#5CC8FF" font-size="12">${p1}</text>
        <!-- Tangent from external point P -->
        <line x1="365" y1="152" x2="508" y2="208" stroke="#E05252" stroke-width="2.2" />
        <line x1="365" y1="264" x2="508" y2="208" stroke="#E05252" stroke-width="2.2" />
        <circle cx="508" cy="208" r="4.5" fill="#F4EFE6" />
        <text x="518" y="212" fill="#F4EFE6" font-size="12.5" font-weight="700">P</text>
        <text x="368" y="142" fill="#FCA5A5" font-size="12">T₁ (OT₁ ⊥ PT₁)</text>
        <text x="368" y="282" fill="#FCA5A5" font-size="12">T₂</text>
      `;
      break;

    case 'conic_section':
      body = `
        <line x1="70" y1="208" x2="570" y2="208" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <line x1="320" y1="335" x2="320" y2="82" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <ellipse cx="320" cy="208" rx="165" ry="92" fill="none" stroke="#D8A84E" stroke-width="2.8" />
        <circle cx="204" cy="208" r="4.5" fill="#E05252" /><text x="190" y="228" fill="#FCA5A5" font-size="12">S₁(-ae,0)</text>
        <circle cx="436" cy="208" r="4.5" fill="#E05252" /><text x="416" y="228" fill="#FCA5A5" font-size="12">S₂(ae,0)</text>
        <circle cx="386" cy="123" r="4.5" fill="#5CC8FF" />
        <line x1="204" y1="208" x2="386" y2="123" stroke="#5CC8FF" stroke-width="1.8" stroke-dasharray="4 3" />
        <line x1="436" y1="208" x2="386" y2="123" stroke="#5CC8FF" stroke-width="1.8" stroke-dasharray="4 3" />
        <text x="394" y="120" fill="#5CC8FF" font-size="12">P(x, y)</text>
        <text x="82" y="334" fill="#B9AD9F" font-size="12">${p1} · ${p2}</text>
      `;
      break;

    case 'complex_plane':
      body = `
        <line x1="100" y1="286" x2="540" y2="286" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <line x1="200" y1="335" x2="200" y2="82" stroke="#9B8E82" stroke-width="1.8" marker-end="url(#arrowGold)" />
        <text x="515" y="306" fill="#B9AD9F" font-size="12">Re(z)</text>
        <text x="210" y="94" fill="#B9AD9F" font-size="12">Im(z)</text>
        <line x1="200" y1="286" x2="412" y2="138" stroke="#D8A84E" stroke-width="2.8" marker-end="url(#arrowGold)" />
        <line x1="412" y1="138" x2="412" y2="286" stroke="#5CC8FF" stroke-width="1.6" stroke-dasharray="5 4" />
        <text x="422" y="136" fill="#F4EFE6" font-size="13" font-weight="700">z = x + iy</text>
        <text x="292" y="196" fill="#F2CE82" font-size="12">|z| = r</text>
        <path d="M 252 286 A 52 52 0 0 0 242 256" fill="none" stroke="#E05252" stroke-width="2" />
        <text x="258" y="276" fill="#FCA5A5" font-size="12">arg(z) = ${pAngle}</text>
      `;
      break;

    case 'vector_diagram':
      body = `
        <line x1="130" y1="282" x2="420" y2="282" stroke="#5CC8FF" stroke-width="2.8" marker-end="url(#arrowCyan)" />
        <text x="268" y="302" fill="#5CC8FF" font-size="13" font-weight="700">A</text>
        <line x1="130" y1="282" x2="292" y2="128" stroke="#E05252" stroke-width="2.8" marker-end="url(#arrowCrimson)" />
        <text x="190" y="192" fill="#FCA5A5" font-size="13" font-weight="700">B</text>
        <line x1="130" y1="282" x2="510" y2="128" stroke="#D8A84E" stroke-width="3" marker-end="url(#arrowGold)" />
        <text x="364" y="176" fill="#F2CE82" font-size="13" font-weight="700">R = A + B</text>
        <line x1="420" y1="282" x2="510" y2="128" stroke="#9B8E82" stroke-width="1.4" stroke-dasharray="5 4" />
        <line x1="292" y1="128" x2="510" y2="128" stroke="#9B8E82" stroke-width="1.4" stroke-dasharray="5 4" />
        <path d="M 190 282 A 60 60 0 0 0 174 240" fill="none" stroke="#D8A84E" stroke-width="2" />
        <text x="196" y="266" fill="#F2CE82" font-size="12">${pAngle}</text>
      `;
      break;

    case 'geometric_construction':
    case 'coordinate_geometry':
      body = `
        <line x1="80" y1="306" x2="560" y2="306" stroke="#9B8E82" stroke-width="1.6" marker-end="url(#arrowGold)" />
        <line x1="120" y1="336" x2="120" y2="82" stroke="#9B8E82" stroke-width="1.6" marker-end="url(#arrowGold)" />
        <polygon points="180,290 480,290 310,114" fill="#9E1B1B" fill-opacity="0.16" stroke="#D8A84E" stroke-width="2.5" />
        <line x1="310" y1="114" x2="310" y2="290" stroke="#5CC8FF" stroke-width="1.8" stroke-dasharray="5 4" />
        <text x="304" y="104" fill="#F4EFE6" font-size="13" font-weight="700">A</text>
        <text x="164" y="302" fill="#F4EFE6" font-size="13" font-weight="700">B</text>
        <text x="488" y="302" fill="#F4EFE6" font-size="13" font-weight="700">C</text>
        <text x="318" y="220" fill="#5CC8FF" font-size="12">Altitude / Median</text>
        <text x="394" y="182" fill="#F2CE82" font-size="12">${p1}</text>
      `;
      break;

    case 'energy_profile':
      body = `
        <line x1="90" y1="318" x2="560" y2="318" stroke="#9B8E82" stroke-width="2" marker-end="url(#arrowGold)" />
        <line x1="90" y1="318" x2="90" y2="82" stroke="#9B8E82" stroke-width="2" marker-end="url(#arrowGold)" />
        <text x="36" y="196" fill="#B9AD9F" font-size="12" transform="rotate(-90 36 196)">Potential Energy</text>
        <text x="430" y="340" fill="#B9AD9F" font-size="12">Reaction Coordinate</text>
        <path d="M 110 218 L 195 218 C 245 218, 275 110, 325 110 C 375 110, 405 278, 455 278 L 535 278" fill="none" stroke="#D8A84E" stroke-width="3" />
        <text x="122" y="206" fill="#F4EFE6" font-size="12" font-weight="700">Reactants</text>
        <text x="462" y="266" fill="#F4EFE6" font-size="12" font-weight="700">Products</text>
        <text x="276" y="98" fill="#FCA5A5" font-size="12" font-weight="700">Transition State (‡)</text>
        <line x1="325" y1="218" x2="325" y2="116" stroke="#E05252" stroke-width="2" marker-end="url(#arrowCrimson)" />
        <text x="334" y="168" fill="#FCA5A5" font-size="12">E_a</text>
        <line x1="435" y1="218" x2="435" y2="274" stroke="#5CC8FF" stroke-width="2" marker-end="url(#arrowCyan)" />
        <text x="444" y="248" fill="#5CC8FF" font-size="12">ΔH</text>
      `;
      break;

    case 'molecular_geometry':
      body = `
        <circle cx="320" cy="204" r="24" fill="#9E1B1B" fill-opacity="0.8" stroke="#F4EFE6" stroke-width="2" />
        <text x="320" y="209" text-anchor="middle" fill="#F4EFE6" font-size="13" font-weight="700">A</text>
        <line x1="320" y1="180" x2="320" y2="108" stroke="#D8A84E" stroke-width="3" />
        <circle cx="320" cy="94" r="16" fill="#1F191C" stroke="#D8A84E" stroke-width="2" />
        <text x="320" y="99" text-anchor="middle" fill="#F2CE82" font-size="12">X</text>
        <line x1="298" y1="216" x2="218" y2="268" stroke="#D8A84E" stroke-width="3" />
        <circle cx="204" cy="278" r="16" fill="#1F191C" stroke="#D8A84E" stroke-width="2" />
        <text x="204" y="283" text-anchor="middle" fill="#F2CE82" font-size="12">X</text>
        <polygon points="338,216 426,262 414,278" fill="#5CC8FF" fill-opacity="0.6" stroke="#5CC8FF" />
        <circle cx="436" cy="278" r="16" fill="#1F191C" stroke="#5CC8FF" stroke-width="2" />
        <text x="436" y="283" text-anchor="middle" fill="#5CC8FF" font-size="12">X</text>
        <line x1="340" y1="194" x2="430" y2="162" stroke="#9B8E82" stroke-width="2.5" stroke-dasharray="5 4" />
        <circle cx="444" cy="156" r="15" fill="#1F191C" stroke="#9B8E82" stroke-width="2" />
        <text x="444" y="161" text-anchor="middle" fill="#B9AD9F" font-size="12">X</text>
        <text x="80" y="336" fill="#B9AD9F" font-size="12">Bond Angle: ${pAngle} · ${p1}</text>
      `;
      break;

    case 'orbital_diagram':
      body = `
        <line x1="110" y1="322" x2="110" y2="86" stroke="#9B8E82" stroke-width="2" marker-end="url(#arrowGold)" />
        <text x="72" y="198" fill="#B9AD9F" font-size="12" transform="rotate(-90 72 198)">Energy</text>
        <line x1="160" y1="286" x2="230" y2="286" stroke="#D8A84E" stroke-width="3" />
        <text x="242" y="290" fill="#F2CE82" font-size="12">σ (Bonding)</text>
        <line x1="160" y1="146" x2="230" y2="146" stroke="#E05252" stroke-width="3" />
        <text x="242" y="150" fill="#FCA5A5" font-size="12">σ* (Antibonding)</text>
        <line x1="360" y1="216" x2="430" y2="216" stroke="#5CC8FF" stroke-width="3" />
        <line x1="450" y1="216" x2="520" y2="216" stroke="#5CC8FF" stroke-width="3" />
        <text x="405" y="242" fill="#5CC8FF" font-size="12">Degenerate π / p Orbitals</text>
        <text x="186" y="278" fill="#F4EFE6" font-size="16">↑↓</text>
        <text x="386" y="208" fill="#F4EFE6" font-size="16">↑</text>
        <text x="476" y="208" fill="#F4EFE6" font-size="16">↑</text>
      `;
      break;

    case 'reaction_scheme':
      body = `
        <rect x="64" y="168" width="150" height="74" rx="10" fill="#1C1518" stroke="#D8A84E" stroke-width="2" />
        <text x="139" y="202" text-anchor="middle" fill="#F4EFE6" font-size="13" font-weight="700">Substrate</text>
        <text x="139" y="222" text-anchor="middle" fill="#B9AD9F" font-size="11">${p1}</text>
        <line x1="224" y1="205" x2="394" y2="205" stroke="#D8A84E" stroke-width="3" marker-end="url(#arrowGold)" />
        <text x="309" y="188" text-anchor="middle" fill="#F2CE82" font-size="12" font-weight="700">Reagent / Catalyst</text>
        <text x="309" y="226" text-anchor="middle" fill="#5CC8FF" font-size="11">${p2}</text>
        <rect x="410" y="168" width="166" height="74" rx="10" fill="#9E1B1B" fill-opacity="0.35" stroke="#E05252" stroke-width="2" />
        <text x="493" y="202" text-anchor="middle" fill="#F4EFE6" font-size="13" font-weight="700">Major Product</text>
        <text x="493" y="222" text-anchor="middle" fill="#FCA5A5" font-size="11">Check Stereochemistry</text>
      `;
      break;

    case 'chemical_apparatus':
      body = `
        <!-- Left & Right Beakers (Galvanic / Titration schematic) -->
        <path d="M 110 156 L 110 296 L 230 296 L 230 156" fill="#5CC8FF" fill-opacity="0.1" stroke="#F4EFE6" stroke-width="2.2" />
        <path d="M 410 156 L 410 296 L 530 296 L 530 156" fill="#D8A84E" fill-opacity="0.1" stroke="#F4EFE6" stroke-width="2.2" />
        <!-- Electrodes -->
        <rect x="148" y="128" width="16" height="128" fill="#E05252" fill-opacity="0.8" stroke="#F4EFE6" />
        <rect x="476" y="128" width="16" height="128" fill="#D8A84E" fill-opacity="0.8" stroke="#F4EFE6" />
        <!-- External wire + Voltmeter -->
        <polyline points="156,128 156,88 484,88 484,128" fill="none" stroke="#D8A84E" stroke-width="2.2" />
        <circle cx="320" cy="88" r="18" fill="#181214" stroke="#D8A84E" stroke-width="2" />
        <text x="320" y="93" text-anchor="middle" fill="#F2CE82" font-size="12" font-weight="700">V</text>
        <!-- Salt Bridge -->
        <path d="M 206 230 L 206 150 L 434 150 L 434 230" fill="none" stroke="#5CC8FF" stroke-width="10" stroke-opacity="0.35" />
        <text x="320" y="142" text-anchor="middle" fill="#5CC8FF" font-size="11.5">Salt Bridge / Junction</text>
        <text x="170" y="320" text-anchor="middle" fill="#FCA5A5" font-size="12">Anode (Oxidation)</text>
        <text x="470" y="320" text-anchor="middle" fill="#F2CE82" font-size="12">Cathode (Reduction)</text>
      `;
      break;

    case 'molecular_structure':
      body = `
        <polygon points="320,126 392,168 392,248 320,290 248,248 248,168" fill="none" stroke="#D8A84E" stroke-width="2.8" />
        <circle cx="320" cy="208" r="44" fill="none" stroke="#D8A84E" stroke-width="2" stroke-dasharray="5 4" />
        <line x1="320" y1="126" x2="320" y2="82" stroke="#5CC8FF" stroke-width="2.4" />
        <text x="320" y="76" text-anchor="middle" fill="#5CC8FF" font-size="13" font-weight="700">Substituent G</text>
        <text x="80" y="336" fill="#B9AD9F" font-size="12">${p1} · ${p2}</text>
      `;
      break;

    case 'free_body_diagram':
    default:
      body = `
        <rect x="274" y="176" width="92" height="64" rx="8" fill="#9E1B1B" fill-opacity="0.72" stroke="#F4EFE6" stroke-width="2.2" />
        <text x="320" y="213" text-anchor="middle" fill="#F4EFE6" font-size="13" font-weight="700">${p1}</text>
        <line x1="320" y1="176" x2="320" y2="96" stroke="#5CC8FF" stroke-width="2.6" marker-end="url(#arrowCyan)" />
        <text x="330" y="110" fill="#5CC8FF" font-size="12.5" font-weight="700">N (Normal)</text>
        <line x1="320" y1="240" x2="320" y2="326" stroke="#E05252" stroke-width="2.6" marker-end="url(#arrowCrimson)" />
        <text x="330" y="320" fill="#FCA5A5" font-size="12.5" font-weight="700">mg (Weight)</text>
        <line x1="366" y1="208" x2="486" y2="208" stroke="#D8A84E" stroke-width="2.6" marker-end="url(#arrowGold)" />
        <text x="440" y="196" fill="#F2CE82" font-size="12.5" font-weight="700">F_applied</text>
        <line x1="274" y1="208" x2="162" y2="208" stroke="#9B8E82" stroke-width="2.4" marker-end="url(#arrowGold)" />
        <text x="148" y="196" fill="#B9AD9F" font-size="12">f (${p2})</text>
        <text x="68" y="336" fill="#B9AD9F" font-size="11.5">${pAux}</text>
      `;
      break;
  }

  const footer =
    q.quantities.length > 0
      ? `Explicitly parsed values: ${q.quantities.join(' · ')} | Unstated dimensions omitted.`
      : 'No explicit numeric dimensions stated in text — schematic shows symbolic relationships only.';

  const svgMarkup = renderSvgShell(labels.title, subject, body, footer);
  return {
    subject,
    diagramKind: kind,
    diagramKindLabel: detected.label,
    title: labels.title,
    notToScaleNote: NOT_TO_SCALE_NOTE,
    extractedQuantities: q.quantities,
    labels,
    svgMarkup,
    svgDataUrl: svgToDataUrl(svgMarkup),
    notes: [
      NOT_TO_SCALE_NOTE,
      'Only explicitly stated values are labeled; unstated geometry is never invented.',
    ],
  };
}
