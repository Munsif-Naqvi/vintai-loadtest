import { describe, it, expect } from 'vitest'
import { gradingResponseSchema, minimumGradeForDefect } from './grading-response'
import { gradingResultBroadcastPayloadSchema } from '@/features/live-sessions/validation/grading-result-broadcast'
import {
  CURRENT_GRADING_PROMPT_VERSION,
  getGradingPrompt,
} from '../ai/prompts/prompt-version'
import { GRADING_PROMPT_V1 } from '../ai/prompts/v1'

// A/B/C grading contract (prompt v2, 2026-10-08).

const assessable = {
  assessment_status: 'assessable',
  confidence: 0.9,
  assessment: 'Fixture.',
  defects_found: [],
  uncertainty_reason: null,
}

describe('gradingResponseSchema — A/B/C output contract', () => {
  it.each(['A', 'B', 'C'])('accepts assessable observed_grade %s', (grade) => {
    const parsed = gradingResponseSchema.safeParse({ ...assessable, observed_grade: grade })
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

describe('grade/defect consistency floor', () => {
  const defect = (type: string, severity: string) => ({ type, location: 'front', description: 'Fixture.', severity })
  const response = (grade: string, defects: object[]) => ({ ...assessable, observed_grade: grade, defects_found: defects })

  it.each([
    ['fading', 'minor', 'C'],
    ['fading', 'significant', 'C'],
    ['hole', 'significant', 'C'],
    ['tear', 'significant', 'C'],
    ['fraying', 'significant', 'C'],
    ['scuff', 'significant', 'C'],
    ['structural_damage', 'significant', 'C'],
    ['stain', 'minor', 'B'],
    ['hole', 'minor', 'B'],
    ['other', 'minor', 'B'],
  ] as const)('%s (%s) requires at least grade %s', (type, severity, floor) => {
    expect(minimumGradeForDefect(defect(type, severity) as never)).toBe(floor)
  })

  it.each([
    ['A, no defects', 'A', []],
    ['B, minor defects', 'B', [defect('stain', 'minor'), defect('scratch', 'minor')]],
    ['C, significant defect', 'C', [defect('hole', 'significant')]],
    ['C, fading', 'C', [defect('fading', 'significant')]],
    ['C, significant + minor defects', 'C', [defect('hole', 'significant'), defect('stain', 'minor')]],
    ['C, minor defects only (floor allows a higher grade)', 'C', [defect('stain', 'minor')]],
  ])('valid: %s', (_name, grade, defects) => {
    expect(gradingResponseSchema.safeParse(response(grade, defects)).success).toBe(true)
  })

  it.each([
    ['A + minor defect', 'A', [defect('stain', 'minor')]],
    ['A + fading', 'A', [defect('fading', 'significant')]],
    ['B + fading', 'B', [defect('fading', 'minor')]],
    ['B + significant defect', 'B', [defect('hole', 'significant')]],
    ['B + minor and significant defects', 'B', [defect('stain', 'minor'), defect('tear', 'significant')]],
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

  it('v2 defines A, B and C and the A/B/C output contract', () => {
    expect(v2).toContain('Determine one of three possible grades')
    expect(v2).toContain('**Grade A**')
    expect(v2).toContain('**Grade B**')
    expect(v2).toContain('**Grade C**')
    expect(v2).toContain('"observed_grade": "A" | "B" | "C" | null')
    expect(v2).toContain('observed_grade must be "A", "B", or "C"')
  })

  it('v2 carries the severity rules and precedence examples', () => {
    expect(v2).toContain('Any visible fading/discolouration → C.')
    expect(v2).toContain('If multiple defects are present, the highest applicable grade wins.')
    for (const example of [
      'Minor washable stain → B',
      'Minor stain + major hole → C',
      'Minor scratch + fading → C',
      'Minor hole + discolouration → C',
      'Clean item with normal wrinkles → A',
    ]) {
      expect(v2).toContain(example)
    }
    expect(v2).toContain('Do not downgrade a C item to B because another defect is minor.')
  })

  it('v2 preserves the uncertainty, defect-type and confidence contracts', () => {
    for (const cue of [
      'An important area is obscured',
      'A relevant area is too dark to inspect',
      'The images are substantially blurred',
      'A potentially important area is outside the frame',
      'Do not return uncertain merely because of minor ambiguity',
      'stain, fading, hole, tear, fraying, scratch, scuff, structural_damage, other',
      'Do not record shadows as stains',
      'number from 0.0 to 1.0',
      'Do not artificially lower confidence',
    ]) {
      expect(v2).toContain(cue)
    }
  })

  it('v2 carries the severity, stain and discolouration decisions', () => {
    expect(v2).toContain('Do not estimate or rely on physical measurements')
    expect(v2).toContain('Do not claim that a stain will or will not wash out.')
    expect(v2).toContain('Any colour fading or discolouration is always "significant".')
    expect(v2).toContain('Record any colour fading or discolouration as type "fading".')
    expect(v2).toContain('enough evidence to determine whether it is minor or significant, return an uncertain result')
    expect(v2).toContain('"severity": "minor" | "significant"')
    expect(v2).toContain('Grade A: defects_found must be empty.')
  })

  it('v2 no longer carries the v1 rule that any stain or any hole is a qualifying B', () => {
    expect(v2).not.toContain('Staining of any kind')
    expect(v2).not.toContain('Holes or tears of any size')
  })
})
