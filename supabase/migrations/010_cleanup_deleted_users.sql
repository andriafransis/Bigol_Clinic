-- =====================================================================
-- Begol 010 — لما يوزر يتمسح، طلب التسجيل بتاعه يتمسح من "آخر الطلبات" كمان
-- شغّله بعد 009 (آمن لو اتشغل تاني).
-- =====================================================================
create or replace function public.admin_delete_user(p_user_id bigint)
returns void language plpgsql security definer set search_path = public, auth
as $$
declare v_uid uuid; v_name text;
begin
  if not public.app_is_admin() then
    raise exception 'غير مصرح: هذه العملية للمدير فقط' using errcode = '42501';
  end if;
  if p_user_id = public.app_user_id() then raise exception 'لا يمكنك حذف حسابك الحالي'; end if;
  if not public._begol_user_in_tenant(p_user_id) then raise exception 'المستخدم غير موجود'; end if;
  select "AuthUserId", "Username" into v_uid, v_name from public."Users" where "UserID" = p_user_id;
  delete from public."SignupRequests" where "UserID" = p_user_id;
  delete from public."Users" where "UserID" = p_user_id;
  if v_uid is not null then delete from auth.users where id = v_uid; end if;
  perform public._begol_log(null, 'USER_DELETE', format('user #%s (%s)', p_user_id, v_name));
end $$;

-- طلبات قديمة ليوزرات اتمسحت قبل كده
delete from public."SignupRequests" r
 where r."Status" = 'approved' and r."UserID" is not null
   and not exists (select 1 from public."Users" u where u."UserID" = r."UserID");

notify pgrst, 'reload schema';
select 'تم: الطلبات القديمة لليوزرات الممسوحة اتشالت' as result;
