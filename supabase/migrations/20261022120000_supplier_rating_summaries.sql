-- Migration: batched supplier rating summaries for the /suppliers directory
--
-- Follows 20261021120000_listing_rating_summaries.sql (listing cards) with
-- the supplier counterpart. No new data and no new review rules.

-- Supplier summaries for the /suppliers directory, where each supplier's
-- section shows "★ 4.9 (27)" beside their name. Same rules as
-- get_supplier_reviews(): direct supplier ratings only (never listing
-- ratings), reviews whose order is still Completed, suppliers in the
-- public directory (Verified, active). Suppliers without such reviews are
-- absent. At most 200 ids per call; callers batch beyond that.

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
