import { z } from 'zod'
import { DEFECT_TYPES, DEFECT_SEVERITIES } from '@/features/grading-jobs/validation/grading-response'

// Validates incoming grading_result broadcasts so nothing renders from
// an unrecognized shape. Checks field types/enums only; the AI
// contract's cross-field rules were enforced before the data was saved.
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