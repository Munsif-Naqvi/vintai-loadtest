-- Add Grade C to the supplier-declared grade enum.
--
-- public.listing_grade backs listings.declared_grade and (since
-- 20260809231132) grading_jobs.observed_grade. Adding a value is
-- additive only: existing 'A'/'B' rows, defaults, RLS policies and
-- functions are unaffected. AI grading still only produces A/B — this
-- migration makes C storable, it does not change grading behaviour.
alter type public.listing_grade add value if not exists 'C';
