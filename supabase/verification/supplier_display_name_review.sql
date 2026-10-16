-- Read-only review of supplier display names before the public supplier
-- directory (/suppliers) lists them (migration 20261017120000_supplier_directory.sql).
--
-- handle_new_user() falls back to the part of the email before the "@"
-- when signup metadata has no display_name, so some existing names may be
-- email-derived. This lists suppliers whose current public name looks
-- unsuitable, for MANUAL review. It changes nothing (read-only transaction,
-- rolled back) and does not output email addresses.
--
-- Run as the database owner (it reads auth.users), e.g. in the Supabase
-- SQL editor or:
--
--   psql "$DATABASE_URL" -f supabase/verification/supplier_display_name_review.sql
--
-- Columns:
--   id                supplier id
--   display_name      the name the directory would show
--   publicly_listed   true if the directory shows this supplier today
--                     (Verified + active); fix these first
--   reasons           why the name was flagged:
--                       email_local_part  equals the email's local part
--                                         (case-insensitive), the signup
--                                         fallback's exact output
--                       contains_at       contains "@"
--                       looks_like_email  looks like a whole email address
--                       looks_like_phone  only digits, spaces and + ( ) -
--                       missing           no name (shown as "Unnamed supplier")

begin transaction read only;

select
  u.id,
  u.display_name,
  (u.supplier_verification_status = 'Verified' and u.status = 'active') as publicly_listed,
  array_remove(array[
    case when u.display_name is not null and a.email is not null
          and lower(btrim(u.display_name)) = lower(split_part(a.email, '@', 1)) then 'email_local_part' end,
    case when u.display_name like '%@%' then 'contains_at' end,
    case when u.display_name ~* '^[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}$' then 'looks_like_email' end,
    case when u.display_name ~ '^\+?[0-9][0-9 ()-]{6,}$' then 'looks_like_phone' end,
    case when u.display_name is null then 'missing' end
  ], null) as reasons
from public.users as u
left join auth.users as a on a.id = u.id
where u.role = 'supplier'
  and (
    (u.display_name is not null and a.email is not null
      and lower(btrim(u.display_name)) = lower(split_part(a.email, '@', 1)))
    or u.display_name like '%@%'
    or u.display_name ~ '^\+?[0-9][0-9 ()-]{6,}$'
    or u.display_name is null
  )
order by publicly_listed desc, u.display_name nulls first, u.id;

rollback;
