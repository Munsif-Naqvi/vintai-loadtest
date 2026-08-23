-- Migration: live_session_selected_listings (pre-selection feature, Option A+B)
--
-- A supplier may optionally select, before or during a live session,
-- which of their own Published listings they intend to present.
-- Viewers see these as "upcoming" — but see this feature's design note
-- below for why "upcoming" here does NOT mean "not yet shown."
--
-- Deliberately a plain table with RLS-enforced INSERT/DELETE, not a
-- SECURITY DEFINER RPC — mirrors presentations_insert_own/
-- presentations_update_own's own convention exactly (see
-- 20260802000700_presentations_rls.sql), which already established that
-- a simple, single-row, non-atomic-transition mutation in this exact
-- feature area doesn't need RPC machinery. present_listing() is an RPC
-- because it performs a genuine atomic multi-row transition (closing the
-- old presentation, opening a new one, in one statement) — nothing here
-- has that complexity. Selecting or deselecting a listing is always a
-- single INSERT or single DELETE, independently safe either way.
--
-- Design note (Option A, agreed): this project already allows a
-- supplier to present the same listing more than once in a session, so
-- "upcoming" cannot mean "not yet shown" without being actively
-- misleading. The model here is simply: every selected listing except
-- whichever one is currently active is "upcoming" — regardless of
-- whether it's been shown before. "Shown before" (Option B) is a
-- separate, purely informational signal layered on top, derived from
-- the EXISTING presentations table (a presentations row already exists
-- for this live_session_id + listing_id) — no new tracking column or
-- table for that specific part; it's a read-time check, not stored
-- state.

create table public.live_session_selected_listings (
  live_session_id uuid not null references public.live_sessions (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (live_session_id, listing_id)
);

alter table public.live_session_selected_listings enable row level security;
alter table public.live_session_selected_listings force row level security;

-- SELECT: anyone can view the selection for a Scheduled or Live session
-- — same condition as presentations_select_public, same reasoning
-- (viewers need this to render "upcoming listings" without being signed
-- in).
create policy "live_session_selected_listings_select_public"
  on public.live_session_selected_listings
  for select
  to public
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = live_session_selected_listings.live_session_id
        and live_sessions.status in ('Scheduled', 'Live')
    )
  );

-- SELECT: a supplier can view their own session's selection regardless
-- of session status (e.g. after it's Ended) — same as
-- presentations_select_own.
create policy "live_session_selected_listings_select_own"
  on public.live_session_selected_listings
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = live_session_selected_listings.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- INSERT: a supplier may only select a listing into their OWN session,
-- AND only a listing that is genuinely their own AND currently
-- Published — the same eligibility rule present_listing() itself
-- enforces (Published/OutOfStock are presentable; this pre-selection
-- feature is deliberately narrower, Published only, since "OutOfStock"
-- is a less meaningful thing to pre-announce as upcoming — a supplier
-- can still switch to an OutOfStock listing ad hoc via the existing
-- picker, this just isn't offered as a pre-selection option for it).
create policy "live_session_selected_listings_insert_own"
  on public.live_session_selected_listings
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = live_session_selected_listings.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
    and exists (
      select 1
      from public.listings
      where listings.id = live_session_selected_listings.listing_id
        and listings.supplier_id = auth.uid()
        and listings.status = 'Published'
    )
  );

-- DELETE: a supplier may remove any selection from their own session.
-- Deliberately does not re-check listing eligibility (a listing's
-- status may have changed since it was selected — removing a
-- selection should always be allowed regardless) — same reasoning
-- presentations_update_own already established for not re-checking
-- session status on update.
create policy "live_session_selected_listings_delete_own"
  on public.live_session_selected_listings
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.live_sessions
      where live_sessions.id = live_session_selected_listings.live_session_id
        and live_sessions.supplier_id = auth.uid()
    )
  );

-- No UPDATE policy — a selection either exists or doesn't; there is
-- nothing on this row to update.
--
-- Not added to the supabase_realtime publication in this migration —
-- deliberate initial scope: the "upcoming listings" panel is fetched
-- once per page load, not live-updating if the supplier changes the
-- selection while a viewer is already watching. Matches the agreed
-- approach of shipping the simpler version first and only adding
-- realtime here if real usage shows it's actually needed — the same
-- one-line addition used for presentations
-- (20260817000000_presentations_realtime_publication.sql) would apply
-- cleanly later with no further schema change.