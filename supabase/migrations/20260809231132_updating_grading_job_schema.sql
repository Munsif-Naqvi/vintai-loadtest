-- Migration: finalize grading_jobs result schema
--
-- Removes the now-obsolete observed_brand/observed_category (the AI
-- evaluates condition, not identity — brand/category are already known
-- from the Listing via presentation_id -> listing_id). Adds the fields
-- needed for the finalized AI observation contract. Does not touch
-- presentation_id, the primary key, timestamps, grading_job_status, or
-- any RLS policy.

-- =========================================================================
-- 1. Remove obsolete identity-observation columns
-- =========================================================================

alter table public.grading_jobs
  drop column observed_brand,
  drop column observed_category;

-- =========================================================================
-- 2. observed_grade: tighten from free text to the existing listing_grade
--    enum ('A', 'B'). Reuses the enum already established for
--    listings.declared_grade rather than inventing a new one — the AI's
--    observed grade is drawn from the same value space as a declared
--    grade. Existing rows (if any) must already contain 'A', 'B', or NULL
--    for this cast to succeed; the table is new enough in this project's
--    history that this is expected to be a no-op in practice.
-- =========================================================================

alter table public.grading_jobs
  alter column observed_grade type public.listing_grade
  using observed_grade::public.listing_grade;

-- =========================================================================
-- 3. assessment_status: new enum, matching the project's established
--    convention of using a Postgres enum for every small fixed-value
--    field (listing_status, listing_grade, live_session_status,
--    grading_job_status, verification_result, supplier_verification_status,
--    order_status all follow this pattern).
-- =========================================================================

create type public.grading_assessment_status as enum ('assessable', 'uncertain');

alter table public.grading_jobs
  add column assessment_status public.grading_assessment_status;

-- =========================================================================
-- 4. Remaining new AI-produced / explanatory fields. All nullable: a
--    freshly created job (status = 'Pending') has none of these populated
--    yet, matching the existing creation behavior in create_grading_job()
--    (see the 4.7 migration), which only ever sets presentation_id and
--    status — every other column is left to its default (NULL).
-- =========================================================================

alter table public.grading_jobs
  add column assessment text,
  add column defects_found jsonb,
  add column uncertainty_reason text;

comment on column public.grading_jobs.assessment is
  'The AI''s concise factual explanation of the observed physical condition. Distinct from verification_reason, which explains the Match/Mismatch/Uncertain outcome against the supplier''s declared grade.';

comment on column public.grading_jobs.defects_found is
  'JSONB array of structured defect observations, e.g. [{"type": "stain", "location": "lower front", "description": "..."}]. No separate defects table by design.';

comment on column public.grading_jobs.uncertainty_reason is
  'The AI''s explanation when assessment_status = ''uncertain''. Nullable — an assessable result does not require one.';

comment on column public.grading_jobs.observed_grade is
  'The AI-observed grade for the physical item, drawn from the same value space as listings.declared_grade.';

-- The existing confidence check constraint (grading_jobs_confidence_range,
-- 0..1) and the completed_at >= started_at constraint are untouched —
-- neither is affected by this change.