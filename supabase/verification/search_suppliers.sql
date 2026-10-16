-- Verification script for public.search_suppliers() and the p_supplier_id
-- filter of public.search_listings()
-- (migration 20261017120000_supplier_directory.sql)
--
-- Same conventions as supabase/verification/search_listings.sql:
-- repeatable and self-cleaning (one transaction, rolled back), plain SQL,
-- run as the database owner role (`postgres`):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/search_suppliers.sql
--
-- Searches run as the real `anon` / `authenticated` roles, so execute
-- grants and RLS are exercised as PostgREST would. Every check raises on
-- failure and prints "ok: ..." on success; the last NOTICE is
-- "ALL SUPPLIER DIRECTORY CHECKS PASSED".
--
-- Test ids use the prefix 5eb5c000-... and test users use
-- @supplier-verification.invalid emails. Checks only look at those ids,
-- so real suppliers on the database don't affect the results. Pure ASCII
-- (the curly apostrophe is written as E'’').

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

create function pg_temp.act_as(p_role text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('role', p_role, true);
end;
$$;

create function pg_temp.reset_role() returns void
language plpgsql as $$
begin
  perform set_config('role', 'none', true);
end;
$$;

-- Ordered test-supplier ids for a directory search, as `p_role`.
create function pg_temp.suppliers(p_role text, p_query text default null, p_supplier_id uuid default null)
returns uuid[]
language plpgsql as $$
declare
  v_ids uuid[];
begin
  perform pg_temp.act_as(p_role);
  select coalesce(array_agg(s.id order by s.ord), '{}') into v_ids
  from public.search_suppliers(p_query => p_query, p_supplier_id => p_supplier_id)
    with ordinality as s(id, display_name, avatar_url, match_tier, ord)
  where s.id::text like '5eb5c000-%';
  perform pg_temp.reset_role();
  return v_ids;
end;
$$;

-- The match tier of one supplier for a query (null = not returned).
create function pg_temp.tier(p_query text, p_id uuid) returns smallint
language plpgsql as $$
declare
  v_tier smallint;
  v_found boolean;
begin
  perform pg_temp.act_as('anon');
  select true, s.match_tier into v_found, v_tier
  from public.search_suppliers(p_query => p_query) as s where s.id = p_id;
  perform pg_temp.reset_role();
  return case when v_found then coalesce(v_tier, -1) end;
end;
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

-- Listing ids from search_listings, as anon.
create function pg_temp.listing_ids(p_supplier_id uuid, p_query text default null, p_category text default null)
returns uuid[]
language plpgsql as $$
declare
  v_result jsonb;
begin
  perform pg_temp.act_as('anon');
  v_result := public.search_listings(p_query => p_query, p_category => p_category, p_sort => 'newest', p_supplier_id => p_supplier_id);
  perform pg_temp.reset_role();
  return (select coalesce(array_agg((item ->> 'id')::uuid order by ord), '{}')
          from jsonb_array_elements(v_result -> 'items') with ordinality as t(item, ord)
          where item ->> 'id' like '5eb5c000-%');
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed data (handle_new_user() creates the public.users rows)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('5eb5c000-0000-4000-8000-000000000001', 's01@supplier-verification.invalid', '{"role":"supplier","display_name":"Denim King"}'),
  ('5eb5c000-0000-4000-8000-000000000002', 's02@supplier-verification.invalid', '{"role":"supplier","display_name":"Denim Kingdom Ltd"}'),
  ('5eb5c000-0000-4000-8000-000000000003', 's03@supplier-verification.invalid', '{"role":"supplier","display_name":"The Denim Co."}'),
  ('5eb5c000-0000-4000-8000-000000000004', 's04@supplier-verification.invalid', '{"role":"supplier","display_name":"Kingsley Vintage"}'),
  ('5eb5c000-0000-4000-8000-000000000005', 's05@supplier-verification.invalid', '{"role":"supplier","display_name":"Levi''s Lot"}'),
  ('5eb5c000-0000-4000-8000-000000000006', 's06@supplier-verification.invalid', '{"role":"supplier","display_name":"Retro Rack"}'),
  ('5eb5c000-0000-4000-8000-000000000007', 's07@supplier-verification.invalid', '{"role":"supplier","display_name":"Retro Rack"}'),
  ('5eb5c000-0000-4000-8000-000000000008', 's08@supplier-verification.invalid', '{"role":"supplier","display_name":"Pending Denim"}'),
  ('5eb5c000-0000-4000-8000-000000000009', 's09@supplier-verification.invalid', '{"role":"supplier","display_name":"Rejected Denim"}'),
  ('5eb5c000-0000-4000-8000-000000000010', 's10@supplier-verification.invalid', '{"role":"supplier","display_name":"Suspended Denim"}'),
  ('5eb5c000-0000-4000-8000-000000000011', 's11@supplier-verification.invalid', '{"role":"supplier","display_name":"Deactivated Denim"}'),
  ('5eb5c000-0000-4000-8000-000000000012', 's12@supplier-verification.invalid', '{"role":"reseller","display_name":"Reseller Denim"}'),
  ('5eb5c000-0000-4000-8000-000000000013', 's13@supplier-verification.invalid', '{"role":"supplier","display_name":"Unnamed"}'),
  ('5eb5c000-0000-4000-8000-000000000014', 's14@supplier-verification.invalid', '{"role":"supplier","display_name":"Vintage Bales"}');

-- Eligible: 01-07, 13, 14. 08 stays Pending (the signup default).
update public.users set supplier_verification_status = 'Verified'
where id in (
  '5eb5c000-0000-4000-8000-000000000001', '5eb5c000-0000-4000-8000-000000000002',
  '5eb5c000-0000-4000-8000-000000000003', '5eb5c000-0000-4000-8000-000000000004',
  '5eb5c000-0000-4000-8000-000000000005', '5eb5c000-0000-4000-8000-000000000006',
  '5eb5c000-0000-4000-8000-000000000007', '5eb5c000-0000-4000-8000-000000000010',
  '5eb5c000-0000-4000-8000-000000000011', '5eb5c000-0000-4000-8000-000000000013',
  '5eb5c000-0000-4000-8000-000000000014');
update public.users set supplier_verification_status = 'Rejected' where id = '5eb5c000-0000-4000-8000-000000000009';
update public.users set status = 'suspended' where id = '5eb5c000-0000-4000-8000-000000000010';
update public.users set status = 'deactivated' where id = '5eb5c000-0000-4000-8000-000000000011';
update public.users set display_name = null where id = '5eb5c000-0000-4000-8000-000000000013';
update public.users set avatar_url = 'https://example.invalid/a.png' where id = '5eb5c000-0000-4000-8000-000000000001';

-- Listings for the search_listings supplier filter: supplier 01 has one of
-- each status; supplier 02 has one Published listing.
insert into public.listings
  (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status, created_at)
values
  ('5eb5c000-0000-4000-8000-0000000000a1', '5eb5c000-0000-4000-8000-000000000001', 'Denim jackets bale', 'Levi''s', 'Jackets & Coats', 20, 100, 3, 'Published', now() - interval '1 minute'),
  ('5eb5c000-0000-4000-8000-0000000000a2', '5eb5c000-0000-4000-8000-000000000001', 'Denim shorts bale', 'Levi''s', 'Shorts', 20, 80, 0, 'OutOfStock', now() - interval '2 minutes'),
  ('5eb5c000-0000-4000-8000-0000000000a3', '5eb5c000-0000-4000-8000-000000000001', 'Draft denim bale', 'Levi''s', 'Shorts', 20, 80, 3, 'Draft', now() - interval '3 minutes'),
  ('5eb5c000-0000-4000-8000-0000000000a4', '5eb5c000-0000-4000-8000-000000000001', 'Archived denim bale', 'Levi''s', 'Shorts', 20, 80, 3, 'Archived', now() - interval '4 minutes'),
  ('5eb5c000-0000-4000-8000-0000000000b1', '5eb5c000-0000-4000-8000-000000000002', 'Denim jackets mix', 'Wrangler', 'Jackets & Coats', 20, 90, 3, 'Published', now() - interval '5 minutes');

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  s01 constant uuid := '5eb5c000-0000-4000-8000-000000000001';
  s02 constant uuid := '5eb5c000-0000-4000-8000-000000000002';
  s03 constant uuid := '5eb5c000-0000-4000-8000-000000000003';
  s04 constant uuid := '5eb5c000-0000-4000-8000-000000000004';
  s05 constant uuid := '5eb5c000-0000-4000-8000-000000000005';
  s06 constant uuid := '5eb5c000-0000-4000-8000-000000000006';
  s07 constant uuid := '5eb5c000-0000-4000-8000-000000000007';
  s13 constant uuid := '5eb5c000-0000-4000-8000-000000000013';
  s14 constant uuid := '5eb5c000-0000-4000-8000-000000000014';
  v_ineligible uuid;
  v_count integer;
  v_row record;
begin
  -- Eligibility and blank-query order (normalized name, unnamed last, then id).
  perform pg_temp.check(
    pg_temp.suppliers('anon') = array[s01, s02, s04, s05, s06, s07, s03, s14, s13],
    'blank query: every eligible supplier once, ordered by name (duplicates by id, unnamed last)');
  perform pg_temp.check(pg_temp.suppliers('anon', '') = pg_temp.suppliers('anon'), 'empty query = blank query');
  perform pg_temp.check(pg_temp.suppliers('anon', '   ') = pg_temp.suppliers('anon'), 'whitespace-only query = blank query');
  perform pg_temp.check(pg_temp.suppliers('authenticated') = pg_temp.suppliers('anon'), 'same directory for anon and authenticated');
  perform pg_temp.check(pg_temp.suppliers('anon', '!!!') = '{}', 'a query with nothing searchable matches no supplier');

  perform pg_temp.check(pg_temp.suppliers('anon', 'denim') = array[s01, s02, s03],
    'Pending, Rejected, suspended, deactivated suppliers and resellers never match');
  foreach v_ineligible in array array[
    '5eb5c000-0000-4000-8000-000000000008', '5eb5c000-0000-4000-8000-000000000009',
    '5eb5c000-0000-4000-8000-000000000010', '5eb5c000-0000-4000-8000-000000000011',
    '5eb5c000-0000-4000-8000-000000000012', '5eb5c000-0000-4000-8000-0000000000ff']::uuid[] loop
    perform pg_temp.check(pg_temp.suppliers('anon', null, v_ineligible) = '{}',
      format('p_supplier_id %s (ineligible or unknown) returns nothing', v_ineligible));
  end loop;
  perform pg_temp.check(pg_temp.suppliers('anon', null, s01) = array[s01], 'p_supplier_id returns that eligible supplier');
  perform pg_temp.check(pg_temp.suppliers('anon', 'retro', s01) = '{}', 'p_supplier_id and p_query combine');

  -- Match tiers.
  perform pg_temp.check(pg_temp.suppliers('anon', 'denim king') = array[s01, s02], 'exact match ranks before prefix match');
  perform pg_temp.check(pg_temp.tier('denim king', s01) = 3 and pg_temp.tier('denim king', s02) = 2, 'tiers: exact 3, whole-name prefix 2');
  perform pg_temp.check(pg_temp.tier('DenimKing', s01) = 3, 'space-free query matches exactly');
  perform pg_temp.check(pg_temp.suppliers('anon', 'king') = array[s04, s01, s02], 'whole-name prefix ranks before word prefix');
  perform pg_temp.check(pg_temp.tier('king', s04) = 2 and pg_temp.tier('king', s01) = 1, 'tiers: prefix 2, word prefix 1');
  perform pg_temp.check(pg_temp.suppliers('anon', 'enim') = array[s01, s02, s03] and pg_temp.tier('enim', s03) = 1, 'substring matches, tier 1');
  perform pg_temp.check(pg_temp.tier('LEVIS LOT', s05) = 3, 'case-insensitive, apostrophe ignored');
  perform pg_temp.check(pg_temp.tier(E'levi’s lot', s05) = 3, 'curly apostrophe ignored');
  perform pg_temp.check(pg_temp.tier('  levis   lot  ', s05) = 3, 'extra whitespace ignored');
  perform pg_temp.check(pg_temp.tier('the denim co', s03) = 3 and pg_temp.tier('The Denim Co.', s03) = 3, 'punctuation ignored');
  perform pg_temp.check(pg_temp.suppliers('anon', 'retro rack') = array[s06, s07], 'duplicate names both returned, ordered by id');
  perform pg_temp.check(pg_temp.tier('vintge bales', s14) = 0, 'typo match (tier 0)');
  perform pg_temp.check(pg_temp.tier('vintge bales', s04) is null, 'typo match does not pull in unrelated names');
  perform pg_temp.check(pg_temp.suppliers('anon', 'dnm') = '{}', 'no typo matching under 4 characters');
  perform pg_temp.check(pg_temp.suppliers('anon', 'zzzz qqqq') = '{}', 'no match returns nothing');
  perform pg_temp.check(pg_temp.suppliers('anon', 'unnamed') = '{}', 'an unnamed supplier is never matched by name');
  perform pg_temp.check(pg_temp.tier('denim king', s01) is not null and pg_temp.tier(null, s01) = -1, 'match_tier is null without a query');

  -- Bounds.
  perform pg_temp.check(pg_temp.raises_invalid(format('select * from public.search_suppliers(%L)', repeat('a', 101))), 'query over 100 characters is rejected (22023)');
  perform pg_temp.check(not pg_temp.raises_invalid(format('select * from public.search_suppliers(%L)', repeat('a', 100))), 'query of 100 characters is accepted');

  -- Returned fields: id, display_name, avatar_url, match_tier only.
  perform pg_temp.check(
    pg_get_function_result('public.search_suppliers(text,uuid)'::regprocedure)
      = 'TABLE(id uuid, display_name text, avatar_url text, match_tier smallint)',
    'returns only id, display_name, avatar_url, match_tier');
  perform pg_temp.act_as('anon');
  select * into v_row from public.search_suppliers(p_supplier_id => s01);
  perform pg_temp.reset_role();
  perform pg_temp.check(v_row.display_name = 'Denim King' and v_row.avatar_url = 'https://example.invalid/a.png', 'name and avatar are returned');

  -- Privileges and settings.
  perform pg_temp.check(has_function_privilege('anon', 'public.search_suppliers(text,uuid)', 'execute'), 'anon may execute search_suppliers');
  perform pg_temp.check(has_function_privilege('authenticated', 'public.search_suppliers(text,uuid)', 'execute'), 'authenticated may execute search_suppliers');
  perform pg_temp.check(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
    where p.oid = 'public.search_suppliers(text,uuid)'::regprocedure and a.grantee = 0),
    'PUBLIC has no execute grant on search_suppliers');
  perform pg_temp.check((select prosecdef and provolatile = 's' and 'search_path=""' = any(proconfig)
    from pg_proc where oid = 'public.search_suppliers(text,uuid)'::regprocedure),
    'search_suppliers is SECURITY DEFINER, STABLE, with an empty search_path');

  -- Independent of the broad users_select_public policy: with it removed,
  -- anon can read no user rows directly but the directory still works.
  drop policy users_select_public on public.users;
  perform pg_temp.act_as('anon');
  select count(*) into v_count from public.users;
  perform pg_temp.reset_role();
  perform pg_temp.check(v_count = 0, 'without users_select_public, anon reads no user rows directly');
  perform pg_temp.check(pg_temp.suppliers('anon') = array[s01, s02, s04, s05, s06, s07, s03, s14, s13],
    'the directory does not depend on users_select_public');

  raise notice 'ALL SUPPLIER DIRECTORY CHECKS PASSED';
