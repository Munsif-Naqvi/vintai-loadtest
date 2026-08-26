# Presentations

The link between a Live Session and a Listing — what's actually being shown, right now or previously, during a broadcast.

## What a Presentation Is

A row joining one `live_session` to one `listing`, with `started_at` and a nullable `ended_at`. `ended_at IS NULL` is the entire definition of "currently active" — there is no separate boolean or status field for this. At most one presentation per live session can have `ended_at IS NULL` at any moment.

## Switching Listings

`present_listing(live_session_id, listing_id)` is the single entry point for both "start presenting something" and "switch to presenting something else." Calling it while another presentation is active:
1. Closes the currently-active presentation (`ended_at = now()`).
2. Opens a new one for the newly-chosen listing.

Both happen atomically in one function call. There is no separate "stop presenting" action distinct from "present something else" — ending the *previous* presentation is a side effect of starting the next one, not a user-facing step of its own.

## A Listing Can Be Presented More Than Once

There is **no uniqueness constraint** preventing the same listing from being presented multiple times within one live session — a supplier can show an item, move on, and come back to it later, and this creates a second, independent `presentations` row rather than reusing or reopening the first one. This is not an edge case to guard against; it's expected, ordinary behavior, and other features are built assuming it:

- The "Upcoming Listings" feature's simple rule (drop from the list the first time it's shown, never reappear even if presented again — see `live-sessions.md`) is only correct *because* re-presenting doesn't need to be specially detected or reconciled against the original selection.
- Each presentation gets its own, independent set of grading jobs (see `grading.md`) — a grading result from an earlier presentation of a listing does not carry over to a later, separate presentation of that same listing.

## Presentation Boundary Enforcement

Presenting is only possible while the live session is genuinely `Live` **and** within its 60-minute window — `present_listing()` checks both, inline, as part of the same atomic operation (see `live-sessions.md`). This is authoritative server-side enforcement, not a UI-only restriction; the picker being visible or not in the UI has no bearing on whether the underlying call would actually succeed.

## Relationship to Orders

**Orders belong to Listings, not Presentations** (see `domain-model.md`). A presentation is the *context* in which a listing might be seen live, but purchasing never references a specific presentation — a reseller can buy a listing that's currently being presented, one that was presented earlier and isn't anymore, or one that's never been presented live at all. Do not build purchase logic, inventory locking, or order records that depend on an active or specific presentation existing.