-- Migration: verified-purchase reviews for listings and suppliers
--
-- A reseller can review a purchase once its order is Completed: one
-- listing review and one supplier review per order, each with a required
-- 1-5 star rating and optional text. Listing and supplier ratings are
-- kept in separate tables and never feed each other's averages.
--
-- === Shape of an order ===
--
-- An order is exactly one listing (orders.listing_id, not null; there is
-- no order-items table) bought by one buyer (orders.buyer_id). The
-- supplier is the listing's owner (listings.supplier_id); orders have no
-- supplier column. listings_update_own's WITH CHECK (supplier_id =
-- auth.uid()) means a listing's supplier never changes, so the listing's
-- supplier is the supplier of the transaction.
--
-- === Integrity (enforced by the database, not the client) ===
--
--   * Composite foreign keys tie each review to its order's own listing
--     and buyer: (order_id, listing_id, buyer_id) -> orders. A supplier
--     review also ties its supplier to that listing's owner:
--     (listing_id, supplier_id) -> listings. A review can't name a listing,
--     buyer or supplier that isn't the order's. The two supporting unique
--     constraints on orders and listings only restate existing uniqueness
--     (id is already the primary key); nothing about orders or listings
--     changes.
--   * unique (order_id) in each table: one listing review and one
--     supplier review per purchase. No edit policy: a review is final.
--   * rating smallint 1..5; body null or 1..2000 characters with at least
--     one non-space character (the app trims and stores empty text as
--     null).
--   * No INSERT/UPDATE/DELETE privileges for anon or authenticated. The
--     only way in is submit_order_reviews() below.
--
-- === submit_order_reviews() ===
--
-- SECURITY DEFINER, one call per purchase, both reviews or neither. The
-- order row is read FOR SHARE, so its status can't change during the
-- call; eligibility is checked against that authoritative current state:
--
--   not_authenticated  no auth.uid()
--   not_found          no such order, or not the caller's (indistinguishable)
--   not_eligible       caller isn't a reseller, or is the listing's supplier
--   not_completed      the order's current status isn't Completed
--   already_reviewed   this purchase was already reviewed (also the outcome
--                      of a concurrent duplicate, via the unique constraint)
--   submitted          both reviews were stored
--
-- Invalid ratings or text raise 22023, like search_listings' bounds. It
-- never changes the order, payment or verification state.
--
-- === Public reads ===
--
-- The review tables have no public SELECT policy (they hold order and
-- buyer ids). get_listing_reviews() / get_supplier_reviews() return only
-- what the pages show: the rating count and unrounded average, and a page
-- of written reviews (rating, text, date, and the reviewer's initial,
-- never their name or any order detail). Only reviews whose order is
-- still Completed count, so a "Verified purchase" label is always backed
-- by an actual completed order at read time. Listing reviews are only
-- returned for public listings (Published/OutOfStock) and supplier reviews
-- only for directory suppliers (Verified, active), matching the pages
-- that show them.

-- ===========================================================================
-- 1. Supporting unique constraints (targets for the composite keys)
-- ===========================================================================

alter table public.orders
  add constraint orders_id_listing_buyer_key unique (id, listing_id, buyer_id);

alter table public.listings
  add constraint listings_id_supplier_key unique (id, supplier_id);

-- ===========================================================================
-- 2. Tables
-- ===========================================================================

create table public.listing_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  listing_id uuid not null,
  buyer_id uuid not null,
  rating smallint not null
    constraint listing_reviews_rating_range check (rating between 1 and 5),
  body text
    constraint listing_reviews_body_valid
      check (body is null or (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]')),
  created_at timestamptz not null default now(),

  constraint listing_reviews_one_per_order unique (order_id),
  constraint listing_reviews_order_fk
    foreign key (order_id, listing_id, buyer_id)
    references public.orders (id, listing_id, buyer_id)
);

comment on table public.listing_reviews is
  'Verified-purchase listing reviews: one per Completed order, written only through submit_order_reviews().';

create index listing_reviews_listing_id_created_at_idx on public.listing_reviews (listing_id, created_at desc);
create index listing_reviews_buyer_id_idx on public.listing_reviews (buyer_id);

