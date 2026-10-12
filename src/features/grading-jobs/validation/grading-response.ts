import { z } from 'zod'

// Single source of truth for the AI response contract; GradingJob's AI
// field types derive from here.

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

// Severity describes a defect only; it never determines the grade.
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

// Cross-field rules:
//   assessable -> observed_grade in {A, B, C}, uncertainty_reason = null
//   uncertain  -> observed_grade = null, uncertainty_reason != null
//   A          -> no defects;  B, C -> at least one defect
// B vs C is the model's wearability judgement and isn't checked. A
// violation fails the job (never silently corrected). defects_found may
// be non-empty on an uncertain result.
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