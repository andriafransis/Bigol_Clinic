-- =====================================================================
--  Begol Eye System — Database upgrade 001
--  مركز حبشي التخصصي للعيون
--
--  What this does (safe to run more than once):
--    1. Adds the tables the screens need but were missing
--       (Visits, MedicalOrders) and the missing columns on existing tables.
--    2. Adds indexes, foreign keys (without breaking old rows) and timestamps.
--    3. Moves staff logins to Supabase Auth: every user keeps his current
--       username + password, then the plain-text PasswordHash column is removed.
--    4. Adds server-side functions (RPC) for the sensitive operations:
--       queue tickets, saving a visit, merging patients, managing users.
--    5. Turns on Row Level Security on every table, so the public key in the
--       browser can no longer read or change anything without a valid login.
--    6. Creates a private Storage bucket for patient attachments.
--
--  How to run: Supabase Dashboard → SQL Editor → paste this whole file → Run.
--  It runs inside one transaction: if anything fails, nothing is changed.
-- =====================================================================

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm  with schema extensions;

-- ---------------------------------------------------------------------
-- 0. Small helpers
-- ---------------------------------------------------------------------
create or replace function public.cairo_today()
returns date language sql stable
as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- Adds a foreign key if missing. Old rows that break it are tolerated
-- (NOT VALID); new rows are always checked.
create or replace function pg_temp.begol_add_fk(
  p_table text, p_col text, p_ref_table text, p_ref_col text, p_name text, p_on_delete text default 'no action')
returns void language plpgsql as $$
begin
  if exists (select 1 from pg_constraint where conname = p_name) then return; end if;
  execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I (%I) on delete %s not valid',
                 p_table, p_name, p_col, p_ref_table, p_ref_col, p_on_delete);
  begin
    execute format('alter table public.%I validate constraint %I', p_table, p_name);
  exception when others then
    raise notice 'FK % kept as NOT VALID (old rows reference missing records)', p_name;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 1. Existing tables: missing columns
-- ---------------------------------------------------------------------

-- Patients
alter table public."Patients"
  add column if not exists "IsArchived" boolean not null default false,
  add column if not exists "MergedInto" bigint,
  add column if not exists "UpdatedAt"  timestamptz default now();

-- Users  (AuthUserId links the staff row to Supabase Auth)
alter table public."Users"
  add column if not exists "AuthUserId" uuid,
  add column if not exists "LoginEmail" varchar;
create unique index if not exists users_auth_user_uidx  on public."Users" ("AuthUserId") where "AuthUserId" is not null;
create unique index if not exists users_login_email_uidx on public."Users" ("LoginEmail") where "LoginEmail" is not null;
create unique index if not exists users_username_uidx   on public."Users" (lower("Username"));

-- PatientQueue
alter table public."PatientQueue"
  add column if not exists "VisitDate"          date,
  add column if not exists "ServiceType"        varchar,
  add column if not exists "VisitType"          varchar,
  add column if not exists "EyeSide"            varchar,
  add column if not exists "Price"              numeric default 0,
  add column if not exists "InvoiceID"          bigint,
  add column if not exists "CreatedBy"          varchar,
  add column if not exists "DilationOrderedAt"  timestamptz,
  add column if not exists "DilationStartedAt"  timestamptz,
  add column if not exists "DilationReadyAt"    timestamptz,
  add column if not exists "FinishedAt"         timestamptz,
  add column if not exists "CalledAt"           timestamptz;
update public."PatientQueue"
   set "VisitDate" = (coalesce("ArrivedTime", now()) at time zone 'Africa/Cairo')::date
 where "VisitDate" is null;
alter table public."PatientQueue" alter column "VisitDate" set default public.cairo_today();
alter table public."PatientQueue" alter column "VisitDate" set not null;
create index if not exists queue_day_dept_idx on public."PatientQueue" ("VisitDate", "Department", "Status");
create index if not exists queue_patient_idx  on public."PatientQueue" ("PatientID");
do $$
begin
  if not exists (select 1 from pg_class where relname = 'queue_day_number_uidx') then
    if exists (select 1 from public."PatientQueue" group by "VisitDate","QueueNumber" having count(*) > 1) then
      raise notice 'PatientQueue has duplicate queue numbers in old days; unique index skipped (new tickets are still serialized by issue_queue_ticket)';
    else
      create unique index queue_day_number_uidx on public."PatientQueue" ("VisitDate", "QueueNumber");
    end if;
  end if;
end $$;

-- Data written by the previous version
update public."PatientQueue" set "Status" = 'Finished' where "Status" in ('Done', 'Completed');
update public."PatientQueue" set "Status" = 'Waiting'  where "Status" in ('InConsultation', 'InExam');
update public."Patients" set "IsArchived" = true
 where not "IsArchived" and ("FullName" like '%[مدمج]%' or "FullName" = 'مدمج');

-- Invoices
alter table public."Invoices"
  add column if not exists "QueueID"        bigint,
  add column if not exists "ServiceName"    varchar,
  add column if not exists "PatientShare"   numeric,
  add column if not exists "InsuranceShare" numeric default 0,
  add column if not exists "IsCancelled"    boolean not null default false;
