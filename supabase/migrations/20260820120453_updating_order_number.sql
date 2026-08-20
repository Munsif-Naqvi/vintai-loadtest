-- Migration: human-readable order_number
--
-- Format: VNT-<sequence>, e.g. VNT-1042. Generated via a Postgres
-- sequence referenced directly in the column's DEFAULT expression — no
-- trigger needed, since a column default evaluated at INSERT time is
-- sufficient and is the simpler, more idiomatic mechanism here. The
-- sequence itself is what guarantees uniqueness (nextval() can never
-- return the same value twice); the UNIQUE constraint below is a
-- database-level backstop, not the only thing preventing a collision.
--
-- Immutable in practice: nothing in this codebase ever UPDATEs
-- order_number after insert — not enforced by a trigger disallowing
-- updates, since no code path attempts one and the column is never
-- exposed as client-writable anywhere (never part of any Zod schema,
-- never in any client-facing form).
--
-- Never client-supplied: generated entirely by the DEFAULT expression at
-- INSERT time. initiatePurchase's INSERT payload (see that file) does
-- not, and must not, ever include order_number.
--
-- Sequence starts at 1000 purely so early order numbers don't look like
-- a suspiciously-low test counter (VNT-1000 rather than VNT-1) — a
-- cosmetic choice, not a correctness requirement.

create sequence public.orders_order_number_seq start 1000;

alter table public.orders
  add column order_number text
    default ('VNT-' || nextval('public.orders_order_number_seq')::text);

-- Backfill existing rows (real Paid/Fulfilled test orders from prior
-- milestones' manual testing) — nextval() is volatile and is correctly
-- re-evaluated once per row by this single UPDATE statement, so each
-- existing row gets its own distinct number, not the same one repeated.
update public.orders
set order_number = 'VNT-' || nextval('public.orders_order_number_seq')::text
where order_number is null;

alter table public.orders
  alter column order_number set not null;

alter table public.orders
  add constraint orders_order_number_unique unique (order_number);

comment on column public.orders.order_number is 'Human-readable, immutable, server-generated order identifier (e.g. VNT-1042). The UUID id column remains the actual internal identity — this is a display/reference value only.';