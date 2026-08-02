-- Migration: create public.listing_media table

create table public.listing_media (
  id uuid primary key default gen_random_uuid(),

  listing_id uuid not null
    references public.listings (id)
    on delete cascade,

  storage_path text not null unique,

  is_cover boolean not null default false,

  created_at timestamptz not null default now()
);

comment on table public.listing_media is 'Media (images) attached to a listing.';
comment on column public.listing_media.is_cover is 'Marks the single image used as the listing cover.';

create index listing_media_listing_id_idx
  on public.listing_media (listing_id);

-- Enforce that each listing has at most one cover image.
create unique index listing_media_one_cover_per_listing_idx
  on public.listing_media (listing_id)
  where is_cover;