-- Verification script for public.similar_listings()
-- (migration 20261018120000_similar_listings.sql)
--
-- Repeatable and self-cleaning: everything runs in one transaction that
-- is rolled back at the end, so no test rows remain. Plain SQL (no psql
-- meta-commands), so it runs in psql or the Supabase SQL editor:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/similar_listings.sql
--
-- Run it as the database owner role (`postgres`). Calls run as the real
-- `anon` / `authenticated` roles with JWT claims set, so RLS and execute
-- grants are exercised exactly as PostgREST would.
--
-- Every check raises an exception on failure (aborting the transaction)
-- and a NOTICE "ok: ..." on success. The last NOTICE is
-- "ALL SIMILAR LISTINGS CHECKS PASSED".
--
-- Test ids use the prefix 5141a000-... and test users use
-- @similar-verification.invalid emails, so they cannot collide with real data.

begin;

-- ---------------------------------------------------------------------------
-- Helpers (temporary, dropped with the session)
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

-- Runs similar_listings as a given role (anon / authenticated) and user.
create function pg_temp.similar(
  p_role text,
  p_sub uuid,
  p_listing_id uuid,
  p_limit integer default 4,
  p_offset integer default 0
) returns jsonb
language plpgsql as $$
declare
  v_result jsonb;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub::text, ''), true);
  perform set_config('request.jwt.claims',
    case when p_sub is null then '{"role":"anon"}'
         else json_build_object('sub', p_sub, 'role', p_role)::text end, true);
  perform set_config('role', p_role, true);
  v_result := public.similar_listings(p_listing_id, p_limit, p_offset);
  perform set_config('role', 'none', true);
  return v_result;
end;
$$;

-- Ordered ids of a result.
create function pg_temp.ids(p_result jsonb) returns uuid[]
language sql as $$
  select coalesce(array_agg((item ->> 'id')::uuid order by ord), '{}')
  from jsonb_array_elements(p_result -> 'items') with ordinality as t(item, ord)
$$;

