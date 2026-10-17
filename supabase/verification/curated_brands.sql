-- Verification script for curated brand discovery
-- (migration 20261019120000_curated_brand_discovery.sql):
-- public.curated_brand_availability() and search_listings(p_brands).
--
-- Repeatable and self-cleaning: everything runs in one transaction that
-- is rolled back at the end, so no test rows remain. Plain SQL (no psql
-- meta-commands), so it runs in psql or the Supabase SQL editor:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/curated_brands.sql
--
-- Run it as the database owner role (`postgres`). Calls run as the real
-- `anon` / `authenticated` roles with JWT claims set, so RLS and execute
-- grants are exercised exactly as PostgREST would.
--
-- The brand name lists below copy src/features/listings/data/curated-brands.ts
-- (canonical name + aliases), which is what the app sends.
--
-- Every check raises an exception on failure (aborting the transaction)
-- and a NOTICE "ok: ..." on success. The last NOTICE is
-- "ALL CURATED BRAND CHECKS PASSED".
--
-- Test ids use the prefix b4a1d000-... and test users use
-- @brand-verification.invalid emails, so they cannot collide with real data.
-- The file is pure ASCII (curly apostrophes are written as E'’').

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

create function pg_temp.as_role(p_role text, p_sub uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub::text, ''), true);
  perform set_config('request.jwt.claims',
    case when p_sub is null then '{"role":"anon"}'
         else json_build_object('sub', p_sub, 'role', p_role)::text end, true);
  perform set_config('role', p_role, true);
end;
$$;

create function pg_temp.available(p_role text, p_sub uuid, p_names text[]) returns text[]
language plpgsql as $$
declare
  v_result text[];
begin
  perform pg_temp.as_role(p_role, p_sub);
  v_result := public.curated_brand_availability(p_names);
  perform set_config('role', 'none', true);
  return v_result;
end;
$$;

create function pg_temp.search(
  p_role text,
  p_sub uuid,
  p_brands text[],
  p_query text default null,
  p_category text default null,
  p_in_stock_only boolean default false,
  p_sort text default 'newest',
  p_limit integer default 24,
  p_offset integer default 0
) returns jsonb
language plpgsql as $$
declare
  v_result jsonb;
begin
  perform pg_temp.as_role(p_role, p_sub);
  v_result := public.search_listings(
    p_query => p_query, p_category => p_category, p_in_stock_only => p_in_stock_only,
    p_sort => p_sort, p_limit => p_limit, p_offset => p_offset, p_brands => p_brands);
  perform set_config('role', 'none', true);
  return v_result;
end;
$$;

-- Ordered titles of a result.
create function pg_temp.titles(p_result jsonb) returns text[]
language sql as $$
  select coalesce(array_agg(item ->> 'title' order by ord), '{}')
  from jsonb_array_elements(p_result -> 'items') with ordinality as t(item, ord)
$$;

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

insert into auth.users (id, email, raw_user_meta_data) values
  ('b4a1d000-0000-4000-8000-00000000000a', 'supplier-a@brand-verification.invalid', '{"role":"supplier","display_name":"Brand Vault A"}'),
  ('b4a1d000-0000-4000-8000-00000000000b', 'supplier-b@brand-verification.invalid', '{"role":"supplier","display_name":"Brand Vault B"}');

update public.users set supplier_verification_status = 'Verified'
where id in ('b4a1d000-0000-4000-8000-00000000000a', 'b4a1d000-0000-4000-8000-00000000000b');

-- Hide any real listings for the duration of the transaction. Rolled back.
update public.listings set status = 'Archived'
where id::text not like 'b4a1d000-%' and status in ('Published', 'OutOfStock');

insert into public.listings
  (id, supplier_id, title, description, brand, category, pieces_per_bale, price, available_quantity, status, declared_grade, created_at)
