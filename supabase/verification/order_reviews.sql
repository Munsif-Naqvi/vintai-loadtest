-- Verification script for verified-purchase reviews
-- (migrations 20261020120000_order_reviews.sql,
-- 20261021120000_listing_rating_summaries.sql and
-- 20261022120000_supplier_rating_summaries.sql): submit_order_reviews(),
-- get_listing_reviews(), get_supplier_reviews(),
-- get_listing_rating_summaries(), get_supplier_rating_summaries() and the
-- review tables' constraints and
-- privileges.
--
-- Same conventions as supabase/verification/search_listings.sql:
-- repeatable and self-cleaning (one transaction, rolled back), plain SQL,
-- run as the database owner role (`postgres`):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/order_reviews.sql
--
-- Calls run as the real `anon` / `authenticated` roles with JWT claims
-- set, so RLS and execute grants are exercised as PostgREST would. Every
-- check raises on failure and prints "ok: ..." on success; the last NOTICE
-- is "ALL REVIEW CHECKS PASSED".
--
-- Test ids use the prefix 7e71e000-... and test users use
-- @review-verification.invalid emails.

begin;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.check(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception 'FAILED: %', p_label;
  end if;
  raise notice 'ok: %', p_label;
end;
$$;

create function pg_temp.act_as(p_role text, p_sub uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub::text, ''), true);
  perform set_config('request.jwt.claims',
    case when p_sub is null then json_build_object('role', p_role)::text
         else json_build_object('sub', p_sub, 'role', p_role)::text end, true);
  perform set_config('role', p_role, true);
end;
$$;

create function pg_temp.reset_role() returns void
language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- submit_order_reviews as an authenticated user; returns the outcome.
create function pg_temp.submit(
  p_sub uuid, p_order uuid,
  p_listing_rating integer, p_listing_body text,
  p_supplier_rating integer, p_supplier_body text
) returns text
language plpgsql as $$
declare
  v_outcome text;
begin
  perform pg_temp.act_as('authenticated', p_sub);
  select s.outcome into v_outcome
  from public.submit_order_reviews(p_order, p_listing_rating, p_listing_body, p_supplier_rating, p_supplier_body) as s;
  perform pg_temp.reset_role();
  return v_outcome;
exception when others then
  perform pg_temp.reset_role();
  raise;
end;
$$;

