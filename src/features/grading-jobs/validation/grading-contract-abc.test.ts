import { describe, it, expect } from 'vitest'
import { gradingResponseSchema } from './grading-response'
import { gradingResultBroadcastPayloadSchema } from '@/features/live-sessions/validation/grading-result-broadcast'
import {
  CURRENT_GRADING_PROMPT_VERSION,
  getGradingPrompt,
} from '../ai/prompts/prompt-version'
import { GRADING_PROMPT_V1 } from '../ai/prompts/v1'

// A/B/C grading contract (prompt v2): graded on overall condition and
// wearability; severity describes a defect but never decides the grade.

const defect = (type: string, severity: string) => ({ type, location: 'front', description: 'Fixture.', severity })

const assessable = {
  assessment_status: 'assessable',
  confidence: 0.9,
  assessment: 'Fixture.',
  defects_found: [],
  uncertainty_reason: null,
}

describe('gradingResponseSchema — A/B/C output contract', () => {
  it.each([
    ['A', []],
    ['B', [defect('stain', 'minor')]],
    ['C', [defect('hole', 'significant')]],
  ])('accepts assessable observed_grade %s', (grade, defects) => {
    const parsed = gradingResponseSchema.safeParse({ ...assessable, observed_grade: grade, defects_found: defects })
    expect(parsed.success).toBe(true)
  })

  it.each(['D', 'c', '', 'S-Tier', 1])('rejects invalid observed_grade %s', (grade) => {
    expect(gradingResponseSchema.safeParse({ ...assessable, observed_grade: grade }).success).toBe(false)
  })

  it('still rejects assessable with null observed_grade', () => {
    expect(gradingResponseSchema.safeParse({ ...assessable, observed_grade: null }).success).toBe(false)
  })

  it('still rejects uncertain with a non-null grade (including C)', () => {
    const parsed = gradingResponseSchema.safeParse({
      ...assessable,
      assessment_status: 'uncertain',
      observed_grade: 'C',
      uncertainty_reason: 'Too dark.',
    })
    expect(parsed.success).toBe(false)
  })

  it('keeps the existing JSON structure — a full Grade C response round-trips unchanged', () => {
    const response = {
      observed_grade: 'C',
      assessment_status: 'assessable',
      confidence: 0.85,
      assessment: 'Localized fading on the left shoulder; permanent.',
      defects_found: [
        { type: 'fading', location: 'left shoulder', description: 'Faded patch.', severity: 'significant' },
      ],
      uncertainty_reason: null,
    }
    const parsed = gradingResponseSchema.safeParse(response)
    expect(parsed.success).toBe(true)
    expect(parsed.success && parsed.data).toEqual(response)
  })
})

describe('grade/defect consistency (prompt v2)', () => {
  const response = (grade: string, defects: object[]) => ({ ...assessable, observed_grade: grade, defects_found: defects })

  it.each([
    ['A, no defects', 'A', []],
    ['B, minor defects', 'B', [defect('stain', 'minor'), defect('scratch', 'minor')]],
    ['B, minor fading (fading no longer forces C)', 'B', [defect('fading', 'minor')]],
    ['B, a significant defect (severity never decides the grade)', 'B', [defect('hole', 'significant')]],
    ['C, significant defect', 'C', [defect('hole', 'significant')]],
    ['C, substantial fading', 'C', [defect('fading', 'significant')]],
    ['C, minor defects whose combined effect is judged poor condition', 'C', [defect('stain', 'minor'), defect('fraying', 'minor')]],
  ])('valid: %s', (_name, grade, defects) => {
    expect(gradingResponseSchema.safeParse(response(grade, defects)).success).toBe(true)
  })

  it.each([
    ['A + minor defect', 'A', [defect('stain', 'minor')]],
    ['A + fading', 'A', [defect('fading', 'minor')]],
    ['B with no defects', 'B', []],
    ['C with no defects', 'C', []],
  ])('invalid: %s', (_name, grade, defects) => {
    const parsed = gradingResponseSchema.safeParse(response(grade, defects))
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues[0].path).toEqual(['observed_grade'])
  })

  it('does not apply to uncertain results — confirmed defects may accompany a null grade', () => {
    const parsed = gradingResponseSchema.safeParse({
      ...assessable,
      assessment_status: 'uncertain',
      observed_grade: null,
      uncertainty_reason: 'Back panel out of frame.',
      defects_found: [defect('fading', 'significant')],
    })
    expect(parsed.success).toBe(true)
  })

  it.each([undefined, 'moderate', ''])('rejects defect severity %s', (severity) => {
    const parsed = gradingResponseSchema.safeParse(response('B', [defect('stain', severity as string)]))
    expect(parsed.success).toBe(false)
  })
})

