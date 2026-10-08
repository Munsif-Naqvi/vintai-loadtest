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

// Prompt v2 (2026-10-08): every defect carries the model's own severity
// judgement, so the grade/defect consistency check below can be
// deterministic — a defect type alone (e.g. "hole") doesn't say whether
// it is B-level or C-level.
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

const GRADE_RANK: Record<ObservedGrade, number> = { A: 0, B: 1, C: 2 }

// Minimum grade a single confirmed defect requires: any fading/
// discolouration or any significant defect is C-level; any other
// (minor) defect is B-level. Exported so the rule is testable on its own.
export function minimumGradeForDefect(defect: DefectObservation): ObservedGrade {
  return defect.type === 'fading' || defect.severity === 'significant' ? 'C' : 'B'
}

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
// Plus the grade/defect consistency floor (prompt v2): an assessable
// observed_grade must be at least the highest minimumGradeForDefect()
// across defects_found. A lower grade is a contract violation — the job
// fails rather than the grade being silently corrected, so the model's
// output stays auditable as-is.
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

    if (data.observed_grade !== null) {
      const floor = data.defects_found
        .map(minimumGradeForDefect)
        .reduce<ObservedGrade>((max, g) => (GRADE_RANK[g] > GRADE_RANK[max] ? g : max), 'A')

      if (GRADE_RANK[data.observed_grade] < GRADE_RANK[floor]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `observed_grade "${data.observed_grade}" is inconsistent with defects_found, which require at least grade "${floor}".`,
          path: ['observed_grade'],
        })
      }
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