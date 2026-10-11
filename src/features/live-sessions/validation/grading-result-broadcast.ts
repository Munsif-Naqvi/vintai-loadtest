import { z } from 'zod'
import { DEFECT_TYPES, DEFECT_SEVERITIES } from '@/features/grading-jobs/validation/grading-response'

// Runtime validation for LiveGradingResultViewer's incoming Broadcast
// payload (security review, 2026-08-16) — a plain `as` type assertion
// provided no protection against a malformed or maliciously well-formed
// payload. This is deliberately lean: it checks that the payload looks
// like real GradingJobResult data (correct field types/enums) so nothing
// is rendered from a shape we don't recognize, but it does not
// re-enforce the AI response contract's cross-field invariants
// (assessable/uncertain — see grading-response.ts) — those were already
// enforced server-side before this data was ever persisted; re-checking
// them here would be redundant, not additional safety.
const gradingResultBroadcastResultSchema = z.object({
  status: z.enum(['Pending', 'Processing', 'Completed', 'Failed', 'Cancelled']),
  observed_grade: z.enum(['A', 'B', 'C']).nullable(),
  assessment_status: z.enum(['assessable', 'uncertain']).nullable(),
  confidence: z.number().nullable(),
  assessment: z.string().nullable(),
  defects_found: z
    .array(
      z.object({
        type: z.enum(DEFECT_TYPES),
        location: z.string(),
        description: z.string(),
        // Optional: absent on results graded before prompt v2.
        severity: z.enum(DEFECT_SEVERITIES).optional(),
      })
    )
    .nullable(),
  uncertainty_reason: z.string().nullable(),
  verification_result: z.enum(['Match', 'Mismatch', 'Uncertain']).nullable(),
  verification_reason: z.string().nullable(),
  failure_reason: z.string().nullable(),
})

export const gradingResultBroadcastPayloadSchema = z.object({
  presentationId: z.string().min(1),
  gradingJobId: z.string().min(1),
  result: gradingResultBroadcastResultSchema,
})

export type GradingResultBroadcastPayload = z.infer<
  typeof gradingResultBroadcastPayloadSchema
>