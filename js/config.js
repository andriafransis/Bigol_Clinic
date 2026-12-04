/**
 * Begol Eye System — public configuration.
 *
 * The key below is Supabase's *publishable* key: it is meant to be public.
 * Data is protected by Row Level Security in the database
 * (see supabase/migrations/001_begol_upgrade.sql), not by hiding this key.
 * Never put the service_role / secret key in this file.
 */
window.BEGOL_CONFIG = {
  supabaseUrl: 'https://ksykkuviuvmxrcxpkeur.supabase.co',
  supabaseKey: 'sb_publishable_8t_jecPepR1WfrPzbXCCKg_rIeQd2fg',

  clinicName: 'مركز حبشي التخصصي للعيون',
  clinicNameEn: 'Habashy Eye Center',
  systemName: 'بيجول',
  systemNameEn: 'Begol Eye System',
  developer: 'آندي (Andy)',
  timeZone: 'Africa/Cairo',
  currency: 'ج.م',

  // Call-center booking slots: every 20 minutes from 4:00 PM to 10:00 PM
  appointmentSlots: (() => {
    const out = [];
    for (let h = 16; h < 22; h++) for (let m = 0; m < 60; m += 20) out.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    return out;
  })(),

  // Default dilation time (minutes) by drop; anything containing the key matches
  dilationMinutes: { cyclo: 45, default: 15 },

  departments: [
    { id: 'عيادة الكشف',   label: 'عيادة الكشف',          icon: 'stethoscope' },
    { id: 'وحدة الفحوصات', label: 'الفحوصات والأشعة',     icon: 'scan' },
    { id: 'وحدة الليزر',   label: 'الليزر والشبكية',      icon: 'zap' },
    { id: 'وحدة العمليات', label: 'العمليات الجراحية',    icon: 'scalpel' }
  ]
};