-- True when `p_sql` raises SQLSTATE 22023 (invalid_parameter_value).
create function pg_temp.raises_invalid(p_sql text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when sqlstate '22023' then
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------

-- handle_new_user() creates the matching public.users rows.
insert into auth.users (id, email, raw_user_meta_data) values
  ('5141a000-0000-4000-8000-00000000000a', 'supplier-a@similar-verification.invalid', '{"role":"supplier","display_name":"Northgate Vintage"}'),
  ('5141a000-0000-4000-8000-00000000000b', 'supplier-b@similar-verification.invalid', '{"role":"supplier","display_name":"Leeds Rag Co"}'),
  ('5141a000-0000-4000-8000-00000000000c', 'supplier-c@similar-verification.invalid', '{"role":"supplier","display_name":"Mersey Wholesale"}');

update public.users set supplier_verification_status = 'Verified'
where id in ('5141a000-0000-4000-8000-00000000000a', '5141a000-0000-4000-8000-00000000000b', '5141a000-0000-4000-8000-00000000000c');

-- Hide any real listings for the duration of the transaction, so results
-- are deterministic on a database that already has data. Rolled back.
update public.listings set status = 'Archived'
where id::text not like '5141a000-%' and status in ('Published', 'OutOfStock');

insert into public.listings
  (id, supplier_id, title, description, brand, category, pieces_per_bale, price, available_quantity, status, declared_grade, created_at)
values
  -- R  the reference: Carhartt jackets, supplier A
  ('5141a000-0000-4000-8000-000000000001', '5141a000-0000-4000-8000-00000000000a',
   'Carhartt Detroit jackets, mixed sizes', 'Canvas work jackets with blanket lining, brown and black.', 'Carhartt', 'Jackets & Coats', 25, 540, 3, 'Published', 'A', now() - interval '1 day'),
  -- A2 same supplier, same garment
  ('5141a000-0000-4000-8000-000000000002', '5141a000-0000-4000-8000-00000000000a',
   'Carhartt Arctic jackets', 'Quilted work jackets, insulated.', 'Carhartt', 'Jackets & Coats', 22, 575, 2, 'Published', 'A', now() - interval '2 day'),
  -- A3 same supplier, trousers
  ('5141a000-0000-4000-8000-000000000003', '5141a000-0000-4000-8000-00000000000a',
   'Dickies 874 work trousers', 'Work trousers, navy and khaki.', 'Dickies', 'Bottoms & Trousers', 40, 260, 5, 'Published', 'B', now() - interval '3 day'),
  -- A4 brand-only match (Carhartt beanies, Others): must not qualify
  ('5141a000-0000-4000-8000-000000000004', '5141a000-0000-4000-8000-00000000000a',
   'Carhartt beanies', 'Knit beanies, mixed colours.', 'Carhartt', 'Others', 60, 150, 0, 'OutOfStock', 'A', now() - interval '4 day'),
  -- A5 DRAFT and A6 ARCHIVED jackets: must never appear, never be a reference
  ('5141a000-0000-4000-8000-000000000005', '5141a000-0000-4000-8000-00000000000a',
   'Carhartt chore coats', 'Draft, must never show.', 'Carhartt', 'Jackets & Coats', 20, 610, 4, 'Draft', 'A', now() - interval '5 day'),
  ('5141a000-0000-4000-8000-000000000006', '5141a000-0000-4000-8000-00000000000a',
   'Carhartt duck jackets', 'Archived, must never show.', 'Carhartt', 'Jackets & Coats', 25, 470, 0, 'Archived', 'A', now() - interval '6 day'),
  -- B1/B2 other supplier, real alternatives
  ('5141a000-0000-4000-8000-000000000011', '5141a000-0000-4000-8000-00000000000b',
   'Wrangler denim jackets', 'Denim trucker jackets, mid wash.', 'Wrangler', 'Jackets & Coats', 30, 380, 3, 'Published', 'A', now() - interval '1 day'),
  ('5141a000-0000-4000-8000-000000000012', '5141a000-0000-4000-8000-00000000000b',
   'The North Face puffer jackets', 'Nuptse style puffer jackets, insulated.', 'The North Face', 'Jackets & Coats', 20, 720, 1, 'Published', 'B', now() - interval '2 day'),
  -- B3 same brand, different garment and category: brand alone must not qualify
  ('5141a000-0000-4000-8000-000000000013', '5141a000-0000-4000-8000-00000000000b',
   'Carhartt hooded sweatshirts', 'Heavyweight hoodies.', 'Carhartt', 'Sweatshirts & Hoodies', 30, 330, 4, 'Published', 'A', now() - interval '3 day'),
  -- C1..C4 third supplier
  ('5141a000-0000-4000-8000-000000000021', '5141a000-0000-4000-8000-00000000000c',
   'Barbour wax jackets', 'Waxed cotton jackets with lining.', 'Barbour', 'Jackets & Coats', 20, 690, 2, 'Published', 'B', now() - interval '1 day'),
  ('5141a000-0000-4000-8000-000000000022', '5141a000-0000-4000-8000-00000000000c',
   'Levis 501 jeans', 'Straight leg denim jeans.', 'Levi''s', 'Bottoms & Trousers', 40, 420, 6, 'Published', 'A', now() - interval '2 day'),
  ('5141a000-0000-4000-8000-000000000023', '5141a000-0000-4000-8000-00000000000c',
   'Mixed vintage bale', 'Assorted branded items, mixed grade.', 'Various', 'Others', 50, 200, 3, 'Published', 'C', now() - interval '3 day'),
  ('5141a000-0000-4000-8000-000000000024', '5141a000-0000-4000-8000-00000000000c',
   'Workwear chore jackets', 'Canvas chore jackets, French workwear.', 'Unbranded', 'Jackets & Coats', 25, 450, 0, 'OutOfStock', 'B', now() - interval '4 day'),
  -- Q1/Q2 share only a quantity multiplier ("50x") in the title plus
  -- description words: different category and garment, so not similar
  -- (migration 20261019130000 re-applies the quantity-term exclusion).
  ('5141a000-0000-4000-8000-000000000031', '5141a000-0000-4000-8000-00000000000b',
   'Nike tees 50x', 'Summer festival colours.', 'Nike', 'Shirts & T-Shirts', 50, 300, 3, 'Published', 'A', now() - interval '5 day'),
  ('5141a000-0000-4000-8000-000000000032', '5141a000-0000-4000-8000-00000000000c',
   'Puma caps 50x', 'Summer festival colours.', 'Puma', 'Others', 50, 200, 3, 'Published', 'A', now() - interval '6 day');

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  supplier_a uuid := '5141a000-0000-4000-8000-00000000000a';
  ref uuid := '5141a000-0000-4000-8000-000000000001';
  a2 uuid := '5141a000-0000-4000-8000-000000000002';
  a3 uuid := '5141a000-0000-4000-8000-000000000003';
  a4 uuid := '5141a000-0000-4000-8000-000000000004';
  a5 uuid := '5141a000-0000-4000-8000-000000000005';
  a6 uuid := '5141a000-0000-4000-8000-000000000006';
  b3 uuid := '5141a000-0000-4000-8000-000000000013';
  c2 uuid := '5141a000-0000-4000-8000-000000000022';
  c3 uuid := '5141a000-0000-4000-8000-000000000023';
  r jsonb;
  r2 jsonb;
  v_ids uuid[];
  v_keys text[];
begin
  -- ===== Results for the jackets reference =====
  r := pg_temp.similar('anon', null, ref, 10);
  v_ids := pg_temp.ids(r);
  raise notice 'jackets reference -> %', (select string_agg(i ->> 'title', ' | ' order by o) from jsonb_array_elements(r -> 'items') with ordinality t(i, o));
  perform pg_temp.check(r -> 'reference' ->> 'id' = ref::text and r -> 'reference' ->> 'title' = 'Carhartt Detroit jackets, mixed sizes', 'reference id and title are returned');
  perform pg_temp.check(not (ref = any(v_ids)), 'the reference is never one of its own results');
  perform pg_temp.check(not (a5 = any(v_ids)) and not (a6 = any(v_ids)), 'Draft and Archived listings never appear');
  perform pg_temp.check(
    (select bool_and(i ->> 'status' in ('Published', 'OutOfStock')) from jsonb_array_elements(r -> 'items') i),
    'every result is Published or OutOfStock');
  perform pg_temp.check(not (a4 = any(v_ids)) and not (b3 = any(v_ids)), 'same brand alone (beanies, hoodies) does not qualify');
  perform pg_temp.check(cardinality(v_ids) = 5 and (r ->> 'total')::int = 5, 'five jacket listings qualify (no padding with weak matches)');
  perform pg_temp.check(a2 = any(v_ids), 'a same-supplier jacket still qualifies');

  -- ===== Supplier diversity =====
  perform pg_temp.check(
    (select count(distinct l.supplier_id) from public.listings l where l.id = any(v_ids[1:2])) = 2
      and not exists (select 1 from public.listings l where l.id = any(v_ids[1:2]) and l.supplier_id = supplier_a),
    'the top two come from two different suppliers, neither the reference''s own');
  perform pg_temp.check(
    (select count(distinct l.supplier_id) from public.listings l where l.id = any(v_ids[1:4])) = 3,
    'the first four cover all three suppliers');
  perform pg_temp.check(
    (select bool_and(s >= coalesce(next_s, s))
     from (select (i ->> 'similarity')::numeric as s,
                  lead((i ->> 'similarity')::numeric) over (order by o) as next_s
           from jsonb_array_elements(r -> 'items') with ordinality t(i, o)) as ordered),
    'results are ordered by similarity, highest first');

  -- ===== Other references =====
  r := pg_temp.similar('anon', null, c2, 10);
  perform pg_temp.check(pg_temp.ids(r) = array[a3], 'jeans -> only the trousers in the same category (denim jackets are not similar enough)');
  r := pg_temp.similar('anon', null, '5141a000-0000-4000-8000-000000000031', 10);
  perform pg_temp.check(not ('5141a000-0000-4000-8000-000000000032'::uuid = any(pg_temp.ids(r))),
    'a shared quantity multiplier ("50x") is not a title match: caps are not similar to tees');
  r := pg_temp.similar('anon', null, c3, 10);
  perform pg_temp.check(r -> 'reference' is not null and (r ->> 'total')::int = 0 and jsonb_array_length(r -> 'items') = 0,
    'a generic "Others" bale has no similar items (empty, not padded)');

  -- ===== Unavailable references =====
  foreach ref in array array[a5, a6, '5141a000-0000-4000-8000-0000000000ff'::uuid] loop
    r := pg_temp.similar('anon', null, ref);
    perform pg_temp.check(r -> 'reference' = 'null'::jsonb and (r ->> 'total')::int = 0 and jsonb_array_length(r -> 'items') = 0,
      format('Draft / Archived / missing reference %s returns reference null and no items', ref));
  end loop;
  r := pg_temp.similar('authenticated', supplier_a, a5);
  perform pg_temp.check(r -> 'reference' = 'null'::jsonb, 'the owning supplier''s own Draft is not a reference either');
  ref := '5141a000-0000-4000-8000-000000000001';
  r := pg_temp.similar('anon', null, null);
  perform pg_temp.check(r -> 'reference' = 'null'::jsonb, 'a NULL id returns reference null');

  -- ===== Same results for any role =====
  perform pg_temp.check(
    pg_temp.ids(pg_temp.similar('authenticated', supplier_a, ref, 10)) = pg_temp.ids(pg_temp.similar('anon', null, ref, 10)),
    'the owning supplier sees the same public results as anon');

  -- ===== Pagination =====
  r := pg_temp.similar('anon', null, ref, 2, 0);
  r2 := pg_temp.similar('anon', null, ref, 2, 2);
  perform pg_temp.check(pg_temp.ids(r) || pg_temp.ids(r2) = (pg_temp.ids(pg_temp.similar('anon', null, ref, 10)))[1:4],
    'pages concatenate to the same order (stable pagination)');
  perform pg_temp.check((r ->> 'total')::int = 5 and (r2 ->> 'total')::int = 5, 'total is the same on every page');
  r := pg_temp.similar('anon', null, ref, 4, 8);
  perform pg_temp.check((r ->> 'total')::int = 5 and jsonb_array_length(r -> 'items') = 0, 'past the end: no items, total still known');

  -- ===== Bounds =====
  perform pg_temp.check(pg_temp.raises_invalid(format('select public.similar_listings(%L, 0)', ref)), 'limit 0 is rejected');
  perform pg_temp.check(pg_temp.raises_invalid(format('select public.similar_listings(%L, 51)', ref)), 'limit 51 is rejected');
  perform pg_temp.check(pg_temp.raises_invalid(format('select public.similar_listings(%L, 4, -1)', ref)), 'offset -1 is rejected');
  perform pg_temp.check(pg_temp.raises_invalid(format('select public.similar_listings(%L, 4, 1001)', ref)), 'offset 1001 is rejected');

  -- ===== Only public fields =====
  r := pg_temp.similar('anon', null, ref, 1);
  select array_agg(k order by k) into v_keys from jsonb_object_keys(r -> 'items' -> 0) k;
  perform pg_temp.check(v_keys = array['available_quantity', 'brand', 'category', 'created_at', 'declared_grade', 'id',
    'pieces_per_bale', 'price', 'similarity', 'status', 'supplier_display_name', 'title'],
    'items carry only public fields (no supplier_id, description or search columns)');
  perform pg_temp.check(r -> 'items' -> 0 ->> 'supplier_display_name' is not null, 'supplier display name is filled in for anon');

  raise notice 'ALL SIMILAR LISTINGS CHECKS PASSED';
end;
$$;

rollback;
