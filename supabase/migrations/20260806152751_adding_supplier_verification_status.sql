-- Migration: add supplier verification status to public.users

create type public.supplier_verification_status as enum ('NotApplied', 'Pending', 'Verified', 'Rejected');

alter table public.users
  add column supplier_verification_status public.supplier_verification_status not null default 'NotApplied';

comment on column public.users.supplier_verification_status
  is 'Tracks the supplier verification lifecycle. Resellers remain NotApplied.';