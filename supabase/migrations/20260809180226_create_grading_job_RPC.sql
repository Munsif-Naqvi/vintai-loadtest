-- Migration: create_grading_job() RPC
--
-- Architectural note: public.grading_jobs has no INSERT policy for the
-- authenticated role (see the original grading_jobs RLS migration —
-- creation was intentionally reserved for the backend service role).
-- This milestone requires a supplier-facing creation action, which plain
-- RLS as it stands cannot authorize. Rather than adding a general client
-- INSERT policy (which would let a client insert arbitrary grading_job
-- rows against any presentation_id it can name), this is a narrow
-- SECURITY DEFINER function: it performs every ownership/status check
-- explicitly in code — the same explicit pattern already used by
-- present_listing()/end_live_session() — and only ever inserts one exact
-- shape of row (presentation_id = the caller's own currently active
-- Presentation, status = 'Pending', every AI/result field NULL). It does
-- not expose a general insert capability.

create or replace function public.create_grading_job(
  p_live_session_id uuid
)
returns table (grading_job_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_status public.live_session_status;
  v_active_presentation_id uuid;
  v_new_grading_job_id uuid;
begin
  -- The live session must belong to the caller and currently be Live.
  -- Explicit ownership check, not inferred from row visibility — see the
  -- same rationale in present_listing().
  select status into v_session_status
  from public.live_sessions
  where id = p_live_session_id
    and supplier_id = auth.uid();

  if not found then
    raise exception 'Live session not found or not accessible.';
  end if;

  if v_session_status <> 'Live' then
    raise exception 'This live session is not currently live.';
  end if;

  -- The active Presentation is derived the same way present_listing()
  -- and getActivePresentation() derive it: live_session_id match +
  -- ended_at IS NULL. There is no other source of truth for "current
  -- presentation."
  select id into v_active_presentation_id
  from public.presentations
  where live_session_id = p_live_session_id
    and ended_at is null;

  if not found then
    raise exception 'No listing is currently being presented.';
  end if;

  -- Exactly one row: presentation_id + status = 'Pending'. Every
  -- AI/result column (observed_brand, observed_category, observed_grade,
  -- confidence, verification_result, verification_reason,
  -- raw_ai_response, model, prompt_version, failure_reason, started_at,
  -- completed_at) is omitted entirely so column defaults (NULL) apply —
  -- no placeholder values are written.
  insert into public.grading_jobs (presentation_id, status)
  values (v_active_presentation_id, 'Pending')
  returning id into v_new_grading_job_id;

  return query select v_new_grading_job_id;
end;
$$;

revoke all on function public.create_grading_job(uuid) from public;
grant execute on function public.create_grading_job(uuid) to authenticated;