end;
$$;

-- search_listings(p_supplier_id): one supplier's public listings only.
do $$
declare
  s01 constant uuid := '5eb5c000-0000-4000-8000-000000000001';
  s02 constant uuid := '5eb5c000-0000-4000-8000-000000000002';
begin
  perform pg_temp.check(
    pg_temp.listing_ids(s01) = array['5eb5c000-0000-4000-8000-0000000000a1', '5eb5c000-0000-4000-8000-0000000000a2']::uuid[],
    'supplier filter: Published and OutOfStock only, newest first (no Draft or Archived)');
  perform pg_temp.check(pg_temp.listing_ids(s02) = array['5eb5c000-0000-4000-8000-0000000000b1']::uuid[], 'supplier filter excludes other suppliers');
  perform pg_temp.check(pg_temp.listing_ids(null) @> array[
    '5eb5c000-0000-4000-8000-0000000000a1', '5eb5c000-0000-4000-8000-0000000000a2', '5eb5c000-0000-4000-8000-0000000000b1']::uuid[]
    and not pg_temp.listing_ids(null) && array['5eb5c000-0000-4000-8000-0000000000a3', '5eb5c000-0000-4000-8000-0000000000a4']::uuid[],
    'no supplier filter: unchanged (every supplier, still no Draft or Archived)');
  perform pg_temp.check(pg_temp.listing_ids(s01, 'jackets') = array['5eb5c000-0000-4000-8000-0000000000a1']::uuid[], 'supplier filter composes with a query');
  perform pg_temp.check(pg_temp.listing_ids(s01, null, 'Shorts') = array['5eb5c000-0000-4000-8000-0000000000a2']::uuid[], 'supplier filter composes with a category');
  perform pg_temp.check(pg_temp.listing_ids('5eb5c000-0000-4000-8000-0000000000ff') = '{}', 'unknown supplier id: no listings');

  raise notice 'ALL SUPPLIER LISTING FILTER CHECKS PASSED';
end;
$$;

rollback;
