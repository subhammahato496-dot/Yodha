import type {
  AttemptRecord,
  Chapter,
  HintRecord,
  MistakeRecord,
  Question,
  QuestionOption,
  RevisionScheduleRecord,
  SolutionRecord,
  SourceRecord,
  Subject,
  Topic,
  UserSettings,
} from '../types/qforge';
import { computeContentHash } from '../engine/dedup';

export const LOCAL_USER_ID = 'local_learner_01';

export const SEED_SUBJECTS: Subject[] = [
  {
    id: 'sub_phy',
    name: 'Physics',
    description: 'Mechanics, Electromagnetism, Thermodynamics, Optics, Modern Physics & Olympiad Enrichment',
    sort_order: 1,
  },
  {
    id: 'sub_chem',
    name: 'Chemistry',
    description: 'Physical Chemistry, Organic Mechanisms & Inorganic Coordination Chemistry',
    sort_order: 2,
  },
  {
    id: 'sub_math',
    name: 'Mathematics',
    description: 'Algebra, Trigonometry, Coordinate Geometry, Calculus & Vectors / 3D Geometry',
    sort_order: 3,
  },
];

export const SEED_CHAPTERS: Chapter[] = [
  // PHYSICS (8 core + 1 Olympiad enrichment)
  { id: 'ch_phy_mech', subject_id: 'sub_phy', name: 'Mechanics', syllabus_order: 1, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_thermo', subject_id: 'sub_phy', name: 'Thermodynamics', syllabus_order: 2, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_waves', subject_id: 'sub_phy', name: 'Waves and Oscillations', syllabus_order: 3, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_elec', subject_id: 'sub_phy', name: 'Electrostatics', syllabus_order: 4, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_curr', subject_id: 'sub_phy', name: 'Current Electricity', syllabus_order: 5, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_mag', subject_id: 'sub_phy', name: 'Magnetism', syllabus_order: 6, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_opt', subject_id: 'sub_phy', name: 'Optics', syllabus_order: 7, syllabus_version: 'JEE-2026' },
  { id: 'ch_phy_mod', subject_id: 'sub_phy', name: 'Modern Physics', syllabus_order: 8, syllabus_version: 'JEE-2026' },
  {
    id: 'ch_phy_oly',
    subject_id: 'sub_phy',
    name: 'Olympiad Analytical Mechanics & Symmetries',
    syllabus_order: 9,
    syllabus_version: 'IPhO-Enrichment',
    is_olympiad_enrichment: true,
  },

  // CHEMISTRY (3 branches)
  { id: 'ch_chem_phys', subject_id: 'sub_chem', name: 'Physical Chemistry', syllabus_order: 1, syllabus_version: 'JEE-2026' },
  { id: 'ch_chem_org', subject_id: 'sub_chem', name: 'Organic Chemistry', syllabus_order: 2, syllabus_version: 'JEE-2026' },
  { id: 'ch_chem_inorg', subject_id: 'sub_chem', name: 'Inorganic Chemistry', syllabus_order: 3, syllabus_version: 'JEE-2026' },

  // MATHEMATICS (5 branches)
  { id: 'ch_math_alg', subject_id: 'sub_math', name: 'Algebra', syllabus_order: 1, syllabus_version: 'JEE-2026' },
  { id: 'ch_math_trig', subject_id: 'sub_math', name: 'Trigonometry', syllabus_order: 2, syllabus_version: 'JEE-2026' },
  { id: 'ch_math_coord', subject_id: 'sub_math', name: 'Coordinate Geometry', syllabus_order: 3, syllabus_version: 'JEE-2026' },
  { id: 'ch_math_calc', subject_id: 'sub_math', name: 'Calculus', syllabus_order: 4, syllabus_version: 'JEE-2026' },
  { id: 'ch_math_vec', subject_id: 'sub_math', name: 'Vectors and 3D Geometry', syllabus_order: 5, syllabus_version: 'JEE-2026' },
];

export const SEED_TOPICS: Topic[] = [
  { id: 'top_rot', chapter_id: 'ch_phy_mech', parent_topic_id: null, name: 'Rotational Dynamics & Rolling', description: 'Torque, angular momentum conservation, pure rolling.' },
  { id: 'top_nlm', chapter_id: 'ch_phy_mech', parent_topic_id: null, name: 'Constraint Motion & Friction', description: 'Wedges, pulleys, non-inertial frames.' },
  { id: 'top_thermo_proc', chapter_id: 'ch_phy_thermo', parent_topic_id: null, name: 'Polytropic & Cyclic Processes', description: 'First law, molar heat capacity, efficiency.' },
  { id: 'top_shm', chapter_id: 'ch_phy_waves', parent_topic_id: null, name: 'Coupled & Small Oscillations', description: 'Energy method and restoring force analysis.' },
  { id: 'top_gauss', chapter_id: 'ch_phy_elec', parent_topic_id: null, name: 'Gauss Law & Conductors', description: 'Electrostatic shielding, cavities, self-energy.' },
  { id: 'top_rc', chapter_id: 'ch_phy_curr', parent_topic_id: null, name: 'RC Transients & Networks', description: 'Time constants, charge conservation, symmetry.' },
  { id: 'top_emi', chapter_id: 'ch_phy_mag', parent_topic_id: null, name: 'Motional EMF & Inductance', description: 'Faraday law, flux linkages, magnetic braking.' },
  { id: 'top_opt_int', chapter_id: 'ch_phy_opt', parent_topic_id: null, name: 'Thin Lenses & Interference', description: 'Lens maker formula, YDSE path difference.' },
  { id: 'top_mod_photo', chapter_id: 'ch_phy_mod', parent_topic_id: null, name: 'Photoelectric Effect & Bohr Model', description: 'Stopping potential, atomic transitions.' },
  { id: 'top_oly_virial', chapter_id: 'ch_phy_oly', parent_topic_id: null, name: 'Adiabatic Invariants & Virtual Work', description: 'Olympiad enrichment methods.' },

  { id: 'top_chem_eq', chapter_id: 'ch_chem_phys', parent_topic_id: null, name: 'Chemical & Ionic Equilibrium', description: 'Kp, Kc, buffer systems, pH shifts.' },
  { id: 'top_chem_kin', chapter_id: 'ch_chem_phys', parent_topic_id: null, name: 'Chemical Kinetics', description: 'Parallel & sequential first-order reactions.' },
  { id: 'top_chem_carb', chapter_id: 'ch_chem_org', parent_topic_id: null, name: 'Carbonyl & Stereochemistry', description: 'Aldol, stereoselectivity, rearrangements.' },
  { id: 'top_chem_coord', chapter_id: 'ch_chem_inorg', parent_topic_id: null, name: 'Coordination Compounds & CFT', description: 'Crystal field splitting, magnetic moments.' },

  { id: 'top_math_cplx', chapter_id: 'ch_math_alg', parent_topic_id: null, name: 'Complex Numbers & Inequalities', description: 'Roots of unity, Argand geometry, AM-GM.' },
  { id: 'top_math_trig_eq', chapter_id: 'ch_math_trig', parent_topic_id: null, name: 'Trigonometric Equations & Series', description: 'Telescoping sums and principal solutions.' },
  { id: 'top_math_conics', chapter_id: 'ch_math_coord', parent_topic_id: null, name: 'Parabola & Ellipse Focal Properties', description: 'Focal chords, reflection properties, tangents.' },
  { id: 'top_math_defint', chapter_id: 'ch_math_calc', parent_topic_id: null, name: 'Definite Integration & King Property', description: 'Symmetry, Leibniz rule, functional equations.' },
  { id: 'top_math_3d', chapter_id: 'ch_math_vec', parent_topic_id: null, name: 'Skew Lines & Vector Triple Products', description: 'Shortest distance, planes, tetrahedra.' },
];

