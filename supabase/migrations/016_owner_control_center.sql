-- =====================================================================
-- Begol 016 — مركز تحكم المطوّر: تعديل واحد يوصل لكل العيادات
--   * الشكل والألوان، تشغيل وقفل المميزات، والرسالة لكل العيادات:
--     بتتحفظ في إعدادات المالك (صف 1)، وكل العيادات بتقرأها.
--   * owner_save_global: المالك بس يحفظ الإعدادات دي، حتى لو كان جوه عيادة.
--   * owner_push_starter: يبعت الأدوية والروشتات والتقارير الجاهزة لكل العيادات مرة واحدة.
-- يتشغل بعد 015 (آمن لو اتشغل تاني).
-- =====================================================================

-- المفاتيح اللي مدير العيادة ما يقدرش يغيّرها
create or replace function public._begol_owner_keys()
returns text[] language sql immutable
as $$
  select array['iconLabel', 'systemLogo', 'systemMark', 'loginScene', 'systemName', 'systemNameEn', 'appName', 'developer',
               'appIcon192', 'appIcon512', 'appIconMaskable', 'appIcon180', 'appIconBg', 'appIconZoom',
               'look', 'features', 'featuresByTenant', 'announce']
$$;

create or replace function public.save_app_settings(p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v jsonb; t public."Tenants"; n int; bad text; v_t bigint := public.app_tenant();
begin
  if not public.app_can_brand() then
    raise exception 'إعدادات العيادة للمالك أو مدير العيادة فقط' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) <> 'object' then raise exception 'بيانات غير صالحة'; end if;
  -- اسم المنظومة واسم/أيقونة التطبيق على الموبايل: للمالك بس، محدش غيره يقدر يغيّرهم
  if not public.app_is_super_admin() then
    p_data := p_data - public._begol_owner_keys();
  end if;
  if length(p_data::text) > 900000 then raise exception 'حجم الإعدادات كبير جداً (صغّر الشعار)'; end if;
  select * into t from public."Tenants" where "TenantID" = v_t;
  if p_data ? 'departments' and not public.app_is_super_admin() then
    select count(*) into n from jsonb_array_elements(p_data -> 'departments') d where not coalesce((d ->> 'hidden')::boolean, false);
    if t."MaxDepartments" is not null and n > t."MaxDepartments" then
      raise exception 'ترخيص العيادة يسمح بـ % أقسام فقط. للتوسع تواصل مع مطوّر البرنامج.', t."MaxDepartments" using errcode = 'P0001';
    end if;
    if t."AllowedSpecialties" is not null then
      select string_agg(distinct d ->> 'specialty', '، ') into bad
        from jsonb_array_elements(p_data -> 'departments') d
       where not coalesce((d ->> 'hidden')::boolean, false) and not ((d ->> 'specialty') = any (t."AllowedSpecialties"));
      if bad is not null then
        raise exception 'التخصص (%) مش في ترخيص العيادة. تواصل مع مطوّر البرنامج.', bad using errcode = 'P0001';
      end if;
    end if;
  end if;
  insert into public."AppSettings" ("Id", "Data", "UpdatedAt", "UpdatedBy")
  values (v_t, p_data, now(), public.app_user_label())
  on conflict ("Id") do update set "Data" = public."AppSettings"."Data" || excluded."Data", "UpdatedAt" = now(), "UpdatedBy" = excluded."UpdatedBy"
  returning "Data" into v;
  if p_data ? 'clinicName' and nullif(trim(p_data ->> 'clinicName'), '') is not null then
    update public."Tenants" set "Name" = trim(p_data ->> 'clinicName'), "UpdatedAt" = now() where "TenantID" = v_t;
  end if;
  perform public._begol_log(null, 'SETTINGS_SAVE', left(p_data::text, 500));
  return v;
end $$;


-- المالك يحفظ إعدادات كل العيادات في صف 1، مهما كان واقف جوه أنهي عيادة
create or replace function public.owner_save_global(p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v jsonb; bad text;
begin
  if not public.app_is_super_admin() then
    raise exception 'للمالك فقط' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) <> 'object' then raise exception 'بيانات غير صالحة'; end if;
  select string_agg(k, '، ') into bad from jsonb_object_keys(p_data) k where not (k = any (public._begol_owner_keys()));
  if bad is not null then raise exception 'مفاتيح مش مسموحة: %', bad; end if;
  if length(p_data::text) > 900000 then raise exception 'حجم الإعدادات كبير جداً'; end if;
  insert into public."AppSettings" ("Id", "Data", "UpdatedAt", "UpdatedBy")
  values (1, p_data, now(), public.app_user_label())
  on conflict ("Id") do update set "Data" = public."AppSettings"."Data" || excluded."Data", "UpdatedAt" = now(), "UpdatedBy" = excluded."UpdatedBy"
  returning "Data" into v;
  perform public._begol_log(null, 'OWNER_GLOBAL', left(p_data::text, 500));
  return v;
end $$;
revoke all on function public.owner_save_global(jsonb) from public, anon;
grant execute on function public.owner_save_global(jsonb) to authenticated;

-- تخصصات كل عيادة: من أقسامها، ولو مفيش أقسام يبقى "عام"
create or replace function public._begol_tenant_specs(p_tenant bigint)
returns text[] language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select array_agg(distinct coalesce(d ->> 'specialty', 'general'))
       from public."AppSettings" s, jsonb_array_elements(case when jsonb_typeof(s."Data" -> 'departments') = 'array' then s."Data" -> 'departments' else '[]'::jsonb end) d
      where s."Id" = p_tenant and not coalesce((d ->> 'hidden')::boolean, false)),
    array['general'])
