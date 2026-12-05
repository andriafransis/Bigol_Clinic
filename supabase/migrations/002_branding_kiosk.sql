-- =====================================================================
--  Begol Eye System — Database upgrade 002
--  1. AppSettings: center name, logo, contacts, colors… editable by the
--     system owner (super admin) only — makes the system re-brandable.
--  2. Users.IsSuperAdmin: the owner account (above normal admins).
--  3. ArrivalTickets: the self-service number machine (kiosk) and the
--     reception "call next number" flow.
--  Run after 001. Safe to run more than once. One transaction.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Owner (super admin)
-- ---------------------------------------------------------------------
alter table public."Users" add column if not exists "IsSuperAdmin" boolean not null default false;

-- The first admin account becomes the owner if no owner exists yet
update public."Users" set "IsSuperAdmin" = true
 where "UserID" = (select u."UserID" from public."Users" u
                     left join public."Roles" r on r."RoleID" = u."RoleID"
                    where lower(u."Username") = 'admin' or r."RoleName" = 'Admin'
                    order by (lower(u."Username") = 'admin') desc, u."UserID" limit 1)
   and not exists (select 1 from public."Users" where "IsSuperAdmin");

create or replace function public.app_is_super_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public."Users"
                  where "AuthUserId" = auth.uid() and coalesce("IsActive", true) and "IsSuperAdmin")
$$;

create or replace function public.app_me()
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
           'UserID',         u."UserID",
           'Username',       u."Username",
           'FullName',       u."FullName",
           'RoleName',       coalesce(r."RoleName", ''),
           'DoctorScope',    u."DoctorScope",
           'Title',          u."Notes",
           'AllowedScreens', coalesce(u."AllowedScreens", ''),
           'IsAdmin',        public.app_is_admin(),
           'IsSuperAdmin',   u."IsSuperAdmin")
    from public."Users" u
    left join public."Roles" r on r."RoleID" = u."RoleID"
   where u."AuthUserId" = auth.uid() and coalesce(u."IsActive", true)
   limit 1
$$;

-- Normal admins cannot edit or delete the owner account
create or replace function public._begol_guard_owner()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (tg_op = 'DELETE' and old."IsSuperAdmin")
     or (tg_op = 'UPDATE' and (old."IsSuperAdmin" or new."IsSuperAdmin" is distinct from old."IsSuperAdmin")) then
    if auth.uid() is not null and not public.app_is_super_admin() then
      raise exception 'حساب مالك النظام لا يعدّله إلا المالك نفسه' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists users_guard_owner on public."Users";
create trigger users_guard_owner before update or delete on public."Users"
  for each row execute function public._begol_guard_owner();

-- ---------------------------------------------------------------------
-- 2. App settings (single row, JSON)
-- ---------------------------------------------------------------------
create table if not exists public."AppSettings" (
  "Id"        integer primary key default 1 check ("Id" = 1),
  "Data"      jsonb not null default '{}'::jsonb,
  "UpdatedAt" timestamptz not null default now(),
  "UpdatedBy" varchar
);
insert into public."AppSettings" ("Id", "Data") values (1, jsonb_build_object(
  'clinicName', 'مركز حبشي التخصصي للعيون',
  'clinicNameEn', 'Habashy Eye Center',
  'systemName', 'بيجول',
  'systemNameEn', 'Begol Eye System'))
on conflict ("Id") do nothing;

alter table public."AppSettings" enable row level security;
drop policy if exists begol_read on public."AppSettings";
-- Branding is shown on the login page, so it is readable without login
create policy begol_read on public."AppSettings" for select to anon, authenticated using (true);
grant select on public."AppSettings" to anon, authenticated;

create or replace function public.save_app_settings(p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v jsonb;
begin
  if not public.app_is_super_admin() then
    raise exception 'إعدادات هوية المركز لمالك النظام فقط' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) <> 'object' then raise exception 'بيانات غير صالحة'; end if;
  if length(p_data::text) > 900000 then raise exception 'حجم الإعدادات كبير جداً (صغّر الشعار)'; end if;
  update public."AppSettings"
     set "Data" = "Data" || p_data, "UpdatedAt" = now(), "UpdatedBy" = public.app_user_label()
   where "Id" = 1
  returning "Data" into v;
  perform public._begol_log(null, 'SETTINGS_SAVE', left(p_data::text, 500));
  return v;
end $$;

-- ---------------------------------------------------------------------
-- 3. Arrival tickets (kiosk → reception)
-- ---------------------------------------------------------------------
insert into public."Roles" ("RoleName", "Description")
select 'Kiosk', 'جهاز سحب الأرقام'
 where not exists (select 1 from public."Roles" where "RoleName" = 'Kiosk');