create index if not exists invoices_patient_idx on public."Invoices" ("PatientID");

-- Appointments (call center bookings — the patient may not have a file yet)
alter table public."Appointments"
  add column if not exists "PatientName"    varchar,
  add column if not exists "Mobile"         varchar,
  add column if not exists "DoctorName"     varchar,
  add column if not exists "Department"     varchar,
  add column if not exists "AppointmentDay" date,
  add column if not exists "TimeSlot"       varchar(5),
  add column if not exists "CreatedBy"      varchar,
  add column if not exists "CreatedAt"      timestamptz default now();
-- Back-fill bookings made by the previous version (date/time lived only in AppointmentDate,
-- doctor & department inside ServiceType "القسم - د. الاسم", name/phone in the patient file)
update public."Appointments" a
   set "AppointmentDay" = coalesce(a."AppointmentDay", (a."AppointmentDate" at time zone 'UTC')::date),
       "TimeSlot"       = coalesce(a."TimeSlot", to_char(a."AppointmentDate" at time zone 'UTC', 'HH24:MI')),
       "DoctorName"     = coalesce(a."DoctorName", nullif(trim(substring(a."ServiceType" from 'د\.\s*(.+)$')), '')),
       "Department"     = coalesce(a."Department", nullif(trim(split_part(a."ServiceType", ' - ', 1)), ''))
 where a."AppointmentDay" is null and a."AppointmentDate" is not null;
update public."Appointments" a
   set "PatientName" = coalesce(a."PatientName", p."FullName"),
       "Mobile"      = coalesce(a."Mobile", p."Mobile1")
  from public."Patients" p
 where p."PatientID" = a."PatientID" and (a."PatientName" is null or a."Mobile" is null);
do $$
begin
  if not exists (select 1 from pg_class where relname = 'appointments_slot_uidx') then
    if exists (select 1 from public."Appointments"
                where "AppointmentDay" is not null and coalesce("Status", '') <> 'Cancelled'
                group by "DoctorName", "AppointmentDay", "TimeSlot" having count(*) > 1) then
      raise notice 'Appointments has old double bookings; unique slot index skipped';
    else
      create unique index appointments_slot_uidx
        on public."Appointments" ("DoctorName", "AppointmentDay", "TimeSlot")
        where "AppointmentDay" is not null and coalesce("Status", '') <> 'Cancelled';
    end if;
  end if;
end $$;
create index if not exists appointments_patient_idx on public."Appointments" ("PatientID");

-- PatientAttachments (new files go to Storage; old FileData stays readable)
create sequence if not exists public.attachment_serial_seq;
alter table public."PatientAttachments"
  add column if not exists "Title"       varchar,
  add column if not exists "StoragePath" text,
  add column if not exists "MimeType"    varchar,
  add column if not exists "FileSize"    bigint;
alter table public."PatientAttachments"
  alter column "SerialNo" set default ('DOC-' || lpad(nextval('public.attachment_serial_seq')::text, 6, '0'));
create index if not exists attachments_patient_idx on public."PatientAttachments" ("PatientID");

-- Search indexes for patients
create index if not exists patients_mobile_idx   on public."Patients" ("Mobile1");
create index if not exists patients_nid_idx      on public."Patients" ("NationalID");
create index if not exists patients_name_trgm    on public."Patients" using gin ("FullName" extensions.gin_trgm_ops);
create index if not exists patients_archived_idx on public."Patients" ("IsArchived");

-- ---------------------------------------------------------------------
-- 2. New tables
-- ---------------------------------------------------------------------
create table if not exists public."Visits" (
  "VisitID"         bigint generated by default as identity primary key,
  "PatientID"       bigint not null,
  "QueueID"         bigint,
  "Department"      varchar,
  "DoctorName"      varchar,
  "VisitDate"       date not null default public.cairo_today(),
  "Complaint"       text,
  "Findings"        text,
  "Diagnosis"       text,
  "Refraction"      jsonb,
  "Prescription"    jsonb not null default '[]'::jsonb,
  "ProcedureName"   text,
  "ProcedureEye"    varchar,
  "Anesthesia"      varchar,
  "DurationMinutes" integer,
  "ProcedureData"   jsonb,
  "CreatedBy"       varchar,
  "CreatedByUserID" bigint,
  "CreatedAt"       timestamptz not null default now()
);
alter table public."Visits" add column if not exists "ProcedureData" jsonb;
create index if not exists visits_patient_idx on public."Visits" ("PatientID", "VisitDate" desc);