values
  -- Levi's under four spellings (two suppliers), one out of stock
  ('b4a1d000-0000-4000-8000-000000000001', 'b4a1d000-0000-4000-8000-00000000000a', 'L1 jeans',    null, 'Levi''s',    'Bottoms & Trousers', 20, 100, 3, 'Published',  'A', '2026-10-01T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000002', 'b4a1d000-0000-4000-8000-00000000000b', 'L2 jeans',    null, 'Levis',      'Bottoms & Trousers', 20, 110, 3, 'Published',  'A', '2026-10-02T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000003', 'b4a1d000-0000-4000-8000-00000000000a', 'L3 jackets',  null, E'LEVI’S', 'Jackets & Coats',  20, 120, 0, 'OutOfStock', 'B', '2026-10-03T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000004', 'b4a1d000-0000-4000-8000-00000000000b', 'L4 jeans',    null, 'Levi Strauss & Co.', 'Bottoms & Trousers', 20, 130, 2, 'Published', 'A', '2026-10-04T10:00:00Z'),
  -- Not Levi's: a style reference, and a description-only mention
  ('b4a1d000-0000-4000-8000-000000000005', 'b4a1d000-0000-4000-8000-00000000000a', 'X1 jeans',    null, 'Levi''s style', 'Bottoms & Trousers', 20, 90, 3, 'Published', 'B', '2026-10-05T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000006', 'b4a1d000-0000-4000-8000-00000000000a', 'X2 jeans',    'Like Levi''s 501s.', 'Unbranded', 'Bottoms & Trousers', 20, 80, 3, 'Published', 'B', '2026-10-06T10:00:00Z'),
  -- Mixed / multi-brand / blank / dash: no single brand
  ('b4a1d000-0000-4000-8000-000000000007', 'b4a1d000-0000-4000-8000-00000000000b', 'M1 mixed',    null, 'Mixed',      'Others', 50, 200, 3, 'Published', 'B', '2026-10-07T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000008', 'b4a1d000-0000-4000-8000-00000000000b', 'M2 sports',   null, 'Nike / Adidas', 'Others', 50, 210, 3, 'Published', 'B', '2026-10-08T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000009', 'b4a1d000-0000-4000-8000-00000000000b', 'M3 blank',    null, '',           'Others', 50, 220, 3, 'Published', 'C', '2026-10-09T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000010', 'b4a1d000-0000-4000-8000-00000000000b', 'M4 dash',     null, '-',          'Others', 50, 230, 3, 'Published', 'C', '2026-10-10T10:00:00Z'),
  -- Nike: only out of stock (still public)
  ('b4a1d000-0000-4000-8000-000000000011', 'b4a1d000-0000-4000-8000-00000000000a', 'N1 hoodies',  null, 'NIKE',       'Sweatshirts & Hoodies', 30, 300, 0, 'OutOfStock', 'A', '2026-10-11T10:00:00Z'),
  -- Wrangler: only Draft and Archived (never public)
  ('b4a1d000-0000-4000-8000-000000000012', 'b4a1d000-0000-4000-8000-00000000000a', 'W1 draft',    null, 'Wrangler',   'Jackets & Coats', 20, 300, 3, 'Draft',    'A', '2026-10-12T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000013', 'b4a1d000-0000-4000-8000-00000000000a', 'W2 archived', null, 'Wrangler',   'Jackets & Coats', 20, 300, 3, 'Archived', 'A', '2026-10-13T10:00:00Z'),
  -- Ralph Lauren via an alias; "Polo" alone is not Ralph Lauren
  ('b4a1d000-0000-4000-8000-000000000014', 'b4a1d000-0000-4000-8000-00000000000b', 'R1 shirts',   null, 'Polo Ralph Lauren', 'Shirts & T-Shirts', 40, 250, 3, 'Published', 'A', '2026-10-14T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000015', 'b4a1d000-0000-4000-8000-00000000000b', 'P1 shirts',   null, 'Polo',       'Shirts & T-Shirts', 40, 150, 3, 'Published', 'B', '2026-10-15T10:00:00Z'),
  -- Carhartt via an alias and a misspelling
  ('b4a1d000-0000-4000-8000-000000000016', 'b4a1d000-0000-4000-8000-00000000000a', 'C1 jackets',  null, 'Carhartt WIP', 'Jackets & Coats', 20, 400, 3, 'Published', 'A', '2026-10-16T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000017', 'b4a1d000-0000-4000-8000-00000000000b', 'C2 jackets',  null, 'carhart',    'Jackets & Coats', 20, 410, 3, 'Published', 'B', '2026-10-17T10:00:00Z'),
  -- Values from the live inventory (2026-10-17): lower-case "ralph lauren",
  -- "mixed", "none", "Test", and Tommy Hilfiger
  ('b4a1d000-0000-4000-8000-000000000018', 'b4a1d000-0000-4000-8000-00000000000a', 'V1 shirts',   null, 'ralph lauren', 'Shirts & T-Shirts', 40, 260, 3, 'Published', 'A', '2026-09-01T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000019', 'b4a1d000-0000-4000-8000-00000000000a', 'V2 mixed',    null, 'mixed',      'Others', 50, 200, 3, 'Published', 'B', '2026-09-02T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000020', 'b4a1d000-0000-4000-8000-00000000000a', 'V3 none',     null, 'none',       'Others', 50, 200, 3, 'Published', 'B', '2026-09-03T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000021', 'b4a1d000-0000-4000-8000-00000000000a', 'V4 test',     null, 'Test',       'Others', 50, 200, 0, 'OutOfStock', 'B', '2026-09-04T10:00:00Z'),
  ('b4a1d000-0000-4000-8000-000000000022', 'b4a1d000-0000-4000-8000-00000000000b', 'V5 shirts',   null, 'Tommy Hilfiger', 'Shirts & T-Shirts', 40, 240, 3, 'Published', 'A', '2026-09-05T10:00:00Z');

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  supplier_a uuid := 'b4a1d000-0000-4000-8000-00000000000a';
  levis text[] := array['Levi''s', 'Levi', 'Levi Strauss', 'Levi Strauss & Co.'];
  nike text[] := array['Nike'];
  adidas text[] := array['Adidas', 'Adidas Originals'];
  wrangler text[] := array['Wrangler'];
  ralph text[] := array['Ralph Lauren', 'Polo Ralph Lauren', 'Polo by Ralph Lauren', 'Ralph Lauren Polo', 'Lauren Ralph Lauren'];
  carhartt text[] := array['Carhartt', 'Carhartt WIP', 'Carhartt Work In Progress', 'Carhart'];
  tommy text[] := array['Tommy Hilfiger', 'Tommy Jeans', 'Hilfiger Denim'];
  everything text[];
  r jsonb;
  r2 jsonb;
  v_available text[];
  v_before text;
  v_after text;
