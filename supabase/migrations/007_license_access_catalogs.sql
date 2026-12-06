-- =====================================================================
-- Begol 007 — license (clinic / center / hospital), departments per user,
-- diagnosis & orders catalogs per specialty, app icon bucket.
-- Run after 006. Safe to run more than once.
--
-- THE LICENSE IS CHANGED ONLY FROM THE SUPABASE SQL EDITOR (by the vendor).
-- Nobody can change it from inside the app. Examples at the end of the file.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. License
-- ---------------------------------------------------------------------
create table if not exists public."License" (
  "Id"                 integer primary key default 1 check ("Id" = 1),
  "CustomerName"       varchar,
  "Plan"               varchar not null default 'hospital' check ("Plan" in ('clinic', 'center', 'hospital')),
  "MaxDepartments"     integer,              -- null = unlimited
  "AllowedSpecialties" text[],               -- null = all specialties
  "MaxUsers"           integer,              -- null = unlimited
  "ExpiresAt"          date,                 -- null = no expiry
  "Notes"              text,
  "UpdatedAt"          timestamptz not null default now()
);
-- Existing installations keep working: full hospital licence, no expiry
insert into public."License" ("Id", "Plan") values (1, 'hospital') on conflict ("Id") do nothing;

alter table public."License" enable row level security;
drop policy if exists begol_read on public."License";
create policy begol_read on public."License" for select to anon, authenticated using (true);
-- no insert / update / delete policies: the app cannot change the licence
revoke insert, update, delete on public."License" from anon, authenticated;
grant select on public."License" to anon, authenticated;

create or replace function public.app_license_ok()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce((select "ExpiresAt" is null or "ExpiresAt" >= public.cairo_today() from public."License" where "Id" = 1), true) $$;

create or replace function public.app_license()
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'plan', l."Plan", 'customer', l."CustomerName", 'maxDepartments', l."MaxDepartments",
    'specialties', to_jsonb(l."AllowedSpecialties"), 'maxUsers', l."MaxUsers", 'expiresAt', l."ExpiresAt",
    'ok', public.app_license_ok(),
    'daysLeft', case when l."ExpiresAt" is null then null else (l."ExpiresAt" - public.cairo_today()) end,
    'users', (select count(*) from public."Users" where coalesce("IsActive", true)))
  from public."License" l where l."Id" = 1
$$;
grant execute on function public.app_license_ok(), public.app_license() to anon, authenticated;

-- An expired licence stops all clinical work (data stays safe; renew to continue)
create or replace function public.app_is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select public.app_user_id() is not null and public.app_license_ok() $$;

-- Departments in the settings must respect the licence
create or replace function public.save_app_settings(p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v jsonb; l public."License"; n int; bad text;
begin
  if not public.app_is_super_admin() then
    raise exception 'إعدادات هوية المركز لمالك النظام فقط' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) <> 'object' then raise exception 'بيانات غير صالحة'; end if;
  if length(p_data::text) > 900000 then raise exception 'حجم الإعدادات كبير جداً (صغّر الشعار)'; end if;
  if p_data ? 'departments' then
    select * into l from public."License" where "Id" = 1;
    select count(*) into n from jsonb_array_elements(p_data -> 'departments') d where not coalesce((d ->> 'hidden')::boolean, false);
    if l."MaxDepartments" is not null and n > l."MaxDepartments" then
      raise exception 'الترخيص الحالي يسمح بـ % أقسام فقط. للتوسع تواصل مع مطوّر البرنامج.', l."MaxDepartments" using errcode = 'P0001';
    end if;
    if l."AllowedSpecialties" is not null then
      select string_agg(distinct d ->> 'specialty', '، ') into bad
        from jsonb_array_elements(p_data -> 'departments') d
       where not coalesce((d ->> 'hidden')::boolean, false) and not ((d ->> 'specialty') = any (l."AllowedSpecialties"));
      if bad is not null then
        raise exception 'التخصص (%) غير متاح في الترخيص الحالي. تواصل مع مطوّر البرنامج.', bad using errcode = 'P0001';
      end if;
    end if;
  end if;
  update public."AppSettings"
     set "Data" = "Data" || p_data, "UpdatedAt" = now(), "UpdatedBy" = public.app_user_label()
   where "Id" = 1
  returning "Data" into v;
  perform public._begol_log(null, 'SETTINGS_SAVE', left(p_data::text, 500));
  return v;
end $$;

-- Number of active users
create or replace function public._begol_user_limit()
returns trigger language plpgsql security definer set search_path = public
as $$
declare m int; n int;
begin
  select "MaxUsers" into m from public."License" where "Id" = 1;
  if m is null or not coalesce(new."IsActive", true) then return new; end if;
  if tg_op = 'UPDATE' and coalesce(old."IsActive", true) then return new; end if;
  select count(*) into n from public."Users" where coalesce("IsActive", true) and "UserID" <> coalesce(new."UserID", -1);
  if n >= m then
    raise exception 'الترخيص الحالي يسمح بـ % مستخدمين فقط. للتوسع تواصل مع مطوّر البرنامج.', m using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists users_license_limit on public."Users";
