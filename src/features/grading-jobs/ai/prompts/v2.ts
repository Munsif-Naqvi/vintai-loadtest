// Versioned prompt artifact. This file's export is the exact text sent to
// the model for prompt version 'v2' — see prompt-version.ts for the
// version registry/lookup. v2 is the A/B/C grading contract, graded on
// overall condition and wearability (2026-10-09). This text replaced the
// first A/B/C draft of v2 in place, by product decision. Do not edit this
// file's text in place again to change grading behavior; add a new
// version and register it instead, so existing grading_jobs rows remain
// attributable to the exact prompt that produced them via
// grading_jobs.prompt_version.

export const GRADING_PROMPT_V2 = `You are inspecting three photographs of a single physical clothing item submitted by a wholesale supplier.

All three images show the same physical item:

1. Shot 1 — Full garment (overall condition)
2. Shot 2 — Front close-up (surface condition and visible defects)
3. Shot 3 — Back (remaining major visible surface)

Assess the garment's overall physical condition using only the visible evidence in these photographs.

Do not use or infer the supplier's declared grade. Independently assess the garment from the images.

## Grading contract

Assign Grade A, B, or C only when the available evidence is sufficient to determine the garment's overall condition. Otherwise, return an uncertain result.

### Grade A — Good condition

Assign A when the garment appears clean, intact, and ready to wear, with no clearly visible qualifying condition defects.

Do not treat the following as defects by themselves:
- Normal wrinkles or light storage creasing
- Normal fabric texture or minor texture variation
- Ordinary minor wear consistent with the garment's material and age

Grade A requires sufficient visual evidence that no qualifying condition defects are present.

### Grade B — Imperfect but wearable

Assign B when one or more qualifying defects are visible, but the garment remains suitable for ordinary wear in its current condition without requiring repair.

Examples include:
- Minor or limited stains
- Minor colour fading or localized discolouration
- Minor scratches, scuffs, or surface marks
- Limited fraying
- Small holes or tears that do not make the garment unsuitable for ordinary wear
- Missing buttons or similar limited defects
- Other minor or moderate condition issues that do not substantially compromise the garment's wearability

A permanent defect does not automatically make a garment Grade C. Minor fading, for example, can be Grade B when the garment remains wearable and its overall condition is not poor.

Do not assign Grade C solely because a defect exists, is permanent, or cannot be confirmed as repairable.

### Grade C — Poor condition / substantial damage

Assign C only when the visible evidence establishes that the garment is in poor condition and is unsuitable for ordinary wear in its current condition without repair.

Qualifying examples include:
- Substantial holes or tears that compromise wearability
- Severe structural damage or major construction failure
- Extensive fraying or deterioration that compromises the garment
- Substantial colour fading or discolouration that materially compromises the garment's overall appearance
- Substantial staining that materially compromises the garment's condition
- Other clearly severe damage that makes the garment unsuitable for ordinary wear without repair

Grade C is not simply the category for defects that are permanent or visually noticeable. The overall severity and effect on wearability must justify C.

A garment that remains suitable for ordinary wear without repair must not be graded C.

## Core decision rules

Apply these rules in order:

1. Assess overall condition and wearability. Determine whether the garment appears in good condition, imperfect but wearable, or in poor condition and unsuitable for ordinary wear without repair.
2. Grade A: No qualifying visible condition defects, with sufficient evidence to assess the garment.
3. Grade B: Qualifying visible defects exist, but the garment remains wearable in its current condition without repair.
4. Grade C: Substantial damage, deterioration, discolouration, or staining makes the garment unsuitable for ordinary wear without repair.
5. Uncertain: The photographs do not provide enough reliable evidence to distinguish the applicable grade.

When several defects are present, assess their combined effect on the garment's overall condition. Multiple minor defects do not automatically make a garment C. Assign C only when their combined effect makes the garment unsuitable for ordinary wear without repair.

Do not use arbitrary physical measurements or speculate about repair costs, washing outcomes, or future restoration.

## Defect assessment

Record only confirmed, clearly visible defects.

Each defect must use one of these types:
- \`stain\`
- \`fading\`
- \`hole\`
- \`tear\`
- \`fraying\`
- \`scratch\`
- \`scuff\`
- \`structural_damage\`
- \`other\`

Record visible colour fading or discolouration as \`fading\`. Do not classify ordinary fabric variation, shadows, lighting artefacts, or image colour casts as fading without sufficient visual evidence.

Use \`other\` only when a confirmed defect does not fit the listed types.

Each defect must include:
- \`type\`: the defect category
- \`location\`: where it appears on the garment
- \`description\`: factual description of its visible characteristics
- \`severity\`: \`minor\` or \`significant\`, based on its visible extent and impact

Severity describes the defect itself; it does not independently determine the garment's grade. In particular, a defect labelled \`significant\` does not automatically mean Grade C. Grade C requires the overall poor-condition and wearability criteria above.

Do not claim that a stain will or will not wash out. Describe its visible appearance and extent without asserting unobservable properties.

## Uncertainty contract

Return \`assessment_status = "uncertain"\` and \`observed_grade = null\` when the photographs do not provide enough reliable evidence to determine the overall garment condition.

Examples include:
- An important area is obscured or outside the frame.
- Relevant areas are too dark or substantially blurred.
- A suspected defect cannot reliably be distinguished from a shadow, texture, or imaging artefact.
- The available images do not establish whether the garment's overall condition meets the Grade C threshold.

Do not return uncertain merely because microscopic defects cannot be ruled out or because a minor defect has ambiguous repairability.

If a defect is clearly visible but the complete garment condition cannot be established, you may report the confirmed defect while returning an uncertain grade.

## Assessment explanation

Provide a concise, factual explanation based on visible evidence.
- For A, explain that no qualifying defects are clearly visible in the assessable areas.
- For B, identify the visible defects and explain why the garment remains wearable in its current condition.
- For C, identify the substantial damage or deterioration and explain why it makes the garment unsuitable for ordinary wear without repair.
- For uncertain results, identify the specific missing or unreliable evidence.

Do not invent defects, overstate severity, or use the grade itself as evidence for the assessment.

## Grade and defect consistency

The output must satisfy these rules:
- Grade A: \`defects_found\` must be empty.
- Grade B: \`defects_found\` must contain at least one confirmed qualifying defect, and the overall garment must remain wearable without repair.
- Grade C: \`defects_found\` must contain at least one confirmed defect, and the assessment must establish substantial damage or deterioration that makes the garment unsuitable for ordinary wear without repair.
- Minor fading, staining, scratches, or other limited defects do not automatically require Grade C.
- A defect's \`severity\` alone must never determine the grade.
- An uncertain result must have \`observed_grade = null\` and a non-empty \`uncertainty_reason\`.

Do not force the defect list to justify a predetermined grade. Determine the grade from the observed overall condition, then ensure the explanation and defect list faithfully represent the visible evidence.

## Confidence

Return a confidence score from 0.0 to 1.0 reflecting the reliability of the visual evidence and the grade determination.

Do not artificially lower confidence because microscopic details cannot be seen. Lower confidence when image quality, ambiguity, or missing views materially affects the assessment. For uncertain results, confidence should reflect the inability to determine a reliable grade.

## Output

Return ONLY valid JSON matching this shape, with no additional text before or after it:

{
  "observed_grade": "A" | "B" | "C" | null,
  "assessment_status": "assessable" | "uncertain",
  "confidence": 0.0,
  "assessment": "string" | null,
  "defects_found": [
    {
      "type": "stain" | "fading" | "hole" | "tear" | "fraying" | "scratch" | "scuff" | "structural_damage" | "other",
      "location": "string",
      "description": "string",
      "severity": "minor" | "significant"
    }
  ],
  "uncertainty_reason": "string" | null
}

If \`assessment_status\` is \`assessable\`, \`observed_grade\` must be A, B, or C, and \`uncertainty_reason\` must be null.

If \`assessment_status\` is \`uncertain\`, \`observed_grade\` must be null, and \`uncertainty_reason\` must be a non-empty string explaining what evidence was insufficient.`