create table if not exists public."MedicalOrders" (
  "OrderID"           bigint generated by default as identity primary key,
  "PatientID"         bigint not null,
  "VisitID"           bigint,
  "QueueID"           bigint,
  "OrderType"         varchar not null check ("OrderType" in ('scans','labs','doctor','surgery')),
  "TitleEn"           text,
  "TitleAr"           text,
  "Eye"               varchar,
  "Anesthesia"        varchar,
  "Diagnosis"         text,
  "Details"           text,
  "ReferredDoctor"    varchar,
  "Status"            varchar not null default 'Requested',
  "CreatedBy"         varchar,
  "CreatedByUserID"   bigint,
  "CreatedAt"         timestamptz not null default now()
);
create index if not exists orders_patient_idx on public."MedicalOrders" ("PatientID", "CreatedAt" desc);

-- Exams saved by the previous version lived inside Appointments.Notes:
--   "... | تشخيص: X | فحص: Y | روشتة: [json]"  → copy them into Visits once
do $$
declare r record; v_rx jsonb; v_diag text; v_find text;
begin
  for r in select a.* from public."Appointments" a
            where a."Notes" like '%| تشخيص:%' and a."PatientID" is not null
              and not exists (select 1 from public."Visits" v where v."CreatedBy" = 'ترحيل من النظام السابق'
                                and v."PatientID" = a."PatientID"
                                and v."VisitDate" = (a."AppointmentDate" at time zone 'UTC')::date) loop
    v_diag := trim(substring(r."Notes" from '\| تشخيص: (.*?) \| فحص: '));
    v_find := trim(substring(r."Notes" from '\| فحص: (.*?) \| روشتة: '));
    begin
      v_rx := substring(r."Notes" from '\| روشتة: (\[.*\])\s*$')::jsonb;
    exception when others then v_rx := '[]'::jsonb;
    end;
    insert into public."Visits" ("PatientID", "VisitDate", "Department", "DoctorName", "Diagnosis", "Findings", "Prescription", "CreatedBy", "CreatedAt")
    values (r."PatientID", coalesce((r."AppointmentDate" at time zone 'UTC')::date, public.cairo_today()),
            nullif(trim(split_part(r."ServiceType", ' - ', 1)), ''),
            nullif(trim(substring(r."ServiceType" from 'د\.\s*(.+)$')), ''),
            coalesce(v_diag, r."Notes"), v_find, coalesce(v_rx, '[]'::jsonb), 'ترحيل من النظام السابق', coalesce(r."AppointmentDate", now()));
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Foreign keys
-- ---------------------------------------------------------------------
select pg_temp.begol_add_fk('Users',              'RoleID',    'Roles',        'RoleID',    'users_role_fk');
select pg_temp.begol_add_fk('PatientQueue',       'PatientID', 'Patients',     'PatientID', 'queue_patient_fk');
select pg_temp.begol_add_fk('PatientQueue',       'InvoiceID', 'Invoices',     'InvoiceID', 'queue_invoice_fk', 'set null');
select pg_temp.begol_add_fk('Invoices',           'PatientID', 'Patients',     'PatientID', 'invoices_patient_fk');
select pg_temp.begol_add_fk('Appointments',       'PatientID', 'Patients',     'PatientID', 'appointments_patient_fk', 'set null');
select pg_temp.begol_add_fk('PatientAttachments', 'PatientID', 'Patients',     'PatientID', 'attachments_patient_fk');
select pg_temp.begol_add_fk('Visits',             'PatientID', 'Patients',     'PatientID', 'visits_patient_fk');
select pg_temp.begol_add_fk('Visits',             'QueueID',   'PatientQueue', 'QueueID',   'visits_queue_fk', 'set null');
select pg_temp.begol_add_fk('MedicalOrders',      'PatientID', 'Patients',     'PatientID', 'orders_patient_fk');
select pg_temp.begol_add_fk('MedicalOrders',      'VisitID',   'Visits',       'VisitID',   'orders_visit_fk', 'set null');
select pg_temp.begol_add_fk('Patients',           'MergedInto','Patients',     'PatientID', 'patients_merged_fk');

-- ---------------------------------------------------------------------
-- 4. Roles used by the screens
-- ---------------------------------------------------------------------
insert into public."Roles" ("RoleName", "Description")
select v.name, v.descr
  from (values ('Admin','مدير النظام'), ('Consultant','استشاري عيون'), ('Specialist','أخصائي عيون'),
               ('Resident','طبيب نائب'), ('Reception','موظف استقبال'), ('CallCenter','موظف كول سنتر'),
               ('Dilation','تمريض / قطرات')) v(name, descr)
 where not exists (select 1 from public."Roles" r where lower(r."RoleName") = lower(v.name));

-- ---------------------------------------------------------------------
-- 5. Who is logged in? (used by RLS and by the screens)
-- ---------------------------------------------------------------------
create or replace function public.app_user_id()
returns bigint language sql stable security definer set search_path = public
as $$
  select u."UserID" from public."Users" u
   where u."AuthUserId" = auth.uid() and coalesce(u."IsActive", true)
   limit 1
$$;

create or replace function public.app_is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select public.app_user_id() is not null $$;

