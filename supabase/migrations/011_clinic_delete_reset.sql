-- =====================================================================
-- Begol 011 — المالك يمسح عيادة بالكامل، أو يصفّر مرضى وكشوفات عيادة
-- (والعيادة الجديدة متبقاش فيها شاشة "القطرات" إلا لو عيون)
-- شغّله بعد 009 و010 (آمن لو اتشغل تاني).
-- ⚠️ المسح نهائي: مفيش رجوع فيه.
-- =====================================================================

-- مسح بيانات المرضى والكشوفات والفواتير والطوابير والمواعيد لعيادة معيّنة
create or replace function public._begol_wipe_clinical(p_tenant bigint)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare r jsonb := '{}'::jsonb; n int;
begin
  delete from public."MedicalOrders"      where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('orders', n);
  delete from public."Visits"             where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('visits', n);
  delete from public."ArrivalTickets"     where "TenantID" = p_tenant;
  delete from public."PatientAttachments" where "TenantID" = p_tenant;
  delete from public."PatientQueue"       where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('queue', n);
  delete from public."Invoices"           where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('invoices', n);
  delete from public."Appointments"       where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('appointments', n);
  update public."Patients" set "MergedInto" = null where "TenantID" = p_tenant and "MergedInto" is not null;
  delete from public."Patients"           where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('patients', n);
  return r;
end $$;
revoke all on function public._begol_wipe_clinical(bigint) from public, anon, authenticated;

-- تصفير: يمسح المرضى والكشوفات بس، ويسيب اليوزرات والأسعار والإعدادات
create or replace function public.owner_reset_tenant_data(p_tenant bigint, p_confirm text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_name text; r jsonb;
begin
  if not public.app_is_super_admin() then raise exception 'للمالك بس' using errcode = '42501'; end if;
  select "Name" into v_name from public."Tenants" where "TenantID" = p_tenant;
  if v_name is null then raise exception 'العيادة غير موجودة'; end if;
  if trim(coalesce(p_confirm, '')) <> trim(v_name) then raise exception 'اكتب اسم العيادة بالظبط عشان تأكد المسح'; end if;
  r := public._begol_wipe_clinical(p_tenant);
  perform public._begol_log(null, 'TENANT_RESET', format('clinic #%s %s: %s', p_tenant, v_name, r::text));
  return r;
end $$;

-- مسح عيادة بالكامل: مرضاها، يوزراتها، أسعارها، إعداداتها والعيادة نفسها
create or replace function public.owner_delete_tenant(p_tenant bigint, p_confirm text)
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare v_name text; r jsonb; v_home bigint; n int;
begin
  if not public.app_is_super_admin() then raise exception 'للمالك بس' using errcode = '42501'; end if;
  select "TenantID" into v_home from public."Users" where "AuthUserId" = auth.uid();
  if p_tenant = 1 or p_tenant = v_home then raise exception 'ده مركزك الرئيسي، مينفعش يتمسح. تقدر تصفّر مرضاه بس.'; end if;
  select "Name" into v_name from public."Tenants" where "TenantID" = p_tenant;
  if v_name is null then raise exception 'العيادة غير موجودة'; end if;
  if trim(coalesce(p_confirm, '')) <> trim(v_name) then raise exception 'اكتب اسم العيادة بالظبط عشان تأكد المسح'; end if;
  if exists (select 1 from public."Users" where "TenantID" = p_tenant and coalesce("IsSuperAdmin", false)) then
    raise exception 'العيادة دي فيها حساب مالك النظام، انقله الأول';
  end if;

  r := public._begol_wipe_clinical(p_tenant);
  delete from public."DoctorTemplates"       where "TenantID" = p_tenant;
  delete from public."DoctorDailySchedules"  where "TenantID" = p_tenant;
  delete from public."DoctorWeeklySchedules" where "TenantID" = p_tenant;
  delete from public."ClinicServices"        where "TenantID" = p_tenant;
  delete from public."MedicalDevices"        where "TenantID" = p_tenant;
  delete from public."ClinicRooms"           where "TenantID" = p_tenant;
  delete from public."MasterInsurance"       where "TenantID" = p_tenant;
  delete from public."Medications"           where "TenantID" = p_tenant;
  delete from public."LabTests"              where "TenantID" = p_tenant;
  delete from public."SystemAuditLogs"       where "TenantID" = p_tenant;
  delete from public."SignupRequests"        where "TenantID" = p_tenant;

  -- اليوزرات وحسابات الدخول بتاعتهم
  delete from auth.users where id in (select "AuthUserId" from public."Users" where "TenantID" = p_tenant and "AuthUserId" is not null);
  delete from public."Users" where "TenantID" = p_tenant; get diagnostics n = row_count; r := r || jsonb_build_object('users', n);

  update public."Users" set "ActiveTenant" = null where "ActiveTenant" = p_tenant;
  delete from public."AppSettings" where "Id" = p_tenant;
  delete from public."Tenants" where "TenantID" = p_tenant;
  perform public._begol_log(null, 'TENANT_DELETE', format('clinic #%s %s: %s', p_tenant, v_name, r::text));
  return r;
end $$;

revoke all on function public.owner_reset_tenant_data(bigint, text) from public, anon;
revoke all on function public.owner_delete_tenant(bigint, text) from public, anon;
grant execute on function public.owner_reset_tenant_data(bigint, text), public.owner_delete_tenant(bigint, text) to authenticated;

-- دكتور عيادة جديدة: شاشة "القطرات" بس لو التخصص عيون
create or replace function public._begol_new_clinic_screens(p_spec text)
returns text language sql immutable
as $$ select 'doctor,reception,callcenter,flow,queue,kiosk,admin' || case when coalesce(p_spec, '') = 'eye' then ',dilation' else '' end $$;

do $$
declare src text;
begin
  select pg_get_functiondef('public.approve_signup(bigint, jsonb)'::regprocedure) into src;
  if src like '%''doctor,reception,callcenter,flow,queue,kiosk,dilation,admin''%' then
    src := replace(src, '''doctor,reception,callcenter,flow,queue,kiosk,dilation,admin''',
                        'public._begol_new_clinic_screens(coalesce(p -> ''newClinic'' ->> ''specialty'', r."Specialty"))');
    execute src;
  end if;
end $$;

-- الدكاترة اللي اتعملوا قبل كده في عيادات مش عيون: شيل "القطرات" من شاشاتهم
update public."Users" u
   set "AllowedScreens" = trim(both ',' from replace(replace(',' || u."AllowedScreens" || ',', ',dilation,', ','), ',,', ','))
  from public."Tenants" t
 where t."TenantID" = u."TenantID" and t."TenantID" <> 1
   and coalesce(t."Specialty", '') <> 'eye'
   and u."AllowedScreens" like '%dilation%';

notify pgrst, 'reload schema';
select 'تم: مسح العيادات وتصفيرها للمالك' as result;
