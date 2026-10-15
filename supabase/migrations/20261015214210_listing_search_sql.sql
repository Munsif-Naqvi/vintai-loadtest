-- Migration: listing search foundation (pg_trgm, normalized search
-- columns, indexes, public.search_listings)
--
-- One database function owns matching, normalization, eligibility and
-- ranking, so autocomplete and the full results page can never drift
-- apart. Search only ever reads fields that already exist on
-- public.listings (title, brand, category, description, declared_grade,
-- price, available_quantity, status, created_at) plus the supplier's
-- public display_name.
--
-- Nothing here changes RLS, existing columns, existing queries, or
-- listing lifecycle behaviour.

-- =========================================================================
-- 1. pg_trgm, in Supabase's extensions schema (config.toml already puts
--    `extensions` on every request's search_path).
-- =========================================================================

create extension if not exists pg_trgm with schema extensions;

-- =========================================================================
-- 2. search_normalize(): the single normalization rule for both stored
--    search columns and incoming queries.
--
--    lower-case -> drop apostrophes (so Levi's / LEVI’S / Levis all become
--    "levis") -> every other run of non-alphanumeric characters becomes one
--    space (& - . / , etc.) -> trim. NULL for input with no searchable
--    characters. Display values are never touched.
--
--    Deliberately left executable by everyone (the default): it is pure,
--    and the stored generated columns below call it on every insert and
--    update made by suppliers.
-- =========================================================================