begin
  everything := carhartt || levis || nike || adidas || ralph || tommy || wrangler;

  -- ===== Availability (the carousel) =====
  v_available := pg_temp.available('anon', null, everything);
  raise notice 'available names: %', v_available;
  perform pg_temp.check(v_available && levis, 'Levi''s is available (four spellings on public listings)');
  perform pg_temp.check(v_available && nike, 'Nike is available from an OutOfStock listing alone (public, as in browse)');
  perform pg_temp.check(not (v_available && wrangler), 'Wrangler is NOT available: only Draft and Archived listings');
  perform pg_temp.check(not (v_available && adidas), 'Adidas is NOT available: "Nike / Adidas" is a mixed bale, not an Adidas listing');
  perform pg_temp.check(v_available && ralph, 'Ralph Lauren is available through the alias "Polo Ralph Lauren"');
  perform pg_temp.check(v_available && carhartt, 'Carhartt is available through "Carhartt WIP" / "carhart"');
  perform pg_temp.check(v_available <@ everything, 'only input names come back (no listing data)');
  perform pg_temp.check(
    pg_temp.available('authenticated', supplier_a, wrangler) = '{}',
    'the supplier who owns the Wrangler Draft still does not make Wrangler available');

  -- Availability follows the data: archive the last public Nike listing.
  update public.listings set status = 'Archived' where id = 'b4a1d000-0000-4000-8000-000000000011';
  perform pg_temp.check(pg_temp.available('anon', null, nike) = '{}', 'a brand disappears once its last public listing is archived');
  update public.listings set status = 'OutOfStock' where id = 'b4a1d000-0000-4000-8000-000000000011';

  -- ===== The brand filter (a logo click) =====
  r := pg_temp.search('anon', null, levis);
  perform pg_temp.check(pg_temp.titles(r) = array['L4 jeans', 'L3 jackets', 'L2 jeans', 'L1 jeans'],
    'Levi''s filter: Levi''s, Levis, LEVI''S (curly) and Levi Strauss & Co., newest first');
  perform pg_temp.check(not (pg_temp.titles(r) && array['X1 jeans', 'X2 jeans', 'M1 mixed', 'M2 sports', 'M3 blank', 'M4 dash']),
    'Levi''s filter excludes "Levi''s style", description mentions, Mixed, multi-brand, blank and dash');
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, ralph)) = array['R1 shirts', 'V1 shirts'],
    'Ralph Lauren filter: the alias and lower-case "ralph lauren", never plain "Polo"');
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, tommy)) = array['V5 shirts'], 'Tommy Hilfiger filter');
  perform pg_temp.check(v_available && tommy, 'Tommy Hilfiger is available');
  perform pg_temp.check(not (pg_temp.titles(pg_temp.search('anon', null, everything[1:20])) && array['V2 mixed', 'V3 none', 'V4 test']),
    'live values "mixed", "none" and "Test" belong to no curated brand');
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, carhartt)) = array['C2 jackets', 'C1 jackets'], 'Carhartt filter: alias and misspelling');
  perform pg_temp.check((pg_temp.search('anon', null, adidas) ->> 'total')::int = 0, 'Adidas filter: the Nike / Adidas mix is not an Adidas listing');
  perform pg_temp.check((pg_temp.search('anon', null, wrangler) ->> 'total')::int = 0, 'Wrangler filter: Draft and Archived never appear');
  perform pg_temp.check((pg_temp.search('authenticated', supplier_a, wrangler) ->> 'total')::int = 0, '... not even for the owning supplier');

  -- ===== Composes with filters, query and pagination =====
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, levis, p_category => 'Jackets & Coats')) = array['L3 jackets'], 'brand + category');
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, levis, p_in_stock_only => true)) = array['L4 jeans', 'L2 jeans', 'L1 jeans'], 'brand + in stock only');
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, levis, p_query => 'jackets')) = array['L3 jackets'], 'brand + keyword query');
  r := pg_temp.search('anon', null, levis, p_limit => 2, p_offset => 0);
  r2 := pg_temp.search('anon', null, levis, p_limit => 2, p_offset => 2);
  perform pg_temp.check(pg_temp.titles(r) || pg_temp.titles(r2) = pg_temp.titles(pg_temp.search('anon', null, levis)), 'pages concatenate in order');
  perform pg_temp.check((r ->> 'total')::int = 4 and (r2 ->> 'total')::int = 4, 'total is the same on every page');

  -- ===== No brand filter: search unchanged =====
  perform pg_temp.check((pg_temp.search('anon', null, null) ->> 'total')::int = 20, 'p_brands NULL: every public listing (20), as before');
  perform pg_temp.check(pg_temp.titles(pg_temp.search('anon', null, null, p_query => 'levis', p_sort => 'relevance')) @> array['L1 jeans', 'L2 jeans', 'L3 jackets'],
    'keyword search "levis" still works without a brand filter');
  perform pg_temp.check((pg_temp.search('anon', null, '{}') ->> 'total')::int = 0, 'an empty brand list matches nothing (never "everything")');

  -- ===== Bounds =====
  perform pg_temp.check(pg_temp.raises_invalid(
    'select public.search_listings(p_brands => array_fill(''x''::text, array[21]))'), 'more than 20 brand names is rejected');
  perform pg_temp.check(pg_temp.raises_invalid(
    format('select public.search_listings(p_brands => array[%L])', repeat('x', 121))), 'a brand name over 120 characters is rejected');

  -- ===== Stored brand values are never modified =====
  select string_agg(brand, '|' order by id) into v_before from public.listings where id::text like 'b4a1d000-%';
  perform pg_temp.search('anon', null, levis);
  perform pg_temp.available('anon', null, everything);
  select string_agg(brand, '|' order by id) into v_after from public.listings where id::text like 'b4a1d000-%';
  perform pg_temp.check(v_before = v_after, 'stored brand values are unchanged');

  raise notice 'ALL CURATED BRAND CHECKS PASSED';
end;
$$;

rollback;
