# Grading

The AI verification workflow: capturing photos, running the model, and how the result relates to a supplier's declared grade.

## Where Grading Fits

A grading job belongs to a **presentation**, not directly to a listing. Since a listing can be presented more than once (see `presentations.md`), each presentation's grading attempt is independent — a `Match` result from an earlier presentation of an item does not apply to, or get reused by, a later presentation of that same listing.

## Lifecycle

`grading_job_status`: `Pending → Processing → Completed`, or `→ Failed` (from either `Pending` or `Processing`). A job is created (`Pending`) once the required photos exist, moves to `Processing` when the AI call actually begins, and ends at `Completed` or `Failed`. This is the job's own operational lifecycle — distinct from the two result-shaped fields below, which only carry meaning once a job actually reaches `Completed`.

## Two Separate Result Concepts — Do Not Conflate Them

**`assessment_status`** (`assessable` / `uncertain`): whether the AI felt it could form a real assessment of the item at all from the submitted photos (e.g. too blurry, item not clearly visible). This is the model's own judgment about the *input quality*, not about whether it matches the declared grade.

**`verification_result`** (`Match` / `Mismatch` / `Uncertain`): the **application's own derived decision**, comparing the AI's `observed_grade` against the listing's `declared_grade`. `Uncertain` here specifically means `assessment_status = 'uncertain'` — the two are correlated but are still separate fields answering separate questions.

## The AI Observes; The Application Decides — This Is Deliberate, Not Incidental

The model is **never shown the listing's declared grade, and is never asked to compare against it.** It only reports what it independently observes: `observed_grade`, `confidence` (0–1), a free-text `assessment` of physical condition, and a structured `defects_found` list. The comparison against `declared_grade` — and therefore the `Match`/`Mismatch`/`Uncertain` decision itself — happens entirely in application code (`features/grading-jobs/ai/process-grading-job.ts`), after the model's response is already validated and persisted.

This separation matters for two reasons: it keeps the model's role strictly to observation (reducing the chance of it being subtly biased toward confirming whatever the supplier claimed), and it means the *business rule* for what counts as a match lives in one auditable place in application code, not buried inside a prompt.

## Failure Handling

A job transitions to `Failed` (not left stuck in `Processing`) if: the OpenAI API key is missing, the associated listing/presentation can't be loaded, the listing has no valid declared grade, or the model's response fails schema validation. Every failure transition is itself constrained to only fire from the exact prior status it expects (e.g. `markFailed` only updates a row still in the state it was invoked from) — this follows the same atomic-conditional-update discipline used for order/session state transitions elsewhere in the codebase, preventing a stale or duplicate processing attempt from corrupting an already-resolved job.

## Media

1–3 photos per grading job, `grading_job_media`, ordered by `image_number` (unique per job). Captured specifically for that job — not reused across jobs, even for repeated presentations of the same listing.

## How Results Reach Viewers

Grading results are pushed to already-watching viewers via a dedicated Realtime Broadcast channel (`broadcast-grading-result`), published by the server with the service role only after it has verified ownership of the job — a supplier can't publish to the channel themselves, so they can't forge a result for their own item. Not `postgres_changes` — consistent with this project's general pattern of using Broadcast wherever RLS visibility could not otherwise be relied upon to notify viewers precisely at the moment a row changes (see `architecture.md`).

## Overlay/Visibility Behavior

The grading result is presented as an overlay tied to the *currently active* presentation. Because switching presentations (`present_listing()`) atomically closes the previous one, a grading result belonging to a now-closed presentation should not be treated as current once the supplier has moved on to presenting something else — viewer-facing components should key off the active presentation, not just "the most recent grading job," to avoid showing a stale result after the supplier has already switched items.