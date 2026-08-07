-- Migration: sync auth.users -> public.users on signup
-- Creates a SECURITY DEFINER trigger function that inserts a matching
-- public.users row whenever a new auth.users row is created. No other
-- tables, RLS policies, or auth.users columns/data are touched; the only
-- write to auth.users is the trigger registration itself, which is
-- required to invoke the function.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := case
    when new.raw_user_meta_data ->> 'role' = 'supplier' then 'supplier'
    else 'reseller'
  end;

  insert into public.users (id, role, supplier_verification_status)
  values (
    new.id,
    v_role,
    case v_role
      when 'supplier' then 'Pending'::public.supplier_verification_status
      else 'NotApplied'::public.supplier_verification_status
    end
  );

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Inserts a matching public.users row when a new auth.users row is created.';

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();