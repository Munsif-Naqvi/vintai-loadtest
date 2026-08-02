-- Migration: create public.presentations table

create table public.presentations (
  id uuid primary key default gen_random_uuid(),

  live_session_id uuid not null references public.live_sessions (id) on delete cascade,
  listing_id uuid not null references public.listings (id),

  started_at timestamptz not null,
  ended_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint presentations_ended_after_started
    check (ended_at is null or ended_at >= started_at)
);

comment on table public.presentations is 'Record of a listing being presented during a live session.';

create index presentations_live_session_id_idx on public.presentations (live_session_id);
create index presentations_listing_id_idx on public.presentations (listing_id);
create index presentations_started_at_idx on public.presentations (started_at);
create unique index presentations_one_active_per_session_idx
on public.presentations (live_session_id)
where ended_at is null;