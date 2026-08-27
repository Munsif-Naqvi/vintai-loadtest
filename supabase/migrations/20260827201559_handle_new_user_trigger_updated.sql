create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_display_name text;
begin
  -- 1. Safely extract and validate role
  v_role := case
    when new.raw_user_meta_data ->> 'role' = 'supplier' then 'supplier'
    else 'reseller'
  end;

  -- 2. Extract display_name with a fallback to the email username portion
  -- Prevents null/empty string DB constraint errors if metadata is missing.
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(new.email, '@', 1)
  );

  -- 3. Insert into public.users
  insert into public.users (
    id,
    role,
    display_name,
    supplier_verification_status
  )
  values (
    new.id,
    v_role,
    v_display_name,
    case v_role
      when 'supplier' then 'Pending'::public.supplier_verification_status
      else 'NotApplied'::public.supplier_verification_status
    end
  );

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Inserts a matching public.users row with metadata when a new auth.users row is created.';

-- Re-register trigger
drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();