create or replace function public.search_normalize(p_value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select nullif(
    pg_catalog.btrim(
      pg_catalog.regexp_replace(
        pg_catalog.regexp_replace(pg_catalog.lower(p_value), '[''`´‘’]', '', 'g'),
        '[^[:alnum:]]+', ' ', 'g'
      )
    ),
    ''
  );
$$;

comment on function public.search_normalize(text) is
  'Search normalization: lower-case, apostrophes removed, other punctuation/whitespace runs collapsed to one space, trimmed. NULL if nothing searchable remains.';

-- =========================================================================
-- 3. Stored generated search columns. Generated columns can't reference
--    each other, so each calls search_normalize() directly.
--    search_brand_compact also removes spaces, so "Tommy Hilfiger",
--    "tommy-hilfiger" and "TommyHilfiger" match each other exactly.
-- =========================================================================

alter table public.listings
  add column search_title text
    generated always as (public.search_normalize(title)) stored,
  add column search_brand text
    generated always as (public.search_normalize(brand)) stored,
  add column search_brand_compact text
    generated always as (pg_catalog.replace(public.search_normalize(brand), ' ', '')) stored,
  add column search_document tsvector
    generated always as (
      pg_catalog.setweight(pg_catalog.to_tsvector('english'::regconfig, coalesce(public.search_normalize(title), '')), 'A')
      || pg_catalog.setweight(pg_catalog.to_tsvector('english'::regconfig, coalesce(public.search_normalize(brand), '')), 'A')
      || pg_catalog.setweight(pg_catalog.to_tsvector('english'::regconfig, coalesce(public.search_normalize(category), '')), 'B')
      || pg_catalog.setweight(pg_catalog.to_tsvector('english'::regconfig, coalesce(public.search_normalize(description), '')), 'C')
    ) stored;

comment on column public.listings.search_title is 'search_normalize(title); search-only, never displayed.';
comment on column public.listings.search_brand is 'search_normalize(brand); search-only, never displayed.';
comment on column public.listings.search_brand_compact is 'search_normalize(brand) without spaces; search-only, never displayed.';
comment on column public.listings.search_document is 'Weighted full-text document: title/brand A, category B, description C.';

-- =========================================================================
-- 4. Indexes. The listings table previously had only its primary key.
--    - GIN tsvector: full-text tier.
--    - GIN trigram on search_title / search_brand: typo tier, and the
--      strong tier's LIKE prefix/word-prefix tests.
--    - btree on search_brand_compact: exact brand tier.
--    - btree (status, created_at) / (status, price): eligibility filter
--      plus the newest and price sorts.
--    Note: under RLS (anon/authenticated) only leakproof operators can use
--    an index ahead of the policy check, so the equality lookups use their
--    indexes but the LIKE / full-text / trigram tests run as a filter over
--    the status-index scan (see search_listings below). The GIN indexes
--    serve contexts where RLS does not apply.
-- =========================================================================

create index listings_search_document_idx
  on public.listings using gin (search_document);

create index listings_search_title_trgm_idx
  on public.listings using gin (search_title extensions.gin_trgm_ops);

create index listings_search_brand_trgm_idx
  on public.listings using gin (search_brand extensions.gin_trgm_ops);

create index listings_search_brand_compact_idx
  on public.listings (search_brand_compact);

create index listings_status_created_at_idx
  on public.listings (status, created_at desc);

create index listings_status_price_idx
  on public.listings (status, price);

-- =========================================================================
-- 5. search_listings()
--
--    Eligibility: status IN ('Published', 'OutOfStock') is hard-coded in
--    the query, never left to RLS alone. SECURITY INVOKER means RLS still
--    applies as a backstop, but RLS lets a supplier read their own Draft
--    and Archived rows (listings_select_own), so without this filter a
--    supplier would find their own unpublished listings.
--
--    Matching tiers (each listing appears once, at its best tier):
--      3 strong:    exact brand (incl. spacing variants), exact title,
--                   brand prefix, title word-prefix
--                   (category words are matched by the full-text tier)
--      2 full-text: all query words match the weighted document; the last
--                   word is a prefix (supports type-ahead)
--      1 typo:      trigram word-similarity on title or similarity on
--                   brand, only for queries of 3+ characters
--
--    Sorts:
--      relevance (default): tier, then in-stock before out-of-stock,
--                           then score within the tier, newest, id
--      newest / price_asc / price_desc: applied across every qualifying
--                           match, tier ignored; ties by relevance then id
--    With no query (NULL or blank), every eligible listing that passes
--    the filters qualifies (relevance then means in-stock first, newest).
--    A non-blank query with nothing searchable in it (e.g. "!!!") matches
--    nothing, rather than everything.
--
--    Filters are applied before counting and pagination, so `total`
--    is the number of listings matching query + filters, and is returned
--    even when the requested page is past the end.
--
--    Inputs are only ever used as values: no dynamic SQL. The tsquery is
--    built from normalized tokens via quote_literal(), so no character of
--    user input is interpreted as tsquery syntax.
--
--    Invalid input raises SQLSTATE 22023 (invalid_parameter_value) with a
--    short message; callers should validate first and show their own
--    wording, never the database's.
-- =========================================================================

create or replace function public.search_listings(
  p_query text default null,
  p_category text default null,
  p_grade text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_in_stock_only boolean default false,
  p_sort text default 'relevance',
  p_limit integer default 24,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
set pg_trgm.similarity_threshold = 0.4
set pg_trgm.word_similarity_threshold = 0.6
as $$
declare
  v_query text;
  v_query_compact text;
  v_tsquery tsquery;
  v_has_query boolean;
  v_sort text := coalesce(p_sort, 'relevance');
  v_in_stock_only boolean := coalesce(p_in_stock_only, false);
  v_result jsonb;
begin
  -- ---- Bounds (enforced here, whatever the caller validated) ----
  if p_query is not null and pg_catalog.char_length(p_query) > 100 then
    raise exception 'query too long' using errcode = '22023';
  end if;
  if p_category is not null and pg_catalog.char_length(p_category) > 60 then
    raise exception 'invalid category' using errcode = '22023';
  end if;
  if p_grade is not null and not exists (
    select 1 from pg_catalog.unnest(pg_catalog.enum_range(null::public.listing_grade)) as g(value)
    where g.value::text = p_grade
  ) then
    raise exception 'invalid grade' using errcode = '22023';
  end if;
  if (p_min_price is not null and (p_min_price < 0 or p_min_price > 10000000))
     or (p_max_price is not null and (p_max_price < 0 or p_max_price > 10000000))
     or (p_min_price is not null and p_max_price is not null and p_min_price > p_max_price) then
    raise exception 'invalid price range' using errcode = '22023';
  end if;
  if v_sort not in ('relevance', 'newest', 'price_asc', 'price_desc') then
    raise exception 'invalid sort' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'invalid offset' using errcode = '22023';
  end if;

  -- ---- Query normalization ----
  v_query := public.search_normalize(p_query);
  v_query_compact := pg_catalog.replace(v_query, ' ', '');
  v_has_query := coalesce(p_query, '') ~ '[^[:space:]]';

  if v_query is not null then
    select pg_catalog.to_tsquery(
      'english'::regconfig,
      pg_catalog.string_agg(
        pg_catalog.quote_literal(t.token) || case when t.ord = t.total then ':*' else '' end,
        ' & ' order by t.ord
      )
    )
    into v_tsquery
    from (
      select token, ord, pg_catalog.count(*) over () as total
      from pg_catalog.unnest(pg_catalog.string_to_array(v_query, ' ')) with ordinality as u(token, ord)
    ) as t;
  end if;

  with eligible as (
    select l.*
    from public.listings as l
    where l.status in ('Published', 'OutOfStock')
      and (p_category is null or l.category = p_category)
      and (p_grade is null or l.declared_grade::text = p_grade)
      and (p_min_price is null or l.price >= p_min_price)
      and (p_max_price is null or l.price <= p_max_price)
      and (not v_in_stock_only or (l.status = 'Published' and l.available_quantity > 0))
      -- Candidate test; mirrors the tier tests below.
      --
      -- Performance note (measured on 20k listings): because this function
      -- is SECURITY INVOKER, the listings RLS policy is a security barrier
      -- and only leakproof operators may be evaluated before it. LIKE, @@
      -- and the pg_trgm operators are not leakproof, so for anon/
      -- authenticated callers these predicates are applied as a filter
      -- over the public listings (found via the status index), not via
      -- the GIN indexes. A single pass like this was the fastest invoker
      -- shape measured (~90 ms at 13k public rows; separate UNION branches
      -- were slower). The GIN indexes are used when RLS does not apply.
      and (
        not v_has_query
        or l.search_brand_compact = v_query_compact
        or l.search_title = v_query
        or l.search_brand like v_query || '%'
        or l.search_title like v_query || '%'
        or l.search_title like '% ' || v_query || '%'
        or l.search_document operator(pg_catalog.@@) v_tsquery
        or (pg_catalog.char_length(v_query) >= 3
            and (v_query operator(extensions.<%) l.search_title
                 or l.search_brand operator(extensions.%) v_query))
      )
  ),
  scored as (
    select
      e.*,
      case
        when v_query is null then null
        when e.search_brand_compact = v_query_compact then 1.0
        when e.search_title = v_query then 0.95
        when e.search_brand like v_query || '%' then 0.8
        when e.search_title like v_query || '%'
             or e.search_title like '% ' || v_query || '%' then 0.7
      end as strong_score,
      case
        when v_query is not null and v_tsquery is not null
             and e.search_document operator(pg_catalog.@@) v_tsquery
          then pg_catalog.ts_rank_cd(e.search_document, v_tsquery, 32)
      end as fts_score,
      case
        when v_query is not null and pg_catalog.char_length(v_query) >= 3
             and (v_query operator(extensions.<%) e.search_title
                  or e.search_brand operator(extensions.%) v_query)
          then greatest(
            extensions.word_similarity(v_query, coalesce(e.search_title, '')),
            extensions.similarity(e.search_brand, v_query)
          )
      end as typo_score
    from eligible as e
  ),
  matched as (
    select
      s.*,
      case
        when not v_has_query then 0
        when s.strong_score is not null then 3
        when s.fts_score is not null then 2
        when s.typo_score is not null then 1
      end::smallint as match_tier,
      coalesce(s.strong_score, s.fts_score, s.typo_score, 0)::real as tier_score,
      (s.status = 'Published' and s.available_quantity > 0) as in_stock
    from scored as s
    where (not v_has_query)
       or s.strong_score is not null
       or s.fts_score is not null
       or s.typo_score is not null
  ),
  counted as (
    select
      m.*,
      pg_catalog.count(*) over () as total_count,
      pg_catalog.row_number() over (
        order by
          case when v_sort = 'price_asc' then m.price end asc nulls last,
          case when v_sort = 'price_desc' then m.price end desc nulls last,
          case when v_sort = 'newest' then m.created_at end desc nulls last,
          case when v_sort = 'relevance' then m.match_tier end desc,
          case when v_sort = 'relevance' then m.in_stock end desc,
          m.match_tier desc,
          m.tier_score desc,
          m.created_at desc,
          m.id
      ) as ord
    from matched as m
  )
  select pg_catalog.jsonb_build_object(
    'total', coalesce((select pg_catalog.max(c.total_count) from counted as c), 0),
    'limit', p_limit,
    'offset', p_offset,
    'items', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', p.id,
            'title', p.title,
            'brand', p.brand,
            'category', p.category,
            'price', p.price,
            'declared_grade', p.declared_grade,
            'status', p.status,
            'available_quantity', p.available_quantity,
            'pieces_per_bale', p.pieces_per_bale,
            'created_at', p.created_at,
            'supplier_display_name', u.display_name,
            'match_tier', p.match_tier,
            'relevance', p.match_tier + p.tier_score
          )
          order by p.ord
        )
        from counted as p
        left join public.users as u on u.id = p.supplier_id
        where p.ord > p_offset and p.ord <= p_offset + p_limit
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end;
$$;

comment on function public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer) is
  'Marketplace listing search shared by autocomplete and the results page. Public listings only (Published/OutOfStock), whatever the caller. Returns {total, limit, offset, items[]}.';

revoke all on function public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer)
  to anon, authenticated, service_role;
