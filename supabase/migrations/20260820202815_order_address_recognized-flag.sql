-- Migration: address_recognized on orders
--
-- Design shift (2026-08-22, post-launch feedback): Google address
-- recognition previously blocked checkout on a genuine ZERO_RESULTS
-- outcome. That's been removed entirely — Google's own database not
-- having an address is not proof the address is wrong, and treating it
-- as a hard gate risked rejecting real buyers with real addresses. Zod
-- format validation remains the only hard gate on shipping data.
--
-- This column exists so the RECOGNITION SIGNAL itself isn't thrown away
-- — it's still useful information for the supplier fulfilling the
-- order, just never a blocker for the buyer placing it. Nullable
-- three-state, not a plain boolean:
--   true  = Google recognized the address
--   false = Google ran successfully and did NOT recognize it (still
--           allowed to proceed — informational only)
--   null  = recognition wasn't performed at all (Google unavailable:
--           missing key, network error, quota, etc.) — deliberately
--           distinct from false, so "we checked and it looked odd" is
--           never confused with "we never actually checked."

alter table public.orders
  add column address_recognized boolean;

comment on column public.orders.address_recognized is 'Google Geocoding recognition result at purchase time — informational only, never a purchase gate. true=recognized, false=checked but not recognized, null=recognition unavailable/not performed.';