create trigger users_license_limit before insert or update of "IsActive" on public."Users"
  for each row execute function public._begol_user_limit();

-- ---------------------------------------------------------------------
-- 2. Departments each user works in (empty = all)
--    Doctors, reception and call center then see only their clinics.
-- ---------------------------------------------------------------------
alter table public."Users" add column if not exists "AllowedDepts" varchar;

create or replace function public.app_dept_ok(p_dept text)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.app_is_admin() or coalesce((
    select nullif(trim(coalesce(u."AllowedDepts", '')), '') is null
        or trim(coalesce(p_dept, '')) = any (select trim(x) from unnest(string_to_array(u."AllowedDepts", ',')) x)
      from public."Users" u where u."AuthUserId" = auth.uid() limit 1), false)
$$;
grant execute on function public.app_dept_ok(text) to authenticated;

drop policy if exists begol_read on public."PatientQueue";
create policy begol_read on public."PatientQueue" for select to authenticated
  using (public.app_is_staff() and (public.app_dept_ok("Department") or public.app_has_screen('queue') and not public.app_has_screen('doctor') and not public.app_has_screen('reception')));
drop policy if exists begol_read on public."Appointments";
create policy begol_read on public."Appointments" for select to authenticated
  using (public.app_is_staff() and ("Department" is null or public.app_dept_ok("Department")));

create or replace function public.admin_set_user_access(p_user_id bigint, p_rooms text, p_depts text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.app_is_admin() then
    raise exception 'غير مصرح: تحديد صلاحيات المستخدم للمدير فقط' using errcode = '42501';
  end if;
  update public."Users"
     set "AllowedRooms" = nullif(trim(coalesce(p_rooms, '')), ''),
         "AllowedDepts" = nullif(trim(coalesce(p_depts, '')), '')
   where "UserID" = p_user_id;
  perform public._begol_log(null, 'USER_ACCESS', format('user #%s rooms: %s depts: %s', p_user_id, coalesce(p_rooms, 'all'), coalesce(p_depts, 'all')));
end $$;
revoke all on function public.admin_set_user_access(bigint, text, text) from public, anon;
grant execute on function public.admin_set_user_access(bigint, text, text) to authenticated;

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
           'AllowedRooms',   coalesce(u."AllowedRooms", ''),
           'AllowedDepts',   coalesce(u."AllowedDepts", ''),
           'IsAdmin',        public.app_is_admin(),
           'IsSuperAdmin',   u."IsSuperAdmin",
           'License',        public.app_license())
    from public."Users" u
    left join public."Roles" r on r."RoleID" = u."RoleID"
   where u."AuthUserId" = auth.uid() and coalesce(u."IsActive", true)
   limit 1
$$;

