-- Migration: create public.grading_job_media table

create table public.grading_job_media (
  id uuid primary key default gen_random_uuid(),

  grading_job_id uuid not null references public.grading_jobs (id) on delete cascade,

  image_number integer not null
    constraint grading_job_media_image_number_positive check (image_number > 0),

  storage_path text not null unique,

  created_at timestamptz not null default now(),

  constraint grading_job_media_job_image_number_unique unique (grading_job_id, image_number)
);

comment on table public.grading_job_media is 'Images submitted as input to a grading job, ordered by image_number.';

create index grading_job_media_grading_job_id_idx on public.grading_job_media (grading_job_id);