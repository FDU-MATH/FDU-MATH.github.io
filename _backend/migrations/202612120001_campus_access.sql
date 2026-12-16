-- Execute against a dedicated Supabase project, not the GitHub Pages build.
-- The verified account and server-managed admin list, not user metadata, decide access.
begin;
create schema if not exists campus_private;
revoke all on schema campus_private from public, anon, authenticated;

create table campus_private.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on campus_private.admins from public, anon, authenticated;

create function campus_private.is_campus_email(email text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(lower(email) ~ '^[^@[:space:]]+@(m[.]fudan[.]edu[.]cn|fudan[.]edu[.]cn)$', false)
$$;
revoke all on function campus_private.is_campus_email(text) from public, anon, authenticated;
grant usage on schema campus_private to supabase_auth_admin;
grant execute on function campus_private.is_campus_email(text) to supabase_auth_admin;

-- Enable this as the Before User Created hook, in addition to requiring email confirmation.
create function public.campus_signup_hook(event jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select case
    when campus_private.is_campus_email(event->'user'->>'email')
      and event->'user'->'app_metadata'->>'provider' = 'email'
    then '{}'::jsonb
    else jsonb_build_object('error',jsonb_build_object(
      'message','Please use a verified Fudan university email address.','http_code',403))
  end
$$;
revoke all on function public.campus_signup_hook(jsonb) from public, anon, authenticated;
grant execute on function public.campus_signup_hook(jsonb) to supabase_auth_admin;

-- Deliberately query current verified email, rather than trusting client metadata
-- or a stale optional email claim. A removed administrator immediately loses the role.
create function public.campus_current_role()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when exists (
      select 1 from campus_private.admins a where a.user_id=u.id
    ) then 'admin' else 'campus' end
    from auth.users u
    where u.id=auth.uid() and u.email_confirmed_at is not null
      and campus_private.is_campus_email(u.email)
  ), 'visitor')
$$;
revoke all on function public.campus_current_role() from public, anon;
grant execute on function public.campus_current_role() to authenticated;

create table public.campus_resources (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text not null default '' check (length(description)<=2000),
  object_key text not null unique check (length(object_key) between 1 and 300),
  filename text not null check (length(filename) between 1 and 200 and filename !~ '[/\\]'),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.campus_resources enable row level security;
revoke all on public.campus_resources from public, anon, authenticated;
grant select, insert, update, delete on public.campus_resources to authenticated;
create policy campus_resources_read on public.campus_resources for select to authenticated
using ((select public.campus_current_role())='admin'
  or (published and (select public.campus_current_role())='campus'));
create policy campus_resources_insert on public.campus_resources for insert to authenticated
with check ((select public.campus_current_role())='admin');
create policy campus_resources_update on public.campus_resources for update to authenticated
using ((select public.campus_current_role())='admin')
with check ((select public.campus_current_role())='admin');
create policy campus_resources_delete on public.campus_resources for delete to authenticated
using ((select public.campus_current_role())='admin');

-- Private bucket. The application accepts only independently authorized campus resources;
-- the original internal spreadsheets and encryption keys must never be uploaded to GitHub.
insert into storage.buckets(id,name,public)
values ('campus-resources','campus-resources',false)
on conflict (id) do update set public=false;

create policy campus_objects_read on storage.objects for select to authenticated
using (bucket_id='campus-resources' and (
  (select public.campus_current_role())='admin'
  or ((select public.campus_current_role())='campus' and exists (
    select 1 from public.campus_resources r
    where r.object_key=storage.objects.name and r.published
  ))
));
create policy campus_objects_insert on storage.objects for insert to authenticated
with check (bucket_id='campus-resources' and (select public.campus_current_role())='admin');
create policy campus_objects_update on storage.objects for update to authenticated
using (bucket_id='campus-resources' and (select public.campus_current_role())='admin')
with check (bucket_id='campus-resources' and (select public.campus_current_role())='admin');
create policy campus_objects_delete on storage.objects for delete to authenticated
using (bucket_id='campus-resources' and (select public.campus_current_role())='admin');
commit;
