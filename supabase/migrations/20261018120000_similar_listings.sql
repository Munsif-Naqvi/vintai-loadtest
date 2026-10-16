-- Migration: public.similar_listings() — text-and-metadata similarity for
-- "Similar items" on listing pages and /listings?similar_to=<id>.
--
-- First version, deliberately simple and explainable: no embeddings, no
-- vector store, no external service. It reuses the search foundation from
-- 20261015214210_listing_search_sql.sql: the stored, weighted
-- search_document (title + brand = weight A, category = B, description =
-- C, already normalized and English-stemmed) and search_brand_compact.
-- Nothing here changes tables, columns, RLS, indexes or search_listings().
--
-- Eligibility: the reference listing and every candidate must be public
-- (status Published or OutOfStock), hard-coded in the query exactly as in
-- search_listings(), so a Draft or Archived listing is never a reference
-- and never a result, whoever calls. SECURITY INVOKER keeps RLS as a
-- backstop. Only public fields are returned (the same item shape as
-- search_listings, including the supplier's public display_name).
--
-- Scoring (per candidate, against the reference):
--   * Keywords come from the stored document, never re-parsed:
--       garment words  title words naming a garment type (jacket, jean,
--                      hoodie, fleece, ...; GARMENT list below, stemmed)
--       title words    other title words, minus generic bale vocabulary
--                      (vintage, bale, mixed, branded, grade, pcs, ...),
--                      the reference's own brand words, and numbers
--       description    description words, filtered the same way
--   * score = 3.0  same category (1.0 if that category is "Others",
--                  which is a catch-all, not a garment family)
--           + 3.0 × share of the reference's garment words the candidate
--                  has in its title/brand
--           + 2.0 × title-word overlap (up to 3 shared words)
--           + 1.0 × description-word overlap (up to 4 shared words)
--           + 0.5  same brand            (small on purpose)
--           + 0.25 same declared grade
--           - 0.5  out of stock
--   * A candidate only qualifies with a meaningful signal: same category
--     (other than "Others"), a shared garment word, two shared title
--     words, or one shared title word plus two shared description words.
--     Brand, grade or one generic word alone never qualify, so a short or
--     empty section is preferred over weak matches.
--   * Supplier diversity: each further listing from the same supplier
--     loses 0.5, and listings from the reference's own supplier lose
--     another 0.75 (they already have "More from this supplier"). Results
--     are ordered by that adjusted score, other suppliers first on a tie,
--     then raw score, newest, id (stable for pagination).
--
-- Returns {reference: {id, title} | null, total, limit, offset, items[]}.
-- reference is null (and items empty) when p_listing_id is missing or not
-- a public listing; callers must not fall back to keyword search.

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
    'retro'));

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
  -- Other meaningful title words.
  v_ref_title_words := array(
    select w from pg_catalog.unnest(v_ref_a) as w
    where not (w = any(v_garment)) and not (w = any(v_generic)) and not (w = any(v_ref_brand_words))
      and w !~ '^[0-9]+$' and pg_catalog.char_length(w) >= 2
  );
  -- Meaningful description words (garment words included: "with hoods"
  -- in two descriptions is a real signal).
  v_ref_desc_words := array(
    select w from pg_catalog.unnest(v_ref_c) as w
    where not (w = any(v_generic)) and not (w = any(v_ref_brand_words))
      and w !~ '^[0-9]+$' and pg_catalog.char_length(w) >= 3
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
  'Listings similar to a public reference listing, ranked by category, garment-type, title and description overlap (brand and grade only as small boosts), with supplier diversity. Public listings only (Published/OutOfStock). Returns {reference, total, limit, offset, items[]}; reference is null for a missing or non-public id.';

revoke all on function public.similar_listings(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.similar_listings(uuid, integer, integer) to anon, authenticated, service_role;