export const SEED_SOURCES: SourceRecord[] = [
  {
    id: 'src_qf_diag',
    name: 'Q-FORGE Original Practice Set',
    source_type: 'practice_set',
    publication: 'Q-FORGE Diagnostic Curriculum',
    year: null,
    attribution: 'Original conceptual problems authored for offline diagnostic practice (not an official past-year exam paper).',
  },
  {
    id: 'src_qf_oly',
    name: 'Q-FORGE Olympiad Enrichment',
    source_type: 'practice_set',
    publication: 'Q-FORGE Advanced Problem Lab',
    year: null,
    attribution: 'Original Olympiad-style enrichment problems (not copied from official past papers).',
  },
];

interface SeedProblemBundle {
  question: Omit<Question, 'content_hash' | 'audit_trail' | 'deleted_at' | 'created_at' | 'updated_at'>;
  options?: { label: 'A' | 'B' | 'C' | 'D'; content: string }[];
  hints: [string, string, string, string];
  solution: {
    title: string;
    content: string;
    alternative?: string;
    calculation_checks: string;
    common_mistakes: string;
    why_wrong_fails: string;
  };
}

const BUNDLES: SeedProblemBundle[] = [
  {
    question: {
      id: 'q_phy_01',
      code: 'QF-PHY-01',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_mech',
      topic_id: 'top_rot',
      source_id: 'src_qf_diag',
      question_text:
        'A uniform solid cylinder of mass $M$ and radius $R$ is released from rest on a fixed rough incline making an angle $\\theta = 30^\\circ$ with the horizontal. If the cylinder rolls without slipping, what is the minimum coefficient of static friction $\\mu_s$ required? Express your answer in terms of $\\tan\\theta$.',
      question_type: 'mcq_single',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'B',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: true,
      diagram_key: 'incline_cylinder',
      tags: ['rolling', 'friction', 'torque'],
    },
    options: [
      { label: 'A', content: '$\\frac{1}{2}\\tan\\theta$' },
      { label: 'B', content: '$\\frac{1}{3}\\tan\\theta$' },
      { label: 'C', content: '$\\frac{2}{5}\\tan\\theta$' },
      { label: 'D', content: '$\\frac{2}{3}\\tan\\theta$' },
    ],
    hints: [
      'Identify the two simultaneous constraints: translational motion along the incline and pure rolling ($a = \\alpha R$).',
      'Static friction provides the entire torque about the center of mass, so write $\\tau = f_s R = I_{cm}\\alpha$.',
      'For a solid cylinder, $I_{cm} = \\frac{1}{2}MR^2$. Eliminate $a$ between $Mg\\sin\\theta - f_s = Ma$ and $f_s = \\frac{1}{2}Ma$.',
      'Solve for $f_s = \\frac{1}{3}Mg\\sin\\theta$, then enforce the no-slip inequality $f_s \\le \\mu_s N$ with $N = Mg\\cos\\theta$.',
    ],
    solution: {
      title: 'Newton–Euler Equations About Center of Mass',
      content:
        'Let $a$ be the linear acceleration down the incline and $f_s$ be the static friction acting up the incline.\n\n1. Translational equation: $Mg\\sin\\theta - f_s = Ma$\n2. Rotational equation about CM: $f_s R = I_{cm}\\alpha = \\left(\\frac{1}{2}MR^2\\right)\\frac{a}{R} \\implies f_s = \\frac{1}{2}Ma$\n3. Adding gives $Mg\\sin\\theta = \\frac{3}{2}Ma \\implies a = \\frac{2}{3}g\\sin\\theta$.\n4. Therefore $f_s = \\frac{1}{3}Mg\\sin\\theta$.\n5. For pure rolling without slipping, $f_s \\le \\mu_s Mg\\cos\\theta \\implies \\mu_s \\ge \\frac{1}{3}\\tan\\theta$.',
      alternative:
        '**Instantaneous Axis of Rotation (IAOR) Method:** Take torque directly about the contact point $P$. By parallel axis theorem, $I_P = \\frac{3}{2}MR^2$. Then $\\alpha = \\frac{MgR\\sin\\theta}{\\frac{3}{2}MR^2} = \\frac{2g\\sin\\theta}{3R}$, immediately giving $a = \\frac{2}{3}g\\sin\\theta$ and $f_s = Mg\\sin\\theta - Ma = \\frac{1}{3}Mg\\sin\\theta$.',
      calculation_checks: 'Check limiting case: for a hollow ring ($I = MR^2$), $\\mu_{\\min} = \\frac{1}{2}\\tan\\theta$; for a solid sphere ($I = \\frac{2}{5}MR^2$), $\\mu_{\\min} = \\frac{2}{7}\\tan\\theta$. Solid cylinder lies cleanly between them: $\\frac{2}{7} < \\frac{1}{3} < \\frac{1}{2}$.',
      common_mistakes: 'Assuming $f_s = \\mu_s N$ automatically during rolling, or using $I_{cm} = MR^2$ (hollow cylinder) instead of $\\frac{1}{2}MR^2$.',
      why_wrong_fails: 'Option A corresponds to a thin ring ($I = MR^2$); Option C confuses the sphere moment coefficient; Option D drops the factor of $1/2$ in $f_s = Ma/2$.',
    },
  },
  {
    question: {
      id: 'q_phy_02',
      code: 'QF-PHY-02',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_curr',
      topic_id: 'top_rc',
      source_id: 'src_qf_diag',
      question_text:
        'In an RC circuit, an uncharged capacitor $C = 4\\,\\mu\\text{F}$ is connected in series with a resistor $R = 5\\,\\Omega$ and an ideal battery of EMF $\\mathcal{E} = 10\\,\\text{V}$. When the switch is closed, find the total heat dissipated in the resistor (in $\\mu\\text{J}$) until the capacitor reaches steady state.',
      question_type: 'numerical',
      difficulty: 'Foundation',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '200',
      numerical_tolerance: 0.5,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      diagram_key: 'rc_circuit',
      tags: ['capacitor', 'energy-balance', 'rc-transient'],
    },
    hints: [
      'Use conservation of energy for the battery-resistor-capacitor system rather than integrating $i^2 R\\,dt$ first.',
      'The work done by an ideal constant-EMF battery pushing total charge $Q$ is $W_b = Q\\mathcal{E}$.',
      'Final stored electrostatic energy on the capacitor is $U_f = \\frac{1}{2}C\\mathcal{E}^2$.',
      'Heat dissipated is $H = W_b - U_f = \\frac{1}{2}C\\mathcal{E}^2 = \\frac{1}{2}(4\\,\\mu\\text{F})(10\\,\\text{V})^2$.',
    ],
    solution: {
      title: 'Work–Energy Balance in Charging RC Circuit',
      content:
        'At steady state, the final charge on the capacitor is $Q = C\\mathcal{E} = 4\\,\\mu\\text{F} \\times 10\\,\\text{V} = 40\\,\\mu\\text{C}$.\n\n$$W_{\\text{battery}} = Q\\mathcal{E} = C\\mathcal{E}^2 = 400\\,\\mu\\text{J}$$\n$$U_{\\text{stored}} = \\frac{1}{2}C\\mathcal{E}^2 = 200\\,\\mu\\text{J}$$\n$$H = W_{\\text{battery}} - U_{\\text{stored}} = 200\\,\\mu\\text{J}$$',
      alternative:
        '**Direct Integration:** $i(t) = \\frac{\\mathcal{E}}{R}e^{-t/RC}$, so $H = \\int_0^\\infty i^2 R\\,dt = \\frac{\\mathcal{E}^2}{R} \\cdot \\frac{RC}{2} = \\frac{1}{2}C\\mathcal{E}^2 = 200\\,\\mu\\text{J}$. Notice $H$ is strictly independent of $R$.',
      calculation_checks: 'Units: $1\\,\\mu\\text{F}\\cdot\\text{V}^2 = 1\\,\\mu\\text{J}$. Value: $0.5 \\times 4 \\times 100 = 200\\,\\mu\\text{J}$.',
      common_mistakes: 'Trying to substitute $R = 5\\,\\Omega$ into the final formula or forgetting the factor of $1/2$ in stored capacitor energy.',
      why_wrong_fails: 'Any answer depending on $R$ violates the energy conservation identity for a single-loop charging circuit from zero initial charge.',
    },
  },
  {
    question: {
      id: 'q_phy_03',
      code: 'QF-PHY-03',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_thermo',
      topic_id: 'top_thermo_proc',
      source_id: 'src_qf_diag',
      question_text:
        'One mole of an ideal monoatomic gas undergoes a quasi-static process described by $P = \\alpha V$, where $\\alpha$ is a positive constant. Which of the following statements are correct? (Select all that apply.)',
      question_type: 'mcq_multi',
      difficulty: 'Challenging',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'A,C',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['polytropic', 'molar-heat-capacity', 'monoatomic'],
    },
    options: [
      { label: 'A', content: 'The molar heat capacity of the gas in this process is $C = 2R$.' },
      { label: 'B', content: 'The temperature decreases as the volume increases.' },
      { label: 'C', content: 'The ratio of work done $\\Delta W$ to heat supplied $\\Delta Q$ is $\\frac{1}{4}$.' },
      { label: 'D', content: 'The internal energy change $\\Delta U$ equals the work done $\\Delta W$.' },
    ],
    hints: [
      'Rewrite $P = \\alpha V$ in standard polytropic form $P V^n = \\text{const}$ to identify the index $n$.',
      'Here $P V^{-1} = \\alpha$, so $n = -1$. Use $C = C_V + \\frac{R}{1 - n}$.',
      'For a monoatomic gas, $C_V = \\frac{3}{2}R$. Compute $C = \\frac{3}{2}R + \\frac{R}{1 - (-1)}$.',
      'Compare $\\Delta W = \\frac{1}{2}R\\Delta T$, $\\Delta U = \\frac{3}{2}R\\Delta T$, and $\\Delta Q = 2R\\Delta T$.',
    ],
    solution: {
      title: 'Polytropic Heat Capacity & First Law Ratios',
      content:
        'Since $P V^{-1} = \\alpha$, this is a polytropic process with index $n = -1$.\n\n- From $PV = RT$ and $P = \\alpha V$, we get $T = \\frac{\\alpha V^2}{R}$, so $T$ increases with $V$ (B is false).\n- Molar heat capacity: $C = C_V + \\frac{R}{1 - n} = \\frac{3}{2}R + \\frac{R}{2} = 2R$ (A is true).\n- Work done: $dW = P\\,dV$. Differentiating $PV = RT$ with $P = \\alpha V$ gives $2P\\,dV = R\\,dT \\implies dW = \\frac{1}{2}R\\,dT$.\n- Therefore $\\frac{\\Delta W}{\\Delta Q} = \\frac{\\frac{1}{2}R\\Delta T}{2R\\Delta T} = \\frac{1}{4}$ (C is true), whereas $\\Delta U = \\frac{3}{2}R\\Delta T \\ne \\Delta W$ (D is false).',
      calculation_checks: 'First law check: $\\Delta U + \\Delta W = \\frac{3}{2}R\\Delta T + \\frac{1}{2}R\\Delta T = 2R\\Delta T = \\Delta Q$. Exact match.',
      common_mistakes: 'Sign error in $n = +1$ instead of $n = -1$ when converting $P = \\alpha V$ to $PV^n = \\text{const}$.',
      why_wrong_fails: 'Using $n = 1$ gives isothermal divergence in $R/(1-n)$, immediately signaling a sign slip.',
    },
  },
  {
    question: {
      id: 'q_phy_04',
      code: 'QF-PHY-04',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_elec',
      topic_id: 'top_gauss',
      source_id: 'src_qf_diag',
      question_text:
        'A point charge $+q$ is placed at the center of a spherical cavity of radius $a$ carved eccentrically inside an isolated, initially uncharged conducting sphere of outer radius $b$. Find the magnitude of the electric field at an external point at distance $r > b$ from the **center of the outer conducting sphere**.',
      question_type: 'mcq_single',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'A',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      diagram_key: 'eccentric_cavity',
      tags: ['electrostatic-shielding', 'gauss-law', 'conductors'],
    },
    options: [
      { label: 'A', content: '$\\frac{1}{4\\pi\\varepsilon_0}\\frac{q}{r^2}$ radially outward from the outer sphere center' },
      { label: 'B', content: '$\\frac{1}{4\\pi\\varepsilon_0}\\frac{q}{r^2}$ directed away from the eccentric cavity center' },
      { label: 'C', content: 'Zero due to electrostatic shielding by the conductor' },
      { label: 'D', content: 'Depends on the eccentricity $d$ between the two centers' },
    ],
    hints: [
      'Apply Gauss’s Law inside the bulk of the conductor where $\\vec{E} = 0$ to find the total induced charge on the cavity wall.',
      'Since the conductor is isolated and neutral, a charge $+q$ must reside on the outer spherical surface of radius $b$.',
      'Inside the conductor, the field due to $+q$ and the cavity wall charge $-q$ cancels everywhere outside the cavity!',
      'Therefore, the outer surface charge $+q$ distributes uniformly over the outer sphere, independent of cavity eccentricity.',
    ],
    solution: {
      title: 'Electrostatic Decoupling of Cavity and Outer Surface',
      content:
        'By Gauss’s Law inside the metal, a charge $-q$ is induced on the cavity wall such that the combined field of $+q$ and the cavity wall charge is identically zero everywhere outside the cavity.\n\nBy charge conservation, $+q$ appears on the outer surface of radius $b$. Since it experiences zero electric field from the interior charges, it distributes **uniformly** over the outer spherical surface, producing:\n$$E(r) = \\frac{1}{4\\pi\\varepsilon_0}\\frac{q}{r^2} \\quad (r > b)$$\npointing radially away from the center of the outer conducting sphere.',
      calculation_checks: 'Gauss’s Law on a concentric sphere of radius $r > b$ gives $\\Phi = q/\\varepsilon_0$, matching uniform spherical symmetry.',
      common_mistakes: 'Thinking the external field points away from the off-center charge $+q$, or believing shielding blocks the outer field too.',
      why_wrong_fails: 'Conducting shells shield the *exterior from the internal position* (not the total enclosed charge) and shield the *interior from external fields*.',
    },
  },
  {
    question: {
      id: 'q_phy_05',
      code: 'QF-PHY-05',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_opt',
      topic_id: 'top_opt_int',
      source_id: 'src_qf_diag',
      question_text:
        'An equiconvex thin glass lens ($n_g = 1.5$) has a focal length of $20\\,\\text{cm}$ in air. If it is completely immersed in a transparent liquid of refractive index $n_l = 1.25$, calculate its new focal length in centimeters.',
      question_type: 'numerical',
      difficulty: 'Foundation',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '50',
      numerical_tolerance: 0.2,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['lens-maker', 'refraction', 'optics'],
    },
    hints: [
      'Write the Lens Maker’s Formula in air and in the liquid medium.',
      'The geometric curvature factor $\\left(\\frac{1}{R_1} - \\frac{1}{R_2}\\right)$ stays identical in both media.',
      'Take the ratio $\\frac{f_l}{f_a} = \\frac{n_g - 1}{\\frac{n_g}{n_l} - 1}$.',
      'Substitute $n_g = 1.5$ and $n_l = 1.25$: $\\frac{0.5}{1.2 - 1} = 2.5$, so $f_l = 2.5 \\times 20\\,\\text{cm}$.',
    ],
    solution: {
      title: 'Ratio Form of the Lens Maker Equation',
      content:
        '$$\\frac{1}{f_a} = (n_g - 1)\\left(\\frac{1}{R_1} - \\frac{1}{R_2}\\right), \\qquad \\frac{1}{f_l} = \\left(\\frac{n_g}{n_l} - 1\\right)\\left(\\frac{1}{R_1} - \\frac{1}{R_2}\\right)$$\nDividing the two expressions:\n$$\\frac{f_l}{f_a} = \\frac{1.5 - 1}{\\frac{1.5}{1.25} - 1} = \\frac{0.5}{0.2} = 2.5 \\implies f_l = 2.5 \\times 20 = 50\\,\\text{cm}$$',
      calculation_checks: 'Since $n_l < n_g$, the lens remains converging ($f_l > 0$) with weaker bending ($f_l > f_a$).',
      common_mistakes: 'Computing $(n_g - n_l)$ instead of $(n_g/n_l - 1)$.',
      why_wrong_fails: 'Forgetting to divide by $n_l$ yields $f_l = 40\\,\\text{cm}$, which breaks dimensional scaling of Snell’s law.',
    },
  },
  {
    question: {
      id: 'q_phy_06',
      code: 'QF-OLY-01',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_oly',
      topic_id: 'top_oly_virial',
      source_id: 'src_qf_oly',
      question_text:
        'A light elastic string passes through a small frictionless hole in a horizontal table, suspending a pendulum bob of mass $m$ performing small-angle oscillations of length $L_0$ and angular amplitude $\\theta_0 \\ll 1$. The string is pulled upward **very slowly** until the pendulum length is reduced to $L_0 / 4$. Assuming adiabatic invariance, by what factor does the oscillation energy $E$ change?',
      question_type: 'numerical',
      difficulty: 'Olympiad',
      exam_type: 'Physics Olympiad',
      exam_year: null,
      correct_answer: '2',
      numerical_tolerance: 0.01,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: true,
      tags: ['adiabatic-invariant', 'pendulum', 'olympiad'],
    },
    hints: [
      'When a harmonic oscillator parameter changes slowly compared to its period, the action integral $J = \\oint p\\,dq = E / \\nu$ is an adiabatic invariant.',
      'For a simple pendulum performing small oscillations, the angular frequency is $\\omega = \\sqrt{g / L}$.',
      'Since $E / \\omega = \\text{constant}$, express $E_f / E_0$ in terms of $L_0 / L_f$.',
      'With $L_f = L_0 / 4$, $\\omega_f = 2\\omega_0$, so $E_f / E_0 = 2$.',
    ],
    solution: {
      title: 'Adiabatic Invariance of $E / \\omega$',
      content:
        'For any 1D harmonic oscillator whose frequency $\\omega(t)$ varies slowly ($|\\dot{\\omega}| \\ll \\omega^2$), the ratio $E / \\omega$ is conserved:\n$$\\frac{E_f}{E_0} = \\frac{\\omega_f}{\\omega_0} = \\sqrt{\\frac{L_0}{L_f}} = \\sqrt{4} = 2$$',
      alternative:
        '**Direct Work Calculation Over One Cycle:** Average tension is $\\langle T \\rangle = mg\\left(1 + \\frac{\\theta_{\\max}^2}{4}\\right) + mg\\frac{\\theta_{\\max}^2}{2} = mg + \\frac{3}{4}mg\\theta_{\\max}^2$. The excess work done shortening by $-dL$ is $dE = -\\frac{1}{2}E\\frac{dL}{L}$, integrating to $E \\propto L^{-1/2} \\propto \\omega$.',
      calculation_checks: 'Also note $\\theta_{\\max} \\propto L^{-3/4}$, so pulling slowly increases angular amplitude as $4^{3/4} \\approx 2.83$, still small if $\\theta_0 \\ll 1$.',
      common_mistakes: 'Assuming total mechanical energy $E$ is conserved even though an external pulling force does positive work against centripetal tension.',
      why_wrong_fails: 'Energy is NOT conserved because the constraint boundary moves; the phase-space area $E/\\omega$ is the invariant quantity.',
    },
  },
  {
    question: {
      id: 'q_phy_07',
      code: 'QF-PHY-07',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_mag',
      topic_id: 'top_emi',
      source_id: 'src_qf_diag',
      question_text:
        'A conducting rod of length $\\ell = 0.5\\,\\text{m}$ rotates in a horizontal plane with constant angular velocity $\\omega = 8\\,\\text{rad/s}$ about one end in a uniform vertical magnetic field $B = 2\\,\\text{T}$. What is the potential difference (in Volts) developed between its two ends?',
      question_type: 'numerical',
      difficulty: 'Foundation',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '2',
      numerical_tolerance: 0.02,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['motional-emf', 'faraday-law'],
    },
    hints: [
      'Different segments of the rotating rod move at different speeds $v(r) = \\omega r$.',
      'Integrate $d\\mathcal{E} = B v(r)\\,dr = B\\omega r\\,dr$ from $r = 0$ to $r = \\ell$.',
      'This yields the standard formula $\\mathcal{E} = \\frac{1}{2} B \\omega \\ell^2$.',
      'Plug in $B = 2$, $\\omega = 8$, $\\ell = 0.5$: $\\frac{1}{2}(2)(8)(0.25) = 2\\,\\text{V}$.',
    ],
    solution: {
      title: 'Integrating Motional EMF Along a Rotating Rod',
      content:
        '$$\\mathcal{E} = \\int_0^\\ell B (\\omega r)\\,dr = \\frac{1}{2}B\\omega\\ell^2 = \\frac{1}{2}(2)(8)(0.5)^2 = 2\\,\\text{V}$$',
      calculation_checks: 'Area swept per second is $\\frac{dA}{dt} = \\frac{1}{2}\\ell^2\\omega = 1\\,\\text{m}^2/\\text{s}$, so $\\frac{d\\Phi}{dt} = B\\frac{dA}{dt} = 2\\,\\text{V}$.',
      common_mistakes: 'Using tip speed $v = \\omega\\ell$ without averaging (forgetting factor $1/2$).',
      why_wrong_fails: 'Without the factor of $1/2$, you get $4\\,\\text{V}$, overcounting the slower inner elements.',
    },
  },
  {
    question: {
      id: 'q_phy_08',
      code: 'QF-PHY-08',
      subject_id: 'sub_phy',
      chapter_id: 'ch_phy_waves',
      topic_id: 'top_shm',
      source_id: 'src_qf_diag',
      question_text:
        'Two identical blocks each of mass $m$ are connected by a massless spring of stiffness $k$ and placed on a smooth horizontal table. The blocks are pulled apart symmetrically and released. What is the angular frequency $\\omega$ of their relative oscillation?',
      question_type: 'mcq_single',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'C',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['reduced-mass', 'shm', 'two-body'],
    },
    options: [
      { label: 'A', content: '$\\sqrt{\\frac{k}{2m}}$' },
      { label: 'B', content: '$\\sqrt{\\frac{k}{m}}$' },
      { label: 'C', content: '$\\sqrt{\\frac{2k}{m}}$' },
      { label: 'D', content: '$2\\sqrt{\\frac{k}{m}}$' },
    ],
    hints: [
      'No external horizontal force acts on the two-block system, so the center of mass remains stationary.',
      'Use reduced mass $\\mu = \\frac{m_1 m_2}{m_1 + m_2}$ for relative coordinate $x = x_2 - x_1$.',
      'For $m_1 = m_2 = m$, the reduced mass is $\\mu = m/2$.',
      'Thus $\\omega = \\sqrt{k / \\mu} = \\sqrt{2k/m}$.',
    ],
    solution: {
      title: 'Reduced Mass / Symmetry Cut Method',
      content:
        'Using the reduced mass $\\mu = \\frac{m \\cdot m}{m + m} = \\frac{m}{2}$:\n$$\\omega = \\sqrt{\\frac{k}{\\mu}} = \\sqrt{\\frac{2k}{m}}$$',
      alternative:
        '**Midpoint Node Method:** By symmetry, the midpoint of the spring stays fixed. Each half of the spring has half the original length and therefore double the spring constant ($2k$), oscillating a single mass $m$ at $\\omega = \\sqrt{2k/m}$.',
      calculation_checks: 'Check limit $m_2 \\to \\infty$: $\\mu \\to m_1$, recovering a wall-attached spring $\\omega = \\sqrt{k/m_1}$.',
      common_mistakes: 'Using total mass $2m$ instead of reduced mass $m/2$.',
      why_wrong_fails: 'Option A divides by $2m$, which contradicts the stiffer midpoint-fixed symmetry.',
    },
  },
  // CHEMISTRY
  {
    question: {
      id: 'q_chem_01',
      code: 'QF-CHM-01',
      subject_id: 'sub_chem',
      chapter_id: 'ch_chem_phys',
      topic_id: 'top_chem_kin',
      source_id: 'src_qf_diag',
      question_text:
        'A substance $A$ decomposes via two parallel first-order pathways: $A \\xrightarrow{k_1} B$ and $A \\xrightarrow{k_2} C$, with $k_1 = 0.04\\,\\text{min}^{-1}$ and $k_2 = 0.06\\,\\text{min}^{-1}$. What is the overall half-life $t_{1/2}$ of $A$ (in minutes)? Take $\\ln 2 = 0.693$.',
      question_type: 'numerical',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '6.93',
      numerical_tolerance: 0.05,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['parallel-reactions', 'first-order', 'kinetics'],
    },
    hints: [
      'Write the rate of disappearance of $A$ as the sum of both parallel consumption rates.',
      '$-\\frac{d[A]}{dt} = k_1[A] + k_2[A] = (k_1 + k_2)[A]$.',
      'The effective first-order rate constant is $k_{\\text{eff}} = k_1 + k_2 = 0.10\\,\\text{min}^{-1}$.',
      'Compute $t_{1/2} = \\frac{\\ln 2}{k_{\\text{eff}}} = \\frac{0.693}{0.10} = 6.93\\,\\text{min}$.',
    ],
    solution: {
      title: 'Effective Rate Constant for Parallel First-Order Decay',
      content:
        '$$-\\frac{d[A]}{dt} = (k_1 + k_2)[A] \\implies k_{\\text{eff}} = 0.04 + 0.06 = 0.10\\,\\text{min}^{-1}$$\n$$t_{1/2} = \\frac{\\ln 2}{k_{\\text{eff}}} = \\frac{0.693}{0.10} = 6.93\\,\\text{min}$$',
      calculation_checks: 'Overall half-life must be shorter than either individual half-life ($17.3\\,\\text{min}$ and $11.55\\,\\text{min}$). Indeed $6.93 < 11.55$.',
      common_mistakes: 'Averaging the two rate constants or summing the two half-lives.',
      why_wrong_fails: 'Parallel decay pathways accelerate disappearance, so effective rates add ($k_1 + k_2$), meaning half-lives combine harmonically: $t_{1/2}^{-1} = t_1^{-1} + t_2^{-1}$.',
    },
  },
  {
    question: {
      id: 'q_chem_02',
      code: 'QF-CHM-02',
      subject_id: 'sub_chem',
      chapter_id: 'ch_chem_inorg',
      topic_id: 'top_chem_coord',
      source_id: 'src_qf_diag',
      question_text:
        'Consider the octahedral complex ion $[\\text{Fe}(\\text{CN})_6]^{4-}$. According to Crystal Field Theory, what is its spin-only magnetic moment (in Bohr Magnetons) and hybridization?',
      question_type: 'mcq_single',
      difficulty: 'Foundation',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'A',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['cft', 'coordination', 'low-spin'],
    },
    options: [
      { label: 'A', content: '$0\\,\\text{BM}$, $d^2sp^3$ (diamagnetic)' },
      { label: 'B', content: '$\\sqrt{24}\\,\\text{BM}$, $sp^3d^2$ (paramagnetic)' },
      { label: 'C', content: '$\\sqrt{3}\\,\\text{BM}$, $d^2sp^3$ (paramagnetic)' },
      { label: 'D', content: '$\\sqrt{15}\\,\\text{BM}$, $sp^3d^2$ (paramagnetic)' },
    ],
    hints: [
      'Determine the oxidation state of iron in $[\\text{Fe}(\\text{CN})_6]^{4-}$.',
      'Iron is in $+2$ state ($\\text{Fe}^{2+}$), which has a $3d^6$ valence configuration.',
      '$\\text{CN}^-$ is a strong-field ligand ($\\Delta_o > P$), forcing pairing in the lower $t_{2g}$ orbitals.',
      'Configuration becomes $t_{2g}^6 e_g^0$ with $n = 0$ unpaired electrons and two vacant inner $3d$ orbitals ($d^2sp^3$).',
    ],
    solution: {
      title: 'Strong-Field Pairing in Octahedral $d^6$ Complex',
      content:
        'Oxidation state: $x + 6(-1) = -4 \\implies x = +2$ ($\\text{Fe}^{2+}: 3d^6$).\n\nBecause $\\text{CN}^-$ is a strong-field ligand, all 6 electrons pair in $t_{2g}$ ($t_{2g}^6 e_g^0$), leaving $n = 0$ unpaired electrons:\n$$\\mu = \\sqrt{n(n+2)} = 0\\,\\text{BM}$$\nThe two empty $e_g$ ($3d_{x^2-y^2}, 3d_{z^2}$) orbitals participate in inner-orbital $d^2sp^3$ hybridization.',
      calculation_checks: 'Contrast with $[\\text{Fe}(\\text{CN})_6]^{3-}$ ($3d^5$, $n=1$, $\\sqrt{3}\\,\\text{BM}$) and $[\\text{Fe}(\\text{H}_2\\text{O})_6]^{2+}$ ($n=4$, $\\sqrt{24}\\,\\text{BM}$).',
      common_mistakes: 'Confusing ferrocyanide ($4-$) with ferricyanide ($3-$).',
      why_wrong_fails: 'Option B describes a weak-field $\\text{Fe}^{2+}$ complex; Option C describes $\\text{Fe}^{3+}$ ($[\\text{Fe}(\\text{CN})_6]^{3-}$).',
    },
  },
  {
    question: {
      id: 'q_chem_03',
      code: 'QF-CHM-03',
      subject_id: 'sub_chem',
      chapter_id: 'ch_chem_org',
      topic_id: 'top_chem_carb',
      source_id: 'src_qf_diag',
      question_text:
        'Which of the following compounds will undergo a **Cannizzaro reaction** when heated with concentrated aqueous $\\text{NaOH}$? (Select all that apply.)',
      question_type: 'mcq_multi',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'A,B,D',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['cannizzaro', 'aldehydes', 'organic-mechanisms'],
    },
    options: [
      { label: 'A', content: 'Formaldehyde ($\\text{HCHO}$)' },
      { label: 'B', content: 'Benzaldehyde ($\\text{C}_6\\text{H}_5\\text{CHO}$)' },
      { label: 'C', content: 'Acetaldehyde ($\\text{CH}_3\\text{CHO}$)' },
      { label: 'D', content: '2,2-Dimethylpropanal ($(\\text{CH}_3)_3\\text{CCHO}$)' },
    ],
    hints: [
      'Recall the structural requirement for Cannizzaro disproportionation instead of Aldol condensation.',
      'The aldehyde must lack $\\alpha$-hydrogen atoms attached to the carbon adjacent to $-\\text{CHO}$.',
      'Check each option for $\\alpha$-hydrogens: $\\text{CH}_3\\text{CHO}$ has three $\\alpha$-H atoms.',
      '$\\text{HCHO}$, $\\text{C}_6\\text{H}_5\\text{CHO}$, and $(\\text{CH}_3)_3\\text{CCHO}$ all have zero $\\alpha$-hydrogens.',
    ],
    solution: {
      title: 'Alpha-Hydrogen Test for Cannizzaro Disproportionation',
      content:
        'Aldehydes lacking $\\alpha$-hydrogens cannot form enolates under strong base and instead undergo hydride-transfer disproportionation into a carboxylate salt and a primary alcohol:\n\n- **A** ($\\text{HCHO}$): No $\\alpha$-carbon $\\implies$ undergoes Cannizzaro.\n- **B** ($\\text{C}_6\\text{H}_5\\text{CHO}$): $\\alpha$-carbon is quaternary aromatic carbon $\\implies$ undergoes Cannizzaro.\n- **C** ($\\text{CH}_3\\text{CHO}$): Has $3$ $\\alpha$-H atoms $\\implies$ undergoes Aldol condensation instead.\n- **D** ($(\\text{CH}_3)_3\\text{CCHO}$): $\\alpha$-carbon is bonded to three methyl groups (zero $\\alpha$-H) $\\implies$ undergoes Cannizzaro.',
      calculation_checks: 'Count valencies on the $\\alpha$-carbon of pivalaldehyde (D): 3 C–C bonds + 1 C–CHO bond = 4 bonds, 0 hydrogens.',
      common_mistakes: 'Overlooking tert-butyl aldehyde (D) because it is aliphatic.',
      why_wrong_fails: 'Aliphatic vs aromatic is not the criterion; absence of $\\alpha$-H is the mechanistic criterion.',
    },
  },
  // MATHEMATICS
  {
    question: {
      id: 'q_math_01',
      code: 'QF-MTH-01',
      subject_id: 'sub_math',
      chapter_id: 'ch_math_calc',
      topic_id: 'top_math_defint',
      source_id: 'src_qf_diag',
      question_text:
        'Evaluate the definite integral:\n$$I = \\int_0^{\\pi/2} \\frac{\\sin^{2026} x}{\\sin^{2026} x + \\cos^{2026} x}\\,dx$$\nChoose the exact value.',
      question_type: 'mcq_single',
      difficulty: 'Foundation',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: 'B',
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: true,
      tags: ['king-property', 'definite-integral', 'symmetry'],
    },
    options: [
      { label: 'A', content: '$\\frac{\\pi}{2}$' },
      { label: 'B', content: '$\\frac{\\pi}{4}$' },
      { label: 'C', content: '$\\frac{\\pi}{8}$' },
      { label: 'D', content: '$\\frac{\\pi}{2026}$' },
    ],
    hints: [
      'Never attempt an antiderivative for high powers like $2026$; look for a definite-integral reflection symmetry.',
      'Apply King’s property: $\\int_a^b f(x)\\,dx = \\int_a^b f(a + b - x)\\,dx$ with $a + b = \\pi/2$.',
      'Under $x \\mapsto \\frac{\\pi}{2} - x$, $\\sin x$ and $\\cos x$ swap places while the denominator stays identical.',
      'Add the original and transformed integrals: $2I = \\int_0^{\\pi/2} 1\\,dx = \\frac{\\pi}{2}$.',
    ],
    solution: {
      title: 'Reflection Symmetry (King’s Property)',
      content:
        'Using $x \\to \\frac{\\pi}{2} - x$:\n$$I = \\int_0^{\\pi/2} \\frac{\\cos^{2026} x}{\\cos^{2026} x + \\sin^{2026} x}\\,dx$$\nAdding to the original integral:\n$$2I = \\int_0^{\\pi/2} \\frac{\\sin^{2026} x + \\cos^{2026} x}{\\sin^{2026} x + \\cos^{2026} x}\\,dx = \\int_0^{\\pi/2} 1\\,dx = \\frac{\\pi}{2} \\implies I = \\frac{\\pi}{4}$$',
      calculation_checks: 'Check for exponent $n = 0$: $\\int_0^{\\pi/2} \\frac{1}{2}\\,dx = \\frac{\\pi}{4}$. Result is completely independent of the exponent.',
      common_mistakes: 'Forgetting to divide by $2$ after obtaining $2I = \\pi/2$.',
      why_wrong_fails: 'Option A is $2I$, not $I$; Option D mistakenly assumes the exponent scales the integral.',
    },
  },
  {
    question: {
      id: 'q_math_02',
      code: 'QF-MTH-02',
      subject_id: 'sub_math',
      chapter_id: 'ch_math_alg',
      topic_id: 'top_math_cplx',
      source_id: 'src_qf_diag',
      question_text:
        'For positive real numbers $x, y, z$ satisfying $xyz = 8$, find the minimum possible value of\n$$S = x + y + z + \\frac{1}{x} + \\frac{1}{y} + \\frac{1}{z}$$',
      question_type: 'numerical',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '7.5',
      numerical_tolerance: 0.01,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['am-gm', 'inequalities', 'optimization'],
    },
    hints: [
      'Split $S$ into two symmetric sums: $(x + y + z)$ and $\\left(\\frac{1}{x} + \\frac{1}{y} + \\frac{1}{z}\\right)$.',
      'Apply AM–GM separately to $(x, y, z)$ and to $(1/x, 1/y, 1/z)$, checking whether equality occurs simultaneously.',
      '$x + y + z \\ge 3(xyz)^{1/3} = 3(8)^{1/3} = 6$, and $\\frac{1}{x} + \\frac{1}{y} + \\frac{1}{z} \\ge 3(xyz)^{-1/3} = \\frac{3}{2}$.',
      'Both equalities hold simultaneously at $x = y = z = 2$, giving $S_{\\min} = 6 + 1.5 = 7.5$.',
    ],
    solution: {
      title: 'Coupled AM–GM With Simultaneous Equality Verification',
      content:
        'By AM–GM for positive reals:\n$$x + y + z \\ge 3\\sqrt[3]{xyz} = 3(2) = 6$$\n$$\\frac{1}{x} + \\frac{1}{y} + \\frac{1}{z} \\ge 3\\sqrt[3]{\\frac{1}{xyz}} = \\frac{3}{2} = 1.5$$\nAdding both inequalities yields $S \\ge 7.5$. Crucially, equality holds in **both** inequalities simultaneously at $x = y = z = 2$ (which satisfies $2^3 = 8$), confirming $7.5$ is the exact attainable minimum.',
      calculation_checks: 'Direct substitution $x=y=z=2$: $2+2+2+0.5+0.5+0.5 = 7.5$. Check perturbation $(4, 2, 1)$: $7 + 0.25 + 0.5 + 1 = 8.75 > 7.5$.',
      common_mistakes: 'Applying 6-term AM–GM directly to all six terms: $6(1)^{1/6} = 6$, which is a valid lower bound but NOT attainable because $x = 1/x \\implies x = 1$ violates $xyz = 8$!',
      why_wrong_fails: 'Answering $6$ from a blind 6-term AM–GM is a classic trap because equality requires $x = y = z = 1/x$, which contradicts $xyz = 8$.',
    },
  },
  {
    question: {
      id: 'q_math_03',
      code: 'QF-MTH-03',
      subject_id: 'sub_math',
      chapter_id: 'ch_math_coord',
      topic_id: 'top_math_conics',
      source_id: 'src_qf_diag',
      question_text:
        'A focal chord of the parabola $y^2 = 16x$ has one endpoint at $P(1, 4)$. Find the length of this focal chord.',
      question_type: 'numerical',
      difficulty: 'Moderate',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '25',
      numerical_tolerance: 0.01,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['parabola', 'focal-chord', 'conics'],
    },
    hints: [
      'Compare $y^2 = 16x$ with $y^2 = 4ax$ to find $a = 4$.',
      'Parametric coordinates on $y^2 = 4ax$ are $(at^2, 2at)$. Find parameter $t_1$ for $P(1, 4)$.',
      'For a focal chord, the parameters satisfy $t_1 t_2 = -1$, and the chord length is $L = a\\left(t_1 + \\frac{1}{t_1}\\right)^2$.',
      'Here $t_1 = \\frac{1}{2}$, so $L = 4\\left(\\frac{1}{2} + 2\\right)^2 = 4 \\times \\frac{25}{4} = 25$.',
    ],
    solution: {
      title: 'Parametric Focal Chord Length Identity',
      content:
        'Here $4a = 16 \\implies a = 4$. Matching $P(1, 4) = (4t_1^2, 8t_1)$ gives $t_1 = \\frac{1}{2}$.\n\nFor any focal chord, $t_2 = -\\frac{1}{t_1} = -2$, so the other endpoint is $Q(16, -16)$. Using the focal chord length formula:\n$$L = a\\left(t_1 + \\frac{1}{t_1}\\right)^2 = 4\\left(\\frac{1}{2} + 2\\right)^2 = 4 \\cdot \\frac{25}{4} = 25$$',
      alternative:
        '**Direct Distance Formula:** Distance between $P(1, 4)$ and $Q(16, -16)$ is $\\sqrt{(16-1)^2 + (-16-4)^2} = \\sqrt{15^2 + 20^2} = 25$.',
      calculation_checks: 'Also satisfies harmonic mean property $\\frac{1}{SP} + \\frac{1}{SQ} = \\frac{1}{a}$: $SP = 1 + 4 = 5$, $SQ = 16 + 4 = 20$, $\\frac{1}{5} + \\frac{1}{20} = \\frac{1}{4}$, and $SP + SQ = 25$.',
      common_mistakes: 'Using $a = 16$ instead of $a = 4$.',
      why_wrong_fails: 'Forgetting the factor $4$ in $y^2 = 4ax$ scales the entire geometry erroneously.',
    },
  },
  {
    question: {
      id: 'q_math_04',
      code: 'QF-MTH-04',
      subject_id: 'sub_math',
      chapter_id: 'ch_math_vec',
      topic_id: 'top_math_3d',
      source_id: 'src_qf_diag',
      question_text:
        'Let $\\vec{a}, \\vec{b}, \\vec{c}$ be three unit vectors such that $\\vec{a} \\times (\\vec{b} \\times \\vec{c}) = \\frac{1}{2}\\vec{b}$. If $\\vec{b}$ and $\\vec{c}$ are not parallel, what is the angle (in degrees) between $\\vec{a}$ and $\\vec{c}$?',
      question_type: 'numerical',
      difficulty: 'Challenging',
      exam_type: 'Practice Set',
      exam_year: null,
      correct_answer: '60',
      numerical_tolerance: 0.1,
      explanation_status: 'verified',
      verification_status: 'verified',
      is_bookmarked: false,
      tags: ['vector-triple-product', '3d-geometry'],
    },
    hints: [
      'Expand the vector triple product using the BAC–CAB identity.',
      '$\\vec{a} \\times (\\vec{b} \\times \\vec{c}) = (\\vec{a}\\cdot\\vec{c})\\vec{b} - (\\vec{a}\\cdot\\vec{b})\\vec{c}$.',
      'Since $\\vec{b}$ and $\\vec{c}$ are non-parallel (linearly independent), equate coefficients of $\\vec{b}$ and $\\vec{c}$ separately.',
      'We obtain $\\vec{a}\\cdot\\vec{c} = \\frac{1}{2}$ and $\\vec{a}\\cdot\\vec{b} = 0$. Since $|\\vec{a}| = |\\vec{c}| = 1$, $\\cos\\theta = \\frac{1}{2}$.',
    ],
    solution: {
      title: 'BAC–CAB Expansion & Linear Independence',
      content:
        '$$(\\vec{a}\\cdot\\vec{c})\\vec{b} - (\\vec{a}\\cdot\\vec{b})\\vec{c} = \\frac{1}{2}\\vec{b} + 0\\cdot\\vec{c}$$\nBecause $\\vec{b}$ and $\\vec{c}$ are not parallel, their coefficients must match:\n$$\\vec{a}\\cdot\\vec{c} = \\frac{1}{2}, \\qquad \\vec{a}\\cdot\\vec{b} = 0$$\nSince $\\vec{a}$ and $\\vec{c}$ are unit vectors, $\\cos\\theta_{ac} = \\frac{1}{2} \\implies \\theta_{ac} = 60^\\circ$.',
      calculation_checks: 'Notice $\\vec{a}$ is perpendicular to $\\vec{b}$ ($90^\\circ$) and makes $60^\\circ$ with $\\vec{c}$.',
      common_mistakes: 'Swapping the dot products in BAC–CAB to $(\\vec{a}\\cdot\\vec{b})\\vec{c} - (\\vec{a}\\cdot\\vec{c})\\vec{b}$.',
      why_wrong_fails: 'Reversing the sign produces $\\cos\\theta = -1/2$ ($120^\\circ$) or confuses $\\theta_{ab}$ with $\\theta_{ac}$.',
    },
  },
];

