-- Migration: explicit table privileges for the API roles
--
-- Until now every migration relied on Supabase's default privileges to
-- give anon / authenticated / service_role access to tables in public.
-- Newer Supabase setups no longer grant those automatically (seen on a
-- local stack: anon had no SELECT on public.listings, so signed-out
-- browsing and search failed with "permission denied"), so the access the
-- RLS policies assume is now granted explicitly.
--
-- Rules followed:
--   * anon / authenticated get exactly the commands that have an RLS
--     policy for them (policies "to public" cover both). RLS still decides
--     which rows; a privilege without a policy would only ever see zero
--     rows, so none is granted where no policy exists (e.g. orders INSERT,
--     live_session_viewers, which are written through RPCs).
--   * service_role (server-only, bypasses RLS) gets exactly the commands
--     the server code performs with the service-role client.
--   * GRANT is additive and idempotent: on a project that already has the
--     broad Supabase defaults this changes nothing, and nothing is revoked.
--   * Function EXECUTE grants are unchanged: every RPC the app calls
--     already has an explicit grant in its own migration.

grant usage on schema public to anon, authenticated, service_role;

-- users: public profiles readable; a user updates their own row.
grant select on public.users to anon, authenticated;
grant update on public.users to authenticated;

-- listings: Published/OutOfStock readable by everyone (and own rows by
-- suppliers); verified suppliers insert/update their own.
grant select on public.listings to anon, authenticated;
grant insert, update on public.listings to authenticated;

-- listing_media: public covers readable; owners manage their media.
grant select on public.listing_media to anon, authenticated;
grant insert, update, delete on public.listing_media to authenticated;

-- live_sessions: Scheduled/Live readable by everyone; owners create/update.
grant select on public.live_sessions to anon, authenticated;
grant insert, update on public.live_sessions to authenticated;

-- live_session_selected_listings: public upcoming-listing previews (also
-- needed for Realtime postgres_changes); owners add/remove.
grant select on public.live_session_selected_listings to anon, authenticated;
grant insert, delete on public.live_session_selected_listings to authenticated;

-- presentations: readable for public sessions; owners create/update.
grant select on public.presentations to anon, authenticated;
grant insert, update on public.presentations to authenticated;

-- grading_jobs / grading_job_media: owners read; writes go through RPCs.
grant select on public.grading_jobs to authenticated;
grant select on public.grading_job_media to authenticated;

-- orders: buyers and suppliers read their own; writes go through RPCs.
grant select on public.orders to authenticated;

-- service_role: what the server does with the service-role client
-- (initiate-purchase inserts orders; AI grading reads the presented
-- listing and media and updates the grading job).
grant select, insert on public.orders to service_role;
grant select, update on public.grading_jobs to service_role;
grant select on public.grading_job_media to service_role;
grant select on public.listings to service_role;
grant select on public.presentations to service_role;
