-- Migration: public supplier directory (search_suppliers) and a supplier
-- filter for search_listings
--
-- 1. public.search_suppliers(p_query, p_supplier_id)
--
--    The one definition of a publicly discoverable supplier, shared by the
--    /suppliers directory (p_query) and /suppliers/[id] (p_supplier_id):
--
--      role = 'supplier'
--      and supplier_verification_status = 'Verified'
--      and status = 'active'
--
--    so Pending, Rejected and NotApplied suppliers, resellers, and
--    suspended or deactivated accounts never appear.
--
--    SECURITY DEFINER with a fixed column list: it returns only id,
--    display_name and avatar_url, and does not depend on the broad
--    users_select_public policy (20260802145651_users_rls.sql). If that
--    policy is later narrowed, the directory keeps working and still
--    exposes nothing more than these three fields.
--
--    Name matching uses public.search_normalize() (the listing search's
--    normalization: case, apostrophes, punctuation and whitespace), plus
--    a space-free comparison so "Denim King" and "DenimKing" match:
--
--      3  exact name
--      2  whole-name prefix
--      1  word prefix or substring
--      0  typo (pg_trgm, same thresholds as search_listings: word
--         similarity >= 0.6 or similarity >= 0.4, queries of 4+ characters)
--
--    A blank query lists every eligible supplier; a query with nothing
--    searchable in it ("!!!") matches none, as in search_listings.
--    match_tier is null when there is no query. Rows are ordered by tier,
--    then normalized name (unnamed suppliers last), then name, then id, so
--    duplicate names still have a stable order. Live/upcoming ordering is
--    applied by the caller, which owns the broadcast-availability rules.
--
--    No limit: the directory shows every eligible supplier. The normalized
--    query contains only letters, digits and spaces, so it is safe inside
--    LIKE patterns without escaping.
--
-- 2. public.search_listings(..., p_supplier_id)
--
--    Re-created with one extra optional argument, p_supplier_id, applied
--    exactly like the category filter (both in the eligible set and in
--    the alternatives' "does this word match anything" check). Everything
--    else is unchanged from 20261016120000_brand_constrained_search.sql.
--    The old 10-argument signature is dropped first: keeping both would
--    make PostgREST's named-argument calls ambiguous.

-- Load pg_trgm before creating functions that SET its parameters (see
-- 20261016120000_brand_constrained_search.sql).
select extensions.similarity('', '');

-- ===========================================================================
-- 1. search_suppliers
-- ===========================================================================

create or replace function public.search_suppliers(
  p_query text default null,
  p_supplier_id uuid default null
)
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  match_tier smallint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_has_query boolean;
  v_query text;
  v_compact text;
begin
  if p_query is not null and pg_catalog.char_length(p_query) > 100 then
    raise exception 'query too long' using errcode = '22023';
  end if;

  v_has_query := coalesce(p_query, '') ~ '[^[:space:]]';
  v_query := public.search_normalize(p_query);
  v_compact := pg_catalog.replace(v_query, ' ', '');

  -- Nothing searchable in a non-blank query ("!!!"): no matches, as in
  -- search_listings. A blank query lists every eligible supplier.
  if v_has_query and v_query is null then
    return;
  end if;

  return query
  with eligible as (
    select
      u.id,
      u.display_name,
      u.avatar_url,
      public.search_normalize(u.display_name) as norm
    from public.users as u
    where u.role = 'supplier'
      and u.supplier_verification_status = 'Verified'
      and u.status = 'active'
      and (p_supplier_id is null or u.id = p_supplier_id)
  ),
  scored as (
    select
      e.*,
      case
        when v_query is null then null
        when e.norm is null then null
        when e.norm = v_query or pg_catalog.replace(e.norm, ' ', '') = v_compact then 3
        when e.norm like v_query || '%'
          or pg_catalog.replace(e.norm, ' ', '') like v_compact || '%' then 2
        when e.norm like '%' || v_query || '%'
          or pg_catalog.replace(e.norm, ' ', '') like '%' || v_compact || '%' then 1
        when pg_catalog.char_length(v_query) >= 4
          and (extensions.word_similarity(v_query, e.norm) >= 0.6
               or extensions.similarity(v_query, e.norm) >= 0.4) then 0
      end::smallint as tier
    from eligible as e
  )
  select s.id, s.display_name, s.avatar_url, s.tier
  from scored as s
  where v_query is null or s.tier is not null
  order by s.tier desc nulls last, s.norm asc nulls last, s.display_name asc nulls last, s.id asc;
end;
$$;

comment on function public.search_suppliers(text, uuid) is
  'Public supplier directory: Verified, active suppliers only, returning id, display_name and avatar_url. p_query ranks name matches (3 exact, 2 prefix, 1 word prefix/substring, 0 typo); p_supplier_id narrows to one supplier (the profile page).';

revoke all on function public.search_suppliers(text, uuid) from public, anon, authenticated;
grant execute on function public.search_suppliers(text, uuid) to anon, authenticated, service_role;

-- ===========================================================================
-- 2. search_listings with p_supplier_id
-- ===========================================================================

drop function if exists public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer, text);

