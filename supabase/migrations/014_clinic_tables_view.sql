-- =====================================================================
-- Begol 014 — "جداول العيادة": المالك يشوف كل عيادة فيها إيه بالظبط
-- (عدد السطور اللي تخصها في كل جدول) + فحص إن تحديثات العزل متشغلة.
-- شغّله بعد 013 (آمن لو اتشغل تاني).
-- =====================================================================
create or replace function public.owner_tenant_tables(p_tenant bigint)
returns table ("Table" text, "Label" text, "Rows" bigint)
language plpgsql stable security definer set search_path = public
as $$
declare t record; n bigint;
begin
  if not public.app_is_super_admin() then raise exception 'للمالك بس' using errcode = '42501'; end if;
  for t in select * from (values
      ('Patients', 'المرضى'), ('PatientQueue', 'تذاكر الطابور'), ('Visits', 'الكشوفات'), ('Invoices', 'الفواتير'),
      ('Appointments', 'المواعيد'), ('MedicalOrders', 'طلبات الفحوصات'), ('PatientAttachments', 'المرفقات'),
      ('ArrivalTickets', 'أرقام الماكينة'), ('ClinicServices', 'الخدمات والأسعار'), ('Medications', 'الأدوية'),
      ('MasterInsurance', 'التأمين'), ('LabTests', 'التحاليل'), ('ClinicRooms', 'الغرف'), ('MedicalDevices', 'الأجهزة'),
      ('DoctorTemplates', 'قوالب الدكاترة'), ('Users', 'اليوزرات'), ('SystemAuditLogs', 'سجل العمليات')) v(tbl, lbl)
  loop
    if to_regclass('public."' || t.tbl || '"') is null then continue; end if;
    execute format('select count(*) from public.%I where "TenantID" = $1', t.tbl) into n using p_tenant;
    "Table" := t.tbl; "Label" := t.lbl; "Rows" := n;
    return next;
  end loop;
end $$;
revoke all on function public.owner_tenant_tables(bigint) from public, anon;
grant execute on function public.owner_tenant_tables(bigint) to authenticated;

-- فحص سريع: التحديثات المهمة متشغلة؟
create or replace function public.begol_setup_status()
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'tenants',   to_regclass('public."Tenants"') is not null,
    'isolation', exists (select 1 from pg_policy where polname = 'begol_tenant'),
    'cleanup',   exists (select 1 from pg_proc where proname = 'owner_delete_tenant'),
    'ownName',   position('systemName' in coalesce((select prosrc from pg_proc where proname = 'save_app_settings' limit 1), '')) > 0,
    'version',   14)
$$;
grant execute on function public.begol_setup_status() to authenticated;

notify pgrst, 'reload schema';
select 'تم: جداول العيادة وفحص التحديثات' as result;