create table if not exists public."ArrivalTickets" (
  "ArrivalID"   bigint generated by default as identity primary key,
  "VisitDate"   date not null default public.cairo_today(),
  "Number"      integer not null,
  "Prefix"      varchar(2) not null default 'A',
  "VisitKind"   varchar not null,
  "Status"      varchar not null default 'Waiting'
                check ("Status" in ('Waiting', 'Called', 'Served', 'NoShow', 'Cancelled')),
  "Counter"     varchar,
  "CalledAt"    timestamptz,
  "CalledBy"    varchar,
  "ServedAt"    timestamptz,
  "PatientID"   bigint references public."Patients" ("PatientID") on delete set null,
  "QueueID"     bigint references public."PatientQueue" ("QueueID") on delete set null,
  "CreatedAt"   timestamptz not null default now(),
  unique ("VisitDate", "Prefix", "Number")
);
create index if not exists arrivals_day_status_idx on public."ArrivalTickets" ("VisitDate", "Status");

alter table public."ArrivalTickets" enable row level security;
revoke all on public."ArrivalTickets" from anon;
grant select, update on public."ArrivalTickets" to authenticated;
drop policy if exists begol_read on public."ArrivalTickets";
drop policy if exists begol_update on public."ArrivalTickets";
create policy begol_read on public."ArrivalTickets" for select to authenticated using (public.app_is_staff());
create policy begol_update on public."ArrivalTickets" for update to authenticated
  using (public.app_has_screen('reception')) with check (public.app_has_screen('reception'));

-- Kiosk / reception: take the next number for a visit kind
create or replace function public.take_arrival_ticket(p_kind text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_today  date := public.cairo_today();
  v_prefix text;
  v_num    integer;
  v_row    public."ArrivalTickets";
  v_ahead  integer;
begin
  if not (public.app_has_screen('kiosk') or public.app_has_screen('reception')) then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
  v_prefix := case p_kind when 'booking' then 'B' when 'followup' then 'F' when 'scans' then 'S' when 'results' then 'R' else 'A' end;
  perform pg_advisory_xact_lock(hashtext('begol_arrival_' || v_today::text || v_prefix));
  select coalesce(max("Number"), 0) + 1 into v_num
    from public."ArrivalTickets" where "VisitDate" = v_today and "Prefix" = v_prefix;
  insert into public."ArrivalTickets" ("VisitDate", "Number", "Prefix", "VisitKind")
  values (v_today, v_num, v_prefix, coalesce(nullif(p_kind, ''), 'new'))
  returning * into v_row;
  select count(*) into v_ahead from public."ArrivalTickets"
   where "VisitDate" = v_today and "Status" = 'Waiting' and "ArrivalID" < v_row."ArrivalID";
  return to_jsonb(v_row) || jsonb_build_object('Ahead', v_ahead);
end $$;

-- Reception: call the next waiting number to a counter
create or replace function public.call_next_arrival(p_counter text, p_kind text default null)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_row public."ArrivalTickets";
begin
  if not public.app_has_screen('reception') then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
  select * into v_row from public."ArrivalTickets"
   where "VisitDate" = public.cairo_today() and "Status" = 'Waiting'
     and (p_kind is null or "VisitKind" = p_kind)
   order by ("VisitKind" = 'booking') desc, "ArrivalID"
   limit 1
   for update skip locked;
  if not found then return null; end if;
  update public."ArrivalTickets"
     set "Status" = 'Called', "Counter" = p_counter, "CalledAt" = now(), "CalledBy" = public.app_user_label()
   where "ArrivalID" = v_row."ArrivalID"
  returning * into v_row;
  return to_jsonb(v_row);
end $$;

-- issue_queue_ticket: optionally close the arrival number that was being served
create or replace function public.issue_queue_ticket(
  p_patient_id  bigint,
  p_department  text,
  p_service     text,
  p_visit_type  text,
  p_eye_side    text,
  p_doctor_name text,
  p_price       numeric,
  p_arrival_id  bigint)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare r jsonb;
begin
  r := public.issue_queue_ticket(p_patient_id, p_department, p_service, p_visit_type, p_eye_side, p_doctor_name, p_price);
  if p_arrival_id is not null then
    update public."ArrivalTickets"
       set "Status" = 'Served', "ServedAt" = now(), "PatientID" = p_patient_id, "QueueID" = (r->>'QueueID')::bigint
     where "ArrivalID" = p_arrival_id;
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 4. Permissions + realtime
-- ---------------------------------------------------------------------
revoke execute on function public.app_is_super_admin(), public.save_app_settings(jsonb),
                           public.take_arrival_ticket(text), public.call_next_arrival(text, text),
                           public.issue_queue_ticket(bigint, text, text, text, text, text, numeric, bigint),
                           public._begol_guard_owner()
  from public, anon;
grant execute on function public.app_is_super_admin(), public.app_me(), public.save_app_settings(jsonb),
                          public.take_arrival_ticket(text), public.call_next_arrival(text, text),
                          public.issue_queue_ticket(bigint, text, text, text, text, text, numeric, bigint)
  to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ArrivalTickets') then
    alter publication supabase_realtime add table public."ArrivalTickets";
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