create or replace function public.search_listings(
  p_query text default null,
  p_category text default null,
  p_grade text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_in_stock_only boolean default false,
  p_sort text default 'relevance',
  p_limit integer default 24,
  p_offset integer default 0,
  p_scope text default 'direct',
  p_supplier_id uuid default null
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
  v_sort text := coalesce(p_sort, 'relevance');
  v_scope text := coalesce(p_scope, 'direct');
  v_in_stock_only boolean := coalesce(p_in_stock_only, false);
  v_has_query boolean;
  v_query text;
  v_tokens text[];
  v_stems text[];          -- English stem of each word ('levis' -> 'levi')
  v_n integer;

  -- Brand recognition.
  v_brand_text text;          -- normalized brand words, e.g. 'levis'
  v_brand_compact text;       -- same without spaces
  v_brand_display text;       -- as written on a listing, e.g. 'Levi''s'
  v_brand_from integer;
  v_brand_to integer;
  v_brand_ambiguous boolean := false;

  -- Non-brand words and their per-word tsqueries (empty tsquery = stopword).
  v_terms text[] := '{}';
  v_term_queries tsquery[] := '{}';
  v_effective_count integer := 0;
  v_stopwords_only boolean := false;

  -- Alternatives.
  v_unmatched text[] := '{}';
  v_relaxed text[] := '{}';
  v_alt_mode text := 'none';  -- 'none' | 'other_brands' | 'partial'

  -- What the tier scores are computed against.
  v_score_query text;
  v_score_compact text;
  v_score_tsquery tsquery;

  -- Note: the two-array unnest(a, b) form below must stay unqualified (it
  -- is special FROM-clause syntax); pg_catalog is always searched first.
  v_term text;
  v_ord integer;
  v_tq tsquery;
  v_found boolean;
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
  if v_scope not in ('direct', 'alternatives') then
    raise exception 'invalid scope' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 or p_offset > 1000 then
    raise exception 'invalid offset' using errcode = '22023';
  end if;

  -- ---- Query parsing ----
  v_has_query := coalesce(p_query, '') ~ '[^[:space:]]';
  v_query := public.search_normalize(p_query);

  if v_query is not null then
    v_tokens := pg_catalog.string_to_array(v_query, ' ');
    v_n := pg_catalog.array_length(v_tokens, 1);
    select pg_catalog.array_agg(coalesce((pg_catalog.ts_lexize('english_stem', w))[1], w) order by o)
    into v_stems
    from unnest(v_tokens) with ordinality as x(w, o);

    -- Brand recognition against the brands of public listings (never
    -- drafts, whoever is asking). Spans of up to 5 words; the longest
    -- brand wins.
    -- A span is the brand if it equals it exactly, without spaces, or word
    -- for word by English stem (so "levi", "levis" and "Levi's" all name
    -- the brand "Levi's"; "nikes" names "Nike").
    select b.search_brand, b.search_brand_compact, b.brand, s.i, s.j
    into v_brand_text, v_brand_compact, v_brand_display, v_brand_from, v_brand_to
    from (
      select distinct on (l.search_brand_compact) l.search_brand, l.search_brand_compact, l.brand,
        (select pg_catalog.string_agg(coalesce((pg_catalog.ts_lexize('english_stem', w))[1], w), ' ' order by o)
         from unnest(pg_catalog.string_to_array(l.search_brand, ' ')) with ordinality as x(w, o)) as brand_stem
      from public.listings as l
      where l.status in ('Published', 'OutOfStock') and l.search_brand_compact is not null
      order by l.search_brand_compact, l.created_at desc
    ) as b
    join (
      select i, j,
        pg_catalog.array_to_string(v_tokens[i:j], ' ') as span,
        pg_catalog.array_to_string(v_stems[i:j], ' ') as span_stem
      from pg_catalog.generate_series(1, v_n) as i,
           pg_catalog.generate_series(i, least(v_n, i + 4)) as j
    ) as s
      on s.span = b.search_brand
      or pg_catalog.replace(s.span, ' ', '') = b.search_brand_compact
      or s.span_stem = b.brand_stem
    order by pg_catalog.char_length(b.search_brand_compact) desc, s.i
    limit 1;

    -- Conservative: a second, different brand named elsewhere in the query
    -- means we don't know which brand is meant.
    if v_brand_compact is not null and exists (
      select 1
      from (
        select distinct l.search_brand, l.search_brand_compact,
          (select pg_catalog.string_agg(coalesce((pg_catalog.ts_lexize('english_stem', w))[1], w), ' ' order by o)
           from unnest(pg_catalog.string_to_array(l.search_brand, ' ')) with ordinality as x(w, o)) as brand_stem
        from public.listings as l
        where l.status in ('Published', 'OutOfStock') and l.search_brand_compact is not null
      ) as b
      join (
        select i, j,
          pg_catalog.array_to_string(v_tokens[i:j], ' ') as span,
          pg_catalog.array_to_string(v_stems[i:j], ' ') as span_stem
        from pg_catalog.generate_series(1, v_n) as i,
             pg_catalog.generate_series(i, least(v_n, i + 4)) as j
      ) as s
        on s.span = b.search_brand
        or pg_catalog.replace(s.span, ' ', '') = b.search_brand_compact
        or s.span_stem = b.brand_stem
      where b.search_brand_compact <> v_brand_compact
        and (s.j < v_brand_from or s.i > v_brand_to)
    ) then
      v_brand_ambiguous := true;
      v_brand_text := null;
      v_brand_compact := null;
      v_brand_display := null;
    end if;

    -- Non-brand words, each with its own tsquery. The query's last word is
    -- a prefix (type-ahead). Stopwords get an empty tsquery.
    for v_ord in 1 .. v_n loop
      if v_brand_compact is not null and v_ord between v_brand_from and v_brand_to then
        continue;
      end if;
      v_term := v_tokens[v_ord];
      v_tq := pg_catalog.to_tsquery(
        'english'::regconfig,
        pg_catalog.quote_literal(v_term) || case when v_ord = v_n then ':*' else '' end
      );
      v_terms := v_terms || v_term;
      v_term_queries := v_term_queries || v_tq;
      if pg_catalog.numnode(v_tq) > 0 then
        v_effective_count := v_effective_count + 1;
      end if;
    end loop;

    -- A query of only stopwords ("the and") has no word to require; it
    -- then only matches through the strong (exact/prefix phrase) tier.
    v_stopwords_only := v_brand_compact is null and v_effective_count = 0;

    -- ---- Alternatives scope: decide what to relax ----
    if v_scope = 'alternatives' then
      if v_brand_compact is not null and v_effective_count > 0 then
        v_alt_mode := 'other_brands';
        select coalesce(pg_catalog.array_agg(u.t order by u.ord), '{}')
        into v_relaxed
        from unnest(v_terms, v_term_queries) with ordinality as u(t, tq, ord)
        where pg_catalog.numnode(u.tq) > 0;
      elsif v_brand_compact is null and v_effective_count >= 1 then
        -- Which words match nothing (under the active filters)?
        for v_term, v_tq in
          select u.t, u.tq from unnest(v_terms, v_term_queries) as u(t, tq)
          where pg_catalog.numnode(u.tq) > 0
        loop
          select exists (
            select 1
            from public.listings as l
            where l.status in ('Published', 'OutOfStock')
              and (p_category is null or l.category = p_category)
              and (p_supplier_id is null or l.supplier_id = p_supplier_id)
              and (p_grade is null or l.declared_grade::text = p_grade)
              and (p_min_price is null or l.price >= p_min_price)
              and (p_max_price is null or l.price <= p_max_price)
              and (not v_in_stock_only or (l.status = 'Published' and l.available_quantity > 0))
              and (
                l.search_document operator(pg_catalog.@@) v_tq
                or (' ' || coalesce(l.search_title, '')) like '% ' || v_term || '%'
                or (' ' || coalesce(l.search_brand, '')) like '% ' || v_term || '%'
                or (pg_catalog.char_length(v_term) >= 4
                    and (v_term operator(extensions.<%) coalesce(l.search_title, '')
                         or v_term operator(extensions.<%) coalesce(l.search_brand, '')
                         or v_term operator(extensions.%) coalesce(l.search_brand, '')))
              )
          ) into v_found;
          if v_found then
            v_relaxed := v_relaxed || v_term;
          else
            v_unmatched := v_unmatched || v_term;
          end if;
        end loop;
        if pg_catalog.cardinality(v_unmatched) > 0 and pg_catalog.cardinality(v_relaxed) > 0 then
          v_alt_mode := 'partial';
        end if;
      end if;
    end if;

    -- ---- What tiers are scored against ----
    if v_scope = 'alternatives' and v_alt_mode <> 'none' then
      v_score_query := pg_catalog.array_to_string(v_relaxed, ' ');
    else
      v_score_query := v_query;
    end if;
    v_score_compact := pg_catalog.replace(v_score_query, ' ', '');
    select pg_catalog.to_tsquery(
      'english'::regconfig,
      pg_catalog.string_agg(
        pg_catalog.quote_literal(t.token) || case when t.ord = t.total then ':*' else '' end,
        ' & ' order by t.ord
      )
    )
    into v_score_tsquery
    from (
      select token, ord, pg_catalog.count(*) over () as total
      from pg_catalog.unnest(pg_catalog.string_to_array(v_score_query, ' ')) with ordinality as u(token, ord)
    ) as t;
  end if;

  with eligible as (
    select l.*
    from public.listings as l
    where l.status in ('Published', 'OutOfStock')
      and (p_category is null or l.category = p_category)
      and (p_supplier_id is null or l.supplier_id = p_supplier_id)
      and (p_grade is null or l.declared_grade::text = p_grade)
      and (p_min_price is null or l.price >= p_min_price)
      and (p_max_price is null or l.price <= p_max_price)
      and (not v_in_stock_only or (l.status = 'Published' and l.available_quantity > 0))
  ),
  checked as (
    select
      e.*,
      -- The recognized brand, from the brand field only.
      (v_brand_compact is null
        or e.search_brand_compact = v_brand_compact
        or (' ' || coalesce(e.search_brand, '') || ' ') like '% ' || v_brand_text || ' %'
      ) as brand_ok,
      -- Every non-stopword, non-brand word is satisfied.
      not exists (
        select 1
        from unnest(v_terms, v_term_queries) as u(t, tq)
        where pg_catalog.numnode(u.tq) > 0
          and not (
            e.search_document operator(pg_catalog.@@) u.tq
            or (' ' || coalesce(e.search_title, '')) like '% ' || u.t || '%'
            or (' ' || coalesce(e.search_brand, '')) like '% ' || u.t || '%'
            or (pg_catalog.char_length(u.t) >= 4
                and (u.t operator(extensions.<%) coalesce(e.search_title, '')
                     or u.t operator(extensions.<%) coalesce(e.search_brand, '')
                     or u.t operator(extensions.%) coalesce(e.search_brand, '')))
          )
      ) as terms_ok,
      -- Every relaxed word is satisfied (alternatives, partial mode).
      not exists (
        select 1
        from pg_catalog.unnest(v_relaxed) as r(t)
        where not (
          e.search_document operator(pg_catalog.@@) pg_catalog.to_tsquery('english'::regconfig, pg_catalog.quote_literal(r.t) || ':*')
          or (' ' || coalesce(e.search_title, '')) like '% ' || r.t || '%'
          or (' ' || coalesce(e.search_brand, '')) like '% ' || r.t || '%'
          or (pg_catalog.char_length(r.t) >= 4
              and (r.t operator(extensions.<%) coalesce(e.search_title, '')
                   or r.t operator(extensions.<%) coalesce(e.search_brand, '')
                   or r.t operator(extensions.%) coalesce(e.search_brand, '')))
        )
      ) as relaxed_ok
    from eligible as e
  ),
  scored as (
    select
      c.*,
      case
        when v_score_query is null then null
        when c.search_brand_compact = v_score_compact then 1.0
        when c.search_title = v_score_query then 0.95
        when c.search_brand like v_score_query || '%' then 0.8
        when c.search_title like v_score_query || '%'
             or c.search_title like '% ' || v_score_query || '%' then 0.7
      end as strong_score,
      case
        when v_score_tsquery is not null and pg_catalog.numnode(v_score_tsquery) > 0
             and c.search_document operator(pg_catalog.@@) v_score_tsquery
          then pg_catalog.ts_rank_cd(c.search_document, v_score_tsquery, 32)
      end as fts_score,
      case
        when v_score_query is not null
          then greatest(
            extensions.word_similarity(v_score_query, coalesce(c.search_title, '')),
            extensions.similarity(coalesce(c.search_brand, ''), v_score_query)
          )
      end as typo_score
    from checked as c
  ),
  matched as (
    select
      s.*,
      case
        when not v_has_query then 0
        when s.strong_score is not null then 3
        when s.fts_score is not null then 2
        else 1
      end::smallint as match_tier,
      coalesce(s.strong_score, s.fts_score, s.typo_score, 0)::real as tier_score,
      (s.status = 'Published' and s.available_quantity > 0) as in_stock
    from scored as s
    where case
      -- Browsing: everything eligible (direct scope only).
      when not v_has_query then v_scope = 'direct'
      -- Nothing searchable in a non-blank query ("!!!"): no matches.
      when v_query is null then false
      when v_scope = 'direct' then
        s.brand_ok and s.terms_ok and (not v_stopwords_only or s.strong_score is not null)
      when v_alt_mode = 'other_brands' then
        s.terms_ok and not s.brand_ok
      when v_alt_mode = 'partial' then
        s.relaxed_ok
      else false
    end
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
    'scope', v_scope,
    'interpretation', case when v_query is null then null else pg_catalog.jsonb_build_object(
      'brand', v_brand_display,
      'brand_ambiguous', v_brand_ambiguous,
      'terms', nullif(pg_catalog.array_to_string(v_terms, ' '), ''),
      'relaxed_terms', case when v_alt_mode = 'none' then null else pg_catalog.array_to_string(v_relaxed, ' ') end,
      'unmatched_terms', pg_catalog.to_jsonb(v_unmatched)
    ) end,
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

comment on function public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer, text, uuid) is
  'Marketplace listing search shared by autocomplete and the results page. Public listings only (Published/OutOfStock), whatever the caller. p_scope: direct (full query) or alternatives (near-misses when there are no direct matches). p_supplier_id narrows results to one supplier''s listings. Returns {total, limit, offset, scope, interpretation, items[]}.';

revoke all on function public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer, text, uuid)
  from public, anon, authenticated;
grant execute on function public.search_listings(text, text, text, numeric, numeric, boolean, text, integer, integer, text, uuid)
  to anon, authenticated, service_role;