$$;

-- يبعت المحتوى الجاهز لكل العيادات اللي فيها التخصص ده (أو كل التخصصات لو p_specialty فاضي)
-- اللي موجود في العيادة قبل كده مش بيتكرر، ومفيش حاجة بتتمسح أو تتغيّر عندهم.
create or replace function public.owner_push_starter(p_specialty text default null, p_kinds text[] default array['med', 'rx', 'report'])
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  t record; sp text; specs text[]; n_med int; n_rx int; n_rep int; out jsonb := '[]'::jsonb;
  home bigint := (select coalesce(u."TenantID", 1) from public."Users" u where u."AuthUserId" = auth.uid() limit 1);
begin
  if not public.app_is_super_admin() then raise exception 'للمالك فقط' using errcode = '42501'; end if;
  for t in select "TenantID", "Name" from public."Tenants" where "TenantID" <> coalesce(home, 1) and coalesce("IsActive", true) order by "TenantID" loop
    specs := public._begol_tenant_specs(t."TenantID");
    n_med := 0; n_rx := 0; n_rep := 0;
    foreach sp in array specs loop
      continue when p_specialty is not null and sp <> p_specialty;
      if 'med' = any (p_kinds) then
        with ins as (
          insert into public."Medications" ("TradeName", "Category", "DefaultDose", "Instructions", "IsActive", "TenantID")
          select c."Body" ->> 'TradeName', c."Body" ->> 'Category', c."Body" ->> 'DefaultDose', c."Body" ->> 'Instructions', true, t."TenantID"
            from public."StarterContent" c
           where c."Specialty" = sp and c."Kind" = 'med'
             and not exists (select 1 from public."Medications" m where m."TenantID" = t."TenantID" and lower(trim(m."TradeName")) = lower(trim(c."Body" ->> 'TradeName')))
          returning 1)
        select n_med + count(*) into n_med from ins;
      end if;
      if 'rx' = any (p_kinds) then
        with ins as (
          insert into public."DoctorTemplates" ("Kind", "Title", "Body", "OwnerUserID", "TenantID")
          select 'rx', c."Title", jsonb_build_object('meds', coalesce(c."Body" -> 'meds', '[]'::jsonb), 'Specialty', sp), null, t."TenantID"
            from public."StarterContent" c
           where c."Specialty" = sp and c."Kind" = 'rx'
             and not exists (select 1 from public."DoctorTemplates" d where d."TenantID" = t."TenantID" and d."Kind" = 'rx' and d."Title" = c."Title")
          returning 1)
        select n_rx + count(*) into n_rx from ins;
      end if;
      if 'report' = any (p_kinds) then
        with units as (
          select d ->> 'id' as dept, d ->> 'form' as form
            from public."AppSettings" s, jsonb_array_elements(case when jsonb_typeof(s."Data" -> 'departments') = 'array' then s."Data" -> 'departments' else '[]'::jsonb end) d
           where s."Id" = t."TenantID" and coalesce(d ->> 'specialty', 'general') = sp and not coalesce((d ->> 'hidden')::boolean, false)),
        ins as (
          insert into public."DoctorTemplates" ("Kind", "Title", "Body", "OwnerUserID", "TenantID")
          select 'report', c."Title", jsonb_build_object('Department', u.dept, 'Proc', coalesce(c."Body" ->> 'Proc', ''), 'Text', coalesce(c."Body" ->> 'Text', '')), null, t."TenantID"
            from public."StarterContent" c join units u on u.form = c."Body" ->> 'Form'
           where c."Specialty" = sp and c."Kind" = 'report'
             and not exists (select 1 from public."DoctorTemplates" d where d."TenantID" = t."TenantID" and d."Kind" = 'report'
                              and d."Title" = c."Title" and coalesce(d."Body" ->> 'Department', '') = u.dept)
          returning 1)
        select n_rep + count(*) into n_rep from ins;
      end if;
    end loop;
    out := out || jsonb_build_array(jsonb_build_object('tenant', t."TenantID", 'name', t."Name", 'meds', n_med, 'rx', n_rx, 'reports', n_rep));
  end loop;
  perform public._begol_log(null, 'OWNER_PUSH_STARTER', coalesce(p_specialty, 'all') || ' ' || array_to_string(p_kinds, ','));
  return out;
end $$;
revoke all on function public.owner_push_starter(text, text[]) from public, anon;
grant execute on function public.owner_push_starter(text, text[]) to authenticated;

create or replace function public.begol_setup_status()
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'tenants',   to_regclass('public."Tenants"') is not null,
    'isolation', exists (select 1 from pg_policy where polname = 'begol_tenant'),
    'cleanup',   exists (select 1 from pg_proc where proname = 'owner_delete_tenant'),
    'ownName',   exists (select 1 from pg_proc where proname = '_begol_owner_keys'),
    'starter',   to_regclass('public."StarterContent"') is not null,
    'control',   exists (select 1 from pg_proc where proname = 'owner_push_starter'),
    'version',   16)
$$;
grant execute on function public.begol_setup_status() to authenticated;

notify pgrst, 'reload schema';
select 'تم: مركز تحكم المطوّر' as result;
