import { NextResponse } from 'next/server';
import { AcademicLevel, ContentStatus, SubjectType } from '@prisma/client';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { createCourseCompat } from '@/lib/admin/createCourseCompat';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

interface SeedTopic {
  chapter: string;
  title: string;
  order: number;
  isFreePreview: boolean;
  gistSummary: string;
  content: string;
}

interface SeedCourse {
  code: string;
  title: string;
  description: string;
  level: AcademicLevel;
  subjectType: SubjectType;
  specialInstructions: string;
  topics: SeedTopic[];
}

const STARTER_COURSES: SeedCourse[] = [
  {
    code: 'NSC 101',
    title: 'Foundations of Nursing',
    description:
      'Core principles of professional nursing practice, the five-step Nursing Process, therapeutic communication, and bedside vital signs assessment.',
    level: 'L100',
    subjectType: 'THEORY',
    specialInstructions:
      'Use clear Nigerian clinical hospital scenarios (e.g. LUTH, UCH, ABUTH) and emphasize standard bedside safety checks.',
    topics: [
      {
        chapter: 'Chapter 1: The Nursing Process',
        title: 'ADPIE & Patient Care Planning',
        order: 0,
        isFreePreview: true,
        gistSummary: `- ADPIE stands for Assessment, Diagnosis, Planning, Implementation, and Evaluation.
- Subjective data is what the patient tells you; objective data is what you measure or observe.
- Nursing diagnoses describe human responses to illness, not medical disease labels.
- Evaluation closes the loop: if the patient goal is unmet, revise the care plan.`,
        content: `## Introduction to the Nursing Process

The **Nursing Process** is the systematic, patient-centred clinical method nurses use to plan and deliver safe bedside care. Instead of guessing or acting only on routine, it gives you a repeatable five-step framework summarized by the acronym **ADPIE**.

Key Rule: Always complete a thorough Assessment before writing a Nursing Diagnosis or starting any intervention.

\`\`\`flow
title: The 5-Step Nursing Process (ADPIE)
discipline: Nursing Fundamentals
direction: vertical
caption: Continuous clinical cycle — reassess whenever the patient's condition changes.
- Assessment | Collect subjective symptoms and objective vital signs | cyan
- Diagnosis | Identify actual or risk nursing problems (e.g. Acute Pain) | violet
- Planning | Set measurable, time-bound SMART patient goals | positive
- Implementation | Carry out safe, evidence-based nursing interventions | cyan
- Evaluation | Compare outcomes to goals and adjust the care plan | violet
\`\`\`

## Subjective vs. Objective Data

Accurate nursing documentation separates what the patient reports from what the nurse directly observes:

- **Subjective data (Symptoms):** Pain rating ("8/10"), nausea, dizziness, or anxiety stated by the patient.
- **Objective data (Signs):** Blood pressure 148/92 mmHg, temperature 38.6 °C, pale conjunctiva, or pedal oedema.

Examples:
- Correct nursing diagnosis: *Ineffective Breathing Pattern related to bronchospasm as evidenced by respiratory rate 28/min.*
- Medical diagnosis (do NOT write as a nursing diagnosis): *Bronchial Asthma.*

In Simple Words: Doctors diagnose the disease; nurses diagnose and manage how the patient's body and daily life are responding to it.

## Writing SMART Outcomes

Every goal in a nursing care plan must be **Specific, Measurable, Achievable, Relevant, and Time-bound**. For example: *"Patient's oral temperature will drop below 37.5 °C within 2 hours of tepid sponging and prescribed paracetamol."*`,
      },
      {
        chapter: 'Chapter 2: Clinical Assessment',
        title: 'Vital Signs & Bedside Ranges',
        order: 1,
        isFreePreview: false,
        gistSummary: `- The four classic vital signs are Temperature, Pulse, Respiration, and Blood Pressure (plus SpO2).
- Normal adult resting ranges: Temp 36.5–37.5 °C, Pulse 60–100 bpm, RR 12–20/min, BP ~120/80 mmHg.
- Always count respiration discreetly after checking the radial pulse so the patient does not alter breathing.
- Sudden changes in trends matter more than a single isolated reading.`,
        content: `## Why Vital Signs Matter

Vital signs provide an instant snapshot of a patient's cardiovascular, respiratory, and thermoregulatory status. In Nigerian hospital wards, charting trends accurately lets the team catch early deterioration like sepsis, shock, or respiratory distress.

\`\`\`svg
<svg viewBox="0 0 360 155" xmlns="http://www.w3.org/2000/svg">
  <rect x="8" y="8" width="166" height="62" rx="12" fill="none" stroke="#0284C7" stroke-width="2"/>
  <text x="91" y="30" text-anchor="middle" fill="#0284C7" font-size="11" font-weight="bold">TEMPERATURE</text>
  <text x="91" y="52" text-anchor="middle" fill="#0284C7" font-size="15" font-weight="bold">36.5 – 37.5 °C</text>

  <rect x="186" y="8" width="166" height="62" rx="12" fill="none" stroke="#7C3AED" stroke-width="2"/>
  <text x="269" y="30" text-anchor="middle" fill="#7C3AED" font-size="11" font-weight="bold">RADIAL PULSE</text>
  <text x="269" y="52" text-anchor="middle" fill="#7C3AED" font-size="15" font-weight="bold">60 – 100 bpm</text>

  <rect x="8" y="84" width="166" height="62" rx="12" fill="none" stroke="#059669" stroke-width="2"/>
  <text x="91" y="106" text-anchor="middle" fill="#059669" font-size="11" font-weight="bold">RESPIRATION</text>
  <text x="91" y="128" text-anchor="middle" fill="#059669" font-size="15" font-weight="bold">12 – 20 /min</text>

  <rect x="186" y="84" width="166" height="62" rx="12" fill="none" stroke="#0284C7" stroke-width="2"/>
  <text x="269" y="106" text-anchor="middle" fill="#0284C7" font-size="11" font-weight="bold">BLOOD PRESSURE</text>
  <text x="269" y="128" text-anchor="middle" fill="#0284C7" font-size="15" font-weight="bold">90/60 – 120/80</text>
</svg>
\`\`\`

## Key Bedside Terms for Exams

- **Pyrexia (Fever):** Body temperature above 37.5 °C (oral/axillary baseline).
- **Tachycardia / Bradycardia:** Resting adult pulse above 100 bpm or below 60 bpm.
- **Tachypnoea / Bradypnoea:** Respiratory rate above 20/min or below 12/min.
- **Hypertension:** Repeated resting BP readings at or above 140/90 mmHg.

Key Rule: Keep your fingers on the patient's wrist after counting the pulse while quietly watching chest rise and fall for a full 60 seconds to record true respiration.

Note: Pulse oximetry (**SpO2**) normal range in healthy adults is **95%–100%**. Report readings below 94% promptly.`,
      },
    ],
  },
  {
    code: 'NSC 201',
    title: 'Human Anatomy & Physiology',
    description:
      'Structural organization and integrated physiology of human organ systems with emphasis on homeostasis and cardiovascular circulation.',
    level: 'L200',
    subjectType: 'THEORY',
    specialInstructions:
      'Include clear anatomical pathways, clinical correlations, and exam-friendly mnemonics.',
    topics: [
      {
        chapter: 'Chapter 1: Cardiovascular System',
        title: 'Heart Chambers & Blood Flow Pathway',
        order: 0,
        isFreePreview: true,
        gistSummary: `- The right side of the heart pumps deoxygenated blood to the lungs (pulmonary circuit).
- The left side pumps oxygenated blood to the entire body (systemic circuit).
- Valves prevent backflow: Tricuspid (right AV), Pulmonary, Mitral/Bicuspid (left AV), and Aortic.
- The left ventricle has the thickest myocardium because it generates high systemic pressure.`,
        content: `## Dual Circulation of the Human Heart

The human heart works as two pumps side-by-side inside one muscular organ. The **right heart** receives oxygen-poor blood from the body and pushes it to the lungs, while the **left heart** receives oxygen-rich blood from the lungs and pumps it out through the aorta.

\`\`\`flow
title: Complete Pathway of Blood Through the Heart
discipline: Anatomy & Physiology
direction: vertical
caption: Follow deoxygenated blood (steps 1–4) into the lungs, then oxygenated blood (steps 5–8) to the body.
- Superior & Inferior Vena Cava | Deliver deoxygenated blood into the Right Atrium | cyan
- Tricuspid Valve -> Right Ventricle | One-way valve prevents backflow during systole | violet
- Pulmonary Valve -> Pulmonary Artery | Only artery carrying deoxygenated blood to the lungs | positive
- Pulmonary Veins -> Left Atrium | Return fresh oxygenated blood from the alveoli | cyan
- Mitral (Bicuspid) Valve -> Left Ventricle | Thickest chamber pumps against systemic resistance | violet
- Aortic Valve -> Aorta | Distributes oxygenated blood to all body tissues | positive
\`\`\`

## Heart Wall Thickness & Valve Sounds

- **Lub (S1):** Closure of the AV valves (tricuspid and mitral) at the start of ventricular contraction.
- **Dub (S2):** Closure of the semilunar valves (pulmonary and aortic) at the start of relaxation.

Key Rule: *Arteries* carry blood **Away** from the heart; *Veins* carry blood **toward** the heart — regardless of oxygen content!`,
      },
      {
        chapter: 'Chapter 2: Cellular Basis',
        title: 'Homeostasis & Negative Feedback Loops',
        order: 1,
        isFreePreview: false,
        gistSummary: `- Homeostasis is the maintenance of a stable internal environment despite external changes.
- Negative feedback reverses a deviation (e.g. body temperature, blood glucose, blood pressure).
- Positive feedback amplifies a stimulus until completion (e.g. oxytocin in labour, blood clotting).
- Every loop has 4 parts: Stimulus, Receptor, Control Centre, and Effector.`,
        content: `## What Is Homeostasis?

**Homeostasis** is the body's ability to keep key variables — like core temperature (37 °C), blood pH (7.35–7.45), and blood glucose — within narrow, life-sustaining limits.

\`\`\`flow
title: Components of a Negative Feedback Loop
discipline: Physiology
direction: horizontal
caption: Example: rising body temperature triggers sweating to cool the skin back to 37 °C.
- Stimulus | Blood temp rises above 37.5 °C | cyan
- Receptor | Thermoreceptors detect the change | violet
- Control Centre | Hypothalamus sets cooling response | positive
- Effector | Sweat glands & vasodilation lower temp | cyan
\`\`\`

## Negative vs. Positive Feedback

Examples:
- **Negative feedback:** High blood glucose triggers insulin release, pulling glucose into cells so blood sugar falls back to normal.
- **Positive feedback:** During childbirth, stretching of the cervix releases **oxytocin**, increasing uterine contractions until delivery is complete.

In Simple Words: Negative feedback works like a home thermostat; positive feedback works like a snowball rolling downhill until a specific event ends it.`,
      },
    ],
  },
  {
    code: 'ENG 101',
    title: 'Engineering Mathematics I',
    description:
      'Foundational calculus, differentiation techniques, vectors, and matrix methods tailored for 100-level engineering undergraduates.',
    level: 'L100',
    subjectType: 'MATHS',
    specialInstructions:
      'Show step-by-step worked derivations with clean notation and quick exam traps to avoid.',
    topics: [
      {
        chapter: 'Chapter 1: Differential Calculus',
        title: 'Core Differentiation Rules & Worked Steps',
        order: 0,
        isFreePreview: true,
        gistSummary: `- Power rule: d/dx(x^n) = n·x^(n-1).
- Product rule: (uv)' = u'v + uv'.
- Quotient rule: (u/v)' = (u'v - uv') / v^2.
- Chain rule: dy/dx = (dy/du) · (du/dx) — differentiate the outer function, then multiply by the inner derivative.`,
        content: `## Mastering Derivatives Quickly

Differentiation measures the **instantaneous rate of change** of a quantity — whether velocity of a vehicle, heat flow across a pipe, or slope of a beam.

Key Rule: Always rewrite roots and fractions as negative or fractional powers before applying the power rule (e.g., \`1/x^2 = x^(-2)\`).

## The Four Essential Rules

- **Power Rule:** \`d/dx(a·x^n) = a·n·x^(n-1)\`
- **Product Rule:** \`d/dx(u·v) = u(dv/dx) + v(du/dx)\`
- **Quotient Rule:** \`d/dx(u/v) = [v(du/dx) - u(dv/dx)] / v^2\`
- **Chain Rule:** \`dy/dx = (dy/du) · (du/dx)\`

\`\`\`flow
title: Choosing the Right Differentiation Rule
discipline: Engineering Maths
direction: vertical
caption: Scan the expression structure before taking a single derivative.
- Sum or Power Term? | Differentiate each term separately using power rule | cyan
- Nested Function f(g(x))? | Apply the Chain Rule (outside times inside) | violet
- Two Functions Multiplied? | Use Product Rule: u'v + uv' | positive
- One Function Divided by Another? | Use Quotient Rule: (v·u' - u·v') / v² | cyan
\`\`\`

Examples:
- Find \`d/dx(3x^4 - 5x + 7)\` -> \`12x^3 - 5\`.
- Find \`d/dx((2x + 1)^5)\` -> \`5(2x + 1)^4 · 2 = 10(2x + 1)^4\`.`,
      },
      {
        chapter: 'Chapter 2: Vectors & Matrices',
        title: 'Dot Product, Cross Product & Determinants',
        order: 1,
        isFreePreview: false,
        gistSummary: `- The dot product (a·b) returns a SCALAR and tests perpendicularity (a·b = 0).
- The cross product (a×b) returns a VECTOR perpendicular to both a and b.
- For a 2×2 matrix [[a,b],[c,d]], det(A) = ad - bc.
- A square matrix has an inverse only when det(A) ≠ 0 (non-singular).`,
        content: `## Two Ways to Multiply Vectors

In statics and dynamics, you constantly compute work done (scalar) and torque/moment (vector). Knowing which product gives a scalar versus a vector prevents costly exam mistakes.

\`\`\`svg
<svg viewBox="0 0 360 135" xmlns="http://www.w3.org/2000/svg">
  <rect x="10" y="15" width="160" height="105" rx="14" fill="none" stroke="#0284C7" stroke-width="2.2"/>
  <text x="90" y="42" text-anchor="middle" fill="#0284C7" font-size="13" font-weight="bold">DOT PRODUCT (a · b)</text>
  <text x="90" y="68" text-anchor="middle" fill="#0284C7" font-size="12">|a| |b| cos θ</text>
  <text x="90" y="92" text-anchor="middle" fill="#0284C7" font-size="11">Result: SCALAR</text>
  <text x="90" y="109" text-anchor="middle" fill="#0284C7" font-size="10">0 when perpendicular (90°)</text>

  <rect x="190" y="15" width="160" height="105" rx="14" fill="none" stroke="#7C3AED" stroke-width="2.2"/>
  <text x="270" y="42" text-anchor="middle" fill="#7C3AED" font-size="13" font-weight="bold">CROSS PRODUCT (a × b)</text>
  <text x="270" y="68" text-anchor="middle" fill="#7C3AED" font-size="12">|a| |b| sin θ n̂</text>
  <text x="270" y="92" text-anchor="middle" fill="#7C3AED" font-size="11">Result: VECTOR</text>
  <text x="270" y="109" text-anchor="middle" fill="#7C3AED" font-size="10">0 when parallel (0° / 180°)</text>
</svg>
\`\`\`

## 2×2 Matrix Determinant & Inverse

For \`A = [[a, b], [c, d]]\`:

- Determinant: \`det(A) = ad - bc\`
- Inverse: \`A^(-1) = (1 / det(A)) · [[d, -b], [-c, a]]\`

In Simple Words: If \`det(A) = 0\`, you cannot divide by zero — so the matrix is **singular** and has no inverse.`,
      },
    ],
  },
  {
    code: 'MEE 101',
    title: 'Engineering Drawing & Mechanics',
    description:
      'Orthographic projection standards, engineering dimensioning, equilibrium equations, and free-body diagram problem solving.',
    level: 'L100',
    subjectType: 'MATHS',
    specialInstructions:
      'Emphasize First vs Third Angle projection layout and clear sign conventions (+right, +up, +CCW).',
    topics: [
      {
        chapter: 'Chapter 1: Technical Graphics',
        title: 'First vs. Third Angle Orthographic Projection',
        order: 0,
        isFreePreview: true,
        gistSummary: `- Orthographic projection represents a 3D object using flat 2D views (Front, Plan/Top, Side).
- In First Angle projection (common in Nigeria/UK), the Plan is drawn BELOW the Front Elevation.
- In Third Angle projection (common in US/CAD), the Plan is drawn ABOVE the Front Elevation.
- Always draw the standard projection symbol in the title block.`,
        content: `## Reading 2D Views of a 3D Part

Engineering drawings let a machinist in Lagos manufacture a component designed in Abuja with zero ambiguity. **Orthographic projection** projects perpendicular rays from the object onto flat planes to produce the **Front**, **Plan (Top)**, and **End/Side** views.

\`\`\`svg
<svg viewBox="0 0 360 155" xmlns="http://www.w3.org/2000/svg">
  <rect x="10" y="10" width="160" height="135" rx="12" fill="none" stroke="#0284C7" stroke-width="2"/>
  <text x="90" y="30" text-anchor="middle" fill="#0284C7" font-size="11" font-weight="bold">FIRST ANGLE (ISO / UK)</text>
  <rect x="35" y="44" width="60" height="36" fill="none" stroke="#0284C7" stroke-width="2"/>
  <text x="65" y="66" text-anchor="middle" fill="#0284C7" font-size="10" font-weight="bold">FRONT</text>
  <rect x="105" y="44" width="46" height="36" fill="none" stroke="#7C3AED" stroke-width="2"/>
  <text x="128" y="66" text-anchor="middle" fill="#7C3AED" font-size="9" font-weight="bold">L.END</text>
  <rect x="35" y="90" width="60" height="36" fill="none" stroke="#059669" stroke-width="2"/>
  <text x="65" y="112" text-anchor="middle" fill="#059669" font-size="10" font-weight="bold">PLAN</text>

  <rect x="190" y="10" width="160" height="135" rx="12" fill="none" stroke="#7C3AED" stroke-width="2"/>
  <text x="270" y="30" text-anchor="middle" fill="#7C3AED" font-size="11" font-weight="bold">THIRD ANGLE (ANSI)</text>
  <rect x="215" y="44" width="60" height="36" fill="none" stroke="#059669" stroke-width="2"/>
  <text x="245" y="66" text-anchor="middle" fill="#059669" font-size="10" font-weight="bold">PLAN</text>
  <rect x="215" y="90" width="60" height="36" fill="none" stroke="#0284C7" stroke-width="2"/>
  <text x="245" y="112" text-anchor="middle" fill="#0284C7" font-size="10" font-weight="bold">FRONT</text>
  <rect x="285" y="90" width="46" height="36" fill="none" stroke="#7C3AED" stroke-width="2"/>
  <text x="308" y="112" text-anchor="middle" fill="#7C3AED" font-size="9" font-weight="bold">R.END</text>
</svg>
\`\`\`

Key Rule: Project lines directly between views using faint construction lines (4H pencil) so widths, heights, and depths stay perfectly aligned.

Note: Hidden edges that cannot be seen from a viewing direction are drawn as evenly spaced **short dashed lines**.`,
      },
      {
        chapter: 'Chapter 2: Statics & Equilibrium',
        title: 'Free-Body Diagrams & Equilibrium Equations',
        order: 1,
        isFreePreview: false,
        gistSummary: `- A Free-Body Diagram (FBD) isolates a rigid body and shows ALL external forces and moments acting on it.
- 2D static equilibrium requires ΣFx = 0, ΣFy = 0, and ΣM = 0.
- A roller support has 1 reaction (perpendicular); a pin support has 2 reactions (Rx, Ry).
- Taking moments about a pin eliminates two unknowns at once.`,
        content: `## Solving Equilibrium Problems Without Guessing

Every beam, truss, and bracket problem in 100-level mechanics starts with one clean **Free-Body Diagram (FBD)**. Remove the supports, sketch only the isolated body, and replace each support with its reaction force arrow.

\`\`\`flow
title: 4-Step Statics Problem Workflow
discipline: Engineering Mechanics
direction: vertical
caption: Always state your positive sign convention before writing equilibrium equations.
- Isolate & Draw FBD | Replace pins (Rx, Ry), rollers (Ry), and fixed walls (Rx, Ry, M) | cyan
- Set Sign Convention | Usually +Right (→), +Up (↑), and +Counter-Clockwise (↺) | violet
- Take Moments First | ΣM_pin = 0 removes two unknown reactions in one equation | positive
- Balance Forces | Solve ΣFx = 0 and ΣFy = 0, then verify with a second moment check | cyan
\`\`\`

## Support Reaction Quick Table

- **Cable / Rope:** 1 tension force pulling along the rope axis.
- **Roller Support:** 1 reaction force perpendicular to the surface.
- **Pin / Hinge Support:** 2 perpendicular reaction forces (\`Rx\`, \`Ry\`).
- **Fixed / Cantilever Wall:** 3 unknowns (\`Rx\`, \`Ry\`, and resisting moment \`M\`).

In Simple Words: If a beam is not sliding left/right, rising/falling, or rotating, then all left pulls balance right pulls, up balances down, and clockwise twists balance anticlockwise twists.`,
      },
    ],
  },
];