-- True when `p_sql` raises the given SQLSTATE.
create function pg_temp.raises(p_sql text, p_state text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlstate = p_state;
end;
$$;

create function pg_temp.listing_reviews_as_anon(p_listing uuid) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.act_as('anon', null);
  v := public.get_listing_reviews(p_listing);
  perform pg_temp.reset_role();
  return v;
end;
$$;

create function pg_temp.supplier_reviews_as_anon(p_supplier uuid) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.act_as('anon', null);
  v := public.get_supplier_reviews(p_supplier);
  perform pg_temp.reset_role();
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed data (handle_new_user() creates the public.users rows)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('7e71e000-0000-4000-8000-0000000000a1', 'sa@review-verification.invalid', '{"role":"supplier","display_name":"Supplier A"}'),
  ('7e71e000-0000-4000-8000-0000000000b1', 'sb@review-verification.invalid', '{"role":"supplier","display_name":"Supplier B"}'),
  ('7e71e000-0000-4000-8000-0000000000c1', 'sc@review-verification.invalid', '{"role":"supplier","display_name":"Pending Supplier"}'),
  ('7e71e000-0000-4000-8000-0000000000e1', 'r1@review-verification.invalid', '{"role":"reseller","display_name":"jane buyer"}'),
  ('7e71e000-0000-4000-8000-0000000000e2', 'r2@review-verification.invalid', '{"role":"reseller","display_name":"Ravi Reseller"}');

update public.users set supplier_verification_status = 'Verified'
where id in ('7e71e000-0000-4000-8000-0000000000a1', '7e71e000-0000-4000-8000-0000000000b1');

insert into public.listings (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status) values
  ('7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000a1', 'A one', 'Levi''s', 'Shorts', 10, 100, 5, 'Published'),
  ('7e71e000-0000-4000-8000-00000000a002', '7e71e000-0000-4000-8000-0000000000a1', 'A two', 'Levi''s', 'Shorts', 10, 100, 5, 'Published'),
  ('7e71e000-0000-4000-8000-00000000a003', '7e71e000-0000-4000-8000-0000000000a1', 'A archived', 'Levi''s', 'Shorts', 10, 100, 5, 'Archived'),
  ('7e71e000-0000-4000-8000-00000000b001', '7e71e000-0000-4000-8000-0000000000b1', 'B one', 'Nike', 'Shorts', 10, 100, 5, 'Published');

-- Orders: (id suffix, listing, buyer, status)
insert into public.orders (id, listing_id, buyer_id, quantity, unit_price, total_price, listing_title, status, stripe_payment_intent_id)
select o.id::uuid, o.listing::uuid, o.buyer::uuid, 1, 100, 100, 'x', o.status::public.order_status, 'pi_review_' || o.id
from (values
  ('7e71e000-0000-4000-8000-00000000f001', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000e1', 'Pending'),
  ('7e71e000-0000-4000-8000-00000000f002', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000e1', 'Paid'),
  ('7e71e000-0000-4000-8000-00000000f003', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000e1', 'Shipped'),
  ('7e71e000-0000-4000-8000-00000000f004', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000e1', 'Payment Failed'),
  ('7e71e000-0000-4000-8000-00000000f005', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000e1', 'Completed'),
  ('7e71e000-0000-4000-8000-00000000f006', '7e71e000-0000-4000-8000-00000000a002', '7e71e000-0000-4000-8000-0000000000e1', 'Completed'),
  ('7e71e000-0000-4000-8000-00000000f007', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000e2', 'Completed'),
  ('7e71e000-0000-4000-8000-00000000f008', '7e71e000-0000-4000-8000-00000000b001', '7e71e000-0000-4000-8000-0000000000e1', 'Completed'),
  -- A supplier as the buyer (purchases are reseller-only in the app; the
  -- database still refuses their reviews): of another supplier's listing,
  -- and of their own.
  ('7e71e000-0000-4000-8000-00000000f009', '7e71e000-0000-4000-8000-00000000b001', '7e71e000-0000-4000-8000-0000000000a1', 'Completed'),
  ('7e71e000-0000-4000-8000-00000000f00a', '7e71e000-0000-4000-8000-00000000a001', '7e71e000-0000-4000-8000-0000000000a1', 'Completed')
) as o(id, listing, buyer, status);

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  sa constant uuid := '7e71e000-0000-4000-8000-0000000000a1';
  sb constant uuid := '7e71e000-0000-4000-8000-0000000000b1';
  sc constant uuid := '7e71e000-0000-4000-8000-0000000000c1';
  r1 constant uuid := '7e71e000-0000-4000-8000-0000000000e1';
  r2 constant uuid := '7e71e000-0000-4000-8000-0000000000e2';
  la1 constant uuid := '7e71e000-0000-4000-8000-00000000a001';
  la2 constant uuid := '7e71e000-0000-4000-8000-00000000a002';
  la3 constant uuid := '7e71e000-0000-4000-8000-00000000a003';
  lb1 constant uuid := '7e71e000-0000-4000-8000-00000000b001';
  o_pending constant uuid := '7e71e000-0000-4000-8000-00000000f001';
  o_paid constant uuid := '7e71e000-0000-4000-8000-00000000f002';
  o_shipped constant uuid := '7e71e000-0000-4000-8000-00000000f003';
  o_failed constant uuid := '7e71e000-0000-4000-8000-00000000f004';
  o_c1 constant uuid := '7e71e000-0000-4000-8000-00000000f005';
  o_c2 constant uuid := '7e71e000-0000-4000-8000-00000000f006';
  o_r2 constant uuid := '7e71e000-0000-4000-8000-00000000f007';
  o_b constant uuid := '7e71e000-0000-4000-8000-00000000f008';
  o_by_supplier constant uuid := '7e71e000-0000-4000-8000-00000000f009';
  o_own constant uuid := '7e71e000-0000-4000-8000-00000000f00a';
  v jsonb;
  v_count integer;
  v_status text;
begin
  -- ---- Privileges ----
  perform pg_temp.check(not has_function_privilege('anon', 'public.submit_order_reviews(uuid,integer,text,integer,text)', 'execute'),
    'anon cannot execute submit_order_reviews');
  perform pg_temp.check(has_function_privilege('authenticated', 'public.submit_order_reviews(uuid,integer,text,integer,text)', 'execute'),
    'authenticated may execute submit_order_reviews');
  perform pg_temp.check(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
    where p.proname in ('submit_order_reviews', 'get_listing_reviews', 'get_supplier_reviews', 'get_listing_rating_summaries', 'get_supplier_rating_summaries')
      and p.pronamespace = 'public'::regnamespace and a.grantee = 0),
    'PUBLIC has no execute grant on the review functions');
  perform pg_temp.check((select bool_and(prosecdef and 'search_path=""' = any(proconfig)) from pg_proc
    where proname in ('submit_order_reviews', 'get_listing_reviews', 'get_supplier_reviews') and pronamespace = 'public'::regnamespace),
    'review functions are SECURITY DEFINER with an empty search_path');
  perform pg_temp.check(has_function_privilege('anon', 'public.get_listing_reviews(uuid,integer,integer)', 'execute')
    and has_function_privilege('anon', 'public.get_supplier_reviews(uuid,integer,integer)', 'execute'), 'anyone may read public reviews');
  foreach v_status in array array['insert', 'update', 'delete'] loop
    perform pg_temp.check(not has_table_privilege('authenticated', 'public.listing_reviews', v_status)
      and not has_table_privilege('authenticated', 'public.supplier_reviews', v_status)
      and not has_table_privilege('anon', 'public.listing_reviews', v_status)
      and not has_table_privilege('anon', 'public.supplier_reviews', v_status),
      format('no direct %s on review tables for anon/authenticated', v_status));
  end loop;
  perform pg_temp.check(not has_table_privilege('anon', 'public.listing_reviews', 'select')
    and not has_table_privilege('anon', 'public.supplier_reviews', 'select'), 'anon cannot read the review tables directly');

  -- ---- Eligibility ----
  perform pg_temp.check(pg_temp.submit(null, o_c1, 5, null, 5, null) = 'not_authenticated', 'no user: not_authenticated');
  perform pg_temp.check(pg_temp.submit(r1, o_pending, 5, null, 5, null) = 'not_completed', 'Pending order: not reviewable');
  perform pg_temp.check(pg_temp.submit(r1, o_paid, 5, null, 5, null) = 'not_completed', 'Paid order: not reviewable');
  perform pg_temp.check(pg_temp.submit(r1, o_shipped, 5, null, 5, null) = 'not_completed', 'Shipped order: not reviewable');
  perform pg_temp.check(pg_temp.submit(r1, o_failed, 5, null, 5, null) = 'not_completed', 'Payment Failed order: not reviewable');
  perform pg_temp.check(pg_temp.submit(r2, o_c1, 1, 'fake', 1, 'fake') = 'not_found', 'another buyer''s order: not_found');
  perform pg_temp.check(pg_temp.submit(sa, o_c1, 5, null, 5, null) = 'not_found', 'the listing''s supplier cannot review a buyer''s order');
  perform pg_temp.check(pg_temp.submit(r1, '7e71e000-0000-4000-8000-00000000ffff', 5, null, 5, null) = 'not_found', 'unknown order: not_found');
  perform pg_temp.check(pg_temp.submit(sa, o_by_supplier, 5, null, 5, null) = 'not_eligible', 'a supplier''s own purchase: not_eligible');
  perform pg_temp.check(pg_temp.submit(sa, o_own, 5, null, 5, null) = 'not_eligible', 'a supplier reviewing their own listing: not_eligible');
  perform pg_temp.check(not exists (select 1 from public.listing_reviews where order_id::text like '7e71e000-%')
    and not exists (select 1 from public.supplier_reviews where order_id::text like '7e71e000-%'), 'refused submissions stored nothing');

  -- ---- Input bounds ----
  perform pg_temp.check(pg_temp.raises(format('select pg_temp.submit(%L, %L, 0, null, 5, null)', r1, o_c1), '22023'), 'listing rating 0 rejected');
  perform pg_temp.check(pg_temp.raises(format('select pg_temp.submit(%L, %L, 6, null, 5, null)', r1, o_c1), '22023'), 'listing rating 6 rejected');
  perform pg_temp.check(pg_temp.raises(format('select pg_temp.submit(%L, %L, 5, null, 0, null)', r1, o_c1), '22023'), 'supplier rating 0 rejected');
  perform pg_temp.check(pg_temp.raises(format('select pg_temp.submit(%L, %L, 5, null, null, null)', r1, o_c1), '22023'), 'missing supplier rating rejected');
  perform pg_temp.check(pg_temp.raises(format('select pg_temp.submit(%L, %L, null, null, 5, null)', r1, o_c1), '22023'), 'missing listing rating rejected');
  perform pg_temp.check(pg_temp.raises(format('select pg_temp.submit(%L, %L, 5, %L, 5, null)', r1, o_c1, repeat('a', 2001)), '22023'), 'text over 2000 characters rejected');

  -- ---- Submission ----
  -- r1 / o_c1: listing 5 with text, supplier 4 without text (whitespace-only
  -- text is no text).
  perform pg_temp.check(pg_temp.submit(r1, o_c1, 5, '  Great bale, as described.  ', 4, E'  \n ') = 'submitted', 'Completed order of the caller: submitted');
  perform pg_temp.check((select body from public.listing_reviews where order_id = o_c1) = 'Great bale, as described.', 'text is trimmed');
  perform pg_temp.check((select body is null from public.supplier_reviews where order_id = o_c1), 'whitespace-only text is stored as no text');
  perform pg_temp.check((select listing_id = la1 and buyer_id = r1 and rating = 5 from public.listing_reviews where order_id = o_c1),
    'listing review is tied to the order''s listing and buyer');
  perform pg_temp.check((select supplier_id = sa and listing_id = la1 and rating = 4 from public.supplier_reviews where order_id = o_c1),
    'supplier review is tied to the listing''s supplier');
  perform pg_temp.check((select status from public.orders where id = o_c1) = 'Completed', 'reviewing never changes the order status');
  perform pg_temp.check((select supplier_verification_status from public.users where id = sa) = 'Verified', 'reviewing never changes verification status');

  perform pg_temp.check(pg_temp.submit(r1, o_c1, 1, 'second try', 1, 'second try') = 'already_reviewed', 'duplicate submission: already_reviewed');
  perform pg_temp.check((select count(*) from public.listing_reviews where order_id = o_c1) = 1
    and (select count(*) from public.supplier_reviews where order_id = o_c1) = 1
    and (select rating from public.listing_reviews where order_id = o_c1) = 5, 'duplicate stored nothing and changed nothing');
  perform pg_temp.check(pg_temp.submit(r1, o_c2, 1, null, 5, 'Fast, friendly supplier.') = 'submitted', 'listing text omitted, supplier text given');
  perform pg_temp.check(pg_temp.submit(r2, o_r2, 2, null, 3, null) = 'submitted', 'both texts omitted (ratings only)');
  perform pg_temp.check(pg_temp.submit(r1, o_b, 4, repeat('b', 2000), 2, null) = 'submitted', '2000-character text accepted');

  -- ---- Forgery is impossible at the table level ----
  perform pg_temp.check(pg_temp.raises(format(
    'insert into public.supplier_reviews (order_id, listing_id, supplier_id, buyer_id, rating) values (%L, %L, %L, %L, 5)',
    o_paid, la1, sb, r1), '23503'), 'a supplier review naming another supplier fails the foreign key');
  perform pg_temp.check(pg_temp.raises(format(
    'insert into public.listing_reviews (order_id, listing_id, buyer_id, rating) values (%L, %L, %L, 5)',
    o_paid, lb1, r1), '23503'), 'a listing review naming another listing fails the foreign key');
  perform pg_temp.check(pg_temp.raises(format(
    'insert into public.listing_reviews (order_id, listing_id, buyer_id, rating) values (%L, %L, %L, 5)',
    o_paid, la1, r2), '23503'), 'a review naming another buyer fails the foreign key');
  perform pg_temp.check(pg_temp.raises(format(
    'insert into public.listing_reviews (order_id, listing_id, buyer_id, rating) values (%L, %L, %L, 9)',
    o_paid, la1, r1), '23514'), 'rating outside 1-5 fails the check constraint');
  perform pg_temp.check(pg_temp.raises(format(
    'insert into public.listing_reviews (order_id, listing_id, buyer_id, rating, body) values (%L, %L, %L, 5, %L)',
    o_paid, la1, r1, '   '), '23514'), 'blank text fails the check constraint');
  perform pg_temp.act_as('authenticated', r1);
  perform pg_temp.check(pg_temp.raises(format(
    'insert into public.listing_reviews (order_id, listing_id, buyer_id, rating) values (%L, %L, %L, 5)',
    o_paid, la1, r1), '42501'), 'an authenticated buyer cannot insert directly, even for their own order');
  perform pg_temp.reset_role();

  -- ---- Buyers read only their own reviews ----
  perform pg_temp.act_as('authenticated', r2);
  select count(*) into v_count from public.listing_reviews where order_id::text like '7e71e000-%';
  perform pg_temp.reset_role();
  perform pg_temp.check(v_count = 1, 'a buyer sees only their own review rows');

  -- ---- Public reads and aggregates ----
  -- Listing A1: ratings 5 (r1, text) and 2 (r2, no text).
  v := pg_temp.listing_reviews_as_anon(la1);
  perform pg_temp.check((v ->> 'rating_count')::int = 2 and (v ->> 'rating_average')::numeric = 3.5, 'listing average = mean of its listing ratings (5, 2 -> 3.5)');
  perform pg_temp.check((v ->> 'written_count')::int = 1 and jsonb_array_length(v -> 'items') = 1, 'ratings without text count, but only written reviews are listed');
  perform pg_temp.check(v -> 'items' -> 0 ->> 'body' = 'Great bale, as described.'
    and (v -> 'items' -> 0 ->> 'verified_purchase')::boolean and v -> 'items' -> 0 ->> 'reviewer_initial' = 'J', 'written review: text, verified purchase, initial only');
  perform pg_temp.check((select array_agg(k order by k) from jsonb_object_keys(v -> 'items' -> 0) k)
    = array['body','created_at','id','rating','reviewer_initial','verified_purchase'], 'review items expose no order, buyer or supplier ids');
  -- Listing A2: rating 1 only. Supplier A: supplier ratings 4 (o_c1), 5 (o_c2), 3 (o_r2).
  v := pg_temp.listing_reviews_as_anon(la2);
  perform pg_temp.check((v ->> 'rating_count')::int = 1 and (v ->> 'rating_average')::numeric = 1 and (v ->> 'written_count')::int = 0, 'listing A2: 1 rating, average 1, no written reviews');
  v := pg_temp.supplier_reviews_as_anon(sa);
  perform pg_temp.check((v ->> 'rating_count')::int = 3 and (v ->> 'rating_average')::numeric = 4,
    'supplier average uses supplier ratings only (4, 5, 3 -> 4), never listing ratings (5, 1, 2)');
  perform pg_temp.check((v ->> 'written_count')::int = 1 and v -> 'items' -> 0 ->> 'body' = 'Fast, friendly supplier.', 'supplier written reviews are the supplier texts only');
  v := pg_temp.supplier_reviews_as_anon(sb);
  perform pg_temp.check((v ->> 'rating_count')::int = 1 and (v ->> 'rating_average')::numeric = 2, 'supplier B: its own review only');
  perform pg_temp.check(abs((pg_temp.listing_reviews_as_anon(lb1) ->> 'rating_average')::numeric - 4) < 0.0001, 'listing B1: 4');

  -- Unrounded averages.
  update public.listing_reviews set rating = 4 where order_id = o_r2;  -- 5, 4 -> 4.5
  insert into public.orders (id, listing_id, buyer_id, quantity, unit_price, total_price, listing_title, status, stripe_payment_intent_id)
  values ('7e71e000-0000-4000-8000-00000000f00b', la1, r2, 1, 100, 100, 'x', 'Completed', 'pi_review_extra');
  perform pg_temp.check(pg_temp.submit(r2, '7e71e000-0000-4000-8000-00000000f00b', 5, null, 5, null) = 'submitted', 'a second purchase of the same listing can be reviewed');
  v := pg_temp.listing_reviews_as_anon(la1);
  perform pg_temp.check((v ->> 'rating_count')::int = 3 and round((v ->> 'rating_average')::numeric, 6) = round(14 / 3.0, 6),
    'average is unrounded (5, 4, 5 -> 4.666...)');

  -- No reviews: count 0, no average (never a fabricated 0).
  insert into public.listings (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
  values ('7e71e000-0000-4000-8000-00000000b002', sb, 'B two', 'Nike', 'Shorts', 10, 100, 5, 'OutOfStock');
  v := pg_temp.listing_reviews_as_anon('7e71e000-0000-4000-8000-00000000b002');
  perform pg_temp.check((v ->> 'rating_count')::int = 0 and v -> 'rating_average' = 'null'::jsonb and v -> 'items' = '[]'::jsonb,
    'no reviews: count 0 and a null average (OutOfStock listings are public)');

  -- Not public: archived listing, unverified supplier.
  perform pg_temp.check(pg_temp.listing_reviews_as_anon(la3) is null, 'archived listing: no public reviews');
  perform pg_temp.check(pg_temp.supplier_reviews_as_anon(sc) is null, 'supplier outside the directory: no public reviews');
  perform pg_temp.check(pg_temp.raises(format('select public.get_listing_reviews(%L, 51)', la1), '22023'), 'page size is bounded');

  -- Batched card summaries: the same numbers as get_listing_reviews(),
  -- one row per reviewed public listing, nothing for the rest.
  perform pg_temp.act_as('anon', null);
  select jsonb_object_agg(listing_id, jsonb_build_object('count', rating_count, 'average', rating_average)) into v
  from public.get_listing_rating_summaries(array[la1, la2, la3, lb1, '7e71e000-0000-4000-8000-00000000b002', '7e71e000-0000-4000-8000-00000000ffff']::uuid[]);
  perform pg_temp.reset_role();
  perform pg_temp.check((select count(*) from jsonb_object_keys(v)) = 3, 'card summaries: only reviewed public listings (none for archived, unreviewed or unknown ids)');
  perform pg_temp.check((v -> la1::text ->> 'count')::int = (pg_temp.listing_reviews_as_anon(la1) ->> 'rating_count')::int
    and (v -> la1::text ->> 'average')::numeric = (pg_temp.listing_reviews_as_anon(la1) ->> 'rating_average')::numeric,
    'card summary equals the listing page''s count and unrounded average');
  perform pg_temp.check((v -> la2::text ->> 'count')::int = 1 and (v -> la2::text ->> 'average')::numeric = 1
    and (v -> lb1::text ->> 'average')::numeric = 4, 'card summaries use listing ratings only (supplier ratings never count)');
  perform pg_temp.check(pg_temp.raises(format('select * from public.get_listing_rating_summaries(%L::uuid[])',
    (select array_agg(gen_random_uuid()) from generate_series(1, 201))), '22023'), 'card summaries: at most 200 ids per call');
  perform pg_temp.check(has_function_privilege('anon', 'public.get_listing_rating_summaries(uuid[])', 'execute')
    and (select prosecdef and 'search_path=""' = any(proconfig) from pg_proc where oid = 'public.get_listing_rating_summaries(uuid[])'::regprocedure),
    'card summaries: public, SECURITY DEFINER with an empty search_path');

  -- Batched directory summaries: the same numbers as get_supplier_reviews(),
  -- supplier ratings only, directory suppliers only.
  perform pg_temp.act_as('anon', null);
  select jsonb_object_agg(supplier_id, jsonb_build_object('count', rating_count, 'average', rating_average)) into v
  from public.get_supplier_rating_summaries(array[sa, sb, sc, r1]::uuid[]);
  perform pg_temp.reset_role();
  perform pg_temp.check((select count(*) from jsonb_object_keys(v)) = 2, 'directory summaries: only reviewed directory suppliers (none for unverified or non-suppliers)');
  perform pg_temp.check((v -> sa::text ->> 'count')::int = (pg_temp.supplier_reviews_as_anon(sa) ->> 'rating_count')::int
    and (v -> sa::text ->> 'average')::numeric = (pg_temp.supplier_reviews_as_anon(sa) ->> 'rating_average')::numeric,
    'directory summary equals the profile''s count and unrounded average');
  perform pg_temp.check((v -> sb::text ->> 'average')::numeric = 2, 'directory summaries use supplier ratings only (supplier B: 2, while its listing is rated 4)');
  perform pg_temp.check(pg_temp.raises(format('select * from public.get_supplier_rating_summaries(%L::uuid[])',
    (select array_agg(gen_random_uuid()) from generate_series(1, 201))), '22023'), 'directory summaries: at most 200 ids per call');

  -- Verified purchase is checked at read time: a review whose order is no
  -- longer Completed stops counting (no current flow does this).
  update public.orders set status = 'Shipped' where id = o_c1;
  v := pg_temp.listing_reviews_as_anon(la1);
  perform pg_temp.check((v ->> 'rating_count')::int = 2 and (v ->> 'written_count')::int = 0,
    'a review whose order is no longer Completed is excluded');
  update public.orders set status = 'Completed' where id = o_c1;

  raise notice 'ALL REVIEW CHECKS PASSED';
end;
$$;

rollback;