create table public.supplier_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  listing_id uuid not null,
  supplier_id uuid not null,
  buyer_id uuid not null,
  rating smallint not null
    constraint supplier_reviews_rating_range check (rating between 1 and 5),
  body text
    constraint supplier_reviews_body_valid
      check (body is null or (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]')),
  created_at timestamptz not null default now(),

  constraint supplier_reviews_one_per_order unique (order_id),
  constraint supplier_reviews_not_self check (supplier_id <> buyer_id),
  constraint supplier_reviews_order_fk
    foreign key (order_id, listing_id, buyer_id)
    references public.orders (id, listing_id, buyer_id),
  constraint supplier_reviews_listing_supplier_fk
    foreign key (listing_id, supplier_id)
    references public.listings (id, supplier_id)
);

comment on table public.supplier_reviews is
  'Verified-purchase supplier reviews: one per Completed order, written only through submit_order_reviews(). Never derived from listing reviews.';

create index supplier_reviews_supplier_id_created_at_idx on public.supplier_reviews (supplier_id, created_at desc);
create index supplier_reviews_buyer_id_idx on public.supplier_reviews (buyer_id);

-- ===========================================================================
-- 3. RLS and privileges: buyers read their own reviews; nobody writes
--    directly.
-- ===========================================================================

alter table public.listing_reviews enable row level security;
alter table public.listing_reviews force row level security;
alter table public.supplier_reviews enable row level security;
alter table public.supplier_reviews force row level security;

create policy "listing_reviews_select_own"
  on public.listing_reviews
  for select
  to authenticated
  using (buyer_id = auth.uid());

create policy "supplier_reviews_select_own"
  on public.supplier_reviews
  for select
  to authenticated
  using (buyer_id = auth.uid());

revoke all on public.listing_reviews from anon, authenticated;
revoke all on public.supplier_reviews from anon, authenticated;
grant select on public.listing_reviews to authenticated;
grant select on public.supplier_reviews to authenticated;

-- ===========================================================================
-- 4. submit_order_reviews
-- ===========================================================================

create or replace function public.submit_order_reviews(
  p_order_id uuid,
  p_listing_rating integer,
  p_listing_body text,
  p_supplier_rating integer,
  p_supplier_body text
)
returns table (outcome text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_listing_body text := nullif(pg_catalog.btrim(p_listing_body, E' \t\r\n'), '');
  v_supplier_body text := nullif(pg_catalog.btrim(p_supplier_body, E' \t\r\n'), '');
  v_order record;
begin
  -- ---- Input bounds (whatever the caller validated) ----
  if p_listing_rating is null or p_listing_rating not between 1 and 5
     or p_supplier_rating is null or p_supplier_rating not between 1 and 5 then
    raise exception 'ratings must be whole numbers from 1 to 5' using errcode = '22023';
  end if;
  if pg_catalog.char_length(v_listing_body) > 2000 or pg_catalog.char_length(v_supplier_body) > 2000 then
    raise exception 'review text is limited to 2000 characters' using errcode = '22023';
  end if;

  if v_uid is null then
    return query select 'not_authenticated'::text;
    return;
  end if;

  -- ---- The authoritative order state, locked against status changes ----
  select o.id, o.buyer_id, o.status, o.listing_id, l.supplier_id, u.role as buyer_role
  into v_order
  from public.orders as o
  join public.listings as l on l.id = o.listing_id
  join public.users as u on u.id = o.buyer_id
  where o.id = p_order_id
  for share of o;

  if not found or v_order.buyer_id is distinct from v_uid then
    return query select 'not_found'::text;
    return;
  end if;

  if v_order.buyer_role <> 'reseller' or v_order.supplier_id = v_uid then
    return query select 'not_eligible'::text;
    return;
  end if;

  if v_order.status <> 'Completed' then
    return query select 'not_completed'::text;
    return;
  end if;

  -- ---- Both reviews, or neither ----
  begin
    insert into public.listing_reviews (order_id, listing_id, buyer_id, rating, body)
    values (v_order.id, v_order.listing_id, v_uid, p_listing_rating, v_listing_body);

    insert into public.supplier_reviews (order_id, listing_id, supplier_id, buyer_id, rating, body)
    values (v_order.id, v_order.listing_id, v_order.supplier_id, v_uid, p_supplier_rating, v_supplier_body);
  exception when unique_violation then
    return query select 'already_reviewed'::text;
    return;
  end;

  return query select 'submitted'::text;
end;
$$;

comment on function public.submit_order_reviews(uuid, integer, text, integer, text) is
  'Stores the listing and supplier reviews for one Completed order of the calling reseller (both or neither). Outcomes: submitted, already_reviewed, not_completed, not_eligible, not_found, not_authenticated.';

revoke all on function public.submit_order_reviews(uuid, integer, text, integer, text) from public, anon, authenticated;
grant execute on function public.submit_order_reviews(uuid, integer, text, integer, text) to authenticated;

-- ===========================================================================
-- 5. Public reads
-- ===========================================================================

-- Shared shape:
--   { rating_count, rating_average (unrounded, null when no ratings),
--     written_count, items: [{ id, rating, body, created_at,
--     reviewer_initial, verified_purchase }] }
-- items are the newest written reviews (text present), p_limit at a time.
-- Returns null when the listing / supplier isn't public.

create or replace function public.get_listing_reviews(
  p_listing_id uuid,
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 or p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'invalid page' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.listings as l
    where l.id = p_listing_id and l.status in ('Published', 'OutOfStock')
  ) then
    return null;
  end if;

  with verified as (
    select r.id, r.rating, r.body, r.created_at, r.buyer_id
    from public.listing_reviews as r
    join public.orders as o on o.id = r.order_id and o.buyer_id = r.buyer_id and o.listing_id = r.listing_id
    where r.listing_id = p_listing_id
      and o.status = 'Completed'
  )
  select pg_catalog.jsonb_build_object(
    'rating_count', (select pg_catalog.count(*) from verified),
    'rating_average', (select pg_catalog.avg(v.rating) from verified as v),
    'written_count', (select pg_catalog.count(*) from verified as v where v.body is not null),
    'items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', w.id,
        'rating', w.rating,
        'body', w.body,
        'created_at', w.created_at,
        'reviewer_initial', w.reviewer_initial,
        'verified_purchase', true
      ) order by w.created_at desc, w.id)
      from (
        select v.id, v.rating, v.body, v.created_at,
          pg_catalog.upper(pg_catalog.left(pg_catalog.btrim(coalesce(u.display_name, '')), 1)) as reviewer_initial
        from verified as v
        left join public.users as u on u.id = v.buyer_id
        where v.body is not null
        order by v.created_at desc, v.id
        limit p_limit offset p_offset
      ) as w
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