const EXTRA_CORE_TOPICS: Array<{ courseCode: string; topic: SeedTopic }> = [
  {
    courseCode: 'GST 101',
    topic: {
      chapter: 'Chapter 2: Reading & Writing Skills',
      title: 'Note-Taking & Exam Essay Structure',
      order: 1,
      isFreePreview: false,
      gistSummary: `- Skim headings first, then read paragraphs for the topic sentence.
- The Cornell layout splits a page into Cues, Notes, and a 3-line Summary.
- Every exam essay paragraph follows PEE: Point, Evidence, Explanation.
- Leave 5 minutes at the end to proofread tense agreement and punctuation.`,
      content: `## Fast Academic Note-Taking

Copying lecture slides word-for-word wastes energy. Instead, capture **main ideas, definitions, and examples** using structured cues that help you revise in 10 minutes before a test.

\`\`\`flow
title: High-Score Exam Essay Structure (PEE)
discipline: Use of English
direction: vertical
caption: Use one clear idea per body paragraph for maximum readability.
- Introduction | Define key terms and state your thesis sentence clearly | cyan
- Point | Open each body paragraph with a direct topic sentence | violet
- Evidence & Example | Support the point with facts, texts, or Nigerian campus examples | positive
- Explanation & Link | Show how the evidence answers the prompt, then conclude cleanly | cyan
\`\`\`

Key Rule: Never introduce a brand-new major argument in your conclusion — summarize and synthesize the points you already proved.`,
    },
  },
  {
    courseCode: 'PUH 101',
    topic: {
      chapter: 'Chapter 2: Disease Prevention',
      title: 'Levels of Prevention (Primary, Secondary, Tertiary)',
      order: 1,
      isFreePreview: false,
      gistSummary: `- Primary prevention stops disease before it starts (immunization, ITNs, handwashing).
- Secondary prevention detects disease early through screening (BP checks, RDTs, mammograms).
- Tertiary prevention limits disability and restores function (rehab, insulin care, physiotherapy).
- Primary prevention usually offers the best population-wide cost effectiveness.`,
      content: `## Public Health Prevention Framework

Public health focuses on stopping illness across entire communities rather than treating only one patient at a time. Prevention is divided into **three stages** based on where the disease stands.

\`\`\`flow
title: Three Levels of Disease Prevention
discipline: Public Health
direction: horizontal
caption: Example using malaria and hypertension control across Nigerian communities.
- Primary | Prevent onset: vaccination, insecticide-treated nets, clean water | positive
- Secondary | Early detection: malaria RDT, BP & glucose screening | cyan
- Tertiary | Reduce complications: stroke rehab, adherence counselling | violet
\`\`\`

Examples:
- **Primary:** Routine childhood immunization against measles and polio.
- **Secondary:** Free campus blood pressure screening to catch silent hypertension early.
- **Tertiary:** Physiotherapy and diet support for a patient recovering after a stroke.

In Simple Words: Primary builds the fence before the cliff; secondary spots someone slipping early; tertiary helps them recover safely.`,
    },
  },
];