-- ---------------------------------------------------------------------
-- 3. Diagnosis catalog (ICD-10) and orders catalog, per specialty
--    Specialty 'all' = shown in every specialty
-- ---------------------------------------------------------------------
create table if not exists public."DiagnosisCatalog" (
  "DxID"      bigint generated by default as identity primary key,
  "Specialty" varchar not null default 'all',
  "Code"      varchar,
  "NameEn"    varchar not null,
  "NameAr"    varchar,
  "IsActive"  boolean not null default true,
  "SortOrder" integer not null default 0,
  unique ("Specialty", "NameEn")
);
create table if not exists public."OrderCatalog" (
  "OrderItemID" bigint generated by default as identity primary key,
  "Specialty"   varchar not null default 'all',
  "Type"        varchar not null check ("Type" in ('scans', 'labs', 'surgery', 'procedure')),
  "Code"        varchar,
  "NameEn"      varchar not null,
  "NameAr"      varchar,
  "IsActive"    boolean not null default true,
  "SortOrder"   integer not null default 0,
  unique ("Specialty", "Type", "NameEn")
);
alter table public."DiagnosisCatalog" enable row level security;
alter table public."OrderCatalog" enable row level security;
do $$ declare t text; begin
  foreach t in array array['DiagnosisCatalog', 'OrderCatalog'] loop
    execute format('drop policy if exists begol_read on public.%I', t);
    execute format('drop policy if exists begol_write on public.%I', t);
    execute format('create policy begol_read on public.%I for select to authenticated using (public.app_is_staff())', t);
    execute format('create policy begol_write on public.%I for all to authenticated using (public.app_is_admin()) with check (public.app_is_admin())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

insert into public."DiagnosisCatalog" ("Specialty", "Code", "NameEn", "NameAr") values
  -- eye
  ('eye','H52.1','Myopia','قصر النظر'), ('eye','H52.0','Hyperopia','طول النظر'), ('eye','H52.2','Astigmatism','استجماتيزم'),
  ('eye','H52.4','Presbyopia','ضعف نظر الشيخوخة'), ('eye','H25.9','Age-related cataract','مياه بيضاء'), ('eye','H40.1','Primary open-angle glaucoma','جلوكوما مفتوحة الزاوية'),
  ('eye','H40.2','Angle-closure glaucoma','جلوكوما مغلقة الزاوية'), ('eye','H40.0','Glaucoma suspect','اشتباه جلوكوما'), ('eye','H36.0','Diabetic retinopathy','اعتلال الشبكية السكري'),
  ('eye',null,'Diabetic macular edema','ارتشاح الماكولا السكري'), ('eye','H35.3','Age-related macular degeneration','ضمور الماكولا'), ('eye','H04.1','Dry eye disease','جفاف العين'),
  ('eye','H10.1','Allergic conjunctivitis','رمد ربيعي / حساسية'), ('eye','H10.0','Bacterial conjunctivitis','رمد صديدي'), ('eye','B30.9','Viral conjunctivitis','رمد فيروسي'),
  ('eye','H18.6','Keratoconus','قرنية مخروطية'), ('eye','H11.0','Pterygium','ظفرة'), ('eye','H01.0','Blepharitis','التهاب الجفون'), ('eye','H00.1','Chalazion','كيس دهني بالجفن'),
  ('eye','H20.9','Uveitis','التهاب القزحية'), ('eye','H33.0','Retinal detachment','انفصال شبكي'), ('eye','H34.8','Retinal vein occlusion','انسداد وريد الشبكية'),
  ('eye','H50.9','Strabismus','حول'), ('eye','H53.0','Amblyopia','كسل العين'), ('eye','H26.4','Posterior capsule opacification','عتامة الكبسولة الخلفية'),
  ('eye','Z01.0','Normal eye examination','فحص عين طبيعي'),
  -- general / internal
  ('general','J06.9','Upper respiratory tract infection','التهاب الجهاز التنفسي العلوي'), ('general','A09','Acute gastroenteritis','نزلة معوية'),
  ('general','N39.0','Urinary tract infection','التهاب مسالك بولية'), ('general','I10','Hypertension','ضغط مرتفع'), ('general','E11.9','Type 2 diabetes','سكر النوع الثاني'),
  ('general','D50.9','Iron deficiency anemia','أنيميا نقص الحديد'), ('general','G44.2','Tension headache','صداع توتري'), ('general','B34.9','Viral fever','دور برد / حمى فيروسية'),
  ('general','J30.4','Allergic rhinitis','حساسية أنف'), ('general','K21.9','GERD','ارتجاع المريء'), ('general','M54.5','Low back pain','آلام أسفل الظهر'), ('general','Z00.0','Healthy check-up','كشف دوري سليم'),
  ('internal','I10','Hypertension','ضغط مرتفع'), ('internal','E11.9','Type 2 diabetes','سكر النوع الثاني'), ('internal','E78.5','Dyslipidemia','ارتفاع الدهون'),
  ('internal','K21.9','GERD','ارتجاع المريء'), ('internal','K27.9','Peptic ulcer disease','قرحة المعدة'), ('internal','K58.9','Irritable bowel syndrome','القولون العصبي'),
  ('internal','K76.9','Chronic liver disease','مرض كبد مزمن'), ('internal','D50.9','Iron deficiency anemia','أنيميا نقص الحديد'), ('internal','I50.9','Heart failure','هبوط بالقلب'),
  ('internal','I48','Atrial fibrillation','رجفان أذيني'), ('internal','J45.9','Bronchial asthma','ربو شعبي'), ('internal','J44.9','COPD','انسداد رئوي مزمن'),
  ('internal','J18.9','Pneumonia','التهاب رئوي'), ('internal','N39.0','Urinary tract infection','التهاب مسالك بولية'), ('internal','N18.9','Chronic kidney disease','فشل كلوي مزمن'),
  ('internal','A09','Gastroenteritis','نزلة معوية'), ('internal','E03.9','Hypothyroidism','قصور الغدة الدرقية'),
  -- endocrine
  ('endocrine','E11.9','Type 2 diabetes','سكر النوع الثاني'), ('endocrine','E10.9','Type 1 diabetes','سكر النوع الأول'), ('endocrine','R73.0','Prediabetes','مقدمات السكر'),
  ('endocrine','E16.2','Hypoglycemia','هبوط السكر'), ('endocrine','E11.4','Diabetic neuropathy','اعتلال الأعصاب السكري'), ('endocrine','E11.5','Diabetic foot','القدم السكري'),
  ('endocrine','E03.9','Hypothyroidism','قصور الغدة الدرقية'), ('endocrine','E05.9','Hyperthyroidism','فرط نشاط الغدة'), ('endocrine','E04.1','Thyroid nodule','عقدة بالغدة الدرقية'),
  ('endocrine','E66.9','Obesity','سمنة'), ('endocrine','E28.2','Polycystic ovary syndrome','تكيس المبايض'), ('endocrine','E78.5','Dyslipidemia','ارتفاع الدهون'),
  ('endocrine','E55.9','Vitamin D deficiency','نقص فيتامين د'), ('endocrine','M81.9','Osteoporosis','هشاشة العظام'),
  -- general surgery
  ('surgery','K35.8','Acute appendicitis','التهاب الزائدة'), ('surgery','K80.1','Calcular cholecystitis','حصوات والتهاب المرارة'), ('surgery','K40.9','Inguinal hernia','فتق إربي'),
  ('surgery','K42.9','Umbilical hernia','فتق سري'), ('surgery','K43.2','Incisional hernia','فتق جراحي'), ('surgery','K64.9','Hemorrhoids','بواسير'),
  ('surgery','K60.2','Anal fissure','شرخ شرجي'), ('surgery','K61.0','Perianal abscess','خراج حول الشرج'), ('surgery','L05.9','Pilonidal sinus','ناسور عصعصي'),
  ('surgery','D24','Fibroadenoma','ورم ليفي غدي بالثدي'), ('surgery','N61','Breast abscess','خراج الثدي'), ('surgery','D17.9','Lipoma','ورم دهني'),
  ('surgery','L72.1','Sebaceous cyst','كيس دهني'), ('surgery','I83.9','Varicose veins','دوالي الساقين'), ('surgery','E04.1','Thyroid nodule','عقدة بالغدة الدرقية'),
  ('surgery','Z09','Post-operative check','متابعة بعد العملية'),
  -- ENT
  ('ent','H66.9','Acute otitis media','التهاب الأذن الوسطى'), ('ent','H65.9','Otitis media with effusion','ارتشاح الأذن الوسطى'), ('ent','H66.3','Chronic suppurative otitis media','التهاب صديدي مزمن بالأذن'),
  ('ent','H60.9','Otitis externa','التهاب الأذن الخارجية'), ('ent','H61.2','Impacted cerumen','شمع الأذن'), ('ent','H90.5','Sensorineural hearing loss','ضعف سمع حسي عصبي'),
  ('ent','H81.1','BPPV','دوار الوضعة الحميد'), ('ent','J30.4','Allergic rhinitis','حساسية أنف'), ('ent','J01.9','Acute sinusitis','التهاب الجيوب الأنفية الحاد'),
  ('ent','J32.9','Chronic rhinosinusitis','التهاب جيوب مزمن'), ('ent','J34.2','Deviated nasal septum','انحراف الحاجز الأنفي'), ('ent','J33.9','Nasal polyps','لحمية بالأنف'),
  ('ent','J03.9','Acute tonsillitis','التهاب اللوزتين الحاد'), ('ent','J35.0','Chronic tonsillitis','التهاب اللوزتين المزمن'), ('ent','J35.2','Adenoid hypertrophy','تضخم اللحمية'),
  ('ent','J04.0','Laryngitis','التهاب الحنجرة'), ('ent','R04.0','Epistaxis','رعاف'),
  -- dermatology
  ('derma','L70.0','Acne vulgaris','حب الشباب'), ('derma','L20.9','Atopic dermatitis','إكزيما تأتبية'), ('derma','L25.9','Contact dermatitis','إكزيما تلامسية'),
  ('derma','L21.9','Seborrheic dermatitis','التهاب جلد دهني'), ('derma','L40.9','Psoriasis','صدفية'), ('derma','B35.4','Tinea corporis','فطريات الجلد'),
  ('derma','B35.0','Tinea capitis','فطريات فروة الرأس'), ('derma','B36.0','Pityriasis versicolor','نخالية ملونة'), ('derma','B86','Scabies','جرب'),
  ('derma','L50.9','Urticaria','أرتيكاريا'), ('derma','L80','Vitiligo','بهاق'), ('derma','L81.1','Melasma','كلف'), ('derma','L63.9','Alopecia areata','ثعلبة'),
  ('derma','L64.9','Androgenetic alopecia','صلع وراثي'), ('derma','L65.0','Telogen effluvium','تساقط شعر كربي'), ('derma','B07','Viral warts','ثآليل'),
  ('derma','B35.1','Onychomycosis','فطريات الأظافر'), ('derma','L71.9','Rosacea','وردية'),
  -- OB/GYN
  ('obgyn','Z34.9','Normal pregnancy','حمل طبيعي'), ('obgyn','O21.0','Hyperemesis gravidarum','قيء الحمل'), ('obgyn','O20.0','Threatened miscarriage','تهديد بالإجهاض'),
  ('obgyn','O02.1','Missed miscarriage','إجهاض منسي'), ('obgyn','O00.9','Ectopic pregnancy','حمل خارج الرحم'), ('obgyn','O24.4','Gestational diabetes','سكر الحمل'),
  ('obgyn','O13','Pregnancy-induced hypertension','ضغط الحمل'), ('obgyn','O14.9','Pre-eclampsia','تسمم الحمل'), ('obgyn','O99.0','Anemia in pregnancy','أنيميا الحمل'),
  ('obgyn','O44.0','Placenta previa','مشيمة منزاحة'), ('obgyn','E28.2','Polycystic ovary syndrome','تكيس المبايض'), ('obgyn','D25.9','Uterine fibroids','ألياف رحمية'),
  ('obgyn','N83.2','Ovarian cyst','كيس على المبيض'), ('obgyn','B37.3','Vaginal candidiasis','فطريات مهبلية'), ('obgyn','N76.0','Bacterial vaginosis','التهاب مهبلي بكتيري'),
  ('obgyn','N94.6','Dysmenorrhea','آلام الدورة'), ('obgyn','N92.0','Menorrhagia','نزيف دورة غزير'), ('obgyn','N97.9','Infertility','تأخر إنجاب'),
  -- pediatrics
  ('peds','J06.9','Upper respiratory tract infection','التهاب الجهاز التنفسي العلوي'), ('peds','J03.9','Acute tonsillitis','التهاب اللوزتين'), ('peds','H66.9','Acute otitis media','التهاب الأذن الوسطى'),
  ('peds','J21.9','Bronchiolitis','التهاب الشعيبات'), ('peds','J18.9','Pneumonia','التهاب رئوي'), ('peds','J45.9','Bronchial asthma','ربو شعبي'),
  ('peds','A09','Acute gastroenteritis','نزلة معوية'), ('peds','E86','Dehydration','جفاف'), ('peds','R56.0','Febrile convulsion','تشنج حراري'),
  ('peds','P59.9','Neonatal jaundice','صفراء حديثي الولادة'), ('peds','D50.9','Iron deficiency anemia','أنيميا نقص الحديد'), ('peds','R62.5','Failure to thrive','تأخر النمو'),
  ('peds','L20.9','Atopic dermatitis','إكزيما'), ('peds','Z00.1','Well child visit','متابعة طفل سليم'),
  -- orthopedics
  ('ortho','M17.9','Knee osteoarthritis','خشونة الركبة'), ('ortho','S83.2','Meniscal tear','قطع بالغضروف الهلالي'), ('ortho','S83.5','ACL tear','قطع بالرباط الصليبي'),
  ('ortho','M51.2','Lumbar disc prolapse','انزلاق غضروفي قطني'), ('ortho','M54.5','Mechanical low back pain','آلام أسفل الظهر'), ('ortho','M47.8','Cervical spondylosis','خشونة الفقرات العنقية'),
  ('ortho','M75.0','Frozen shoulder','تيبس الكتف'), ('ortho','M75.1','Rotator cuff tear','قطع الكفة المدورة'), ('ortho','G56.0','Carpal tunnel syndrome','ضغط عصب الرسغ'),
  ('ortho','M72.2','Plantar fasciitis','التهاب اللفافة الأخمصية'), ('ortho','S93.4','Ankle sprain','التواء الكاحل'), ('ortho','T14.2','Fracture','كسر'), ('ortho','M81.9','Osteoporosis','هشاشة العظام'),
  -- cardiology
  ('cardio','I10','Essential hypertension','ضغط مرتفع'), ('cardio','I20.9','Angina pectoris','ذبحة صدرية'), ('cardio','I24.9','Acute coronary syndrome','متلازمة الشريان التاجي الحادة'),
  ('cardio','I50.9','Heart failure','هبوط بالقلب'), ('cardio','I48','Atrial fibrillation','رجفان أذيني'), ('cardio','I34.0','Mitral regurgitation','ارتجاع الصمام الميترالي'),
  ('cardio','I35.0','Aortic stenosis','ضيق الصمام الأورطي'), ('cardio','E78.5','Dyslipidemia','ارتفاع الدهون'), ('cardio','R00.2','Palpitations','خفقان'), ('cardio','R07.4','Non-cardiac chest pain','ألم صدر غير قلبي'),
  -- urology
  ('uro','N39.0','Urinary tract infection','التهاب مسالك بولية'), ('uro','N20.0','Renal stone','حصوة بالكلى'), ('uro','N20.1','Ureteric stone','حصوة بالحالب'),
  ('uro','N40','Benign prostatic hyperplasia','تضخم البروستاتا'), ('uro','N41.9','Prostatitis','التهاب البروستاتا'), ('uro','N32.8','Overactive bladder','فرط نشاط المثانة'),
  ('uro','N39.3','Stress incontinence','سلس البول الإجهادي'), ('uro','N43.3','Hydrocele','قيلة مائية'), ('uro','I86.1','Varicocele','دوالي الخصية'),
  ('uro','N52.9','Erectile dysfunction','ضعف الانتصاب'), ('uro','N46','Male infertility','تأخر إنجاب للرجال'),
  -- dental
  ('dental','K02.9','Dental caries','تسوس الأسنان'), ('dental','K04.0','Pulpitis','التهاب العصب'), ('dental','K04.7','Periapical abscess','خراج جذر السن'),
  ('dental','K05.1','Chronic gingivitis','التهاب اللثة'), ('dental','K05.3','Chronic periodontitis','التهاب دواعم السن'), ('dental','S02.5','Fractured tooth','كسر بالسن'),
  ('dental','K01.1','Impacted tooth','ضرس عقل مدفون'), ('dental','K07.4','Malocclusion','سوء إطباق'), ('dental','K08.1','Missing teeth','فقد أسنان')
on conflict ("Specialty", "NameEn") do nothing;

insert into public."OrderCatalog" ("Specialty", "Type", "NameEn", "NameAr") values
  -- labs for every specialty
  ('all','labs','CBC','صورة دم كاملة'), ('all','labs','Fasting blood sugar','سكر صائم'), ('all','labs','2h post-prandial blood sugar','سكر فاطر'),
  ('all','labs','HbA1c','سكر تراكمي'), ('all','labs','Lipid profile','دهون كاملة'), ('all','labs','Liver function tests','وظائف كبد'),
  ('all','labs','Kidney function tests','وظائف كلى'), ('all','labs','TSH','هرمون الغدة الدرقية'), ('all','labs','Urine analysis','تحليل بول'),
  ('all','labs','Stool analysis','تحليل براز'), ('all','labs','CRP','بروتين سي التفاعلي'), ('all','labs','ESR','سرعة الترسيب'),
  ('all','labs','Serum ferritin','مخزون الحديد'), ('all','labs','Vitamin D','فيتامين د'), ('all','labs','PT / INR','سيولة الدم'),
  ('all','labs','HBsAg','فيروس B'), ('all','labs','HCV antibody','فيروس C'), ('all','labs','HIV antibody','فيروس نقص المناعة'),
  ('obgyn','labs','Serum beta-hCG','تحليل حمل بالدم'), ('obgyn','labs','Blood group & Rh','فصيلة الدم'), ('obgyn','labs','TORCH screen','تحليل تورش'),
  ('obgyn','labs','Prolactin','هرمون الحليب'), ('obgyn','labs','FSH / LH','هرمونات التبويض'), ('obgyn','labs','AMH','مخزون المبيض'),
  ('endocrine','labs','Free T4 / Free T3','هرمونات الغدة الدرقية'), ('endocrine','labs','Urine albumin/creatinine ratio','زلال البول'),
  ('endocrine','labs','Serum cortisol','كورتيزول'), ('endocrine','labs','Fasting insulin','إنسولين صائم'),
  ('uro','labs','PSA','دلالات البروستاتا'), ('uro','labs','Urine culture','مزرعة بول'), ('uro','labs','Semen analysis','تحليل سائل منوي'),
  ('cardio','labs','Troponin','إنزيمات القلب'), ('cardio','labs','BNP','هرمون هبوط القلب'),
  -- imaging / investigations
  ('general','scans','Chest X-ray','أشعة صدر'), ('general','scans','Abdominal ultrasound','سونار بطن'), ('general','scans','ECG','رسم قلب'),
  ('internal','scans','Chest X-ray','أشعة صدر'), ('internal','scans','Abdominal ultrasound','سونار بطن'), ('internal','scans','ECG','رسم قلب'),
  ('internal','scans','Echocardiography','إيكو على القلب'), ('internal','scans','Upper GI endoscopy','منظار معدة'), ('internal','scans','Colonoscopy','منظار قولون'),
  ('endocrine','scans','Thyroid ultrasound','سونار غدة درقية'), ('endocrine','scans','DEXA scan','قياس كثافة العظام'), ('endocrine','scans','Fundus examination','فحص قاع العين'),
  ('surgery','scans','Abdominal ultrasound','سونار بطن'), ('surgery','scans','CT abdomen & pelvis','أشعة مقطعية على البطن'), ('surgery','scans','Breast ultrasound','سونار ثدي'),
  ('surgery','scans','Mammography','ماموجرام'), ('surgery','scans','Venous duplex','دوبلر أوردة'), ('surgery','scans','Chest X-ray','أشعة صدر'),
  ('ent','scans','Pure tone audiometry','رسم سمع'), ('ent','scans','Tympanometry','قياس ضغط الأذن الوسطى'), ('ent','scans','CT paranasal sinuses','أشعة مقطعية على الجيوب الأنفية'),
  ('ent','scans','Nasal endoscopy','منظار أنف'), ('ent','scans','Laryngoscopy','منظار حنجرة'), ('ent','scans','X-ray nasopharynx (adenoid)','أشعة على اللحمية'),
  ('derma','scans','Dermoscopy','ديرموسكوب'), ('derma','scans','Wood''s lamp examination','فحص بلمبة وود'), ('derma','scans','Skin biopsy','عينة من الجلد'), ('derma','labs','KOH fungal scraping','كشط فطريات'),
  ('obgyn','scans','Obstetric ultrasound','سونار حمل'), ('obgyn','scans','Pelvic ultrasound','سونار حوض'), ('obgyn','scans','Transvaginal ultrasound','سونار مهبلي'),
  ('obgyn','scans','4D ultrasound','سونار رباعي الأبعاد'), ('obgyn','scans','Doppler (umbilical artery)','دوبلر على الحبل السري'), ('obgyn','scans','CTG','رسم قلب الجنين'),
  ('obgyn','scans','Hysterosalpingography','أشعة صبغة على الرحم'),
  ('peds','scans','Chest X-ray','أشعة صدر'), ('peds','scans','Abdominal ultrasound','سونار بطن'), ('peds','labs','Serum bilirubin','نسبة الصفراء'),
  ('ortho','scans','X-ray knee','أشعة ركبة'), ('ortho','scans','X-ray lumbosacral spine','أشعة فقرات قطنية'), ('ortho','scans','X-ray cervical spine','أشعة فقرات عنقية'),
  ('ortho','scans','MRI knee','رنين ركبة'), ('ortho','scans','MRI lumbosacral spine','رنين فقرات قطنية'), ('ortho','scans','Nerve conduction study','رسم أعصاب'), ('ortho','scans','DEXA scan','قياس كثافة العظام'),
  ('cardio','scans','ECG','رسم قلب'), ('cardio','scans','Echocardiography','إيكو على القلب'), ('cardio','scans','Stress ECG','رسم قلب بالمجهود'),
  ('cardio','scans','24h Holter monitoring','هولتر 24 ساعة'), ('cardio','scans','24h ambulatory BP','قياس ضغط 24 ساعة'), ('cardio','scans','Coronary angiography','قسطرة تشخيصية'),
  ('uro','scans','KUB ultrasound','سونار مسالك'), ('uro','scans','CT urography (non-contrast)','أشعة مقطعية على المسالك'), ('uro','scans','Uroflowmetry','قياس تدفق البول'),
  ('uro','scans','Scrotal Doppler','دوبلر على الخصية'),
  ('dental','scans','Panoramic X-ray (OPG)','بانوراما أسنان'), ('dental','scans','Periapical X-ray','أشعة صغيرة على السن'), ('dental','scans','CBCT','أشعة مقطعية للأسنان'),
  -- operations
  ('surgery','surgery','Laparoscopic cholecystectomy','استئصال المرارة بالمنظار'), ('surgery','surgery','Laparoscopic appendectomy','استئصال الزائدة بالمنظار'),
  ('surgery','surgery','Inguinal hernia repair (mesh)','إصلاح فتق إربي بشبكة'), ('surgery','surgery','Umbilical hernia repair','إصلاح فتق سري'),
  ('surgery','surgery','Hemorrhoidectomy','استئصال البواسير'), ('surgery','surgery','Lateral internal sphincterotomy','عملية الشرخ'), ('surgery','surgery','Excision of lipoma','استئصال ورم دهني'),
  ('ent','surgery','Tonsillectomy','استئصال اللوزتين'), ('ent','surgery','Adenoidectomy','استئصال اللحمية'), ('ent','surgery','Septoplasty','تعديل الحاجز الأنفي'),
  ('ent','surgery','FESS','منظار الجيوب الأنفية'), ('ent','surgery','Myringotomy & grommet','تركيب أنابيب الأذن'), ('ent','surgery','Tympanoplasty','ترقيع طبلة الأذن'),
  ('obgyn','surgery','Cesarean section','ولادة قيصرية'), ('obgyn','surgery','Normal vaginal delivery','ولادة طبيعية'), ('obgyn','surgery','D&C','تنظيف رحم'),
  ('obgyn','surgery','Laparoscopic ovarian cystectomy','استئصال كيس المبيض بالمنظار'), ('obgyn','surgery','Myomectomy','استئصال ألياف الرحم'), ('obgyn','surgery','Hysteroscopy','منظار رحمي'),
  ('ortho','surgery','Knee arthroscopy','منظار الركبة'), ('ortho','surgery','ACL reconstruction','إعادة بناء الرباط الصليبي'), ('ortho','surgery','Total knee replacement','تغيير مفصل الركبة'),
  ('ortho','surgery','Lumbar discectomy','استئصال غضروف قطني'), ('ortho','surgery','Carpal tunnel release','تسليك عصب الرسغ'), ('ortho','surgery','ORIF','تثبيت كسر بشرائح ومسامير'),
  ('uro','surgery','Ureteroscopy & laser lithotripsy','تفتيت حصوة الحالب بالمنظار'), ('uro','surgery','TURP','استئصال البروستاتا بالمنظار'), ('uro','surgery','Varicocelectomy','ربط دوالي الخصية'),
  ('uro','surgery','Hydrocelectomy','عملية القيلة المائية'), ('uro','surgery','ESWL','تفتيت حصوات بالموجات'),
  ('derma','procedure','Fractional CO2 laser','ليزر فراكشنال'), ('derma','procedure','Laser hair removal','ليزر إزالة الشعر'), ('derma','procedure','Chemical peel','تقشير كيميائي'),
  ('derma','procedure','PRP','بلازما'), ('derma','procedure','Cryotherapy','كي بالتبريد'), ('derma','procedure','Botox','بوتوكس'), ('derma','procedure','Filler','فيلر'),
  ('dental','procedure','Scaling & polishing','تنظيف جير'), ('dental','procedure','Composite filling','حشو تجميلي'), ('dental','procedure','Root canal treatment','علاج عصب'),
  ('dental','procedure','Extraction','خلع'), ('dental','procedure','Surgical extraction','خلع جراحي'), ('dental','procedure','Crown','تركيبة'), ('dental','procedure','Dental implant','زراعة أسنان')
on conflict ("Specialty", "Type", "NameEn") do nothing;

-- Diagnoses written by doctors, ready for statistics (top diagnoses per specialty / doctor)
create or replace view public.v_visit_diagnoses with (security_invoker = true) as
select v."VisitID", v."VisitDate", v."PatientID", v."DoctorName", v."Department",
       coalesce(v."ProcedureData" -> 'exam' ->> 'profile', 'eye') as "Specialty",
       d ->> 'name' as "Diagnosis", d ->> 'code' as "Code", d ->> 'eye' as "Side", d ->> 'status' as "Status"
  from public."Visits" v
  cross join lateral jsonb_array_elements(coalesce(v."ProcedureData" -> 'exam' -> 'dx', '[]'::jsonb)) d;
grant select on public.v_visit_diagnoses to authenticated;

-- ---------------------------------------------------------------------
-- 4. Public bucket for the app icon / logo
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do update set public = true;
drop policy if exists begol_branding_write on storage.objects;
drop policy if exists begol_branding_update on storage.objects;
drop policy if exists begol_branding_delete on storage.objects;
create policy begol_branding_write on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.app_is_super_admin());
create policy begol_branding_update on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.app_is_super_admin());
create policy begol_branding_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.app_is_super_admin());

