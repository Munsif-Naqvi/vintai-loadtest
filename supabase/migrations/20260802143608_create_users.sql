-- Migration: create public.users
-- Purpose: application-level profile table in 1:1 relationship with auth.users

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,

  role text not null default 'reseller'
    constraint users_role_check check (role in ('supplier', 'reseller', 'admin')),

  display_name text
    constraint users_display_name_length check (char_length(display_name) between 1 and 80),

  avatar_url text,

  status text not null default 'active'
    constraint users_status_check check (status in ('active', 'suspended', 'deactivated')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.users is 'Application profile data for each authenticated user, 1:1 with auth.users.';