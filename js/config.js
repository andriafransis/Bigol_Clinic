/**
 * Begol Clinic System — public configuration.
 *
 * The key below is Supabase's *publishable* key: it is meant to be public.
 * Data is protected by Row Level Security in the database
 * (see supabase/migrations/001_begol_upgrade.sql), not by hiding this key.
 * Never put the service_role / secret key in this file.
 */
window.BEGOL_CONFIG = {
  supabaseUrl: 'https://ksykkuviuvmxrcxpkeur.supabase.co',
  supabaseKey: 'sb_publishable_8t_jecPepR1WfrPzbXCCKg_rIeQd2fg',

  // ---- Defaults only. The system owner changes all of these from
  // ---- الإدارة ← هوية المركز (saved in the AppSettings table).
  // empty on purpose: every center writes its own name from الإدارة ← هوية المركز
  clinicName: '',
  clinicNameEn: '',
  systemName: 'بيجول',
  systemLogo: 'assets/bigol-logo.png',   // full logo of the whole system (owner only) — login page, side menu
  systemMark: 'assets/bigol-mark.png',   // small square mark — phone bar (turning 3D), big mark on the login picture
  loginScene: '',                        // optional picture behind the login page on wide screens
  systemNameEn: 'Begol Clinic System',
  developer: 'آندي (Andy)',
  phone: '',
  address: '',
  ticketFooter: 'مع تمنياتنا بالشفاء العاجل',
  logo: '',                 // data:image/… (empty = iris mark)
  primaryColor: '#0E7C86',  // buttons, highlights
  sidebarColor: '#0B2239',  // side menu, TV screen
  timeZone: 'Africa/Cairo',
  currency: 'ج.م',

  // Call-center booking slots
  slotStart: '16:00',
  slotEnd: '22:00',
  slotStep: 20,
  counters: ['شباك 1', 'شباك 2', 'شباك 3'],

  // Name under the app icon on phones (empty = first words of clinicName)
  appName: '',

  // Look & feel: 'light' | 'dark' | 'auto' (each user can still switch on his device)
  theme: 'light',

  // Waiting-room TV
  tvRepeat: 2,              // how many times each call is spoken
  tvVoice: true,            // spoken Arabic call (false = chime only)
  tvTicker: '',             // scrolling message at the bottom of the TV
  tvRate: 0.9,              // voice speed (0.6 slow … 1.3 fast)
  tvPitch: 1,               // voice pitch (0.7 deep … 1.3 high)
  tvChime: 'airport',       // 'airport' | 'ding' | 'bell' | 'none'
  // What the voice says. Words between {} are filled in automatically.
  tvCounterText: 'رقم {الرقم}، تفضل إلى {الشباك}',
  tvClinicText: 'رقم {الرقم}، {الاسم}، تفضل إلى {القسم}، {الطبيب}',
  tvShowNames: false,       // false = numbers only on the TV (patient privacy)
  kioskButtons: null,       // null = buttons chosen automatically from the clinic specialty
  customSpecialties: [],    // extra specialties added by the owner: [{ key, label, base }]

  // Printouts (reports / prescriptions)
  printPaper: 'ask',        // 'ask' (choose before each print) | 'A4' | 'A5'
  printShowLogo: true,
  printHeaderLine: '',      // extra line under the center name (specialities, licence…)
  printFooter: '',          // line at the bottom of every report
  printSignature: true,     // doctor signature + stamp boxes
  printPreprinted: false,   // paper already has a printed header → leave space only
  printTopSpace: 40,        // mm left empty when printPreprinted

  // Number ticket (thermal printer)
  ticketWidth: 80,          // 80 | 58 mm
  ticketShowLogo: true,
  ticketNote: 'انتظر ظهور رقمك على الشاشة، وتوجه للشباك المكتوب.',

  // Default dilation time (minutes) by drop; anything containing the key matches
  dilationMinutes: { cyclo: 45, default: 15 },

  departments: [
    // form: clinic (كشف) | scans (فحوصات / تقارير) | laser (جلسات) | surgery (عمليات)
    // specialty: which exam chart the doctor gets (see js/specialties.js)
    // Starts with one general clinic; each center sets its own clinics from الإدارة ← الأقسام والتخصصات
    { id: 'العيادة', label: 'العيادة', icon: 'stethoscope', form: 'clinic', specialty: 'general' }
  ]};

/** Booking slots derived from slotStart / slotEnd / slotStep. */
window.BEGOL_SLOTS = function (c) {
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
  const out = [];
  const step = Math.max(5, Number(c.slotStep) || 20);
  for (let t = toMin(c.slotStart || '16:00'); t < toMin(c.slotEnd || '22:00'); t += step) {
    out.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
  }
  return out;
};
window.BEGOL_CONFIG.appointmentSlots = window.BEGOL_SLOTS(window.BEGOL_CONFIG);

/* --------------------------------------------------------------------------
 * عملاء تانيين على نفس الموقع — كل عميل (عيادة) ليه مشروع Supabase خاص بيه.
 * اللينك اللي بيتبعت للعميل:  https://<موقعك>/index.html?c=<الكود>
 * أداة "tools/new-client.html" بتطلعلك السطر ده جاهز + ملف SQL للعميل.
 * (المفتاح هنا publishable بس — عمرك ما تحط service_role / secret key)
 * -------------------------------------------------------------------------- */
window.BEGOL_CLIENTS = {
  // hanna: { url: 'https://xxxxxxxx.supabase.co', key: 'sb_publishable_xxxxxxxx', name: 'عيادة د. حنا للجراحة', specialty: 'surgery' },
};

(function selectClient() {
  const C = window.BEGOL_CONFIG, L = window.BEGOL_CLIENTS || {};
  let id = null;
  try {
    const q = new URLSearchParams(location.search).get('c');
    if (q !== null) { if (L[q]) localStorage.setItem('begol-client', q); else localStorage.removeItem('begol-client'); }
    id = localStorage.getItem('begol-client');
  } catch (e) { /* storage blocked */ }
  const c = id && L[id];
  if (c && c.url && c.key) {
    C.clientId = id;
    C.supabaseUrl = c.url; C.supabaseKey = c.key;
    if (c.name) { C.clinicName = c.name; C.appName = c.appName || ''; }
    if (c.specialty) {
      // first run before the clinic's own settings are saved: one clinic of that specialty
      C.departments = [{ id: 'العيادة', label: c.name || 'العيادة', icon: 'stethoscope', form: 'clinic', specialty: c.specialty }];
    }
  }
  /** localStorage key per client, so two clinics on one browser never mix */
  C.store = (k) => k + (C.clientId ? ':' + C.clientId : '');
})();
