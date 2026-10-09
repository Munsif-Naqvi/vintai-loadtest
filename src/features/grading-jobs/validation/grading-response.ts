import { z } from 'zod'

// Single source of truth for the AI observation contract's shape. The
// grading domain type (GradingJob in ../types.ts) derives its
// observed_grade/assessment_status/defects_found types from this file
// rather than redeclaring them, so the persisted-row representation and
// the AI response contract can't silently drift apart.

export const DEFECT_TYPES = [
  'stain',
  'fading',
  'hole',
  'tear',
  'fraying',
  'scratch',
  'scuff',
  'structural_damage',
  'other',
] as const

// Prompt v2: every defect carries the model's own severity judgement.
// Severity describes the defect only — per the v2 contract it never
// determines the grade on its own, so it is not used in the grade check
// below.
export const DEFECT_SEVERITIES = ['minor', 'significant'] as const
export type DefectSeverity = (typeof DEFECT_SEVERITIES)[number]

export const defectObservationSchema = z.object({
  type: z.enum(DEFECT_TYPES),
  location: z.string().min(1),
  description: z.string().min(1),
  severity: z.enum(DEFECT_SEVERITIES),
})

export type DefectObservation = z.infer<typeof defectObservationSchema>

const OBSERVED_GRADES = ['A', 'B', 'C'] as const
export type ObservedGrade = (typeof OBSERVED_GRADES)[number]

const ASSESSMENT_STATUSES = ['assessable', 'uncertain'] as const
export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number]

// Base shape, before the assessable/uncertain cross-field invariants.
const gradingResponseShape = z.object({
  observed_grade: z.enum(OBSERVED_GRADES).nullable(),
  assessment_status: z.enum(ASSESSMENT_STATUSES),
  confidence: z.number().min(0, 'confidence must be >= 0').max(1, 'confidence must be <= 1'),
  assessment: z.string().nullable(),
  defects_found: z.array(defectObservationSchema),
  uncertainty_reason: z.string().nullable(),
})

// Cross-field invariants from the contract (section 7):
//   assessable -> observed_grade in {A, B, C}, uncertainty_reason = null
//   uncertain  -> observed_grade = null, uncertainty_reason != null
// Plus the mechanical part of prompt v2's grade/defect consistency rules:
//   A    -> defects_found empty
//   B, C -> defects_found non-empty
// B vs C is a wearability judgement the model makes from overall
// condition (not from defect type or severity), so it is not checked
// here. A violation fails the job rather than the grade being silently
// corrected, so the model's output stays auditable as-is.
// defects_found is intentionally NOT constrained by assessment_status —
// the contract explicitly allows confirmed defects alongside an overall
// uncertain result.
export const gradingResponseSchema = gradingResponseShape.superRefine((data, ctx) => {
  if (data.assessment_status === 'assessable') {
    if (data.observed_grade === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'observed_grade must be "A", "B", or "C" when assessment_status is "assessable".',
        path: ['observed_grade'],
      })
    }
    if (data.uncertainty_reason !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'uncertainty_reason must be null when assessment_status is "assessable".',
        path: ['uncertainty_reason'],
      })
    }

    if (data.observed_grade === 'A' && data.defects_found.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'observed_grade "A" is inconsistent with defects_found, which must be empty for grade A.',
        path: ['observed_grade'],
      })
    }
    if ((data.observed_grade === 'B' || data.observed_grade === 'C') && data.defects_found.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `observed_grade "${data.observed_grade}" is inconsistent with defects_found, which must contain at least one defect for grade ${data.observed_grade}.`,
        path: ['observed_grade'],
      })
    }
  }

  if (data.assessment_status === 'uncertain') {
    if (data.observed_grade !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'observed_grade must be null when assessment_status is "uncertain".',
        path: ['observed_grade'],
      })
    }
    if (!data.uncertainty_reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'uncertainty_reason is required when assessment_status is "uncertain".',
        path: ['uncertainty_reason'],
      })
    }
  }
})

export type GradingResponse = z.infer<typeof gradingResponseShape>