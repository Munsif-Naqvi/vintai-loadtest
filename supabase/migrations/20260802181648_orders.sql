-- Migration: create order_status enum and public.orders table

create type public.order_status as enum ('Pending Fulfillment', 'Fulfilled', 'Cancelled');

create table public.orders (
  id uuid primary key default gen_random_uuid(),

  listing_id uuid not null references public.listings (id),
  buyer_id uuid not null references public.users (id),

  quantity integer not null
    constraint orders_quantity_positive check (quantity > 0),

  unit_price numeric(12, 2) not null
    constraint orders_unit_price_non_negative check (unit_price >= 0),

  total_price numeric(12, 2) not null
    constraint orders_total_price_non_negative check (total_price >= 0),

  listing_title text not null,

  status public.order_status not null default 'Pending Fulfillment',

  stripe_payment_intent_id text not null unique,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.orders is 'Buyer orders placed against a listing, with a snapshot of price/title at purchase time.';

create index orders_listing_id_idx on public.orders (listing_id);
create index orders_buyer_id_idx on public.orders (buyer_id);
create index orders_status_idx on public.orders (status);
create index orders_created_at_idx on public.orders (created_at);