create or replace function public.app_has_screen(p_screen text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
      from public."Users" u
      left join public."Roles" r on r."RoleID" = u."RoleID"
     where u."AuthUserId" = auth.uid()
       and coalesce(u."IsActive", true)
       and (   r."RoleName" = 'Admin'
            or lower(trim(coalesce(u."AllowedScreens", ''))) = 'all'
            or lower(p_screen) = any (string_to_array(replace(lower(coalesce(u."AllowedScreens", '')), ' ', ''), ',')))
  )
$$;

create or replace function public.app_is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select public.app_has_screen('admin') $$;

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
           'IsAdmin',        public.app_is_admin())
    from public."Users" u
    left join public."Roles" r on r."RoleID" = u."RoleID"
   where u."AuthUserId" = auth.uid() and coalesce(u."IsActive", true)
   limit 1
$$;

create or replace function public.app_user_label()
returns text language sql stable security definer set search_path = public
as $$ select coalesce((select "FullName" from public."Users" where "UserID" = public.app_user_id()), 'system') $$;

-- Translate a username to the hidden login e-mail (the only thing anon may call)
create or replace function public.login_email(p_username text)
returns text language sql stable security definer set search_path = public
as $$
  select "LoginEmail" from public."Users"
   where lower("Username") = lower(trim(p_username)) and coalesce("IsActive", true)
   limit 1
$$;

-- Doctors list for reception / call center
-- (008 adds a column to it, so drop first: running 001 again after 008 must not fail; run 008 again afterwards)
drop function if exists public.list_doctors();
create or replace function public.list_doctors()
returns table ("UserID" bigint, "FullName" varchar, "Title" text, "RoleName" varchar, "DoctorScope" varchar)
language sql stable security definer set search_path = public
as $$
  select u."UserID", u."FullName", u."Notes", r."RoleName", u."DoctorScope"
    from public."Users" u join public."Roles" r on r."RoleID" = u."RoleID"
   where public.app_is_staff()
     and coalesce(u."IsActive", true)
     and r."RoleName" in ('Consultant', 'Specialist', 'Resident')
   order by u."FullName"
$$;

-- Audit helper
create or replace function public._begol_log(p_patient bigint, p_action text, p_details text)
returns void language sql security definer set search_path = public
as $$
  insert into public."SystemAuditLogs" ("PatientId", "UserName", "UserRole", "ActionType", "ActionDetails", "LogDateTime")
  select p_patient, public.app_user_label(),
         coalesce((select r."RoleName" from public."Users" u left join public."Roles" r on r."RoleID" = u."RoleID"
                    where u."UserID" = public.app_user_id()), 'system'),
         p_action, p_details, now()
$$;

-- ---------------------------------------------------------------------
-- 6. Supabase Auth accounts for staff
-- ---------------------------------------------------------------------
create or replace function public._begol_upsert_auth_user(p_user_id bigint, p_password text)
returns uuid language plpgsql security definer set search_path = public, extensions, auth
as $$
declare
  v_uid    uuid;
  v_email  text;
  v_active boolean;
begin
  select "AuthUserId", "LoginEmail", coalesce("IsActive", true)
    into v_uid, v_email, v_active
    from public."Users" where "UserID" = p_user_id;
  if not found then raise exception 'المستخدم رقم % غير موجود', p_user_id; end if;

  if v_email is null then
    v_email := 'u' || p_user_id || '@begol.local';
    update public."Users" set "LoginEmail" = v_email where "UserID" = p_user_id;
  end if;

  if v_uid is not null and exists (select 1 from auth.users where id = v_uid) then
    update auth.users
       set encrypted_password = case when coalesce(p_password, '') <> ''
                                     then extensions.crypt(p_password, extensions.gen_salt('bf'))
                                     else encrypted_password end,
           banned_until = case when v_active then null else 'infinity'::timestamptz end,
           updated_at   = now()
     where id = v_uid;
    return v_uid;
  end if;

  if coalesce(p_password, '') = '' then
    raise exception 'كلمة المرور مطلوبة لإنشاء حساب الدخول للمستخدم %', p_user_id;
  end if;

  v_uid := gen_random_uuid();
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change, email_change_token_new,
                          email_change_token_current, phone_change, phone_change_token, reauthentication_token,
                          banned_until)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('begol_user_id', p_user_id), now(), now(),
          '', '', '', '', '', '', '', '',
          case when v_active then null else 'infinity'::timestamptz end);

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_uid, v_uid::text,
          jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  update public."Users" set "AuthUserId" = v_uid where "UserID" = p_user_id;
  return v_uid;
end $$;

-- Admin screen: create / update a staff member
create or replace function public.admin_save_user(
  p_user_id         bigint,
  p_username        text,
  p_full_name       text,
  p_role_name       text,
  p_doctor_scope    text,
  p_title           text,
  p_allowed_screens text,
  p_password        text,
  p_is_active       boolean default true)
returns bigint language plpgsql security definer set search_path = public
as $$
declare
  v_role bigint;
  v_id   bigint := nullif(p_user_id, 0);