export function buildSeedData() {
  const baseDate = '2026-11-24T09:00:00.000Z';
  const questions: Question[] = [];
  const options: QuestionOption[] = [];
  const hints: HintRecord[] = [];
  const solutions: SolutionRecord[] = [];

  for (const b of BUNDLES) {
    questions.push({
      ...b.question,
      content_hash: computeContentHash(b.question.question_text),
      deleted_at: null,
      audit_trail: [],
      created_at: baseDate,
      updated_at: baseDate,
    });

    if (b.options) {
      b.options.forEach((o, idx) => {
        options.push({
          id: `opt_${b.question.id}_${o.label}`,
          question_id: b.question.id,
          option_label: o.label,
          option_content: o.content,
          option_order: idx + 1,
        });
      });
    }

    b.hints.forEach((hText, idx) => {
      hints.push({
        id: `hint_${b.question.id}_${idx + 1}`,
        question_id: b.question.id,
        hint_level: (idx + 1) as 1 | 2 | 3 | 4,
        hint_content: hText,
        source: 'verified',
      });
    });

    solutions.push({
      id: `sol_${b.question.id}_primary`,
      question_id: b.question.id,
      solution_type: 'primary',
      title: b.solution.title,
      solution_content: b.solution.content,
      calculation_checks: b.solution.calculation_checks,
      common_mistakes: b.solution.common_mistakes,
      why_wrong_fails: b.solution.why_wrong_fails,
      verified: true,
      contributor: 'Q-FORGE Editorial Verification',
      created_at: baseDate,
    });

    if (b.solution.alternative) {
      solutions.push({
        id: `sol_${b.question.id}_alt`,
        question_id: b.question.id,
        solution_type: 'alternative',
        title: 'Alternative Approach',
        solution_content: b.solution.alternative,
        verified: true,
        contributor: 'Q-FORGE Editorial Verification',
        created_at: baseDate,
      });
    }
  }

  // Deterministic diagnostic starter attempts so Dashboard, Analytics, Revision & Mistake Notebook work immediately
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400_000).toISOString();

  const attempts: AttemptRecord[] = [
    {
      id: 'att_seed_1',
      user_id: LOCAL_USER_ID,
      question_id: 'q_phy_02',
      started_at: daysAgo(3),
      submitted_at: daysAgo(3),
      time_spent: 112,
      answer_submitted: '200',
      is_correct: true,
      assistance_level: 'independent',
      hints_used: [],
      attempt_mode: 'practice',
      rough_notes: 'Used battery work minus stored capacitor energy: 400 - 200 = 200 uJ.',
    },
    {
      id: 'att_seed_2',
      user_id: LOCAL_USER_ID,
      question_id: 'q_phy_01',
      started_at: daysAgo(2),
      submitted_at: daysAgo(2),
      time_spent: 265,
      answer_submitted: 'A',
      is_correct: false,
      assistance_level: 'independent',
      hints_used: [],
      attempt_mode: 'practice',
      rough_notes: 'Used I = MR^2 by mistake instead of 1/2 MR^2 for solid cylinder.',
    },
    {
      id: 'att_seed_3',
      user_id: LOCAL_USER_ID,
      question_id: 'q_math_02',
      started_at: daysAgo(1),
      submitted_at: daysAgo(1),
      time_spent: 230,
      answer_submitted: '7.5',
      is_correct: true,
      assistance_level: 'hint_2',
      hints_used: [1, 2],
      attempt_mode: 'practice',
      rough_notes: 'Split AM-GM into two triples after Hint 2; verified x=y=z=2.',
    },
    {
      id: 'att_seed_4',
      user_id: LOCAL_USER_ID,
      question_id: 'q_math_01',
      started_at: daysAgo(0),
      submitted_at: daysAgo(0),
      time_spent: 94,
      answer_submitted: 'B',
      is_correct: true,
      assistance_level: 'independent',
      hints_used: [],
      attempt_mode: 'practice',
      rough_notes: 'Applied King property x -> pi/2 - x; 2I = pi/2.',
    },
  ];

  const mistakes: MistakeRecord[] = [
    {
      id: 'mst_seed_1',
      attempt_id: 'att_seed_2',
      question_id: 'q_phy_01',
      mistake_category: 'Formula error',
      mistake_description: 'Substituted hollow ring moment of inertia MR^2 instead of solid cylinder 1/2 MR^2.',
      user_attempted_summary: 'Chose option A (1/2 tan theta).',
      correction_note: 'Always verify solid vs hollow mass distribution before writing I_cm = k MR^2; solid cylinder has k = 1/2.',
      resolved: false,
      created_at: daysAgo(2),
      resolved_at: null,
    },
  ];

  const revisions: RevisionScheduleRecord[] = [
    {
      id: 'rev_q_phy_01',
      user_id: LOCAL_USER_ID,
      question_id: 'q_phy_01',
      next_review_at: daysAgo(1), // Due now
      interval_days: 0,
      review_status: 'Weak',
      previous_performance: 'incorrect',
      review_count: 1,
      updated_at: daysAgo(2),
    },
    {
      id: 'rev_q_math_02',
      user_id: LOCAL_USER_ID,
      question_id: 'q_math_02',
      next_review_at: daysAgo(0.1), // Due now for independent check
      interval_days: 1,
      review_status: 'Learning',
      previous_performance: 'assisted_correct',
      review_count: 1,
      updated_at: daysAgo(1),
    },
    {
      id: 'rev_q_phy_02',
      user_id: LOCAL_USER_ID,
      question_id: 'q_phy_02',
      next_review_at: daysAgo(0.2), // Due for delayed retrieval
      interval_days: 3,
      review_status: 'Learning',
      previous_performance: 'independent_correct',
      review_count: 1,
      updated_at: daysAgo(3),
    },
  ];

  const defaultSettings: UserSettings = {
    id: 'settings_default',
    user_id: LOCAL_USER_ID,
    display_name: 'YODHA Warrior',
    selected_exam: 'JEE Advanced',
    syllabus_version: 'JEE-2026',
    default_subject_id: 'sub_phy',
    daily_question_target: 8,
    theme: 'dark',
    yodha_theme_initialized: true,
    require_independent_attempt_before_ai: true,
    updated_at: baseDate,
  };

  return {
    subjects: SEED_SUBJECTS,
    chapters: SEED_CHAPTERS,
    topics: SEED_TOPICS,
    sources: SEED_SOURCES,
    questions,
    options,
    hints,
    solutions,
    attempts,
    mistakes,
    revisions,
    defaultSettings,
  };
}
