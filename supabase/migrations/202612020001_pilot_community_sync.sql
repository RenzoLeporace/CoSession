-- CoSesión community-only clinical sync. Apply to a fresh Supabase project.
-- No service-role key is ever used by the browser or Android APK.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null default '',
  profession text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0)
);

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  invite_code text not null unique check (invite_code = upper(invite_code) and char_length(invite_code) between 8 and 32),
  created_by uuid not null references auth.users(id),
  share_agenda boolean not null default false,
  created_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0)
);

create table if not exists public.community_members (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'Profesional' check (role in ('Coordinador','Profesional','Analista','Recepcionista','Observador')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  joined_at timestamptz not null default now(),
  unique (community_id, user_id)
);
create unique index if not exists community_members_one_approved_group_per_user
  on public.community_members(user_id) where status = 'approved';
create unique index if not exists community_members_one_pending_request_per_user
  on public.community_members(user_id) where status = 'pending';

create table if not exists public.clinical_patients (
  id text not null,
  community_id uuid not null references public.communities(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  primary key (community_id, id)
);

create table if not exists public.clinical_reports (
  id text not null,
  community_id uuid not null references public.communities(id) on delete cascade,
  patient_id text not null,
  author_id uuid not null references auth.users(id),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  primary key (community_id, id),
  foreign key (community_id, patient_id) references public.clinical_patients(community_id, id) on delete cascade
);

create table if not exists public.community_appointments (
  id text not null,
  community_id uuid not null references public.communities(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  primary key (community_id, id)
);

alter table public.profiles add column if not exists version integer not null default 1 check (version > 0);
alter table public.communities add column if not exists version integer not null default 1 check (version > 0);
alter table public.clinical_patients add column if not exists version integer not null default 1 check (version > 0);
alter table public.clinical_reports add column if not exists version integer not null default 1 check (version > 0);
alter table public.community_appointments add column if not exists version integer not null default 1 check (version > 0);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;
drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at before update on public.profiles for each row execute function public.touch_updated_at();
drop trigger if exists patients_touch_updated_at on public.clinical_patients;
create trigger patients_touch_updated_at before update on public.clinical_patients for each row execute function public.touch_updated_at();
drop trigger if exists reports_touch_updated_at on public.clinical_reports;
create trigger reports_touch_updated_at before update on public.clinical_reports for each row execute function public.touch_updated_at();
drop trigger if exists appointments_touch_updated_at on public.community_appointments;
create trigger appointments_touch_updated_at before update on public.community_appointments for each row execute function public.touch_updated_at();

create or replace function public.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, name, email, profession)
  values (new.id, coalesce(new.raw_user_meta_data->>'name',''), lower(coalesce(new.email,'')), coalesce(new.raw_user_meta_data->>'profession',''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute function public.create_profile_for_auth_user();

create or replace function public.sync_profile_from_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set
    name = coalesce(new.raw_user_meta_data->>'name', name),
    email = lower(coalesce(new.email, email)),
    profession = coalesce(new.raw_user_meta_data->>'profession', profession)
  where id = new.id;
  return new;
end;
$$;
drop trigger if exists on_auth_user_updated_profile on auth.users;
create trigger on_auth_user_updated_profile after update of email, raw_user_meta_data on auth.users for each row execute function public.sync_profile_from_auth_user();

create or replace function public.is_approved_member(target_community uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.community_members m
    where m.community_id = target_community and m.user_id = auth.uid() and m.status = 'approved'
  );
$$;

create or replace function public.has_community_role(target_community uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.community_members m
    where m.community_id = target_community and m.user_id = auth.uid()
      and m.status = 'approved' and m.role = any(allowed_roles)
  );
$$;

create or replace function public.is_same_community_member(target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.community_members mine
    join public.community_members theirs on theirs.community_id = mine.community_id
    where mine.user_id = auth.uid() and mine.status = 'approved'
      and theirs.user_id = target_user and theirs.status = 'approved'
  );
$$;

create or replace function public.is_pending_applicant_for_coordinator(target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.community_members coordinator
    join public.community_members applicant on applicant.community_id = coordinator.community_id
    where coordinator.user_id = auth.uid() and coordinator.status = 'approved' and coordinator.role = 'Coordinador'
      and applicant.user_id = target_user and applicant.status = 'pending'
  );
$$;

create or replace function public.create_community(p_name text, p_invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Iniciá sesión.'; end if;
  if exists (select 1 from public.community_members where user_id = auth.uid() and status = 'approved') then
    raise exception 'Ya pertenecés a una comunidad.';
  end if;
  delete from public.community_members where user_id = auth.uid() and status = 'pending';
  insert into public.communities(name, invite_code, created_by)
  values (trim(p_name), upper(trim(p_invite_code)), auth.uid()) returning id into new_id;
  insert into public.community_members(community_id, user_id, role, status)
  values (new_id, auth.uid(), 'Coordinador', 'approved');
  return new_id;
end;
$$;

create or replace function public.request_community_membership(p_invite_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  if auth.uid() is null then raise exception 'Iniciá sesión.'; end if;
  if exists (select 1 from public.community_members where user_id = auth.uid() and status = 'approved') then
    raise exception 'Ya pertenecés a una comunidad.';
  end if;
  if exists (select 1 from public.community_members where user_id = auth.uid() and status = 'pending') then
    raise exception 'Ya tenés una solicitud pendiente. Cancelala antes de elegir otra comunidad.';
  end if;
  select id into target_id from public.communities where invite_code = upper(trim(p_invite_code));
  if target_id is null then raise exception 'No encontramos una comunidad con ese código.'; end if;
  insert into public.community_members(community_id, user_id, role, status)
  values (target_id, auth.uid(), 'Profesional', 'pending')
  on conflict (community_id, user_id) do update set status = 'pending', joined_at = now();
  return target_id;
end;
$$;

create or replace function public.cancel_community_request(p_membership_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.community_members where id = p_membership_id and user_id = auth.uid() and status = 'pending';
end;
$$;

create or replace function public.decide_community_request(p_membership_id uuid, p_approved boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target_community uuid;
begin
  select community_id into target_community from public.community_members where id = p_membership_id and status = 'pending';
  if target_community is null or not public.has_community_role(target_community, array['Coordinador']) then
    raise exception 'Solo el coordinador puede revisar esta solicitud.';
  end if;
  update public.community_members set status = case when p_approved then 'approved' else 'rejected' end,
    role = case when p_approved then 'Profesional' else role end
  where id = p_membership_id;
end;
$$;

create or replace function public.update_community_member_role(p_membership_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare target_community uuid;
begin
  if p_role not in ('Profesional','Analista','Recepcionista','Observador') then raise exception 'Rol inválido.'; end if;
  select community_id into target_community from public.community_members where id = p_membership_id and status = 'approved';
  if target_community is null or not public.has_community_role(target_community, array['Coordinador']) then
    raise exception 'Solo el coordinador puede cambiar roles.';
  end if;
  update public.community_members set role = p_role where id = p_membership_id;
end;
$$;

create or replace function public.remove_community_member(p_membership_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target_community uuid; target_user uuid;
begin
  select community_id, user_id into target_community, target_user from public.community_members where id = p_membership_id;
  if target_community is null or target_user = auth.uid() or not public.has_community_role(target_community, array['Coordinador']) then
    raise exception 'No se puede quitar este integrante.';
  end if;
  delete from public.community_members where id = p_membership_id;
end;
$$;

create or replace function public.set_community_agenda_sharing(p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target_community uuid;
begin
  select community_id into target_community from public.community_members
  where user_id = auth.uid() and status = 'approved' and role = 'Coordinador' limit 1;
  if target_community is null then raise exception 'Solo el coordinador puede configurar la agenda compartida.'; end if;
  update public.communities set share_agenda = p_enabled where id = target_community;
end;
$$;

create or replace function public.get_community_invite_code()
returns text language sql stable security definer set search_path = '' as $$
  select c.invite_code from public.communities c
  join public.community_members m on m.community_id = c.id
  where m.user_id = auth.uid() and m.status = 'approved' and m.role = 'Coordinador'
  limit 1;
$$;

alter table public.profiles enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.clinical_patients enable row level security;
alter table public.clinical_reports enable row level security;
alter table public.community_appointments enable row level security;

drop policy if exists profiles_read_self_or_coworkers on public.profiles;
create policy profiles_read_self_or_coworkers on public.profiles for select to authenticated
using (id = auth.uid() or public.is_same_community_member(id) or public.is_pending_applicant_for_coordinator(id));

drop policy if exists communities_read_member on public.communities;
create policy communities_read_member on public.communities for select to authenticated
using (public.is_approved_member(id) or exists(select 1 from public.community_members m where m.community_id = id and m.user_id = auth.uid() and m.status = 'pending'));
drop policy if exists communities_update_coordinator on public.communities;
create policy communities_update_coordinator on public.communities for update to authenticated
using (public.has_community_role(id, array['Coordinador'])) with check (public.has_community_role(id, array['Coordinador']));

drop policy if exists members_read_self_or_coordinator on public.community_members;
create policy members_read_self_or_coordinator on public.community_members for select to authenticated
using (user_id = auth.uid() or public.is_approved_member(community_id));

drop policy if exists patients_read_clinical_roles on public.clinical_patients;
create policy patients_read_clinical_roles on public.clinical_patients for select to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional','Analista']));
drop policy if exists patients_insert_professionals on public.clinical_patients;
create policy patients_insert_professionals on public.clinical_patients for insert to authenticated
with check (created_by = auth.uid() and public.has_community_role(community_id, array['Coordinador','Profesional']));
drop policy if exists patients_update_professionals on public.clinical_patients;
create policy patients_update_professionals on public.clinical_patients for update to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional']))
with check (public.has_community_role(community_id, array['Coordinador','Profesional']));
drop policy if exists patients_delete_professionals on public.clinical_patients;
create policy patients_delete_professionals on public.clinical_patients for delete to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional']));

drop policy if exists reports_read_clinical_roles on public.clinical_reports;
create policy reports_read_clinical_roles on public.clinical_reports for select to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional','Analista']));
drop policy if exists reports_insert_professionals on public.clinical_reports;
create policy reports_insert_professionals on public.clinical_reports for insert to authenticated
with check (author_id = auth.uid() and public.has_community_role(community_id, array['Coordinador','Profesional']));
drop policy if exists reports_update_professionals on public.clinical_reports;
create policy reports_update_professionals on public.clinical_reports for update to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional']))
with check (public.has_community_role(community_id, array['Coordinador','Profesional']));
drop policy if exists reports_delete_professionals on public.clinical_reports;
create policy reports_delete_professionals on public.clinical_reports for delete to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional']));

drop policy if exists appointments_read_when_enabled on public.community_appointments;
create policy appointments_read_when_enabled on public.community_appointments for select to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional']) and exists(select 1 from public.communities c where c.id = community_id and c.share_agenda));
drop policy if exists appointments_write_when_enabled on public.community_appointments;
create policy appointments_write_when_enabled on public.community_appointments for all to authenticated
using (public.has_community_role(community_id, array['Coordinador','Profesional']) and exists(select 1 from public.communities c where c.id = community_id and c.share_agenda))
with check (public.has_community_role(community_id, array['Coordinador','Profesional']) and exists(select 1 from public.communities c where c.id = community_id and c.share_agenda));

grant select on public.profiles to authenticated;
revoke all on public.communities from anon, authenticated;
grant select (id, name, created_by, share_agenda, created_at) on public.communities to authenticated;
grant select on public.community_members to authenticated;
grant select, insert, update, delete on public.clinical_patients, public.clinical_reports, public.community_appointments to authenticated;
grant execute on function public.create_community(text,text), public.request_community_membership(text), public.cancel_community_request(uuid), public.decide_community_request(uuid,boolean), public.update_community_member_role(uuid,text), public.remove_community_member(uuid), public.set_community_agenda_sharing(boolean), public.get_community_invite_code() to authenticated;

revoke all on function public.create_community(text,text), public.request_community_membership(text), public.cancel_community_request(uuid), public.decide_community_request(uuid,boolean), public.update_community_member_role(uuid,text), public.remove_community_member(uuid), public.set_community_agenda_sharing(boolean), public.get_community_invite_code() from public, anon;
revoke all on function public.is_approved_member(uuid), public.has_community_role(uuid,text[]), public.is_same_community_member(uuid), public.is_pending_applicant_for_coordinator(uuid) from public, anon;
grant execute on function public.is_approved_member(uuid), public.has_community_role(uuid,text[]), public.is_same_community_member(uuid), public.is_pending_applicant_for_coordinator(uuid) to authenticated;
revoke all on function public.touch_updated_at(), public.create_profile_for_auth_user(), public.sync_profile_from_auth_user() from public, anon, authenticated;