begin
  if not public.app_is_admin() then
    raise exception 'غير مصرح: هذه العملية للمدير فقط' using errcode = '42501';
  end if;
  if coalesce(trim(p_username), '') = '' or coalesce(trim(p_full_name), '') = '' then
    raise exception 'الاسم واسم الدخول مطلوبان';
  end if;
  if coalesce(p_password, '') <> '' and length(p_password) < 6 then
    raise exception 'كلمة المرور يجب ألا تقل عن 6 أحرف';
  end if;
  if exists (select 1 from public."Users"
              where lower("Username") = lower(trim(p_username))
                and "UserID" is distinct from v_id) then
    raise exception 'اسم الدخول "%" مستخدم بالفعل', trim(p_username);
  end if;

  select "RoleID" into v_role from public."Roles" where lower("RoleName") = lower(p_role_name) limit 1;
  if v_role is null then raise exception 'الدور "%" غير موجود في جدول Roles', p_role_name; end if;

  if v_id is null then
    if coalesce(p_password, '') = '' then raise exception 'كلمة المرور مطلوبة للمستخدم الجديد'; end if;
    insert into public."Users" ("Username", "FullName", "RoleID", "DoctorScope", "Notes", "AllowedScreens", "IsActive", "CreatedAt", "UpdatedAt")
    values (trim(p_username), trim(p_full_name), v_role, p_doctor_scope, p_title, p_allowed_screens, coalesce(p_is_active, true), now(), now())
    returning "UserID" into v_id;
  else
    if v_id = public.app_user_id() and (coalesce(p_is_active, true) = false
         or (lower(p_role_name) <> 'admin' and position('admin' in lower(coalesce(p_allowed_screens, ''))) = 0)) then
      raise exception 'لا يمكنك إلغاء صلاحية الإدارة أو تعطيل حسابك الحالي';
    end if;
    update public."Users"
       set "Username" = trim(p_username), "FullName" = trim(p_full_name), "RoleID" = v_role,
           "DoctorScope" = p_doctor_scope, "Notes" = p_title, "AllowedScreens" = p_allowed_screens,
           "IsActive" = coalesce(p_is_active, true), "UpdatedAt" = now()
     where "UserID" = v_id;
    if not found then raise exception 'المستخدم غير موجود'; end if;
  end if;

  perform public._begol_upsert_auth_user(v_id, nullif(p_password, ''));
  perform public._begol_log(null, 'USER_SAVE', format('user #%s (%s) role=%s', v_id, trim(p_username), p_role_name));
  return v_id;
end $$;

create or replace function public.admin_delete_user(p_user_id bigint)
returns void language plpgsql security definer set search_path = public, auth
as $$
declare v_uid uuid; v_name text;
begin
  if not public.app_is_admin() then
    raise exception 'غير مصرح: هذه العملية للمدير فقط' using errcode = '42501';
  end if;
  if p_user_id = public.app_user_id() then raise exception 'لا يمكنك حذف حسابك الحالي'; end if;
  select "AuthUserId", "Username" into v_uid, v_name from public."Users" where "UserID" = p_user_id;
  delete from public."Users" where "UserID" = p_user_id;
  if v_uid is not null then delete from auth.users where id = v_uid; end if;
  perform public._begol_log(null, 'USER_DELETE', format('user #%s (%s)', p_user_id, v_name));
end $$;

-- One-time helper, run by hand from the SQL editor only if no admin can log in
create or replace function public.begol_bootstrap_admin(p_username text, p_password text)
returns bigint language plpgsql security definer set search_path = public
as $$
declare v_id bigint; v_role bigint;
begin
  if length(coalesce(p_password, '')) < 8 then raise exception 'استخدم كلمة مرور 8 أحرف على الأقل'; end if;
  select "RoleID" into v_role from public."Roles" where "RoleName" = 'Admin';
  select "UserID" into v_id from public."Users" where lower("Username") = lower(p_username);
  if v_id is null then
    insert into public."Users" ("Username", "FullName", "RoleID", "AllowedScreens", "IsActive", "CreatedAt", "UpdatedAt")
    values (p_username, 'مدير النظام', v_role, 'admin,reception,doctor,callcenter,dilation', true, now(), now())
    returning "UserID" into v_id;
  else
    update public."Users" set "RoleID" = v_role, "IsActive" = true,
           "AllowedScreens" = 'admin,reception,doctor,callcenter,dilation', "UpdatedAt" = now()
     where "UserID" = v_id;
  end if;
  perform public._begol_upsert_auth_user(v_id, p_password);
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 7. Business operations
-- ---------------------------------------------------------------------

-- Reception: issue a queue ticket + invoice in one atomic step
create or replace function public.issue_queue_ticket(
  p_patient_id  bigint,
  p_department  text,
  p_service     text,
  p_visit_type  text,
  p_eye_side    text,
  p_doctor_name text,
  p_price       numeric)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_today   date := public.cairo_today();
  v_number  integer;
  v_queue   bigint;
  v_invoice bigint;
  v_pat     record;
  v_copay   numeric := 1;
  v_share   numeric;
  v_method  text := 'نقدي';
