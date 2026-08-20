-- Migration: capture display_name at signup
--
-- Extends the existing handle_new_user() trigger (unchanged otherwise —
-- same role/verification-status logic as before) to also read
-- display_name out of raw_user_meta_data and insert it into the new
-- public.users row. The application (signUpSchema) makes display_name
-- required going forward; this trigger doesn't enforce that itself since
-- doing so would break sign-up flows that don't go through this specific
-- form (there are none currently, but the trigger's job is to sync
-- whatever auth.users has, not to be a second validation layer for data
-- the application already validated before calling supabase.auth.signUp).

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
    when new.raw_user_meta_data ->> 'role' = 'Supplier' then 'Supplier'
    else 'Reseller'
  end;

  insert into public.users (id, role, display_name, supplier_verification_status)
  values (
    new.id,
    v_role,
    new.raw_user_meta_data ->> 'display_name',
    case v_role
      when 'Supplier' then 'Pending'::public.supplier_verification_status
      else 'NotApplied'::public.supplier_verification_status
    end
  );

  return new;
end;
$$;