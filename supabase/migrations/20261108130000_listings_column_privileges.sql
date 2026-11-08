-- Migration: column-level INSERT/UPDATE on public.listings
--
-- 20261015232623_explicit_api_grants.sql granted table-wide INSERT and
-- UPDATE on public.listings to authenticated. RLS (listings_insert_own /
-- listings_update_own) limits which ROWS a client can write (a Verified
-- supplier's own), but RLS can't limit COLUMNS, so a Verified supplier
-- could write, through the REST API, columns no product flow writes:
--
--   * created_at: drives the marketplace "Newest" sort and tie-breaks in
--     search_listings() and similar_listings(), and the supplier directory
--     previews. Setting it to a far-future date pins a listing to the top.
--   * updated_at: forged freely.
--   * id: chosen on INSERT, or changed on an UPDATE of an unreferenced row.
--
-- Same fix as public.users in 20261016180000_security_hardening.sql:
-- clients get column-level privileges for exactly the columns the
-- Server Actions write (features/listings/actions):
--
--   INSERT (createListing):   supplier_id, title, description, brand,
--                             category, pieces_per_bale, price,
--                             available_quantity, declared_grade, status
--   UPDATE (updateListing):   title, description, brand, category,
--                             pieces_per_bale, price, available_quantity,
--                             declared_grade, status
--   UPDATE (publish/archive/restoreListing): status
--
-- id, created_at and updated_at keep their defaults; supplier_id can be
-- set only on INSERT, where listings_insert_own still requires it to be
-- auth.uid(). The RLS policies, SELECT, and every other privilege are
-- unchanged. The payment RPCs that move stock are SECURITY DEFINER and
-- don't use these privileges.
--
-- Hosted projects may carry broader grants from Supabase's default
-- privileges, and in PostgreSQL a column-level grant survives a
-- table-level REVOKE. So both levels are revoked from every client role
-- (for all current columns) before the narrow grants. Idempotent.

revoke insert, update on public.listings from public, anon, authenticated;

do $$
declare
  v_column name;
begin
  for v_column in
    select attname
    from pg_attribute
    where attrelid = 'public.listings'::regclass
      and attnum > 0
      and not attisdropped
  loop
    execute format(
      'revoke insert (%1$I), update (%1$I) on public.listings from public, anon, authenticated',
      v_column
    );
  end loop;
end;
$$;

grant insert (
  supplier_id,
  title,
  description,
  brand,
  category,
  pieces_per_bale,
  price,
  available_quantity,
  declared_grade,
  status
) on public.listings to authenticated;

grant update (
  title,
  description,
  brand,
  category,
  pieces_per_bale,
  price,
  available_quantity,
  declared_grade,
  status
) on public.listings to authenticated;
