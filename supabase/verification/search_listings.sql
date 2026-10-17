-- Verification script for public.search_listings()
-- (migrations 20261015214210_listing_search_sql.sql,
-- 20261016120000_brand_constrained_search.sql,
-- 20261017120000_supplier_directory.sql, which added p_supplier_id (its
-- checks are in supabase/verification/search_suppliers.sql), and
-- 20261019120000_curated_brand_discovery.sql, which added p_brands (its
-- checks are in supabase/verification/curated_brands.sql))
--
-- Repeatable and self-cleaning: everything runs in one transaction that
-- is rolled back at the end, so no test rows remain. Plain SQL (no psql
-- meta-commands), so it runs in psql or the Supabase SQL editor:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/search_listings.sql
--
-- Run it as the database owner role (`postgres`). Searches are executed
-- as the real `anon` / `authenticated` roles with JWT claims set, so RLS
-- and execute grants are exercised exactly as PostgREST would.
--
-- The file is pure ASCII (curly apostrophes are written as E'\u2019'
-- escapes), so it behaves the same whatever the client encoding.
--
-- Every check raises an exception on failure (aborting the transaction)
-- and a NOTICE "ok: ..." on success. The last NOTICE is
-- "ALL SEARCH CHECKS PASSED". Query plans are printed as NOTICEs too.
--
-- Test ids use the prefix 5ea4c000-... and test users use
-- @search-verification.invalid emails, so they cannot collide with real data.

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

