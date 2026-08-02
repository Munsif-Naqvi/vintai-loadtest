-- Migration: create live_session_status enum and public.live_sessions table

create type public.live_session_status as enum ('Scheduled', 'Live', 'Ended', 'Expired');

create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),

  supplier_id uuid not null references public.users (id) on delete cascade,

  title text not null,

  status public.live_session_status not null default 'Scheduled',

  scheduled_start_at timestamptz not null,
  started_at timestamptz,
  ended_at timestamptz,

  cloudflare_stream_id text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint live_sessions_ended_after_started
    check (ended_at is null or started_at is null or ended_at >= started_at)
);

comment on table public.live_sessions is 'Supplier-hosted live selling sessions.';

create index live_sessions_supplier_id_idx on public.live_sessions (supplier_id);
create index live_sessions_status_idx on public.live_sessions (status);
create index live_sessions_scheduled_start_at_idx on public.live_sessions (scheduled_start_at);