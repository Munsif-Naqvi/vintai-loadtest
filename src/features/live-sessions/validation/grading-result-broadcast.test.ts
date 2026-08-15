import { describe, it, expect } from 'vitest'
import { gradingResultBroadcastPayloadSchema } from './grading-result-broadcast'

describe('gradingResultBroadcastPayloadSchema', () => {
  it('accepts a genuine, well-formed Completed result', () => {
    const payload = {
      presentationId: 'presentation-A',
      gradingJobId: 'job-1',
      result: {
        status: 'Completed',
        observed_grade: 'A',
        assessment_status: 'assessable',
        confidence: 0.92,
        assessment: 'Good condition overall.',
        defects_found: [],
        uncertainty_reason: null,
        verification_result: 'Match',
        verification_reason: 'Matches declared grade.',
        failure_reason: null,
      },
    }

    const parsed = gradingResultBroadcastPayloadSchema.safeParse(payload)
    expect(parsed.success).toBe(true)
  })

  it('accepts a genuine Failed result', () => {
    const payload = {
      presentationId: 'presentation-A',
      gradingJobId: 'job-1',
      result: {
        status: 'Failed',
        observed_grade: null,
        assessment_status: null,
        confidence: null,
        assessment: null,
        defects_found: null,
        uncertainty_reason: null,
        verification_result: null,
        verification_reason: null,
        failure_reason: 'AI response validation failed.',
      },
    }

    const parsed = gradingResultBroadcastPayloadSchema.safeParse(payload)
    expect(parsed.success).toBe(true)
  })

  it('rejects a forged payload with an invalid status enum value', () => {
    const forged = {
      presentationId: 'presentation-A',
      gradingJobId: 'job-1',
      result: { status: 'DefinitelyGradeA', observed_grade: 'A' },
    }

    const parsed = gradingResultBroadcastPayloadSchema.safeParse(forged)
    expect(parsed.success).toBe(false)
  })

  it('rejects a forged payload with an invalid observed_grade value', () => {
    const forged = {
      presentationId: 'presentation-A',
      gradingJobId: 'job-1',
      result: {
        status: 'Completed',
        observed_grade: 'S-Tier',
        assessment_status: 'assessable',
        confidence: 1,
        assessment: null,
        defects_found: null,
        uncertainty_reason: null,
        verification_result: 'Match',
        verification_reason: null,
        failure_reason: null,
      },
    }

    const parsed = gradingResultBroadcastPayloadSchema.safeParse(forged)
    expect(parsed.success).toBe(false)
  })

  it('rejects a completely unrelated/garbage payload shape', () => {
    const garbage = { hello: 'world', script: '<img src=x onerror=alert(1)>' }

    const parsed = gradingResultBroadcastPayloadSchema.safeParse(garbage)
    expect(parsed.success).toBe(false)
  })

  it('rejects a payload missing presentationId entirely', () => {
    const forged = {
      gradingJobId: 'job-1',
      result: { status: 'Completed' },
    }

    const parsed = gradingResultBroadcastPayloadSchema.safeParse(forged)
    expect(parsed.success).toBe(false)
  })
})