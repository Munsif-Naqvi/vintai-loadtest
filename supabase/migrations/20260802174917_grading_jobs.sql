-- Migration: create grading_job_status, verification_result enums and public.grading_jobs table

create type public.grading_job_status as enum ('Pending', 'Processing', 'Completed', 'Failed');
create type public.verification_result as enum ('Match', 'Mismatch', 'Uncertain');

create table public.grading_jobs (
  id uuid primary key default gen_random_uuid(),

  presentation_id uuid not null references public.presentations (id) on delete cascade,

  status public.grading_job_status not null default 'Pending',

  observed_brand text,
  observed_category text,
  observed_grade text,

  confidence numeric,

  verification_result public.verification_result,
  verification_reason text,

  raw_ai_response jsonb,

  model text,
  prompt_version text,

  failure_reason text,

  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,

  constraint grading_jobs_confidence_range
    check (confidence is null or (confidence >= 0 and confidence <= 1)),

  constraint grading_jobs_completed_after_started
    check (completed_at is null or started_at is null or completed_at >= started_at)
);

comment on table public.grading_jobs is 'AI grading/verification jobs run against a presentation.';

create index grading_jobs_presentation_id_idx on public.grading_jobs (presentation_id);
create index grading_jobs_status_idx on public.grading_jobs (status);