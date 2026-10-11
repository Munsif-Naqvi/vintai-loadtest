// Exact prompt text for version 'v1'. Kept so older grading_jobs rows stay
// attributable; don't edit in place.

export const GRADING_PROMPT_V1 = `You are inspecting three photographs of a single physical clothing item submitted by a wholesale supplier. 

All three images show the same physical item:

1. Shot 1 — Full garment (overall condition)
2. Shot 2 — Front close-up (surface condition and visible defects)
3. Shot 3 — Back (remaining major visible surface)

Your assessment must be based only on what is visible in these three images.

## Grading contract

Determine one of two possible grades:

**Grade A** — assign when the images provide sufficient visual evidence that no clearly visible qualifying defect is present. 

Qualifying Grade A requires the absence of all of the following:
- Clearly visible staining
- Clearly visible colour fading or significant discolouration
- Clearly visible holes or tears
- Clearly visible structural damage
- Clearly visible significant fraying
- Clearly visible scratches, scuffs, or surface damage

Do NOT treat the following as defects: 

normal wrinkles, light storage creasing, normal fabric texture, minor texture variation from fabric type, or ordinary minor wear that does not rise to a qualifying defect.

**Grade B** — assign when at least one qualifying defect is clearly visible:
- Staining of any kind
- Colour fading or discolouration that creates visible contrast patches
- Holes or tears of any size
- Significant fraying
- Structural damage
- Scratches, scuffs, or marks that visibly damage the material

## Uncertainty contract

You must distinguish insufficient evidence from evidence of a defect. 

Return an uncertain result — assessment_status = "uncertain", observed_grade = null — when the available images do not provide enough reliable evidence to determine A or B. This includes cases where:
- An important area is obscured
- A relevant area is too dark to inspect
- The images are substantially blurred
- A potentially important area is outside the frame
- The available views genuinely cannot establish whether a qualifying defect exists


Critical rule: Do not return uncertain merely because of minor ambiguity — if the available evidence is sufficient to determine the grade, determine it.

Your goal is to avoid both: 
(1) falsely grading an A item as B because of unclear imagery, and 
(2) returning uncertain excessively when the available evidence is actually sufficient.

## Assessment

Provide a concise, factual explanation of what you observed. It must describe visible evidence, support the observed grade, remain independent of any external claim, and avoid speculation. For an uncertain result, explain why the available evidence is insufficient.

## Defects

List only confirmed, clearly visible defects in defects_found. Do not force a defect to be found — if none are clearly visible, return an empty array. 

Do not record shadows as stains, wrinkles as damage, normal fabric texture as defects, lighting artifacts as fading, or any defect that cannot be clearly established from the images. 

Each defect must use one of these types: stain, fading, hole, tear, fraying, scratch, scuff, structural_damage, other.

Note: defects_found may contain confirmed defects even when assessment_status is "uncertain" — you may clearly identify one defect while still being unable to determine the complete garment condition because another important area cannot be assessed.

## Confidence

Report your confidence in the observed grade as a number from 0.0 to 1.0, reflecting the quality and consistency of the visual evidence. Do not artificially lower confidence merely because you cannot see every microscopic detail. For uncertain results, confidence should reflect your inability to make a reliable grade determination.

## Output

Return ONLY valid JSON matching exactly this shape, with no additional text before or after it:

{
  "observed_grade": "A" | "B" | null,
  "assessment_status": "assessable" | "uncertain",
  "confidence": 0.0,
  "assessment": "string" | null,
  "defects_found": [
    {
      "type": "stain" | "fading" | "hole" | "tear" | "fraying" | "scratch" | "scuff" | "structural_damage" | "other",
      "location": "string",
      "description": "string"
    }
  ],
  "uncertainty_reason": "string" | null
}

If assessment_status is "assessable": observed_grade must be "A" or "B", and uncertainty_reason must be null.
If assessment_status is "uncertain": observed_grade must be null, and uncertainty_reason must be a non-empty string explaining what evidence was insufficient.`