begin
  if not public.app_has_screen('reception') then
    raise exception 'غير مصرح: قطع التذاكر لموظفي الاستقبال' using errcode = '42501';
  end if;
  select * into v_pat from public."Patients" where "PatientID" = p_patient_id and not "IsArchived";
  if not found then raise exception 'ملف المريض غير موجود أو مؤرشف'; end if;
  if coalesce(trim(p_service), '') = '' then raise exception 'اختر الخدمة أولاً'; end if;

  if v_pat."InsuranceType" = 'تأمين' then
    v_method := 'تأمين';
    v_copay  := coalesce(nullif(regexp_replace(coalesce(v_pat."InsuranceCopay", ''), '[^0-9.]', '', 'g'), '')::numeric, 100) / 100;
  end if;
  v_share := round(coalesce(p_price, 0) * least(greatest(v_copay, 0), 1), 2);

  -- serialize ticket numbers for the day
  perform pg_advisory_xact_lock(hashtext('begol_queue_' || v_today::text));
  select coalesce(max("QueueNumber"), 0) + 1 into v_number
    from public."PatientQueue" where "VisitDate" = v_today;

  insert into public."Invoices" ("PatientID", "Amount", "PaymentMethod", "InsuranceCompany", "CreatedBy",
                                 "CreatedDate", "Department", "ServiceName", "PatientShare", "InsuranceShare")
  values (p_patient_id, coalesce(p_price, 0), v_method,
          case when v_method = 'تأمين' then v_pat."InsuranceCompany" end,
          public.app_user_label(), now(), p_department, p_service, v_share, coalesce(p_price, 0) - v_share)
  returning "InvoiceID" into v_invoice;

  insert into public."PatientQueue" ("QueueNumber", "PatientID", "Department", "DoctorName", "Status", "ArrivedTime",
                                     "VisitDate", "ServiceType", "VisitType", "EyeSide", "Price", "InvoiceID", "CreatedBy")
  values (v_number, p_patient_id, p_department, nullif(trim(p_doctor_name), ''), 'Waiting', now(),
          v_today, p_service, p_visit_type, p_eye_side, coalesce(p_price, 0), v_invoice, public.app_user_label())
  returning "QueueID" into v_queue;

  update public."Invoices" set "QueueID" = v_queue where "InvoiceID" = v_invoice;
  perform public._begol_log(p_patient_id, 'TICKET', format('#%s %s - %s (%s ج.م)', v_number, p_department, p_service, coalesce(p_price, 0)));

  return jsonb_build_object('QueueID', v_queue, 'QueueNumber', v_number, 'InvoiceID', v_invoice,
                            'PatientShare', v_share, 'PaymentMethod', v_method, 'VisitDate', v_today);
end $$;

-- Doctor: save the visit and close the queue ticket in one step
create or replace function public.save_visit(p jsonb)
returns bigint language plpgsql security definer set search_path = public
as $$
declare v_id bigint; v_queue bigint := nullif(p->>'QueueID', '')::bigint;
begin
  if not public.app_has_screen('doctor') then
    raise exception 'غير مصرح: حفظ الكشف للأطباء فقط' using errcode = '42501';
  end if;
  if nullif(p->>'PatientID', '') is null then raise exception 'لم يتم تحديد المريض'; end if;

  insert into public."Visits" ("PatientID", "QueueID", "Department", "DoctorName", "Complaint", "Findings", "Diagnosis",
                               "Refraction", "Prescription", "ProcedureName", "ProcedureEye", "Anesthesia",
                               "DurationMinutes", "ProcedureData", "CreatedBy", "CreatedByUserID")
  values ((p->>'PatientID')::bigint, v_queue, p->>'Department', public.app_user_label(),
          p->>'Complaint', p->>'Findings', p->>'Diagnosis',
          p->'Refraction', coalesce(p->'Prescription', '[]'::jsonb),
          p->>'ProcedureName', p->>'ProcedureEye', p->>'Anesthesia',
          nullif(p->>'DurationMinutes', '')::integer, p->'ProcedureData', public.app_user_label(), public.app_user_id())
  returning "VisitID" into v_id;

  if v_queue is not null then
    update public."PatientQueue" set "Status" = 'Finished' where "QueueID" = v_queue;
  end if;
  perform public._begol_log((p->>'PatientID')::bigint, 'VISIT_SAVE', format('visit #%s %s', v_id, coalesce(p->>'Department', '')));
  return v_id;
end $$;