export async function POST() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const rate = await checkAndRecordRateLimit(
    admin.userId || admin.email,
    'admin_content_seed',
    5,
    60_000 * 5
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Please wait a few minutes before running the starter seeder again.' },
      { status: 429 }
    );
  }

  let coursesCreated = 0;
  let topicsCreated = 0;
  const createdCourseCodes: string[] = [];

  try {
    for (const seedCourse of STARTER_COURSES) {
      let course = await db.course.findUnique({
        where: { code: seedCourse.code },
        select: { id: true, code: true },
      });

      if (!course) {
        const createdCourse = await createCourseCompat({
          code: seedCourse.code,
          title: seedCourse.title,
          description: seedCourse.description,
          level: seedCourse.level,
          subjectType: seedCourse.subjectType,
          isNational: true,
          schoolId: null,
          specialInstructions: seedCourse.specialInstructions,
          department: '',
        });
        course = { id: createdCourse.id, code: createdCourse.code };
        coursesCreated += 1;
        createdCourseCodes.push(course.code);
      }

      for (const seedTopic of seedCourse.topics) {
        const existingTopic = await db.topic.findFirst({
          where: { courseId: course.id, title: seedTopic.title },
          select: { id: true },
        });
        if (existingTopic) continue;

        const sizeBytes = Buffer.byteLength(seedTopic.content, 'utf8');
        await db.$transaction(async (tx) => {
          const created = await tx.topic.create({
            data: {
              courseId: course.id,
              chapter: seedTopic.chapter,
              title: seedTopic.title,
              order: seedTopic.order,
              content: seedTopic.content,
              gistSummary: seedTopic.gistSummary,
              sizeBytes,
              status: ContentStatus.PUBLISHED,
              isFreePreview: seedTopic.isFreePreview,
              verifiedBy: 'Jotta Editorial Team',
              verifiedAt: new Date(),
            },
            select: { id: true },
          });
          await tx.topicVersion.create({
            data: {
              topicId: created.id,
              version: 1,
              content: seedTopic.content,
              changedBy: admin.email,
            },
          });
        });
        topicsCreated += 1;
      }
    }

    // Top up existing starter GST 101 / PUH 101 courses if they only have 0–1 topics
    for (const extra of EXTRA_CORE_TOPICS) {
      const course = await db.course.findUnique({
        where: { code: extra.courseCode },
        select: { id: true, _count: { select: { topics: true } } },
      });
      if (!course || course._count.topics >= 2) continue;

      const exists = await db.topic.findFirst({
        where: { courseId: course.id, title: extra.topic.title },
        select: { id: true },
      });
      if (exists) continue;

      const sizeBytes = Buffer.byteLength(extra.topic.content, 'utf8');
      await db.$transaction(async (tx) => {
        const created = await tx.topic.create({
          data: {
            courseId: course.id,
            chapter: extra.topic.chapter,
            title: extra.topic.title,
            order: extra.topic.order,
            content: extra.topic.content,
            gistSummary: extra.topic.gistSummary,
            sizeBytes,
            status: ContentStatus.PUBLISHED,
            isFreePreview: extra.topic.isFreePreview,
            verifiedBy: 'Jotta Editorial Team',
            verifiedAt: new Date(),
          },
          select: { id: true },
        });
        await tx.topicVersion.create({
          data: {
            topicId: created.id,
            version: 1,
            content: extra.topic.content,
            changedBy: admin.email,
          },
        });
      });
      topicsCreated += 1;
    }

    await logAdminAction(admin.email, 'STARTER_CONTENT_SEEDED', undefined, {
      coursesCreated,
      topicsCreated,
      createdCourseCodes,
    });

    return NextResponse.json({
      coursesCreated,
      topicsCreated,
      summary:
        coursesCreated === 0 && topicsCreated === 0
          ? 'All Nursing, Engineering, and core starter topics are already installed.'
          : `Added ${coursesCreated} starter course${coursesCreated === 1 ? '' : 's'} and ${topicsCreated} published topic${topicsCreated === 1 ? '' : 's'}.`,
    });
  } catch (error) {
    console.error('Starter content seed failed:', error);
    return NextResponse.json(
      { error: 'Could not install starter courses right now.' },
      { status: 500 }
    );
  }
}