describe('grading result broadcast — accepts Grade C', () => {
  it.each(['A', 'B', 'C', null])('accepts observed_grade %s', (grade) => {
    const parsed = gradingResultBroadcastPayloadSchema.safeParse({
      presentationId: 'pres-1',
      gradingJobId: 'job-1',
      result: {
        status: 'Completed',
        observed_grade: grade,
        assessment_status: grade ? 'assessable' : 'uncertain',
        confidence: 0.9,
        assessment: null,
        defects_found: [],
        uncertainty_reason: null,
        verification_result: 'Match',
        verification_reason: null,
        failure_reason: null,
      },
    })
    expect(parsed.success).toBe(true)
  })
})

describe('grading prompt versions', () => {
  const v2 = getGradingPrompt()

  it('current version is v2 and v1 remains retrievable unchanged', () => {
    expect(CURRENT_GRADING_PROMPT_VERSION).toBe('v2')
    expect(getGradingPrompt('v1')).toBe(GRADING_PROMPT_V1)
    expect(GRADING_PROMPT_V1).toContain('Determine one of two possible grades')
  })

  it('v2 defines A, B and C by overall condition and wearability', () => {
    expect(v2).toContain('### Grade A — Good condition')
    expect(v2).toContain('### Grade B — Imperfect but wearable')
    expect(v2).toContain('### Grade C — Poor condition / substantial damage')
    expect(v2).toContain('A garment that remains suitable for ordinary wear without repair must not be graded C.')
    expect(v2).toContain('Minor fading, for example, can be Grade B')
    expect(v2).toContain('Multiple minor defects do not automatically make a garment C.')
    expect(v2).toContain("Do not use or infer the supplier's declared grade.")
  })

  it('v2 states that severity never determines the grade', () => {
    expect(v2).toContain("Severity describes the defect itself; it does not independently determine the garment's grade.")
    expect(v2).toContain("A defect's `severity` alone must never determine the grade.")
  })

  it('v2 carries the defect, uncertainty and consistency rules', () => {
    for (const cue of [
      'Record visible colour fading or discolouration as `fading`.',
      'Do not claim that a stain will or will not wash out.',
      'Do not use arbitrary physical measurements',
      'An important area is obscured or outside the frame.',
      'Relevant areas are too dark or substantially blurred.',
      'A suspected defect cannot reliably be distinguished from a shadow, texture, or imaging artefact.',
      'The available images do not establish whether the garment\'s overall condition meets the Grade C threshold.',
      'Grade A: `defects_found` must be empty.',
      'Return a confidence score from 0.0 to 1.0',
      'Do not artificially lower confidence',
    ]) {
      expect(v2).toContain(cue)
    }
  })

  it('v2 output contract includes C and per-defect severity', () => {
    expect(v2).toContain('"observed_grade": "A" | "B" | "C" | null')
    expect(v2).toContain('"severity": "minor" | "significant"')
    expect(v2).toContain('`observed_grade` must be A, B, or C')
  })

  it('v2 no longer contains the earlier "fading is always C" draft rules', () => {
    expect(v2).not.toContain('Any visible fading/discolouration → C.')
    expect(v2).not.toContain('Any colour fading or discolouration is always "significant".')
  })
})
