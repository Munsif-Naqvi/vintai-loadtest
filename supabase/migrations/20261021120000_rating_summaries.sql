-- Migration: batched rating summaries for listing cards and the supplier
-- directory
--
-- Listing cards (homepage sections, /listings results) show each listing's
-- rating as "★ 4.8 (12)". get_listing_reviews() (20261020120000_order_reviews.sql)
-- serves one listing at a time; calling it per card would be one round
-- trip per card. This returns the same two numbers for a page of listings
-- in one call. No new data and no new review rules:
--
--   * the same verified set as get_listing_reviews(): reviews whose order
--     is still Completed, on public listings (Published/OutOfStock);
--   * rating_average is the same unrounded mean of listing ratings only
--     (supplier ratings never count);
--   * listings without such reviews are simply absent (cards then show no
--     rating, never a zero);
--   * only listing ids, counts and averages leave the function.
--
-- At most 200 ids per call (a results page is 24, the homepage under 100).

create or replace function public.get_listing_rating_summaries(p_listing_ids uuid[])
returns table (listing_id uuid, rating_count bigint, rating_average numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_listing_ids is null or pg_catalog.cardinality(p_listing_ids) > 200 then
    raise exception 'between 0 and 200 listing ids are required' using errcode = '22023';
  end if;

  return query
  select r.listing_id, pg_catalog.count(*), pg_catalog.avg(r.rating)
  from public.listing_reviews as r
  join public.orders as o on o.id = r.order_id and o.buyer_id = r.buyer_id and o.listing_id = r.listing_id
  join public.listings as l on l.id = r.listing_id
  where r.listing_id = any (p_listing_ids)
    and o.status = 'Completed'
    and l.status in ('Published', 'OutOfStock')
  group by r.listing_id;
end;
$$;

comment on function public.get_listing_rating_summaries(uuid[]) is
  'Rating count and unrounded average per public listing, over verified (Completed-order) listing reviews; listings without reviews are omitted. Same numbers as get_listing_reviews(), for up to 200 listings at once.';

revoke all on function public.get_listing_rating_summaries(uuid[]) from public, anon, authenticated;
grant execute on function public.get_listing_rating_summaries(uuid[]) to anon, authenticated, service_role;

-- ===========================================================================
-- Supplier summaries for the /suppliers directory, where each supplier's
-- section shows "★ 4.9 (27)" beside their name. Same rules as
-- get_supplier_reviews(): direct supplier ratings only (never listing
-- ratings), reviews whose order is still Completed, suppliers in the
-- public directory (Verified, active). Suppliers without such reviews are
-- absent. At most 200 ids per call; callers batch beyond that.
-- ===========================================================================

create or replace function public.get_supplier_rating_summaries(p_supplier_ids uuid[])
returns table (supplier_id uuid, rating_count bigint, rating_average numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_supplier_ids is null or pg_catalog.cardinality(p_supplier_ids) > 200 then
    raise exception 'between 0 and 200 supplier ids are required' using errcode = '22023';
  end if;

  return query
  select r.supplier_id, pg_catalog.count(*), pg_catalog.avg(r.rating)
  from public.supplier_reviews as r
  join public.orders as o on o.id = r.order_id and o.buyer_id = r.buyer_id and o.listing_id = r.listing_id
  join public.users as s on s.id = r.supplier_id
  where r.supplier_id = any (p_supplier_ids)
    and o.status = 'Completed'
    and s.role = 'supplier'
    and s.supplier_verification_status = 'Verified'
    and s.status = 'active'
  group by r.supplier_id;
end;
$$;

comment on function public.get_supplier_rating_summaries(uuid[]) is
  'Rating count and unrounded average per directory supplier, over verified (Completed-order) supplier reviews only; suppliers without reviews are omitted. Same numbers as get_supplier_reviews(), for up to 200 suppliers at once.';

revoke all on function public.get_supplier_rating_summaries(uuid[]) from public, anon, authenticated;
grant execute on function public.get_supplier_rating_summaries(uuid[]) to anon, authenticated, service_role;