-- Runs search_listings as a given role (anon / authenticated) and user.
create function pg_temp.search(
  p_role text,
  p_sub uuid,
  p_query text default null,
  p_category text default null,
  p_grade text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_in_stock_only boolean default false,
  p_sort text default 'relevance',
  p_limit integer default 24,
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
  begin
    v_result := public.search_listings(
      p_query => p_query, p_category => p_category, p_grade => p_grade,
      p_min_price => p_min_price, p_max_price => p_max_price,
      p_in_stock_only => p_in_stock_only, p_sort => p_sort,
      p_limit => p_limit, p_offset => p_offset);
  exception when others then
    -- Report who the search actually ran as, so a failure explains itself.
    raise exception 'search as % failed: % (SQLSTATE %); session_user=%, current_user=%, can_select_listings=%',
      p_role, sqlerrm, sqlstate, session_user, current_user,
      has_table_privilege(current_user, 'public.listings', 'select');
  end;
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
  ('5ea4c000-0000-4000-8000-00000000000a', 'supplier-a@search-verification.invalid', '{"role":"supplier","display_name":"Vault A"}'),
  ('5ea4c000-0000-4000-8000-00000000000b', 'supplier-b@search-verification.invalid', '{"role":"supplier","display_name":"Vault B"}'),
  ('5ea4c000-0000-4000-8000-00000000000c', 'reseller@search-verification.invalid',   '{"role":"reseller","display_name":"Reseller"}');

update public.users set supplier_verification_status = 'Verified'
where id in ('5ea4c000-0000-4000-8000-00000000000a', '5ea4c000-0000-4000-8000-00000000000b');

-- Hide any real listings for the duration of the transaction, so results
-- are deterministic on a database that already has data. Rolled back.
update public.listings set status = 'Archived'
where id::text not like '5ea4c000-%' and status in ('Published', 'OutOfStock');

insert into public.listings
  (id, supplier_id, title, description, brand, category, pieces_per_bale, price, available_quantity, status, declared_grade, created_at)
values
  -- L1 exact brand, in stock
  ('5ea4c000-0000-4000-8000-000000000001', '5ea4c000-0000-4000-8000-00000000000a',
   'Levi''s 501 Denim Jeans Bale', 'Mixed washes, waist 28-36.', 'Levi''s', 'Bottoms & Trousers', 50, 450.00, 5, 'Published', 'A', '2026-10-01T10:00:00Z'),
  -- L2 full-text via description ("trucker jackets")
  ('5ea4c000-0000-4000-8000-000000000002', '5ea4c000-0000-4000-8000-00000000000b',
   'Mixed Denim Jackets', 'Classic trucker jackets from the 90s.', 'Wrangler', 'Jackets & Coats', 30, 300.00, 3, 'Published', 'B', '2026-10-02T10:00:00Z'),
  -- L3 same brand with a curly apostrophe, OUT OF STOCK
  ('5ea4c000-0000-4000-8000-000000000003', '5ea4c000-0000-4000-8000-00000000000a',
   'Levi''s Trucker Jackets', null, E'Levi\u2019s', 'Jackets & Coats', 25, 520.00, 0, 'OutOfStock', 'A', '2026-10-03T10:00:00Z'),
  -- L4 / L5 brand spacing variants
  ('5ea4c000-0000-4000-8000-000000000004', '5ea4c000-0000-4000-8000-00000000000b',
   'Polo Shirts Bundle', null, 'Tommy Hilfiger', 'Shirts & T-Shirts', 80, 200.00, 10, 'Published', 'A', '2026-10-04T10:00:00Z'),
  ('5ea4c000-0000-4000-8000-000000000005', '5ea4c000-0000-4000-8000-00000000000b',
   'Branded Sweatshirts Mix', null, 'TommyHilfiger', 'Sweatshirts & Hoodies', 40, 150.00, 2, 'Published', 'B', '2026-10-05T10:00:00Z'),
  -- L6 DRAFT and L7 ARCHIVED, both owned by supplier A: must never appear
  ('5ea4c000-0000-4000-8000-000000000006', '5ea4c000-0000-4000-8000-00000000000a',
   'Levi''s Secret Draft Bale', 'unreleased', 'Levi''s', 'Bottoms & Trousers', 10, 100.00, 9, 'Draft', 'A', '2026-10-06T10:00:00Z'),
  ('5ea4c000-0000-4000-8000-000000000007', '5ea4c000-0000-4000-8000-00000000000a',
   'Levi''s Archived Bale', 'retired', 'Levi''s', 'Bottoms & Trousers', 10, 100.00, 9, 'Archived', 'A', '2026-10-07T10:00:00Z'),
  -- L8 typo target, grade C, description-only word "canvas"
  ('5ea4c000-0000-4000-8000-000000000008', '5ea4c000-0000-4000-8000-00000000000b',
   'Carhartt Workwear Jackets', 'Heavy duck canvas.', 'Carhartt', 'Jackets & Coats', 20, 600.00, 1, 'Published', 'C', '2026-10-08T10:00:00Z'),
  -- L9 cheaper jacket that matches "jackets" only via its description (tier 2)
  ('5ea4c000-0000-4000-8000-000000000009', '5ea4c000-0000-4000-8000-00000000000b',
   'Nike Windbreakers', 'Lightweight jackets, assorted colours.', 'Nike', 'Jackets & Coats', 35, 250.00, 4, 'Published', 'B', '2026-10-09T10:00:00Z'),
  -- L10 category-only match ("knitwear"), in stock
  ('5ea4c000-0000-4000-8000-000000000010', '5ea4c000-0000-4000-8000-00000000000a',
   'Winter Jumpers Lot', 'Wool and acrylic.', 'Ralph Lauren', 'Fleeces & Knitwears', 45, 380.00, 6, 'Published', 'A', '2026-10-10T10:00:00Z');

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  anon_ uuid := null;
  supplier_a uuid := '5ea4c000-0000-4000-8000-00000000000a';
  reseller uuid := '5ea4c000-0000-4000-8000-00000000000c';
  l1 uuid := '5ea4c000-0000-4000-8000-000000000001';
  l2 uuid := '5ea4c000-0000-4000-8000-000000000002';
  l3 uuid := '5ea4c000-0000-4000-8000-000000000003';
  l4 uuid := '5ea4c000-0000-4000-8000-000000000004';
  l5 uuid := '5ea4c000-0000-4000-8000-000000000005';
  l6 uuid := '5ea4c000-0000-4000-8000-000000000006';
  l7 uuid := '5ea4c000-0000-4000-8000-000000000007';
  l8 uuid := '5ea4c000-0000-4000-8000-000000000008';
  l10 uuid := '5ea4c000-0000-4000-8000-000000000010';
  r jsonb;
  r2 jsonb;
  q text;
  v_count integer;
  v_keys text[];
  v_ids uuid[];
begin
  -- ===== Normalization =====
  perform pg_temp.check(public.search_normalize(E'  LEVI\u2019S  ') = 'levis', 'normalize: curly apostrophe, case, whitespace');
  perform pg_temp.check(public.search_normalize('Fleeces & Knitwears') = 'fleeces knitwears', 'normalize: & becomes a space');
  perform pg_temp.check(public.search_normalize('Dolce&Gabbana') = 'dolce gabbana', 'normalize: punctuation between words');
  perform pg_temp.check(public.search_normalize('!!!') is null and public.search_normalize(null) is null, 'normalize: nothing searchable -> NULL');
  perform pg_temp.check(
    (select search_brand_compact from public.listings where id = l5) = (select search_brand_compact from public.listings where id = l4),
    'generated column: brand spacing variants share a compact form');

  -- ===== Exact brand + normalized variations =====
  r := pg_temp.search('anon', anon_, 'levis');
  perform pg_temp.check(pg_temp.ids(r) = array[l1, l3], 'exact brand "levis": L1 (in stock) then L3 (out of stock), nothing else');
  perform pg_temp.check((r -> 'items' -> 0 ->> 'match_tier')::int = 3 and (r -> 'items' -> 1 ->> 'match_tier')::int = 3, 'exact brand matches are tier 3');
  foreach q in array array['LEVI''S', E'levi\u2019s', '  Levi''s  ', 'Levi`s', E'LEVI\u2018S'] loop
    perform pg_temp.check(pg_temp.ids(pg_temp.search('anon', anon_, q)) = array[l1, l3], format('brand variant %L gives the same result as "levis"', q));
  end loop;
  foreach q in array array['tommy hilfiger', 'TommyHilfiger', 'tommy-hilfiger'] loop
    r := pg_temp.search('anon', anon_, q);
    perform pg_temp.check(pg_temp.ids(r) @> array[l4, l5] and (select bool_and((i ->> 'match_tier')::int = 3) from jsonb_array_elements(r -> 'items') i where (i ->> 'id')::uuid in (l4, l5)),
      format('brand spacing variant %L matches both Tommy Hilfiger listings at tier 3', q));
  end loop;

  -- ===== Exact title =====
  r := pg_temp.search('anon', anon_, 'Mixed Denim Jackets');
  perform pg_temp.check((r -> 'items' -> 0 ->> 'id')::uuid = l2 and (r -> 'items' -> 0 ->> 'match_tier')::int = 3, 'exact title ranks first at tier 3');

  -- ===== Full-text =====
  r := pg_temp.search('anon', anon_, 'canvas');
  perform pg_temp.check(pg_temp.ids(r) = array[l8] and (r -> 'items' -> 0 ->> 'match_tier')::int = 2, 'description word "canvas": full-text, tier 2');
  r := pg_temp.search('anon', anon_, 'classic trucker');
  perform pg_temp.check(pg_temp.ids(r) @> array[l2], 'multiword description match "classic trucker"');
  r := pg_temp.search('anon', anon_, 'knitwear');
  perform pg_temp.check(pg_temp.ids(r) = array[l10] and (r -> 'items' -> 0 ->> 'match_tier')::int = 2, 'category word "knitwear" (stemmed) matches via full-text');
  r := pg_temp.search('anon', anon_, 'windbre');
  perform pg_temp.check(pg_temp.ids(r) @> array['5ea4c000-0000-4000-8000-000000000009'::uuid], 'prefix on the last word ("windbre") matches (type-ahead)');

  -- ===== Typo tolerance =====
  r := pg_temp.search('anon', anon_, 'carhrtt');
  perform pg_temp.check(pg_temp.ids(r) = array[l8] and (r -> 'items' -> 0 ->> 'match_tier')::int = 1, 'typo "carhrtt" finds Carhartt at tier 1');
  r := pg_temp.search('anon', anon_, 'wranglr');
  perform pg_temp.check(pg_temp.ids(r) @> array[l2], 'typo "wranglr" finds Wrangler');
  r := pg_temp.search('anon', anon_, 'zz');
  perform pg_temp.check((r ->> 'total')::int = 0, 'two-character nonsense matches nothing (no typo tier under 3 chars)');

  -- ===== Ranking and duplicates =====
  r := pg_temp.search('anon', anon_, 'trucker jackets');
  perform pg_temp.check((r -> 'items' -> 0 ->> 'id')::uuid = l3 and (r -> 'items' -> 0 ->> 'match_tier')::int = 3,
    'strong title match (L3, out of stock) ranks above full-text match (L2, in stock)');
  perform pg_temp.check(
    (select bool_and(a.tier >= b.tier) from (
       select (i ->> 'match_tier')::int as tier, ord from jsonb_array_elements(r -> 'items') with ordinality t(i, ord)) a
     join (select (i ->> 'match_tier')::int as tier, ord from jsonb_array_elements(r -> 'items') with ordinality t(i, ord)) b
       on b.ord = a.ord + 1),
    'relevance order: match tier never increases down the list');
  foreach q in array array['levis', 'jackets', 'denim', 'levis jackets', 'tommy'] loop
    r := pg_temp.search('anon', anon_, q, p_limit => 50);
    perform pg_temp.check(
      (select count(*) = count(distinct i ->> 'id') from jsonb_array_elements(r -> 'items') i)
      and jsonb_array_length(r -> 'items') = (r ->> 'total')::int,
      format('no duplicates for %L and total equals rows returned', q));
  end loop;

  -- ===== Visibility / unauthorized access =====
  foreach q in array array['secret draft', 'archived', 'unreleased', 'retired', 'levis'] loop
    perform pg_temp.check(not (pg_temp.ids(pg_temp.search('anon', anon_, q)) && array[l6, l7]), format('anon: %L never returns the draft/archived listings', q));
    perform pg_temp.check(not (pg_temp.ids(pg_temp.search('authenticated', reseller, q)) && array[l6, l7]), format('reseller: %L never returns the draft/archived listings', q));
    perform pg_temp.check(not (pg_temp.ids(pg_temp.search('authenticated', supplier_a, q)) && array[l6, l7]), format('owning supplier: %L never returns their own draft/archived listings', q));
  end loop;
  r := pg_temp.search('authenticated', supplier_a, null, p_limit => 50);
  perform pg_temp.check(not (pg_temp.ids(r) && array[l6, l7]) and (r ->> 'total')::int = 8, 'owning supplier, no query: 8 public listings, no draft/archived');
  perform pg_temp.check((select bool_and(i ->> 'status' in ('Published', 'OutOfStock')) from jsonb_array_elements(r -> 'items') i), 'every returned status is Published or OutOfStock');

  -- Sanity: RLS alone WOULD show supplier A their draft (why the explicit filter matters).
  perform set_config('request.jwt.claim.sub', supplier_a::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_count from public.listings where id in (l6, l7);
  perform set_config('role', 'none', true);
  perform pg_temp.check(v_count = 2, 'sanity: RLS lets the owner read their draft/archived rows directly (so the function must filter explicitly)');

  -- Returned fields: only the intended public ones.
  r := pg_temp.search('anon', anon_, 'levis');
  select array_agg(k order by k) into v_keys from jsonb_object_keys(r -> 'items' -> 0) k;
  perform pg_temp.check(v_keys = array['available_quantity','brand','category','created_at','declared_grade','id','match_tier','pieces_per_bale','price','relevance','status','supplier_display_name','title'],
    'items expose only the intended public fields (no supplier_id, description or search_* columns)');
  perform pg_temp.check(r -> 'items' -> 0 ->> 'supplier_display_name' = 'Vault A', 'supplier display name is included');
  select array_agg(k order by k) into v_keys from jsonb_object_keys(r) k;
  perform pg_temp.check(v_keys = array['interpretation','items','limit','offset','scope','total'], 'envelope is {interpretation, items, limit, offset, scope, total}');

  -- Privileges and function settings.
  perform pg_temp.check(has_function_privilege('anon', 'public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer,text,uuid,text[])', 'execute'), 'anon may execute search_listings');
  perform pg_temp.check(has_function_privilege('authenticated', 'public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer,text,uuid,text[])', 'execute'), 'authenticated may execute search_listings');
  perform pg_temp.check(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
    where p.oid = 'public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer,text,uuid,text[])'::regprocedure
      and a.grantee = 0), 'PUBLIC has no execute grant on search_listings');
  perform pg_temp.check(to_regprocedure('public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer)') is null,
    'the old 9-argument search_listings overload is gone');
  perform pg_temp.check(to_regprocedure('public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer,text)') is null,
    'the old 10-argument search_listings overload is gone (20261017120000 added p_supplier_id)');
  perform pg_temp.check(to_regprocedure('public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer,text,uuid)') is null,
    'the old 11-argument search_listings overload is gone (20261019120000 added p_brands)');
  perform pg_temp.check((select not prosecdef and provolatile = 's' and 'search_path=""' = any(proconfig)
    from pg_proc where oid = 'public.search_listings(text,text,text,numeric,numeric,boolean,text,integer,integer,text,uuid,text[])'::regprocedure),
    'search_listings is SECURITY INVOKER, STABLE, with an empty search_path');

  -- A verified supplier can still insert (generated columns call search_normalize as that role).
  perform set_config('request.jwt.claim.sub', supplier_a::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.listings (supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
  values (supplier_a, 'Insert Check', 'Insert Brand', 'Others', 1, 1, 1, 'Draft');
  perform set_config('role', 'none', true);
  perform pg_temp.check((select search_brand = 'insert brand' from public.listings where title = 'Insert Check'), 'supplier insert works and fills the generated search columns');

  -- ===== Filters =====
  r := pg_temp.search('anon', anon_, 'jackets', p_category => 'Jackets & Coats', p_limit => 50);
  perform pg_temp.check((r ->> 'total')::int > 0 and (select bool_and(i ->> 'category' = 'Jackets & Coats') from jsonb_array_elements(r -> 'items') i), 'category filter');
  r := pg_temp.search('anon', anon_, null, p_grade => 'C');
  perform pg_temp.check(pg_temp.ids(r) = array[l8], 'grade filter (C)');
  r := pg_temp.search('anon', anon_, null, p_min_price => 200, p_max_price => 300, p_limit => 50);
  perform pg_temp.check((r ->> 'total')::int = 3 and (select bool_and((i ->> 'price')::numeric between 200 and 300) from jsonb_array_elements(r -> 'items') i), 'price range filter (inclusive)');
  r := pg_temp.search('anon', anon_, 'levis', p_in_stock_only => true);
  perform pg_temp.check(pg_temp.ids(r) = array[l1], 'in-stock filter removes the out-of-stock match');
  r := pg_temp.search('anon', anon_, 'jackets', p_in_stock_only => true, p_limit => 1);
  perform pg_temp.check((r ->> 'total')::int = 3 and jsonb_array_length(r -> 'items') = 1, 'filters apply before pagination: total counts filtered matches, page holds 1');
  r := pg_temp.search('anon', anon_, 'levis', p_category => 'Shorts');
  perform pg_temp.check((r ->> 'total')::int = 0 and r -> 'items' = '[]'::jsonb, 'filters that exclude everything give total 0 and []');

  -- ===== Sorting =====
  r := pg_temp.search('anon', anon_, 'jackets', p_sort => 'price_asc', p_limit => 50);
  perform pg_temp.check(
    (select array_agg((i ->> 'price')::numeric order by ord) = array_agg((i ->> 'price')::numeric order by (i ->> 'price')::numeric, ord)
     from jsonb_array_elements(r -> 'items') with ordinality t(i, ord))
    and (select count(distinct i ->> 'match_tier') > 1 from jsonb_array_elements(r -> 'items') i),
    'price_asc sorts across all matches, mixing tiers');
  r := pg_temp.search('anon', anon_, 'jackets', p_sort => 'price_desc', p_limit => 50);
  perform pg_temp.check(
    (select array_agg((i ->> 'price')::numeric order by ord) = array_agg((i ->> 'price')::numeric order by (i ->> 'price')::numeric desc, ord)
     from jsonb_array_elements(r -> 'items') with ordinality t(i, ord)), 'price_desc sorts across all matches');
  r := pg_temp.search('anon', anon_, 'jackets', p_sort => 'newest', p_limit => 50);
  perform pg_temp.check(
    (select array_agg((i ->> 'created_at')::timestamptz order by ord) = array_agg((i ->> 'created_at')::timestamptz order by (i ->> 'created_at')::timestamptz desc, ord)
     from jsonb_array_elements(r -> 'items') with ordinality t(i, ord)), 'newest sorts across all matches');
  r := pg_temp.search('anon', anon_, null, p_limit => 50);
  perform pg_temp.check((select bool_and((i ->> 'status') = 'Published') from jsonb_array_elements(r -> 'items') with ordinality t(i, ord) where ord <= 7)
    and r -> 'items' -> 7 ->> 'status' = 'OutOfStock', 'no query, relevance: in-stock listings first, out-of-stock last');

  -- ===== Pagination =====
  r := pg_temp.search('anon', anon_, null, p_limit => 3, p_offset => 0);
  r2 := pg_temp.search('anon', anon_, null, p_limit => 3, p_offset => 3);
  v_ids := pg_temp.ids(pg_temp.search('anon', anon_, null, p_limit => 6, p_offset => 0));
  perform pg_temp.check(pg_temp.ids(r) || pg_temp.ids(r2) = v_ids and not (pg_temp.ids(r) && pg_temp.ids(r2)), 'pages 1 and 2 are disjoint and concatenate to the first 6');
  r := pg_temp.search('anon', anon_, null, p_limit => 3, p_offset => 900);
  perform pg_temp.check(r -> 'items' = '[]'::jsonb and (r ->> 'total')::int = 8, 'page past the end: empty items, total still reported');
  perform pg_temp.check((r ->> 'limit')::int = 3 and (r ->> 'offset')::int = 900, 'limit/offset echoed back');

  -- ===== Input bounds and invalid values =====
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_query => repeat('a', 101))$q$), 'query over 100 characters rejected');
  perform pg_temp.check(not pg_temp.raises_invalid($q$select public.search_listings(p_query => repeat('a', 100))$q$), 'query of exactly 100 characters accepted');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_limit => 0)$q$), 'limit 0 rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_limit => 51)$q$), 'limit 51 rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_limit => null)$q$), 'null limit rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_offset => -1)$q$), 'negative offset rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_offset => 1001)$q$), 'offset over 1000 rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_sort => 'id; drop table public.listings')$q$), 'unknown sort rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_grade => 'Z')$q$), 'unknown grade rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_min_price => -1)$q$), 'negative price rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_min_price => 500, p_max_price => 100)$q$), 'min price above max rejected');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_category => repeat('x', 61))$q$), 'over-long category rejected');
  perform pg_temp.check((pg_temp.search('anon', anon_, null, p_category => 'Not A Category') ->> 'total')::int = 0, 'unknown category is just no matches');
  foreach q in array array['''; drop table public.listings; --', 'a & b | !c', '(x:* <-> y)', '%_\', 'levis'' or ''1''=''1'] loop
    r := pg_temp.search('anon', anon_, q);
    perform pg_temp.check(r ? 'total', format('hostile/syntax-like query %L runs as plain text', q));
  end loop;
  perform pg_temp.check(to_regclass('public.listings') is not null, 'listings table still exists');
  perform pg_temp.check((pg_temp.search('anon', anon_, '!!!') ->> 'total')::int = 0, 'punctuation-only query matches nothing (not everything)');
  perform pg_temp.check((pg_temp.search('anon', anon_, '   ') ->> 'total')::int = 8, 'blank query behaves like no query (filter-only browse)');
  perform pg_temp.check(pg_temp.search('anon', anon_, 'the and of') ? 'total', 'stopword-only query does not error');

  -- ===== Indexes =====
  perform pg_temp.check((select extnamespace::regnamespace::text = 'extensions' from pg_extension where extname = 'pg_trgm'), 'pg_trgm installed in the extensions schema');
  select count(*) into v_count from pg_indexes
  where schemaname = 'public' and tablename = 'listings' and indexname in (
    'listings_search_document_idx', 'listings_search_title_trgm_idx', 'listings_search_brand_trgm_idx',
    'listings_search_brand_compact_idx', 'listings_status_created_at_idx', 'listings_status_price_idx');
  perform pg_temp.check(v_count = 6, 'all six search indexes exist');

  raise notice 'ALL SEARCH CHECKS PASSED';
end;
$$;

-- ---------------------------------------------------------------------------
-- Brand-constrained search (20261016120000): brand words are matched only
-- against the brand field; other-brand products are alternatives, never
-- direct matches.
-- ---------------------------------------------------------------------------

insert into public.listings
  (id, supplier_id, title, description, brand, category, pieces_per_bale, price, available_quantity, status, declared_grade, created_at)
values
  ('5ea4c000-0000-4000-8000-0000000000b1', '5ea4c000-0000-4000-8000-00000000000b',
   'Christmas Sweaters Mix', 'Festive knitted jumpers', 'Festive Knits', 'Fleeces & Knitwears', 30, 220.00, 6, 'Published', 'B', '2026-10-11T10:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b2', '5ea4c000-0000-4000-8000-00000000000b',
   'Holiday Christmas Sweater Bale', 'Novelty xmas sweaters in the style of Levi''s', 'Yuletide Co', 'Fleeces & Knitwears', 30, 240.00, 4, 'Published', 'B', '2026-10-11T11:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b3', '5ea4c000-0000-4000-8000-00000000000b',
   'Nike Hoodies Mix', 'Pullover hoodies, assorted colours', 'Nike', 'Sweatshirts & Hoodies', 30, 300.00, 5, 'Published', 'A', '2026-10-11T12:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b4', '5ea4c000-0000-4000-8000-00000000000b',
   'Wool Sweater Bale', 'Mixed wool sweaters', 'Unbranded', 'Fleeces & Knitwears', 30, 150.00, 7, 'Published', 'C', '2026-10-11T13:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b5', '5ea4c000-0000-4000-8000-00000000000b',
   'Champion Sweatshirts', 'Crew neck sweatshirts', 'Champion', 'Sweatshirts & Hoodies', 30, 200.00, 8, 'Published', 'B', '2026-10-11T14:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b6', '5ea4c000-0000-4000-8000-00000000000a',
   'Puma Hoodie Draft', 'unreleased', 'Puma', 'Sweatshirts & Hoodies', 30, 100.00, 9, 'Draft', 'A', '2026-10-11T15:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b7', '5ea4c000-0000-4000-8000-00000000000a',
   'Ralph Lauren Knitwear Lot', 'Cable-knit cotton sweaters, crew neck', 'Ralph Lauren', 'Fleeces & Knitwears', 30, 380.00, 6, 'Published', 'A', '2026-10-11T16:00:00Z'),
  ('5ea4c000-0000-4000-8000-0000000000b8', '5ea4c000-0000-4000-8000-00000000000b',
   'Adidas Hoodies', 'Hooded tops', 'Adidas', 'Sweatshirts & Hoodies', 30, 260.00, 0, 'OutOfStock', 'B', '2026-10-11T17:00:00Z');

-- Distinct normalized brands of a result (so straight and curly apostrophes agree).
create function pg_temp.brands(p_result jsonb) returns text[]
language sql as $$
  select coalesce(array_agg(distinct public.search_normalize(item ->> 'brand')), '{}') from jsonb_array_elements(p_result -> 'items') as t(item)
$$;

create function pg_temp.pos(p_result jsonb, p_id uuid) returns integer
language sql as $$
  select ord::integer from jsonb_array_elements(p_result -> 'items') with ordinality as t(item, ord) where (item ->> 'id')::uuid = p_id
$$;

do $$
declare
  anon_ uuid := null;
  supplier_a uuid := '5ea4c000-0000-4000-8000-00000000000a';
  xmas uuid := '5ea4c000-0000-4000-8000-0000000000b1';
  holiday uuid := '5ea4c000-0000-4000-8000-0000000000b2';
  nike_hoodies uuid := '5ea4c000-0000-4000-8000-0000000000b3';
  wool uuid := '5ea4c000-0000-4000-8000-0000000000b4';
  sweatshirts uuid := '5ea4c000-0000-4000-8000-0000000000b5';
  puma_draft uuid := '5ea4c000-0000-4000-8000-0000000000b6';
  ralph uuid := '5ea4c000-0000-4000-8000-0000000000b7';
  adidas uuid := '5ea4c000-0000-4000-8000-0000000000b8';
  r jsonb;
  a jsonb;
  q text;
begin
  -- 1. Puma hoodies: no direct matches; hoodies only as labelled alternatives.
  foreach q in array array['Puma hoodies', 'puma hoodie', 'PUMA Hoodies!'] loop
    r := pg_temp.search('anon', anon_, q);
    perform pg_temp.check((r ->> 'total')::int = 0 and r ->> 'scope' = 'direct', format('%L: no direct matches (Nike/Adidas hoodies are not Puma)', q));
    a := public.search_listings(p_query => q, p_scope => 'alternatives', p_limit => 50);
    perform pg_temp.check(a ->> 'scope' = 'alternatives' and pg_temp.ids(a) @> array[nike_hoodies], format('%L: Nike hoodies offered as alternatives', q));
    perform pg_temp.check(a -> 'interpretation' -> 'unmatched_terms' = '["puma"]'::jsonb and a -> 'interpretation' ->> 'relaxed_terms' like 'hood%',
      format('%L: alternatives explain that "puma" matched nothing and what was matched instead', q));
  end loop;
  -- A Draft Puma listing neither appears nor makes "puma" a recognized brand, even for its owner.
  r := pg_temp.search('authenticated', supplier_a, 'Puma hoodies');
  perform pg_temp.check((r ->> 'total')::int = 0 and r -> 'interpretation' ->> 'brand' is null, 'owner of a Draft Puma listing: still no Puma brand, no direct match');
  perform pg_temp.check(not (pg_temp.ids(public.search_listings(p_query => 'Puma hoodies', p_scope => 'alternatives', p_limit => 50)) && array[puma_draft]), 'Draft listing never appears as an alternative');

  -- 2. Levi's sweaters: Levi's recognized; other brands' sweaters only as alternatives.
  foreach q in array array['Levi''s sweaters', 'levis sweater', 'LEVI' || chr(8217) || 'S SWEATERS', 'levi sweaters'] loop
    r := pg_temp.search('anon', anon_, q);
    perform pg_temp.check((r ->> 'total')::int = 0 and public.search_normalize(r -> 'interpretation' ->> 'brand') = 'levis', format('%L: Levi''s recognized, no direct matches', q));
    a := public.search_listings(p_query => q, p_scope => 'alternatives', p_limit => 50);
    perform pg_temp.check(pg_temp.ids(a) @> array[xmas, holiday, wool, ralph] and not ('levis' = any(pg_temp.brands(a))),
      format('%L: alternatives are other brands'' sweaters only', q));
  end loop;

  -- 3. A real brand + product match is a direct match, with only that brand.
  r := pg_temp.search('anon', anon_, 'nike hoodies');
  perform pg_temp.check(pg_temp.ids(r) = array[nike_hoodies] and pg_temp.brands(r) = array['nike'], 'nike hoodies: the Nike hoodie is a direct match, no other brand mixed in');
  r := pg_temp.search('anon', anon_, 'ralph lauren sweaters');
  perform pg_temp.check(pg_temp.ids(r) = array[ralph], 'ralph lauren sweaters: direct match via the description');
  r := pg_temp.search('anon', anon_, 'nikes hoodie');
  perform pg_temp.check(pg_temp.ids(r) = array[nike_hoodies], 'brand plural/possessive variants ("nikes") still name the brand');
  a := public.search_listings(p_query => 'nike hoodies', p_scope => 'alternatives', p_limit => 50);
  perform pg_temp.check(not ('nike' = any(pg_temp.brands(a))), 'alternatives for a brand query never include that brand (no mixing)');

  -- 4. General hoodie search: every brand's hoodies are discoverable.
  r := pg_temp.search('anon', anon_, 'hoodie', p_limit => 50);
  perform pg_temp.check(pg_temp.ids(r) @> array[nike_hoodies, adidas], 'hoodie: Nike and Adidas hoodies both direct matches');

  -- 5/6. General sweater searches: sweaters (incl. description-only) before sweatshirts.
  foreach q in array array['sweater', 'sweaters'] loop
    r := pg_temp.search('anon', anon_, q, p_limit => 50);
    perform pg_temp.check(pg_temp.ids(r) @> array[xmas, holiday, wool, ralph], format('%L: all genuine sweaters found, including Ralph Lauren via its description', q));
    perform pg_temp.check(pg_temp.pos(r, sweatshirts) is null
      or pg_temp.pos(r, sweatshirts) > greatest(pg_temp.pos(r, xmas), pg_temp.pos(r, holiday), pg_temp.pos(r, wool), pg_temp.pos(r, ralph)),
      format('%L: sweatshirts (if shown) rank after every sweater', q));
  end loop;

  -- 7. A brand named only in a description is not the listing's brand.
  foreach q in array array['levis', 'levi', 'Levi''s'] loop
    r := pg_temp.search('anon', anon_, q, p_limit => 50);
    perform pg_temp.check(not (pg_temp.ids(r) && array[holiday]) and pg_temp.brands(r) = array['levis'], format('%L: only Levi''s-branded listings, not the sweater whose description mentions Levi''s', q));
  end loop;

  -- 9. Alternatives respect filters, eligibility, sorting and pagination.
  a := public.search_listings(p_query => 'Levi''s sweaters', p_scope => 'alternatives', p_grade => 'C');
  perform pg_temp.check(pg_temp.ids(a) = array[wool], 'alternatives respect the grade filter');
  a := public.search_listings(p_query => 'Puma hoodies', p_scope => 'alternatives', p_in_stock_only => true, p_limit => 50);
  perform pg_temp.check(not (pg_temp.ids(a) && array[adidas]), 'alternatives respect in-stock only');
  a := public.search_listings(p_query => 'Levi''s sweaters', p_scope => 'alternatives', p_sort => 'price_asc', p_limit => 50);
  perform pg_temp.check(
    (select array_agg((i ->> 'price')::numeric order by ord) = array_agg((i ->> 'price')::numeric order by (i ->> 'price')::numeric, ord)
     from jsonb_array_elements(a -> 'items') with ordinality t(i, ord)), 'alternatives respect price sorting');
  perform pg_temp.check(
    pg_temp.ids(public.search_listings(p_query => 'Levi''s sweaters', p_scope => 'alternatives', p_limit => 2, p_offset => 0))
      || pg_temp.ids(public.search_listings(p_query => 'Levi''s sweaters', p_scope => 'alternatives', p_limit => 2, p_offset => 2))
      = pg_temp.ids(public.search_listings(p_query => 'Levi''s sweaters', p_scope => 'alternatives', p_limit => 4, p_offset => 0)),
    'alternatives paginate deterministically');

  -- Ambiguous / edge cases.
  r := pg_temp.search('anon', anon_, 'nike levis hoodies');
  perform pg_temp.check((r -> 'interpretation' ->> 'brand_ambiguous')::boolean and r -> 'interpretation' ->> 'brand' is null,
    'two different brands named: no brand assumed (conservative)');
  perform pg_temp.check((public.search_listings(p_query => 'zzqqxx hoodies', p_scope => 'alternatives', p_limit => 50) -> 'interpretation' -> 'unmatched_terms') = '["zzqqxx"]'::jsonb,
    'unknown words are reported generically, not only brands');
  perform pg_temp.check((public.search_listings(p_query => 'zzqqxx', p_scope => 'alternatives') ->> 'total')::int = 0,
    'nothing relevant at all: no alternatives are invented');
  perform pg_temp.check((public.search_listings(p_query => null, p_scope => 'alternatives') ->> 'total')::int = 0, 'no query: no alternatives');
  perform pg_temp.check(pg_temp.raises_invalid($q$select public.search_listings(p_query => 'x', p_scope => 'everything')$q$), 'unknown scope rejected');

  raise notice 'ALL BRAND-CONSTRAINED SEARCH CHECKS PASSED';
end;
$$;

-- ---------------------------------------------------------------------------
-- Representative query plans (informational; printed as NOTICEs).
-- On small tables the planner rightly prefers sequential scans, so
-- enable_seqscan is switched off here purely to show that each predicate
-- CAN use its index. The function itself runs with normal planner settings.
-- ---------------------------------------------------------------------------

do $$
declare
  v_line text;
  v_stmt text;
begin
  set local enable_seqscan = off;
  foreach v_stmt in array array[
    $s$select id from public.listings where search_document @@ to_tsquery('english', '''trucker'' & ''jacket'':*')$s$,
    $s$select id from public.listings where 'carhrtt' operator(extensions.<%) search_title$s$,
    $s$select id from public.listings where search_brand operator(extensions.%) 'nikee'$s$,
    $s$select id from public.listings where search_brand like 'levi%'$s$,
    $s$select id from public.listings where search_brand_compact = 'tommyhilfiger'$s$,
    $s$select id from public.listings where status in ('Published', 'OutOfStock') order by created_at desc limit 24$s$
  ] loop
    raise notice 'PLAN for: %', v_stmt;
    for v_line in execute 'explain (costs off) ' || v_stmt loop
      raise notice '  %', v_line;
    end loop;
  end loop;
end;
$$;

rollback;