do $$ begin
  begin alter publication supabase_realtime add table public."DiagnosisCatalog"; exception when others then null; end;
  begin alter publication supabase_realtime add table public."OrderCatalog"; exception when others then null; end;
end $$;

notify pgrst, 'reload schema';

select 'تم: الترخيص، أقسام كل مستخدم، جداول التشخيص والطلبات، وأيقونة البرنامج' as result;

-- =====================================================================
-- أمثلة للمطوّر فقط (تتشغل من SQL Editor):
--
-- عيادة باطنة واحدة، 5 مستخدمين، لمدة سنة:
--   update public."License" set "CustomerName" = 'عيادة د. أحمد', "Plan" = 'clinic', "MaxDepartments" = 1,
--     "AllowedSpecialties" = array['internal'], "MaxUsers" = 5, "ExpiresAt" = current_date + 365, "UpdatedAt" = now() where "Id" = 1;
--
-- مركز فيه تخصصين (جلدية + نسا) و 4 أقسام:
--   update public."License" set "Plan" = 'center', "MaxDepartments" = 4, "AllowedSpecialties" = array['derma','obgyn'],
--     "MaxUsers" = 15, "ExpiresAt" = '2027-12-31', "UpdatedAt" = now() where "Id" = 1;
--
-- مستشفى بدون حدود:
--   update public."License" set "Plan" = 'hospital', "MaxDepartments" = null, "AllowedSpecialties" = null,
--     "MaxUsers" = null, "ExpiresAt" = null, "UpdatedAt" = now() where "Id" = 1;
--
-- تجديد سنة:  update public."License" set "ExpiresAt" = "ExpiresAt" + 365 where "Id" = 1;
-- أسماء التخصصات: eye, general, internal, endocrine, surgery, ent, derma, obgyn, peds, ortho, cardio, uro, dental
-- =====================================================================
