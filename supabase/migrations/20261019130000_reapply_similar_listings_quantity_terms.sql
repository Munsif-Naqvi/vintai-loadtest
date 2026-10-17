-- Migration: re-apply public.similar_listings() with quantity terms ignored
--
-- 20261016222752_extended_generic_parameters_similar_listings.sql (multiplier
-- patterns like 25x / x25 / 50x and unit words such as pcs, qty, pack,
-- units excluded from similarity) has an EARLIER timestamp than
-- 20261018120000_similar_listings.sql, the original version of the same
-- function. Migrations run in timestamp order, so on any fresh database
-- (supabase db reset, a new project, local replays) the original ran last
-- and silently undid the quantity-term fix.
--
-- This migration re-creates the function exactly as in
-- 20261016222752_... (the body below is copied unchanged), so the newer
-- behaviour wins everywhere. On a database that already runs that version
-- it is a no-op. Both earlier files are kept: they are recorded as applied
-- in supabase_migrations.schema_migrations, and deleting or renaming them
-- would make `supabase db push` report a history mismatch.
--
-- Future changes to similar_listings() belong in a new migration after
-- this one.

create or replace function public.similar_listings(
  p_listing_id uuid,
  p_limit integer default 4,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  -- Garment-type vocabulary and generic bale vocabulary, stemmed with the
  -- same 'english' configuration as search_document.
  v_garment text[] := pg_catalog.tsvector_to_array(pg_catalog.to_tsvector('english'::regconfig,
    'jacket coat parka puffer gilet vest blazer windbreaker anorak bomber fleece hoodie sweatshirt '
    'sweater jumper knit knitwear cardigan crewneck shirt tshirt tee polo top blouse dress skirt '
    'jeans denim trousers pants cargo chino joggers leggings tracksuit overalls dungarees shorts '
    'boots shoes trainers sneakers cap hat beanie scarf bag'));
  v_generic text[] := pg_catalog.tsvector_to_array(pg_catalog.to_tsvector('english'::regconfig,
    'vintage bale mixed mix branded brand grade quality premium piece pcs pc kg kgs lot wholesale '
    'assorted selection item size style condition various collection bundle stock good great new used '
    'retro x pack qty multiplier count total set unit units'));

  v_ref_id uuid;
  v_ref_title text;
  v_ref_category text;
  v_ref_supplier uuid;
  v_ref_brand_compact text;
  v_ref_grade text;
  v_ref_brand_words text[];
  v_ref_a text[];
  v_ref_c text[];
  v_ref_garment text[];
  v_ref_title_words text[];
  v_ref_desc_words text[];
  v_any_keyword tsquery;
  v_result jsonb;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'invalid offset' using errcode = '22023';
  end if;

  select l.id, l.title, l.category, l.supplier_id, l.search_brand_compact, l.declared_grade::text,
         pg_catalog.tsvector_to_array(pg_catalog.to_tsvector('english'::regconfig, coalesce(l.search_brand, ''))),
         pg_catalog.tsvector_to_array(pg_catalog.ts_filter(l.search_document, '{a}')),
         pg_catalog.tsvector_to_array(pg_catalog.ts_filter(l.search_document, '{c}'))
  into v_ref_id, v_ref_title, v_ref_category, v_ref_supplier, v_ref_brand_compact, v_ref_grade,
       v_ref_brand_words, v_ref_a, v_ref_c
  from public.listings as l
  where l.id = p_listing_id
    and l.status in ('Published', 'OutOfStock');

  if v_ref_id is null then
    return pg_catalog.jsonb_build_object(
      'reference', null, 'total', 0, 'limit', p_limit, 'offset', p_offset, 'items', '[]'::jsonb
    );
  end if;

  -- Garment words in the reference title (brand words excluded, so a
  -- brand called e.g. "The Jacket Co" doesn't count as a garment).
  v_ref_garment := array(
    select w from pg_catalog.unnest(v_ref_a) as w
    where w = any(v_garment) and not (w = any(v_ref_brand_words))
  );

  -- Other meaningful title words (excluding generic words, numbers, and multiplier patterns like 25x or x25).
  v_ref_title_words := array(
    select w from pg_catalog.unnest(v_ref_a) as w
    where not (w = any(v_garment))
      and not (w = any(v_generic))
      and not (w = any(v_ref_brand_words))
      and w !~ '^[0-9]+$'             -- pure numbers (e.g. 25, 50)
      and w !~ '^[0-9]+x$'           -- quantity multipliers (e.g. 25x, 50x)
      and w !~ '^x[0-9]+$'           -- prefixed multipliers (e.g. x25, x50)
      and pg_catalog.char_length(w) >= 2
  );

  -- Meaningful description words (garment words included: "with hoods"
  -- in two descriptions is a real signal).
  v_ref_desc_words := array(
    select w from pg_catalog.unnest(v_ref_c) as w
    where not (w = any(v_generic))
      and not (w = any(v_ref_brand_words))
      and w !~ '^[0-9]+$'
      and w !~ '^[0-9]+x$'
      and w !~ '^x[0-9]+$'
      and pg_catalog.char_length(w) >= 3
  );

  -- Pre-filter: only listings in the same category, or whose document has
  -- at least one reference keyword, can qualify, so only those are
  -- scored. (An OR of the stemmed keywords; NULL when there are none.)
  select pg_catalog.to_tsquery('simple'::regconfig, pg_catalog.string_agg(pg_catalog.quote_literal(k.w), ' | '))
  into v_any_keyword
  from (
    select distinct w
    from pg_catalog.unnest(v_ref_garment || v_ref_title_words || v_ref_desc_words) as w
  ) as k;

  with candidates as (
    select
      l.id, l.title, l.brand, l.category, l.price, l.declared_grade, l.status, l.available_quantity,
      l.pieces_per_bale, l.created_at, l.supplier_id, l.search_brand_compact,
      pg_catalog.tsvector_to_array(pg_catalog.ts_filter(l.search_document, '{a}')) as a_words,
      pg_catalog.tsvector_to_array(pg_catalog.ts_filter(l.search_document, '{c}')) as c_words
    from public.listings as l
    where l.status in ('Published', 'OutOfStock')
      and l.id <> v_ref_id
      and (
        l.category = v_ref_category
        or (v_any_keyword is not null and l.search_document operator(pg_catalog.@@) v_any_keyword)
      )
  ),
  features as (
    select
      c.*,
      (c.category = v_ref_category) as same_category,
      pg_catalog.cardinality(array(select pg_catalog.unnest(c.a_words) intersect select pg_catalog.unnest(v_ref_garment))) as garment_shared,
      pg_catalog.cardinality(array(select pg_catalog.unnest(c.a_words) intersect select pg_catalog.unnest(v_ref_title_words))) as title_shared,
      pg_catalog.cardinality(array(select pg_catalog.unnest(c.c_words) intersect select pg_catalog.unnest(v_ref_desc_words))) as desc_shared
    from candidates as c
  ),
  scored as (
    select
      f.*,
      (
        case when f.same_category then case when v_ref_category = 'Others' then 1.0 else 3.0 end else 0 end
        + case when pg_catalog.cardinality(v_ref_garment) > 0
            then 3.0 * f.garment_shared / pg_catalog.cardinality(v_ref_garment) else 0 end
        + case when pg_catalog.cardinality(v_ref_title_words) > 0
            then 2.0 * least(f.title_shared, 3) / least(pg_catalog.cardinality(v_ref_title_words), 3) else 0 end
        + case when pg_catalog.cardinality(v_ref_desc_words) > 0
            then 1.0 * least(f.desc_shared, 4) / least(pg_catalog.cardinality(v_ref_desc_words), 4) else 0 end
        + case when v_ref_brand_compact is not null and f.search_brand_compact = v_ref_brand_compact then 0.5 else 0 end
        + case when f.declared_grade::text = v_ref_grade then 0.25 else 0 end
        - case when f.status = 'OutOfStock' or f.available_quantity <= 0 then 0.5 else 0 end
      )::numeric as score
    from features as f
    where (f.same_category and v_ref_category <> 'Others')
       or f.garment_shared > 0
       or f.title_shared >= 2
       or (f.title_shared >= 1 and f.desc_shared >= 2)
  ),
  diversified as (
    select
      s.*,
      s.score
        - 0.5 * (pg_catalog.row_number() over (
            partition by s.supplier_id order by s.score desc, s.created_at desc, s.id
          ) - 1)
        - case when s.supplier_id = v_ref_supplier then 0.75 else 0 end
        as final_score
    from scored as s
  ),
  ranked as (
    select
      d.*,
      pg_catalog.count(*) over () as total_count,
      pg_catalog.row_number() over (
        order by d.final_score desc, (d.supplier_id = v_ref_supplier) asc, d.score desc, d.created_at desc, d.id
      ) as ord
    from diversified as d
  )
  select pg_catalog.jsonb_build_object(
    'reference', pg_catalog.jsonb_build_object('id', v_ref_id, 'title', v_ref_title),
    'total', coalesce((select pg_catalog.max(r.total_count) from ranked as r), 0),
    'limit', p_limit,
    'offset', p_offset,
    'items', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', r.id,
            'title', r.title,
            'brand', r.brand,
            'category', r.category,
            'price', r.price,
            'declared_grade', r.declared_grade,
            'status', r.status,
            'available_quantity', r.available_quantity,
            'pieces_per_bale', r.pieces_per_bale,
            'created_at', r.created_at,
            'supplier_display_name', u.display_name,
            'similarity', pg_catalog.round(r.final_score, 3)
          )
          order by r.ord
        )
        from ranked as r
        left join public.users as u on u.id = r.supplier_id
        where r.ord > p_offset and r.ord <= p_offset + p_limit
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end;
$$;

comment on function public.similar_listings(uuid, integer, integer) is
  'Listings similar to a public reference listing, ranked by category, garment-type, title and description overlap (brand and grade only as small boosts), with supplier diversity. Ignores quantity multipliers (e.g. 25x, 50x) and generic unit terms. Returns {reference, total, limit, offset, items[]}.';

revoke all on function public.similar_listings(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.similar_listings(uuid, integer, integer) to anon, authenticated, service_role;
