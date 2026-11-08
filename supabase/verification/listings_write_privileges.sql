-- Verification script for client write privileges on public.listings
-- (migration 20261108130000_listings_column_privileges.sql) and the
-- listings / listing_media RLS policies they work with.
--
-- Same conventions as supabase/verification/order_reviews.sql: repeatable
-- and self-cleaning (one transaction, rolled back), plain SQL, run as the
-- database owner role (`postgres`):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/listings_write_privileges.sql
--
-- Writes run as the real `anon` / `authenticated` roles with JWT claims
-- set, as PostgREST runs them, so column privileges and RLS are both
-- enforced by PostgreSQL. Each write names only the columns its Server
-- Action sends (PostgREST inserts/updates only the payload's columns).
-- Every check raises on failure and prints "ok: ..." on success; the last
-- NOTICE is "ALL LISTINGS WRITE PRIVILEGE CHECKS PASSED".
--
-- Test ids use the prefix 115e0000-... and test users use
-- @listings-verification.invalid emails.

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

-- Run `p_sql` as the caller and return how many rows it affected, or the
-- SQLSTATE it raised (e.g. 42501: permission denied or RLS violation).
create function pg_temp.write_as(p_role text, p_sub uuid, p_sql text) returns text
language plpgsql as $$
declare
  v_rows bigint;
begin
  perform pg_temp.act_as(p_role, p_sub);
  execute p_sql;
  get diagnostics v_rows = row_count;
  perform pg_temp.reset_role();
  return 'rows=' || v_rows;
exception when others then
  perform pg_temp.reset_role();
  return 'error ' || sqlstate;
end;
$$;

-- How many of the given listing ids the caller can SELECT.
create function pg_temp.visible_as(p_role text, p_sub uuid, p_ids uuid[]) returns integer
language plpgsql as $$
declare
  v integer;
begin
  perform pg_temp.act_as(p_role, p_sub);
  select count(*) into v from public.listings where id = any (p_ids);
  perform pg_temp.reset_role();
  return v;
exception when others then
  perform pg_temp.reset_role();
  raise;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed data (handle_new_user() creates the public.users rows)
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('115e0000-0000-4000-8000-0000000000a1', 'sa@listings-verification.invalid', '{"role":"supplier","display_name":"Verified A"}'),
  ('115e0000-0000-4000-8000-0000000000b1', 'sb@listings-verification.invalid', '{"role":"supplier","display_name":"Verified B"}'),
  ('115e0000-0000-4000-8000-0000000000c1', 'su@listings-verification.invalid', '{"role":"supplier","display_name":"Unverified"}'),
  ('115e0000-0000-4000-8000-0000000000e1', 'r@listings-verification.invalid', '{"role":"reseller","display_name":"Reseller"}');

update public.users set supplier_verification_status = 'Verified'
where id in ('115e0000-0000-4000-8000-0000000000a1', '115e0000-0000-4000-8000-0000000000b1');

-- Fixtures written as the owner: B's published listing, the unverified
-- supplier's draft (from before verification was required), and A's
-- archived listing.
insert into public.listings (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status) values
  ('115e0000-0000-4000-8000-00000000b001', '115e0000-0000-4000-8000-0000000000b1', 'B published', 'Nike', 'Jackets', 10, 100, 5, 'Published'),
  ('115e0000-0000-4000-8000-00000000c001', '115e0000-0000-4000-8000-0000000000c1', 'Unverified draft', 'Nike', 'Jackets', 10, 100, 5, 'Draft'),
  ('115e0000-0000-4000-8000-00000000a009', '115e0000-0000-4000-8000-0000000000a1', 'A archived', 'Nike', 'Jackets', 10, 100, 5, 'Archived');

-- ---------------------------------------------------------------------------
-- Checks
-- ---------------------------------------------------------------------------

do $$
declare
  sa constant uuid := '115e0000-0000-4000-8000-0000000000a1';
  sb constant uuid := '115e0000-0000-4000-8000-0000000000b1';
  su constant uuid := '115e0000-0000-4000-8000-0000000000c1';
  r1 constant uuid := '115e0000-0000-4000-8000-0000000000e1';
  b_pub constant uuid := '115e0000-0000-4000-8000-00000000b001';
  u_draft constant uuid := '115e0000-0000-4000-8000-00000000c001';
  a_arch constant uuid := '115e0000-0000-4000-8000-00000000a009';
  a_new uuid;
  insert_cols constant text[] := array['supplier_id', 'title', 'description', 'brand', 'category',
    'pieces_per_bale', 'price', 'available_quantity', 'declared_grade', 'status'];
  update_cols constant text[] := array['title', 'description', 'brand', 'category',
    'pieces_per_bale', 'price', 'available_quantity', 'declared_grade', 'status'];
  col text;
  v_created timestamptz;
  v_result text;
begin
  -- -------------------------------------------------------------------------
  -- 12. The broad table-level privileges are gone; only the needed columns.
  -- -------------------------------------------------------------------------
  perform pg_temp.check(not has_table_privilege('authenticated', 'public.listings', 'INSERT'), 'authenticated has no table-level INSERT on listings');
  perform pg_temp.check(not has_table_privilege('authenticated', 'public.listings', 'UPDATE'), 'authenticated has no table-level UPDATE on listings');
  perform pg_temp.check(not has_table_privilege('anon', 'public.listings', 'INSERT') and not has_table_privilege('anon', 'public.listings', 'UPDATE'),
    'anon has no table-level INSERT or UPDATE on listings');
  perform pg_temp.check(not exists (
      select 1 from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'listings'
        and grantee in ('PUBLIC', 'anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE')),
    'no table-level INSERT/UPDATE grant on listings to PUBLIC, anon or authenticated');

  foreach col in array insert_cols loop
    perform pg_temp.check(has_column_privilege('authenticated', 'public.listings', col, 'INSERT'), format('authenticated may INSERT listings.%s', col));
  end loop;
  foreach col in array update_cols loop
    perform pg_temp.check(has_column_privilege('authenticated', 'public.listings', col, 'UPDATE'), format('authenticated may UPDATE listings.%s', col));
  end loop;

  -- Every other column: no INSERT/UPDATE for authenticated; nothing for anon.
  perform pg_temp.check(not exists (
      select 1 from pg_attribute
      where attrelid = 'public.listings'::regclass and attnum > 0 and not attisdropped
        and attname::text <> all (insert_cols)
        and has_column_privilege('authenticated', 'public.listings', attname::text, 'INSERT')),
    'authenticated has INSERT on no other listings column (id, created_at, updated_at, search_* ...)');
  perform pg_temp.check(not exists (
      select 1 from pg_attribute
      where attrelid = 'public.listings'::regclass and attnum > 0 and not attisdropped
        and attname::text <> all (update_cols)
        and has_column_privilege('authenticated', 'public.listings', attname::text, 'UPDATE')),
    'authenticated has UPDATE on no other listings column (supplier_id, id, created_at, updated_at ...)');
  perform pg_temp.check(not exists (
      select 1 from pg_attribute
      where attrelid = 'public.listings'::regclass and attnum > 0 and not attisdropped
        and (has_column_privilege('anon', 'public.listings', attname::text, 'INSERT')
          or has_column_privilege('anon', 'public.listings', attname::text, 'UPDATE'))),
    'anon has INSERT/UPDATE on no listings column');

  -- Reads unchanged.
  perform pg_temp.check(has_table_privilege('anon', 'public.listings', 'SELECT') and has_table_privilege('authenticated', 'public.listings', 'SELECT')
    and has_table_privilege('service_role', 'public.listings', 'SELECT'), 'SELECT on listings unchanged for anon, authenticated and service_role');
  perform pg_temp.check((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.listings'::regclass),
    'RLS still enabled and forced on listings');
  perform pg_temp.check((select count(*) from pg_policies where schemaname = 'public' and tablename = 'listings') = 4,
    'the four listings policies are unchanged in number (select_published, select_own, insert_own, update_own)');

  -- -------------------------------------------------------------------------
  -- 1. A verified supplier creates a draft (createListing's columns).
  -- -------------------------------------------------------------------------
  perform pg_temp.act_as('authenticated', sa);
  insert into public.listings (supplier_id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status)
  values (sa, 'A draft', 'Mixed denim', 'Levi''s', 'Jackets', 20, 250, 3, 'B', 'Draft')
  returning id into a_new;
  perform pg_temp.reset_role();
  perform pg_temp.check(a_new is not null, 'verified supplier creates a Draft listing (createListing columns)');
  select created_at into v_created from public.listings where id = a_new;
  perform pg_temp.check(v_created between now() - interval '1 minute' and now() + interval '1 minute', 'created_at comes from the default');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, $q$insert into public.listings (supplier_id, title, description, brand, category, pieces_per_bale, price, available_quantity, declared_grade, status)
      values ('115e0000-0000-4000-8000-0000000000a1', 'A published', null, 'Nike', 'Jackets', 10, 100, 1, 'A', 'Published')$q$) = 'rows=1',
    'verified supplier creates a listing directly as Published');

  -- 2. Save / edit the draft (updateListing's columns).
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set title = 'A draft v2', description = 'Edited', brand = 'Wrangler', category = 'Jackets',
         pieces_per_bale = 25, price = 260, available_quantity = 4, declared_grade = 'A' where id = %L and supplier_id = %L$q$, a_new, sa)) = 'rows=1',
    'verified supplier edits every content field of their draft');
  perform pg_temp.check((select title = 'A draft v2' and brand = 'Wrangler' and price = 260 and status = 'Draft' from public.listings where id = a_new),
    'the draft edits are saved');

  -- 3. Publish (publishListing).
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set status = 'Published' where id = %L and supplier_id = %L and status = 'Draft'$q$, a_new, sa)) = 'rows=1',
    'verified supplier publishes their draft');

  -- 4. Update permitted fields, including the quantity/status auto-sync.
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set price = 275, available_quantity = 0, status = 'OutOfStock' where id = %L and supplier_id = %L$q$, a_new, sa)) = 'rows=1',
    'verified supplier updates price and quantity (Published -> OutOfStock auto-sync)');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set available_quantity = 2, status = 'Published' where id = %L and supplier_id = %L$q$, a_new, sa)) = 'rows=1',
    'verified supplier restocks (OutOfStock -> Published auto-sync)');

  -- 5. Images and cover (listing_media, through its own policies).
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$insert into public.listing_media (listing_id, storage_path, is_cover) values (%L, %L, true), (%L, %L, false)$q$,
      a_new, a_new || '/one.jpg', a_new, a_new || '/two.jpg')) = 'rows=2',
    'verified supplier adds images to their listing (the first is the cover)');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listing_media set is_cover = false where listing_id = %L and is_cover$q$, a_new)) = 'rows=1'
    and pg_temp.write_as('authenticated', sa, format(
      $q$update public.listing_media set is_cover = true where listing_id = %L and storage_path = %L$q$, a_new, a_new || '/two.jpg')) = 'rows=1',
    'verified supplier changes the cover image (setCoverListingMedia)');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$delete from public.listing_media where listing_id = %L and storage_path = %L$q$, a_new, a_new || '/one.jpg')) = 'rows=1',
    'verified supplier deletes an image');
  perform pg_temp.check(pg_temp.write_as('authenticated', sb, format(
      $q$update public.listing_media set is_cover = false where listing_id = %L$q$, a_new)) = 'rows=0',
    'another supplier cannot change the cover of someone else''s listing');

  -- 6. Archive and restore (archiveListing / restoreListing).
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set status = 'Archived' where id = %L and supplier_id = %L and status in ('Draft', 'Published')$q$, a_new, sa)) = 'rows=1',
    'verified supplier archives their listing');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set status = 'Draft' where id = %L and supplier_id = %L and status = 'Archived'$q$, a_arch, sa)) = 'rows=1',
    'verified supplier restores an archived listing to Draft');

  -- -------------------------------------------------------------------------
  -- 7-9. Who may not write.
  -- -------------------------------------------------------------------------
  v_result := pg_temp.write_as('authenticated', r1, format(
      $q$insert into public.listings (supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
         values (%L, 'Reseller listing', 'Nike', 'Jackets', 10, 100, 1, 'Draft')$q$, r1));
  perform pg_temp.check(v_result = 'error 42501', 'a reseller cannot insert a listing (' || v_result || ')');

  v_result := pg_temp.write_as('anon', null, $q$insert into public.listings (supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
      values ('115e0000-0000-4000-8000-0000000000a1', 'Anon listing', 'Nike', 'Jackets', 10, 100, 1, 'Draft')$q$);
  perform pg_temp.check(v_result = 'error 42501', 'anon cannot insert a listing (' || v_result || ')');

  v_result := pg_temp.write_as('authenticated', su, format(
      $q$insert into public.listings (supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
         values (%L, 'Unverified listing', 'Nike', 'Jackets', 10, 100, 1, 'Draft')$q$, su));
  perform pg_temp.check(v_result = 'error 42501', 'an unverified supplier cannot insert a listing (' || v_result || ')');
  perform pg_temp.check(pg_temp.write_as('authenticated', su, format(
      $q$update public.listings set title = 'Hacked' where id = %L$q$, u_draft)) = 'rows=0',
    'an unverified supplier cannot update even their own listing');

  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set price = 1, title = 'Hijacked' where id = %L$q$, b_pub)) = 'rows=0',
    'a supplier cannot update another supplier''s listing');
  perform pg_temp.check(pg_temp.write_as('authenticated', r1, format(
      $q$update public.listings set price = 1 where id = %L$q$, b_pub)) = 'rows=0',
    'a reseller cannot update a listing');
  perform pg_temp.check((select price = 100 and title = 'B published' from public.listings where id = b_pub),
    'the other supplier''s listing is unchanged');

  -- -------------------------------------------------------------------------
  -- 10. Protected fields, even on the supplier's own listing.
  -- -------------------------------------------------------------------------
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set created_at = '2099-01-01' where id = %L$q$, a_new)) = 'error 42501',
    'created_at cannot be changed (would pin a listing to the top of "Newest")');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set updated_at = '2099-01-01' where id = %L$q$, a_new)) = 'error 42501', 'updated_at cannot be changed');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set id = gen_random_uuid() where id = %L$q$, a_new)) = 'error 42501', 'id cannot be changed');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set supplier_id = %L where id = %L$q$, sb, a_new)) = 'error 42501', 'supplier_id cannot be reassigned to another supplier');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, format(
      $q$update public.listings set supplier_id = %L where id = %L$q$, sa, a_new)) = 'error 42501', 'supplier_id cannot be written on UPDATE at all');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, $q$insert into public.listings (supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
      values ('115e0000-0000-4000-8000-0000000000b1', 'Attributed to B', 'Nike', 'Jackets', 10, 100, 1, 'Draft')$q$) = 'error 42501',
    'a listing cannot be inserted on behalf of another supplier');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, $q$insert into public.listings (id, supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status)
      values (gen_random_uuid(), '115e0000-0000-4000-8000-0000000000a1', 'Chosen id', 'Nike', 'Jackets', 10, 100, 1, 'Draft')$q$) = 'error 42501',
    'id cannot be chosen on INSERT');
  perform pg_temp.check(pg_temp.write_as('authenticated', sa, $q$insert into public.listings (supplier_id, title, brand, category, pieces_per_bale, price, available_quantity, status, created_at)
      values ('115e0000-0000-4000-8000-0000000000a1', 'Backdated', 'Nike', 'Jackets', 10, 100, 1, 'Published', '2099-01-01')$q$) = 'error 42501',
    'created_at cannot be supplied on INSERT');
  perform pg_temp.check((select created_at = v_created and supplier_id = sa from public.listings where id = a_new),
    'after every attempt the listing''s created_at and supplier_id are unchanged');

  -- -------------------------------------------------------------------------
  -- 11. Reads unchanged.
  -- -------------------------------------------------------------------------
  update public.listings set status = 'OutOfStock', available_quantity = 0 where id = a_arch; -- owner fixture change
  perform pg_temp.check(pg_temp.visible_as('anon', null, array[b_pub, a_arch, u_draft, a_new]) = 2,
    'anon sees Published and OutOfStock listings only (not Draft or Archived)');
  perform pg_temp.check(pg_temp.visible_as('authenticated', r1, array[b_pub, a_arch, u_draft, a_new]) = 2,
    'a reseller sees the same public listings');
  perform pg_temp.check(pg_temp.visible_as('authenticated', sa, array[b_pub, a_arch, u_draft, a_new]) = 3,
    'a supplier also sees their own non-public listings (their Archived one), not other suppliers'' drafts');
  perform pg_temp.check(pg_temp.visible_as('authenticated', su, array[u_draft]) = 1,
    'an unverified supplier can still read their own listing');

  raise notice 'ALL LISTINGS WRITE PRIVILEGE CHECKS PASSED';
end;
$$;

rollback;
