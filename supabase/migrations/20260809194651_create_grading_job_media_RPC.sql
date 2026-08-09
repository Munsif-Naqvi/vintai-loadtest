-- Migration: create_grading_job_media() RPC
--
-- Same architectural situation as create_grading_job() in the previous
-- milestone: public.grading_job_media has no INSERT policy for the
-- authenticated role (creation was intentionally reserved for the
-- backend/service role). Rather than opening a general client INSERT
-- policy, this is a narrow SECURITY DEFINER function that performs every
-- ownership/status check explicitly via auth.uid() and only ever inserts
-- one exact row shape.

create or replace function public.create_grading_job_media(
  p_grading_job_id uuid,
  p_image_number integer,
  p_storage_path text
)
returns table (grading_job_media_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status public.grading_job_status;
  v_existing_count integer;
  v_new_id uuid;
begin
  -- Ownership derived the same explicit way as create_grading_job():
  -- grading_job -> presentation -> live_session -> supplier_id = auth.uid().
  -- Not inferred from RLS row visibility.
  select gj.status into v_status
  from public.grading_jobs gj
  join public.presentations p on p.id = gj.presentation_id
  join public.live_sessions ls on ls.id = p.live_session_id
  where gj.id = p_grading_job_id
    and ls.supplier_id = auth.uid();

  if not found then
    raise exception 'Grading job not found or not accessible.';
  end if;

  if v_status <> 'Pending' then
    raise exception 'This grading job is not currently active.';
  end if;

  if p_image_number < 1 or p_image_number > 3 then
    raise exception 'Invalid image number.';
  end if;

  -- Re-checked here server-side rather than trusting the caller's own
  -- prior count query, closing the race window between "count" and
  -- "insert" as much as practical without over-engineering a stricter
  -- constraint for this MVP (grading_job_media_job_image_number_unique
  -- remains the hard backstop against a duplicate image_number).
  select count(*) into v_existing_count
  from public.grading_job_media
  where grading_job_id = p_grading_job_id;

  if v_existing_count >= 3 then
    raise exception 'This grading job already has the maximum of 3 images.';
  end if;

  insert into public.grading_job_media (grading_job_id, image_number, storage_path)
  values (p_grading_job_id, p_image_number, p_storage_path)
  returning id into v_new_id;

  return query select v_new_id;
end;
$$;

revoke all on function public.create_grading_job_media(uuid, integer, text) from public;
grant execute on function public.create_grading_job_media(uuid, integer, text) to authenticated;