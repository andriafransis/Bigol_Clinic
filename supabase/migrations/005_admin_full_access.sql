-- =====================================================================
-- Begol 005 — the admin (and the system owner) can open EVERY screen,
-- including the doctors' screen, even if his account's role is not
-- exactly "Admin" but he has the admin screen in his permissions.
-- Safe to run more than once.
-- =====================================================================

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
            or coalesce(u."IsSuperAdmin", false)
            or lower(trim(coalesce(u."AllowedScreens", ''))) = 'all'
            or 'admin' = any (string_to_array(replace(lower(coalesce(u."AllowedScreens", '')), ' ', ''), ','))
            or lower(p_screen) = any (string_to_array(replace(lower(coalesce(u."AllowedScreens", '')), ' ', ''), ',')))
  )
$$;

-- refresh PostgREST so the app sees the change immediately
notify pgrst, 'reload schema';

select 'تم: المدير ومالك النظام يقدروا يفتحوا كل الشاشات' as result;