comment on function public.get_listing_reviews(uuid, integer, integer) is
  'Public listing reviews: rating count and unrounded average over reviews whose order is Completed, plus newest written reviews (no buyer or order details). Null for non-public listings.';

revoke all on function public.get_listing_reviews(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.get_listing_reviews(uuid, integer, integer) to anon, authenticated, service_role;

create or replace function public.get_supplier_reviews(
  p_supplier_id uuid,
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 or p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'invalid page' using errcode = '22023';
  end if;

  -- The public supplier directory's eligibility (search_suppliers).
  if not exists (
    select 1 from public.users as s
    where s.id = p_supplier_id
      and s.role = 'supplier'
      and s.supplier_verification_status = 'Verified'
      and s.status = 'active'
  ) then
    return null;
  end if;

  with verified as (
    select r.id, r.rating, r.body, r.created_at, r.buyer_id
    from public.supplier_reviews as r
    join public.orders as o on o.id = r.order_id and o.buyer_id = r.buyer_id and o.listing_id = r.listing_id
    where r.supplier_id = p_supplier_id
      and o.status = 'Completed'
  )
  select pg_catalog.jsonb_build_object(
    'rating_count', (select pg_catalog.count(*) from verified),
    'rating_average', (select pg_catalog.avg(v.rating) from verified as v),
    'written_count', (select pg_catalog.count(*) from verified as v where v.body is not null),
    'items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', w.id,
        'rating', w.rating,
        'body', w.body,
        'created_at', w.created_at,
        'reviewer_initial', w.reviewer_initial,
        'verified_purchase', true
      ) order by w.created_at desc, w.id)
      from (
        select v.id, v.rating, v.body, v.created_at,
          pg_catalog.upper(pg_catalog.left(pg_catalog.btrim(coalesce(u.display_name, '')), 1)) as reviewer_initial
        from verified as v
        left join public.users as u on u.id = v.buyer_id
        where v.body is not null
        order by v.created_at desc, v.id
        limit p_limit offset p_offset
      ) as w
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

comment on function public.get_supplier_reviews(uuid, integer, integer) is
  'Public supplier reviews (direct supplier ratings only, never listing ratings): count and unrounded average over reviews whose order is Completed, plus newest written reviews. Null for suppliers outside the public directory.';

revoke all on function public.get_supplier_reviews(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.get_supplier_reviews(uuid, integer, integer) to anon, authenticated, service_role;
