-- Migration: create listing_status enum and public.listings table

create type public.listing_status as enum ('Draft', 'Published', 'OutOfStock', 'Archived');
create type public.listing_grade as enum ('A', 'B');

create table public.listings (
  id uuid primary key default gen_random_uuid(),

  supplier_id uuid not null references public.users (id),

  title text not null,
  description text,

  brand text not null,
  category text not null,

  pieces_per_bale integer not null
    constraint listings_pieces_per_bale_positive check (pieces_per_bale > 0),

  price numeric(12, 2) not null
    constraint listings_price_non_negative check (price >= 0),

  available_quantity integer not null
    constraint listings_available_quantity_non_negative check (available_quantity >= 0),

  status public.listing_status not null default 'Draft',
  declared_grade public.listing_grade not null default 'A',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.listings is 'Supplier-created product listings.';