-- Admin: merge a duplicate patient file into the master file
create or replace function public.merge_patients(p_master bigint, p_duplicate bigint)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare r jsonb := '{}'::jsonb; n integer;
begin
  if not public.app_is_admin() then
    raise exception 'غير مصرح: الدمج للمدير فقط' using errcode = '42501';
  end if;
  if p_master = p_duplicate then raise exception 'لا يمكن دمج الملف مع نفسه'; end if;
  if not exists (select 1 from public."Patients" where "PatientID" = p_master and not "IsArchived") then
    raise exception 'الملف الأصلي #% غير موجود أو مؤرشف', p_master; end if;
  if not exists (select 1 from public."Patients" where "PatientID" = p_duplicate and not "IsArchived") then
    raise exception 'الملف المكرر #% غير موجود أو مؤرشف', p_duplicate; end if;

  update public."PatientQueue"       set "PatientID" = p_master where "PatientID" = p_duplicate; get diagnostics n = row_count; r := r || jsonb_build_object('queue', n);
  update public."Visits"             set "PatientID" = p_master where "PatientID" = p_duplicate; get diagnostics n = row_count; r := r || jsonb_build_object('visits', n);
  update public."MedicalOrders"      set "PatientID" = p_master where "PatientID" = p_duplicate; get diagnostics n = row_count; r := r || jsonb_build_object('orders', n);
  update public."Appointments"       set "PatientID" = p_master where "PatientID" = p_duplicate; get diagnostics n = row_count; r := r || jsonb_build_object('appointments', n);
  update public."PatientAttachments" set "PatientID" = p_master where "PatientID" = p_duplicate; get diagnostics n = row_count; r := r || jsonb_build_object('attachments', n);
  update public."Invoices"           set "PatientID" = p_master where "PatientID" = p_duplicate; get diagnostics n = row_count; r := r || jsonb_build_object('invoices', n);

  update public."Patients"
     set "IsArchived" = true, "MergedInto" = p_master, "UpdatedAt" = now(),
         "Notes" = trim(coalesce("Notes", '') || ' [تم الدمج في الملف #' || p_master || ']')
   where "PatientID" = p_duplicate;

  perform public._begol_log(p_master, 'PATIENT_MERGE', format('#%s merged into #%s: %s', p_duplicate, p_master, r::text));
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 8. Triggers: timestamps
-- ---------------------------------------------------------------------
create or replace function public._begol_touch_updated()
returns trigger language plpgsql as $$
begin new."UpdatedAt" := now(); return new; end $$;

drop trigger if exists patients_touch on public."Patients";
create trigger patients_touch before update on public."Patients"
  for each row execute function public._begol_touch_updated();

create or replace function public._begol_queue_status_times()
returns trigger language plpgsql as $$
begin
  if new."Status" is distinct from old."Status" then
    case new."Status"
      when 'DilationOrdered' then new."DilationOrderedAt" := now();
      when 'Dilating'        then new."DilationStartedAt" := now();
      when 'DilationReady'   then new."DilationReadyAt"   := now();
      when 'Finished'        then new."FinishedAt"        := now();
      when 'Waiting'         then new."FinishedAt"        := null;
      else null;
    end case;
  end if;
  return new;
end $$;

drop trigger if exists queue_status_times on public."PatientQueue";
create trigger queue_status_times before update on public."PatientQueue"
  for each row execute function public._begol_queue_status_times();

-- ---------------------------------------------------------------------
-- 9. Move existing logins to Supabase Auth, then delete plain passwords
-- ---------------------------------------------------------------------
do $$
declare r record; v_done int := 0; v_skipped text := '';
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'Users' and column_name = 'PasswordHash') then
    for r in execute 'select "UserID", "Username", "PasswordHash" from public."Users" where "AuthUserId" is null' loop
      if coalesce(r."PasswordHash", '') <> '' then
        perform public._begol_upsert_auth_user(r."UserID", r."PasswordHash");
        v_done := v_done + 1;
      else
        v_skipped := v_skipped || r."Username" || ' ';
      end if;
    end loop;
    alter table public."Users" drop column "PasswordHash";
    raise notice 'Moved % users to Supabase Auth. Users without a password (set one from the admin screen): %',
                 v_done, coalesce(nullif(v_skipped, ''), 'none');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. Row Level Security
