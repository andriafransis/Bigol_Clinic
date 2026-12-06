-- =====================================================================
-- Begol 013 — اسم المنظومة واسم التطبيق على الموبايل ثابتين: المالك بس اللي يغيّرهم
-- مدير أي عيادة يقدر يغيّر اسم عيادته وأقسامها، لكن مش اسم النظام ولا اسم/أيقونة التطبيق.
-- شغّله بعد 012 (آمن لو اتشغل تاني).
-- =====================================================================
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
    p_data := p_data - array['iconLabel', 'systemLogo', 'systemMark', 'loginScene', 'systemName', 'systemNameEn', 'appName', 'developer',
                             'appIcon192', 'appIcon512', 'appIconMaskable', 'appIcon180', 'appIconBg', 'appIconZoom'];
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

notify pgrst, 'reload schema';
select 'تم: اسم المنظومة والتطبيق للمالك بس' as result;
