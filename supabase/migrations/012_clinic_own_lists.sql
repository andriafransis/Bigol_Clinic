-- =====================================================================
-- Begol 012 — كل عيادة جديدة تبدأ بقوايمها هي بس
-- • العيادة الجديدة مبقتش بتاخد نسخة من أدوية وتحاليل المركز: كل عيادة (أو المالك جواها) يحط بتاعها.
-- • الأسعار والأدوية والتأمين كانوا أصلاً لكل عيادة لوحدها (من 009) — مفيش "قايمة عامة".
-- • نوع جهاز جديد: "ليزر".
-- شغّله بعد 011 (آمن لو اتشغل تاني).
-- =====================================================================
create or replace function public.owner_create_tenant(p jsonb)
returns bigint language plpgsql security definer set search_path = public
as $$
declare v_t bigint; v_name text := nullif(trim(p ->> 'name'), ''); v_spec text := coalesce(nullif(p ->> 'specialty', ''), 'general');
        v_dept text;
begin
  if not public.app_is_super_admin() then raise exception 'عمل العيادات للمالك بس' using errcode = '42501'; end if;
  if v_name is null then raise exception 'اكتب اسم العيادة'; end if;
  insert into public."Tenants" ("Name", "Specialty", "Phone", "Plan", "MaxDepartments", "AllowedSpecialties", "MaxUsers", "ExpiresAt", "Notes")
  values (v_name, v_spec, nullif(p ->> 'phone', ''), coalesce(nullif(p ->> 'plan', ''), 'clinic'),
          coalesce(nullif(p ->> 'maxDepartments', '')::int, 2),
          case when p ? 'specialties' and jsonb_typeof(p -> 'specialties') = 'array'
               then array(select jsonb_array_elements_text(p -> 'specialties')) else array[v_spec] end,
          coalesce(nullif(p ->> 'maxUsers', '')::int, 5), nullif(p ->> 'expiresAt', '')::date, nullif(p ->> 'notes', ''))
  returning "TenantID" into v_t;

  v_dept := 'العيادة';
  insert into public."AppSettings" ("Id", "Data", "UpdatedAt", "UpdatedBy")
  values (v_t, jsonb_build_object('clinicName', v_name, 'appName', left(v_name, 12),
            'departments', jsonb_build_array(jsonb_build_object('id', v_dept, 'label', v_name, 'form', 'clinic', 'specialty', v_spec, 'icon', 'stethoscope')),
            'kioskButtons', '[]'::jsonb, 'counters', jsonb_build_array('شباك 1'), 'tvShowNames', false), now(), public.app_user_label())
  on conflict ("Id") do nothing;

  -- بداية فاضية: خدمة "كشف" و"استشارة" بسعر 0 وغرفة كشف. الأدوية والتأمين والتحاليل كل عيادة تحطها لنفسها.
  insert into public."ClinicServices" ("TenantID", "ServiceName", "Category", "Price", "FollowupPrice", "FollowupDays", "IsActive")
  values (v_t, 'كشف', v_dept, 0, 0, 14, true);
  insert into public."ClinicRooms" ("TenantID", "Name", "Department", "IsActive") values (v_t, 'غرفة الكشف', v_dept, true)
  on conflict do nothing;

  perform public._begol_log(null, 'TENANT_CREATE', format('clinic #%s %s (%s)', v_t, v_name, v_spec));
  return v_t;
end $$;

alter table public."MedicalDevices" drop constraint if exists "MedicalDevices_Kind_check";
alter table public."MedicalDevices" add constraint "MedicalDevices_Kind_check" check ("Kind" in
  ('autoref', 'tonometer', 'lensmeter', 'keratometer', 'oct', 'biometer', 'perimeter', 'fundus', 'laser', 'lab', 'ecg', 'ultrasound', 'xray', 'vitals', 'other'));

notify pgrst, 'reload schema';
select 'تم: العيادات الجديدة بتبدأ بقوايمها هي' as result;