-- ---------------------------------------------------------------------
do $$
declare t text; p record;
begin
  foreach t in array array['Appointments','ClinicServices','DoctorDailySchedules','Invoices','LabTests',
                           'MasterInsurance','Medications','PatientAttachments','PatientQueue','Patients',
                           'Roles','SystemAuditLogs','Users','Visits','MedicalOrders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and policyname like 'begol_%' loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;
end $$;

-- Reference data: every staff member reads, only admin writes
do $$
declare t text;
begin
  foreach t in array array['ClinicServices','Medications','MasterInsurance','LabTests','Roles'] loop
    execute format('create policy begol_read  on public.%I for select to authenticated using (public.app_is_staff())', t);
    execute format('create policy begol_admin on public.%I for all    to authenticated using (public.app_is_admin()) with check (public.app_is_admin())', t);
  end loop;
end $$;

-- Doctor clinic sessions: everyone reads, call center / admin plan them
create policy begol_read  on public."DoctorDailySchedules" for select to authenticated using (public.app_is_staff());
create policy begol_write on public."DoctorDailySchedules" for all to authenticated
  using (public.app_has_screen('callcenter') or public.app_is_admin())
  with check (public.app_has_screen('callcenter') or public.app_is_admin());

-- Users: staff can read the directory, writes only through admin_save_user / admin_delete_user
create policy begol_read on public."Users" for select to authenticated using (public.app_is_staff());

-- Patients
create policy begol_read   on public."Patients" for select to authenticated using (public.app_is_staff());
create policy begol_insert on public."Patients" for insert to authenticated
  with check (public.app_has_screen('reception') or public.app_has_screen('callcenter'));
create policy begol_update on public."Patients" for update to authenticated
  using (public.app_has_screen('reception')) with check (public.app_has_screen('reception'));
create policy begol_delete on public."Patients" for delete to authenticated using (public.app_is_admin());

-- Queue: tickets come from issue_queue_ticket; doctors / nurses / reception move statuses
create policy begol_read   on public."PatientQueue" for select to authenticated using (public.app_is_staff());
create policy begol_update on public."PatientQueue" for update to authenticated
  using (public.app_has_screen('doctor') or public.app_has_screen('dilation') or public.app_has_screen('reception'))
  with check (public.app_has_screen('doctor') or public.app_has_screen('dilation') or public.app_has_screen('reception'));
create policy begol_delete on public."PatientQueue" for delete to authenticated using (public.app_is_admin());

-- Invoices
create policy begol_read  on public."Invoices" for select to authenticated using (public.app_is_staff());
create policy begol_admin on public."Invoices" for update to authenticated using (public.app_is_admin()) with check (public.app_is_admin());

-- Appointments
create policy begol_read  on public."Appointments" for select to authenticated using (public.app_is_staff());
create policy begol_write on public."Appointments" for insert to authenticated
  with check (public.app_has_screen('callcenter') or public.app_has_screen('reception'));
create policy begol_update on public."Appointments" for update to authenticated
  using (public.app_has_screen('callcenter') or public.app_has_screen('reception'))
  with check (public.app_has_screen('callcenter') or public.app_has_screen('reception'));

-- Attachments
create policy begol_read   on public."PatientAttachments" for select to authenticated using (public.app_is_staff());
create policy begol_insert on public."PatientAttachments" for insert to authenticated
  with check (public.app_has_screen('reception') or public.app_has_screen('doctor'));
create policy begol_delete on public."PatientAttachments" for delete to authenticated using (public.app_is_admin());

-- Medical records: read by staff, written by doctors
create policy begol_read   on public."Visits" for select to authenticated using (public.app_is_staff());
create policy begol_update on public."Visits" for update to authenticated
  using (public.app_has_screen('doctor')) with check (public.app_has_screen('doctor'));
create policy begol_read   on public."MedicalOrders" for select to authenticated using (public.app_is_staff());
create policy begol_insert on public."MedicalOrders" for insert to authenticated with check (public.app_has_screen('doctor'));

-- Audit log: admin reads, nobody edits from the browser
create policy begol_read on public."SystemAuditLogs" for select to authenticated using (public.app_is_admin());

-- Sequences used by browser inserts
grant usage, select on all sequences in schema public to authenticated;
revoke usage, select on all sequences in schema public from anon;
grant select, insert, update, delete on public."Visits", public."MedicalOrders" to authenticated;

-- ---------------------------------------------------------------------
-- 11. Function permissions
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function public.login_email(text) to anon, authenticated;
grant execute on function public.cairo_today(), public.app_user_id(), public.app_is_staff(),
                          public.app_has_screen(text), public.app_is_admin(), public.app_me(),
                          public.app_user_label(), public.list_doctors(),
                          public.admin_save_user(bigint, text, text, text, text, text, text, text, boolean),
                          public.admin_delete_user(bigint),
                          public.issue_queue_ticket(bigint, text, text, text, text, text, numeric),
                          public.save_visit(jsonb), public.merge_patients(bigint, bigint)
  to authenticated;
revoke execute on function public._begol_upsert_auth_user(bigint, text), public._begol_log(bigint, text, text),
                           public.begol_bootstrap_admin(text, text)
  from authenticated;

-- ---------------------------------------------------------------------
-- 12. Storage bucket for attachments (private)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('patient-files', 'patient-files', false, 10485760,
            array['image/jpeg','image/png','image/webp','application/pdf'])
    on conflict (id) do nothing;

    drop policy if exists begol_files_read   on storage.objects;
    drop policy if exists begol_files_insert on storage.objects;
    drop policy if exists begol_files_delete on storage.objects;
    create policy begol_files_read on storage.objects for select to authenticated
      using (bucket_id = 'patient-files' and public.app_is_staff());
    create policy begol_files_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'patient-files' and (public.app_has_screen('reception') or public.app_has_screen('doctor')));
    create policy begol_files_delete on storage.objects for delete to authenticated
      using (bucket_id = 'patient-files' and public.app_is_admin());
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 13. Realtime (live queue on every screen)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['PatientQueue', 'Appointments'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';

commit;

-- After running: check that at least one admin can log in.
--   select "UserID","Username","LoginEmail","AuthUserId" is not null as has_login from public."Users";
-- If nobody can log in as admin, run (with your own strong password):
--   select public.begol_bootstrap_admin('admin', 'ضع-كلمة-مرور-قوية-هنا');
