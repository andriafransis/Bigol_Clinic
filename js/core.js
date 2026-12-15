/**
 * Begol Clinic System — shared core (auth, shell, data helpers, UI kit).
 * Loaded on every screen after config.js and supabase-js.
 */
(function () {
  'use strict';

  const C = window.BEGOL_CONFIG;
  const B = (window.B = { config: C, user: null });

  // ------------------------------------------------------------------
  // Icons (inline SVG, stroke style) — no external icon font needed
  // ------------------------------------------------------------------
  const ICONS = {
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    'check-circle': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
    stethoscope: '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3.5"/><path d="M7 12h1.5"/><path d="M15.5 12H17"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    scalpel: '<path d="M3 21 12 12"/><path d="M12.5 11.5 20 4l.6 3.6L14 14z"/>',
    droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    tv: '<rect width="20" height="15" x="2" y="7" rx="2"/><path d="m17 2-5 5-5-5"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    'chevron-up': '<path d="m18 15-6-6-6 6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
    edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
    file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
    paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
    pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
    glasses: '<circle cx="6" cy="15" r="4"/><circle cx="18" cy="15" r="4"/><path d="M14 15a2 2 0 0 0-2-1 2 2 0 0 0-2 1"/><path d="M2.5 13 5 7c.7-1.3 1.4-2 3-2"/><path d="M21.5 13 19 7c-.7-1.3-1.5-2-3-2"/>',
    merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
    menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
    list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
    clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
    flask: '<path d="M9 3h6"/><path d="M10 9V3"/><path d="M14 9V3"/><path d="M10 9 4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9"/><path d="M7 15h10"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    stop: '<rect width="14" height="14" x="5" y="5" rx="2"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    baby: '<path d="M9 12h.01"/><path d="M15 12h.01"/><path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/><path d="M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1"/>',
    bone: '<path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z"/>',
    ear: '<path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0"/><path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4"/>',
    sparkles: '<path d="m12 3-1.9 5.8L4 10.7l6.1 1.9L12 18.5l1.9-5.9 6.1-1.9-6.1-1.9z"/><path d="M5 3v4"/><path d="M3 5h4"/><path d="M19 17v4"/><path d="M17 19h4"/>',
    tooth: '<path d="M7 3c-2.2 0-4 1.8-4 4 0 2.6 1.3 4.2 2 6 .6 1.8.5 8 2.5 8 1.5 0 1.6-5 4.5-5s3 5 4.5 5c2 0 1.9-6.2 2.5-8 .7-1.8 2-3.4 2-6 0-2.2-1.8-4-4-4-1.8 0-2.7 1-5 1S8.8 3 7 3z"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
    'arrow-right': '<path d="m12 5 7 7-7 7"/><path d="M5 12h14"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    smartphone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    wifi_off: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M2 2l20 20"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2-1.41"/>'
  };

  const SPEC_ICON = { eye: 'eye', general: 'stethoscope', internal: 'activity', endocrine: 'droplet', surgery: 'scalpel', ent: 'ear',
    derma: 'sparkles', obgyn: 'baby', peds: 'baby', ortho: 'bone', cardio: 'heart', uro: 'flask', dental: 'tooth', all: 'building',
    neuro: 'activity', psych: 'user', chest: 'activity', gastro: 'droplet', nephro: 'droplet', rheuma: 'bone', onco: 'shield', physio: 'activity', nutrition: 'clipboard' };
  B.specIcon = (k) => SPEC_ICON[k] || 'stethoscope';
  B.icon = function (name, cls) {
    return `<svg class="${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  };

  /** Prepends the icon named in data-i to every element (runs once per element). */
  B.decorate = function (root) {
    B.$$('[data-i]', root).forEach((el) => {
      if (el.dataset.iDone) return;
      el.dataset.iDone = '1';
      el.insertAdjacentHTML('afterbegin', B.icon(el.dataset.i));
    });
  };
  document.addEventListener('DOMContentLoaded', () => B.decorate());

  B.iris = function (cls) {
    return `<svg class="iris-mark ${cls || ''}" viewBox="0 0 64 64" aria-hidden="true">
      <circle class="ring-1" cx="32" cy="32" r="29"/>
      <circle class="ring-2" cx="32" cy="32" r="19"/>
      <circle class="pupil" cx="32" cy="32" r="9"/>
      <circle class="glint" cx="35.5" cy="28.5" r="2.6"/></svg>`;
  };

  /** Center logo if the owner uploaded one, otherwise the iris mark. */
  /** the system logo (owner setting), or '' to use the iris mark */
  B.sysLogo = () => String((window.BEGOL_CONFIG || {}).systemLogo || '').trim();
  B.sysMark = () => String((window.BEGOL_CONFIG || {}).systemMark || '').trim();
  B.mark = function (cls) {
    const c = window.BEGOL_CONFIG;
    if (c && c.logo) return `<img class="brand-logo ${cls || ''}" src="${String(c.logo).replace(/"/g, '')}" alt="">`;
    // no clinic logo: the system mark (the eye drawing only suits eye clinics)
    const m = B.sysMark();
    return m ? `<img class="brand-logo ${cls || ''}" src="${m.replace(/"/g, '')}" alt="">` : B.iris(cls);
  };

  // ------------------------------------------------------------------
  // Small utilities
  // ------------------------------------------------------------------
  B.$ = (sel, root) => (root || document).querySelector(sel);
  B.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  B.esc = function (v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };

  B.debounce = function (fn, ms) {
    let t;
    return function (...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms || 250); };
  };

  B.today = function () {
    return new Intl.DateTimeFormat('en-CA', { timeZone: C.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  };

  B.fmtDate = function (d) {
    if (!d) return '—';
    const date = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00') : new Date(d);
    if (isNaN(date)) return '—';
    return date.toLocaleDateString('ar-EG-u-nu-latn', { timeZone: C.timeZone, year: 'numeric', month: 'short', day: 'numeric' });
  };
  B.fmtTime = function (d) {
    if (!d) return '—';
    const date = new Date(d);
    if (isNaN(date)) return '—';
    return date.toLocaleTimeString('ar-EG-u-nu-latn', { timeZone: C.timeZone, hour: 'numeric', minute: '2-digit' });
  };
  B.fmtDateTime = (d) => (d ? `${B.fmtDate(d)} ${B.fmtTime(d)}` : '—');
  B.fmtSlot = function (hhmm) {
    const [h, m] = String(hhmm).split(':').map(Number);
    const ampm = h >= 12 ? 'م' : 'ص';
    const h12 = ((h + 11) % 12) + 1;
    return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  };
  B.minutesSince = function (d) {
    if (!d) return null;
    return Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  };
  B.money = function (n) {
    const v = Number(n || 0);
    return `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${C.currency}`;
  };
  B.initials = function (name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return (parts[0] || '؟').charAt(0) + (parts[1] ? parts[1].charAt(0) : '');
  };
  B.avatarHtml = function (name, photo, cls) {
    return photo
      ? `<span class="avatar ${cls || ''}"><img src="${B.esc(photo)}" alt=""></span>`
      : `<span class="avatar ${cls || ''}">${B.esc(B.initials(name))}</span>`;
  };

  B.eyeChip = function (text) {
    if (!text) return '';
    const t = String(text).toUpperCase();
    let cls = 'chip';
    if (t.includes('OU') || t.includes('BOTH') || text.includes('العينين') || text.includes('كلتا')) cls += ' chip-ou';
    else if (t.includes('OD') || text.includes('اليمنى')) cls += ' chip-od';
    else if (t.includes('OS') || text.includes('اليسرى')) cls += ' chip-os';
    return `<span class="${cls}">${B.icon('eye')}${B.esc(text)}</span>`;
  };

  B.STATUS = {
    Waiting:         { label: 'في الانتظار',     chip: 'chip-iris',  lens: '',      step: 1 },
    DilationOrdered: { label: 'مطلوب توسيع',     chip: 'chip-amber', lens: 'amber', step: 2 },
    Dilating:        { label: 'جاري التوسيع',    chip: 'chip-amber', lens: 'amber', step: 3 },
    DilationReady:   { label: 'جاهز للكشف',      chip: 'chip-green', lens: 'green', step: 4 },
    Finished:        { label: 'تم',              chip: '',           lens: 'muted', step: 5 }
  };
  /** Self-service number machine: visit kinds (prefix letter is set in the database). */
  B.ARRIVAL_KINDS = {
    new:      { label: 'كشف جديد',          prefix: 'A', chip: 'chip-iris' },
    followup: { label: 'متابعة / استشارة',  prefix: 'F', chip: 'chip-ou' },
    booking:  { label: 'حجز مسبق',          prefix: 'B', chip: 'chip-green' },
    scans:    { label: 'فحوصات / ليزر',     prefix: 'S', chip: 'chip-amber' },
    results:  { label: 'استلام نتيجة',      prefix: 'R', chip: '' }
  };

  /* Ticket-machine buttons per specialty. Every button = one ticket letter (prefix). */
  const K = (kind, label, sub, icon, prefix) => ({ kind, label, sub, icon, prefix });
  const K_NEW = K('new', 'كشف جديد', 'أول مرة أو كشف جديد', 'stethoscope', 'A');
  const K_FU = K('followup', 'استشارة / متابعة', 'إعادة كشف خلال مدة الاستشارة', 'refresh', 'F');
  const K_BOOK = K('booking', 'عندي حجز', 'حجزت بالتليفون مع طبيب', 'calendar', 'B');
  const K_RES = K('results', 'عرض تحاليل / أشعة', 'نتيجة أو تقرير للدكتور', 'file', 'R');
  B.KIOSK_PRESETS = {
    eye: [K_NEW, K_FU, K_BOOK, K('scans', 'فحوصات / ليزر', 'أشعة أو جلسة ليزر بتحويل', 'scan', 'S'), K('results', 'استلام نتيجة', 'تقرير أو نتيجة فحص', 'file', 'R')],
    surgery: [K_NEW, K_FU, K_BOOK, K_RES, K('dressing', 'غيار على جرح', 'غيار أو فك غرز', 'scalpel', 'D')],
    dental: [K_NEW, K_FU, K_BOOK, K('extraction', 'خلع', 'خلع سنة أو ضرس', 'tooth', 'X'), K('filling', 'حشو / علاج عصب', 'حشو أو حشو عصب', 'tooth', 'H'),
      K('prosth', 'تركيبات', 'تركيب أو طربوش', 'tooth', 'T'), K('cleaning', 'تنظيف جير', 'تنظيف وتلميع', 'sparkles', 'C')],
    derma: [K_NEW, K_FU, K_BOOK, K('session', 'جلسة ليزر / تجميل', 'جلسة بتحويل من الدكتور', 'sparkles', 'S'), K_RES],
    obgyn: [K_NEW, K_FU, K_BOOK, K('scan', 'سونار / متابعة حمل', 'سونار أو متابعة حمل', 'scan', 'U'), K_RES],
    peds: [K_NEW, K_FU, K_BOOK, K('vaccine', 'تطعيمات', 'تطعيم أو متابعة نمو', 'droplet', 'V'), K_RES],
    ent: [K_NEW, K_FU, K_BOOK, K('audio', 'سمعيات / مناظير', 'رسم سمع أو منظار', 'ear', 'S'), K_RES],
    cardio: [K_NEW, K_FU, K_BOOK, K('ecg', 'رسم قلب / إيكو', 'رسم قلب أو إيكو بتحويل', 'heart', 'S'), K_RES],
    ortho: [K_NEW, K_FU, K_BOOK, K('cast', 'جبس / غيار', 'تركيب أو فك جبس', 'bone', 'D'), K_RES],
    physio: [K_NEW, K_FU, K_BOOK, K('session', 'جلسة علاج طبيعي', 'جلسة من البرنامج', 'activity', 'S')],
    uro: [K_NEW, K_FU, K_BOOK, K('scan', 'سونار / منظار', 'سونار مسالك أو منظار بتحويل', 'scan', 'U'), K_RES],
    gastro: [K_NEW, K_FU, K_BOOK, K('endo', 'مناظير / فيبروسكان', 'منظار أو فيبروسكان بميعاد', 'scan', 'E'), K_RES],
    neuro: [K_NEW, K_FU, K_BOOK, K('eeg', 'رسم مخ / أعصاب', 'رسم مخ أو رسم أعصاب', 'activity', 'S'), K_RES],
    chest: [K_NEW, K_FU, K_BOOK, K('pft', 'وظائف تنفس / بخار', 'وظائف تنفس أو جلسة بخار', 'activity', 'S'), K_RES],
    nephro: [K_NEW, K_FU, K_BOOK, K('dialysis', 'جلسة غسيل', 'جلسة غسيل كلوي', 'droplet', 'D'), K_RES],
    onco: [K_NEW, K_FU, K_BOOK, K('chemo', 'جلسة علاج', 'جلسة كيماوي أو مناعي', 'droplet', 'C'), K_RES],
    endocrine: [K_NEW, K_FU, K_BOOK, K('sugar', 'قياس سكر / متابعة', 'قياس سكر أو متابعة', 'droplet', 'S'), K_RES],
    psych: [K_NEW, K_FU, K_BOOK, K('session', 'جلسة علاج نفسي', 'جلسة بميعاد', 'user', 'S')],
    nutrition: [K_NEW, K_FU, K_BOOK, K('inbody', 'قياس InBody / متابعة وزن', 'قياس أو متابعة', 'activity', 'S')],
    rheuma: [K_NEW, K_FU, K_BOOK, K('inject', 'حقن مفصل / جلسة', 'حقن أو جلسة علاج', 'droplet', 'S'), K_RES],
    generic: [K_NEW, K_FU, K_BOOK, K_RES]
  };
  /** Specialty of a single-specialty clinic, else 'generic' (eye-only centers keep the eye set) */
  B.kioskPresetKey = function () {
    const specs = [...new Set(C.departments.filter((d) => !d.hidden).map((d) => d.specialty || 'eye'))];
    if (specs.length === 1) return B.KIOSK_PRESETS[specs[0]] ? specs[0] : 'generic';
    return 'generic';
  };
  B.kioskButtons = () => (Array.isArray(C.kioskButtons) && C.kioskButtons.length ? C.kioskButtons : B.KIOSK_PRESETS[B.kioskPresetKey()]);
  /** Keep B.ARRIVAL_KINDS in step with the buttons in use (reception / TV read labels from it) */
  B.syncArrivalKinds = function () {
    B.kioskButtons().forEach((k) => { B.ARRIVAL_KINDS[k.kind] = Object.assign({}, B.ARRIVAL_KINDS[k.kind] || { chip: '' }, { label: k.label, prefix: k.prefix }); });
  };

  B.statusChip = function (s) {
    const st = B.STATUS[s] || { label: s || '—', chip: '' };
    return `<span class="chip ${st.chip}"><span class="dot"></span>${B.esc(st.label)}</span>`;
  };

  // ------------------------------------------------------------------
  // Supabase client + error handling
  // ------------------------------------------------------------------
  if (!window.supabase || !window.supabase.createClient) {
    document.addEventListener('DOMContentLoaded', () => {
      document.body.innerHTML = '<div class="empty" style="padding:80px 20px"><div class="e-title">تعذر تحميل مكتبة الاتصال بقاعدة البيانات</div><p>تأكد من الاتصال بالإنترنت ثم أعد تحميل الصفحة.</p></div>';
    });
    return;
  }
  B.db = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'begol-auth' }
  });

  // ------------------------------------------------------------------
  // Center identity (white-label). Defaults live in config.js; the owner
  // edits them from الإدارة ← هوية المركز (table AppSettings).
  // ------------------------------------------------------------------
  const BRAND_KEYS = ['iconLabel', 'clinicShortName', 'systemLogo', 'systemMark', 'loginScene', 'clinicName', 'clinicNameEn', 'systemName', 'systemNameEn', 'developer', 'phone', 'address',
    'ticketFooter', 'logo', 'primaryColor', 'sidebarColor', 'currency', 'slotStart', 'slotEnd', 'slotStep', 'counters',
    'dilationMinutes', 'deptLabels', 'theme', 'tvRepeat', 'tvVoice', 'tvTicker', 'tvRate', 'tvPitch', 'tvChime', 'tvCounterText', 'tvClinicText', 'tvShowNames', 'kioskButtons', 'customSpecialties',
    'printPaper', 'printShowLogo', 'printHeaderLine', 'printFooter', 'printSignature', 'printPreprinted', 'printTopSpace',
    'ticketWidth', 'ticketShowLogo', 'ticketNote', 'departments', 'appName', 'appIcon192', 'appIcon512', 'appIconMaskable', 'appIcon180', 'appIconBg', 'appIconZoom'];
  const DEFAULT_LABELS = Object.fromEntries(C.departments.map((d) => [d.id, d.label]));
  B.DEFAULTS = Object.fromEntries(BRAND_KEYS.map((k) => [k, k === 'deptLabels' ? { ...DEFAULT_LABELS } : JSON.parse(JSON.stringify(C[k] ?? ''))]));

  /* ---------------- departments ---------------- */
  const FORMS = ['clinic', 'scans', 'laser', 'surgery'];
  const ICON_BY_FORM = { clinic: 'stethoscope', scans: 'scan', laser: 'zap', surgery: 'scalpel' };
  /** The department object for an id (falls back to a clinic) */
  B.dept = (id) => C.departments.find((d) => d.id === id) || { id, label: id || '', form: 'clinic', specialty: 'eye', icon: 'stethoscope' };
  B.deptForm = (id) => B.dept(id).form || 'clinic';
  B.deptLabel = (id) => B.dept(id).label;
  /** True when this department works per eye (OD / OS); other specialties use right / left / not applicable */
  B.isEyeDept = (id) => (B.dept(id).specialty || 'eye') === 'eye';
  /** Departments shown in lists (hidden ones keep their history but take no new patients) */
  B.activeDepts = () => {
    const list = C.departments.filter((d) => !d.hidden);
    const mine = B.user && !B.user.IsAdmin ? String(B.user.AllowedDepts || '').split(',').map((x) => x.trim()).filter(Boolean) : [];
    return mine.length ? list.filter((d) => mine.includes(d.id)) : list;
  };
  /** Departments grouped by clinic: units of the same specialty (eye: كشف / فحوصات / ليزر / عمليات)
      sit under one clinic tab; every other clinic is its own tab. */
  const GROUP_LABEL = { eye: 'العيون', general: 'ممارس عام', internal: 'الباطنة', surgery: 'الجراحة', dental: 'الأسنان', derma: 'الجلدية',
    obgyn: 'النساء والتوليد', peds: 'الأطفال', ent: 'الأنف والأذن', cardio: 'القلب', ortho: 'العظام', uro: 'المسالك', endocrine: 'الغدد والسكر' };
  B.deptGroups = function (list) {
    list = list || B.activeDepts();
    const bySpec = {};
    list.forEach((d) => { const k = d.specialty || 'eye'; (bySpec[k] = bySpec[k] || []).push(d); });
    const out = [], seen = new Set();
    list.forEach((d) => {
      const k = d.specialty || 'eye', same = bySpec[k];
      // group only when the specialty has units beyond a plain clinic (e.g. eye scans / laser / surgery)
      const grouped = same.length > 1 && same.some((x) => x.form !== 'clinic');
      if (!grouped) { out.push({ key: 'd:' + d.id, label: d.label, icon: d.icon, depts: [d] }); return; }
      if (seen.has(k)) return;
      seen.add(k);
      const spec = (window.BEGOL_SPECIALTIES || {})[k];
      out.push({ key: 's:' + k, label: GROUP_LABEL[k] || (spec ? 'عيادة ' + spec.label.split(' / ')[0] : 'العيادة'), icon: B.specIcon(k), depts: same });
    });
    return out;
  };
  B.deptGroupOf = (id, groups) => (groups || B.deptGroups()).find((g) => g.depts.some((d) => d.id === id));
  /** Every working department, whoever is logged in (for admin screens) */
  B.allDepts = () => C.departments.filter((d) => !d.hidden);
  /** Side choices for a department: eye departments → OD / OS / OU, others → right / left / both / n.a. */
  B.sideOptions = (id) => (B.isEyeDept(id)
    ? [['العين اليمنى (OD)', 'العين اليمنى (OD)'], ['العين اليسرى (OS)', 'العين اليسرى (OS)'], ['العينين (OU)', 'العينين (OU)']]
    : [['لا ينطبق', 'لا ينطبق'], ['الجهة اليمنى', 'الجهة اليمنى'], ['الجهة اليسرى', 'الجهة اليسرى'], ['الجهتين', 'الجهتين']]);

  /** Refill a "side / eye" select for the department and relabel its <label> */
  B.fillSides = function (sel, deptId, keep) {
    if (!sel) return;
    const eye = B.isEyeDept(deptId);
    const cur = sel.value;
    const opts = B.sideOptions(deptId);
    if (sel.dataset.sideMode === (eye ? 'eye' : 'side') && sel.options.length) return;
    sel.dataset.sideMode = eye ? 'eye' : 'side';
    sel.innerHTML = opts.map(([v, l]) => `<option value="${B.esc(v)}">${B.esc(l)}</option>`).join('');
    if (keep && opts.some(([v]) => v === cur)) sel.value = cur;
    const lab = document.querySelector(`label[for="${sel.id}"]`);
    if (lab) lab.textContent = eye ? 'العين' : 'الجهة';
  };
  /** Where a medicine is used: eyes for eye departments, route for others */
  B.medSites = (deptId) => (B.isEyeDept(deptId)
    ? ['العينين (OU)', 'العين اليمنى (OD)', 'العين اليسرى (OS)']
    : ['بالفم', 'موضعي على الجلد', 'حقن عضل', 'حقن وريد', 'حقن تحت الجلد', 'استنشاق', 'نقط أنف', 'نقط أذن', 'لبوس', 'مهبلي']);

  function hexMix(hex, target, amount) {
    const h = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(h)) return hex;
    const tg = target === 'white' ? 'ffffff' : target === 'black' ? '000000' : String(target).replace('#', '');
    const c = [0, 2, 4].map((i) => Math.round(parseInt(h.substr(i, 2), 16) * (1 - amount) + parseInt(tg.substr(i, 2), 16) * amount));
    return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  B.themeMode = function () {
    const mine = localStorage.getItem('begol-theme');
    const mode = mine || C.theme || 'light';
    if (mode === 'auto') return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    return mode === 'dark' ? 'dark' : 'light';
  };
  B.setMyTheme = function (mode) {
    if (mode) localStorage.setItem('begol-theme', mode); else localStorage.removeItem('begol-theme');
    applyTheme();
  };
  // The owner's look (colours for every clinic). With "force" on, clinics can't use their own colours.
  B.LOOKS = {
    bigol:   { name: 'بيجول — أزرق وبنفسجي', primary: '#3550E8', sidebar: '#0B1640', a: '#1D5BFF', b: '#7B2FF7' },
    teal:    { name: 'تركواز طبي',          primary: '#0E7C86', sidebar: '#0B2239', a: '#0E9AA7', b: '#2563EB' },
    emerald: { name: 'أخضر زمردي',          primary: '#0F8A5F', sidebar: '#0A2A22', a: '#10B981', b: '#0E7490' },
    royal:   { name: 'كحلي ملكي',           primary: '#1E40AF', sidebar: '#0A1433', a: '#2563EB', b: '#0EA5E9' },
    rose:    { name: 'وردي هادي',           primary: '#BE185D', sidebar: '#2A0F1F', a: '#E11D74', b: '#7C3AED' },
    graphite:{ name: 'رمادي فخم',           primary: '#334155', sidebar: '#0F172A', a: '#475569', b: '#0EA5E9' }
  };
  B.look = function () {
    const L = C.look || {};
    const base = B.LOOKS[L.palette] || null;
    return {
      palette: L.palette || '', force: !!L.force, lock: L.lock || 'clock',
      primary: L.primary || (base && base.primary) || '', sidebar: L.sidebar || (base && base.sidebar) || '',
      a: L.a || (base && base.a) || '#1D5BFF', b: L.b || (base && base.b) || '#7B2FF7'
    };
  };
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', B.themeMode());
    const r = document.documentElement.style;
    const L = B.look();
    const primary = (L.force ? L.primary : (C.primaryColor || L.primary)) || '';
    const sidebar = (L.force ? L.sidebar : (C.sidebarColor || L.sidebar)) || '';
    r.setProperty('--brand-a', L.a);
    r.setProperty('--brand-b', L.b);
    if (primary) {
      r.setProperty('--iris', primary);
      const dark = B.themeMode() === 'dark';
      r.setProperty('--iris-600', dark ? hexMix(primary, 'white', 0.45) : hexMix(primary, 'black', 0.18));
      r.setProperty('--iris-50', dark ? hexMix(primary, '#0A1724', 0.78) : hexMix(primary, 'white', 0.9));
      r.setProperty('--iris-100', dark ? hexMix(primary, '#0A1724', 0.6) : hexMix(primary, 'white', 0.78));
    } else ['--iris', '--iris-600', '--iris-50', '--iris-100'].forEach((k) => r.removeProperty(k));
    if (sidebar) {
      r.setProperty('--ink', sidebar);
      r.setProperty('--ink-2', hexMix(sidebar, 'white', 0.07));
      r.setProperty('--ink-3', hexMix(sidebar, 'white', 0.14));
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', sidebar);
    } else ['--ink', '--ink-2', '--ink-3'].forEach((k) => r.removeProperty(k));
    document.documentElement.classList.toggle('lock-simple', L.lock === 'simple');
  }
  B.applyTheme = applyTheme;
  B.brandColor = function (k) {
    const L = B.look();
    if (k === 'sidebar') return (L.force ? L.sidebar : (C.sidebarColor || L.sidebar)) || '#0B2239';
    return (L.force ? L.primary : (C.primaryColor || L.primary)) || '#0E7C86';
  };
  B.fillBrand = function (root) {
    B.$$('[data-brand]', root).forEach((el) => {
      const k = el.dataset.brand;
      el.textContent = C[k] || (k === 'clinicName' ? (el.dataset.brandEmpty || C.systemName) : '');
    });
    B.$$('[data-brand-mark]', root).forEach((el) => { el.innerHTML = B.mark(el.dataset.brandMark || ''); });
    // system logo (owner's): login page emblem + scene
    const logo = B.sysLogo();
    B.$$('[data-sys-logo]', root).forEach((el) => {
      el.hidden = !logo;
      if (!logo) return;
      el.style.setProperty('--logo-url', `url("${logo.replace(/"/g, '')}")`);
      const img = el.querySelector('img'); if (img && img.getAttribute('src') !== logo) img.src = logo;
    });
    B.$$('[data-sys-fallback]', root).forEach((el) => { el.hidden = !!logo; });
    B.$$('[data-login-scene]', root).forEach((el) => { el.style.backgroundImage = C.loginScene ? `url("${String(C.loginScene).replace(/"/g, '')}")` : ''; });
    const mark = B.sysMark();
    B.$$('[data-sys-mark]', root).forEach((el) => { el.hidden = !mark || !!C.loginScene; if (mark && el.getAttribute('src') !== mark) el.src = mark; });
    B.$$('.login-art .big-iris', root).forEach((el) => { el.style.display = mark ? 'none' : ''; });
    const t = document.title.split(' — ')[0];
    if (t && !document.title.includes(C.systemName)) document.title = `${t} — ${C.systemName}`;
  };
  B.applySettings = function (data) {
    if (!data || typeof data !== 'object') return;
    BRAND_KEYS.forEach((k) => { if (k in data && data[k] !== null && k !== 'deptLabels' && k !== 'departments') C[k] = data[k]; });
    if (Array.isArray(data.departments) && data.departments.length) {
      C.departments = data.departments.filter((d) => d && d.id).map((d) => ({
        id: String(d.id), label: d.label || d.id, icon: d.icon || ICON_BY_FORM[d.form] || 'stethoscope',
        form: FORMS.includes(d.form) ? d.form : 'clinic', specialty: d.specialty || 'general', hidden: !!d.hidden
      }));
    } else {
      // older settings: only the four eye departments with custom labels
      const labels = { ...DEFAULT_LABELS, ...(data.deptLabels || {}) };
      C.departments.forEach((d) => { if (labels[d.id]) d.label = labels[d.id]; });
    }
    if (!Array.isArray(C.counters) || !C.counters.length) C.counters = B.DEFAULTS.counters;
    C.appointmentSlots = window.BEGOL_SLOTS(C);
    B.syncArrivalKinds();
    if (window.BEGOL_registerSpecialties) window.BEGOL_registerSpecialties(C.customSpecialties);
    applyTheme();
    applyAppIdentity();
    if (document.readyState !== 'loading') B.fillBrand();
    try { document.dispatchEvent(new CustomEvent('begol:settings')); } catch (e) { /* old browser */ }
  };

  /** Name shown under the icon on phones / desktops */
  /* Name under the phone icon (one short line). The owner chooses: the clinic's name (default) or the system's name. */
  B.appName = () => {
    const sys = String(C.appName || C.systemName || 'بيجول').trim();
    if (C.iconLabel === 'system') return sys;
    const own = String(C.clinicShortName || '').trim();
    if (own) return own;
    return C.clinicName ? String(C.clinicName).trim().split(/\s+/).slice(0, 3).join(' ') : sys;
  };
  /**
   * The installed app takes the centre's own name and colours: the web app manifest
   * is built from the settings (Android / Chrome / Edge) and the iPhone title is set too.
   */
  let manifestUrl = null;
  function applyAppIdentity() {
    try {
      const base = new URL('./', location.href).href;
      const abs = (p) => new URL(p, base).href;
      const short = B.appName();
      const m = {
        name: `${C.clinicName || short} — ${C.systemName || 'بيجول'}`, short_name: short,
        description: `${C.systemName || 'بيجول'} لإدارة ${C.clinicName || 'المركز'}`,
        lang: 'ar', dir: 'rtl', id: base + (C.clientId ? '?c=' + encodeURIComponent(C.clientId) : ''), start_url: abs('index.html') + (C.clientId ? '?c=' + encodeURIComponent(C.clientId) : ''), scope: base, display: 'standalone', orientation: 'any',
        background_color: C.sidebarColor || '#0B2239', theme_color: C.sidebarColor || '#0B2239', categories: ['medical', 'business', 'productivity'],
        icons: [
          { src: C.appIcon192 || abs('assets/icons/icon-192.png'), sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: C.appIcon512 || abs('assets/icons/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: C.appIconMaskable || abs('assets/icons/maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'الاستقبال', url: abs('reception.html') }, { name: 'العيادة', url: abs('doctor.html') }, { name: 'شاشة الانتظار', url: abs('queue.html') }
        ]
      };
      const link = document.querySelector('link[rel="manifest"]');
      if (link) {
        if (manifestUrl) URL.revokeObjectURL(manifestUrl);
        manifestUrl = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
        link.href = manifestUrl;
      }
      const meta = (name, content) => {
        let el = document.querySelector(`meta[name="${name}"]`);
        if (!el) { el = document.createElement('meta'); el.name = name; document.head.appendChild(el); }
        el.content = content;
      };
      meta('apple-mobile-web-app-title', short);
      meta('application-name', short);
      meta('theme-color', C.sidebarColor || '#0B2239');
      const linkTag = (rel, href) => {
        let el = document.querySelector(`link[rel="${rel}"]`);
        if (!el) { el = document.createElement('link'); el.rel = rel; document.head.appendChild(el); }
        el.href = href;
      };
      if (C.appIcon192) { linkTag('apple-touch-icon', C.appIcon180 || C.appIcon192); linkTag('icon', C.appIcon192); }
    } catch (e) { /* ignore */ }
  }
  /* Which clinic (tenant) this device works for: the logged-in user's clinic,
     or before login the clinic of the link (?t=5), else the main center (1). */
  try {
    const qt = new URLSearchParams(location.search).get('t');
    if (qt && /^\d+$/.test(qt)) localStorage.setItem(C.store('begol-tenant'), qt);
  } catch (e) { /* storage blocked */ }
  B.tenantId = function () {
    if (B.user && B.user.TenantID) return Number(B.user.TenantID);
    try { return Number(localStorage.getItem(C.store('begol-tenant'))) || 1; } catch (e) { return 1; }
  };
  const settingsKey = () => C.store('begol-settings') + (B.tenantId() > 1 ? ':t' + B.tenantId() : '');
  B.settingsKey = settingsKey;
  const OWNER_KEYS = ['iconLabel', 'systemLogo', 'systemMark', 'loginScene', 'systemName', 'systemNameEn', 'appName', 'developer', 'appIcon192', 'appIcon512', 'appIconMaskable', 'appIcon180', 'appIconBg', 'appIconZoom',
    'look', 'features', 'featuresByTenant', 'announce'];
  B.OWNER_KEYS = OWNER_KEYS;
  B.loadSettings = async function () {
    try {
      const t = B.tenantId();
      const { data, error } = await B.db.from('AppSettings').select('Id,Data').in('Id', t === 1 ? [1] : [1, t]);
      if (!error && data && data.length) {
        const mine = (data.find((r) => r.Id === t) || {}).Data || {};
        const owner = (data.find((r) => r.Id === 1) || {}).Data || {};
        // the system name and the phone app's name / icon are the owner's, the same in every clinic
        const merged = Object.assign({}, mine);
        if (t !== 1) OWNER_KEYS.forEach((k) => { if (k in owner) merged[k] = owner[k]; else delete merged[k]; });
        localStorage.setItem(settingsKey(), JSON.stringify(merged));
        B.applySettings(merged);
      }
    } catch (e) { /* offline or table not created yet → defaults / cache */ }
  };
  try { B.applySettings(JSON.parse(localStorage.getItem(settingsKey()) || 'null')); } catch (e) { /* ignore */ }
  B.syncArrivalKinds();
  applyTheme();
  document.addEventListener('DOMContentLoaded', () => B.fillBrand());

  B.errMsg = function (err) {
    if (!err) return 'حدث خطأ غير معروف';
    const m = String(err.message || err.error_description || err || '');
    const code = err.code || '';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.';
    if (/Invalid login credentials/i.test(m)) return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    if (/banned/i.test(m)) return 'هذا الحساب موقوف. تواصل مع مدير النظام.';
    if (code === '42501' && /[؀-ۿ]/.test(m)) return m;
    if (code === '42501' || /row-level security|permission denied/i.test(m)) return 'ليس لديك صلاحية لتنفيذ هذه العملية.';
    if (code === '23505' || /duplicate key/i.test(m)) return 'هذا السجل موجود بالفعل (بيانات مكررة).';
    if (code === '23503') return 'لا يمكن تنفيذ العملية لارتباط هذا السجل ببيانات أخرى.';
    if (/JWT expired/i.test(m)) return 'انتهت الجلسة. سجّل الدخول مرة أخرى.';
    return m || 'حدث خطأ غير متوقع';
  };

  /** Await a supabase query and return data, throwing a readable error. */
  B.q = async function (query) {
    const { data, error, count } = await query;
    if (error) {
      console.error('[Begol]', error);
      const e = new Error(B.errMsg(error));
      e.raw = error;
      throw e;
    }
    return count !== undefined && count !== null && data === null ? count : data;
  };
  B.rpc = (fn, args) => B.q(B.db.rpc(fn, args || {}));

  /** Run an async action with a busy button and toast on failure. */
  B.run = async function (btn, fn, okMsg) {
    if (btn) { btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true'); }
    try {
      const res = await fn();
      if (okMsg) B.toast(okMsg, 'success');
      return res;
    } catch (err) {
      console.error(err);
      B.toast(err.message || B.errMsg(err), 'error');
      return undefined;
    } finally {
      if (btn) { btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); }
    }
  };

  // ------------------------------------------------------------------
  // Toasts & dialogs
  // ------------------------------------------------------------------
  function toastHost() {
    let host = B.$('.toasts');
    if (!host) {
      host = document.createElement('div');
      host.className = 'toasts';
      host.setAttribute('role', 'status');
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    return host;
  }
  B.toast = function (msg, type) {
    type = type || 'success';
    const icon = { success: 'check-circle', error: 'alert', warn: 'alert', info: 'info' }[type] || 'info';
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${B.icon(icon)}<div>${B.esc(msg)}</div>`;
    toastHost().appendChild(el);
    const ttl = type === 'error' ? 6500 : 3600;
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 250); }, ttl);
  };

  B.flash = (msg, type) => sessionStorage.setItem('begol-flash', JSON.stringify({ msg, type: type || 'info' }));

  B.modal = function (id) {
    const d = document.getElementById(id);
    if (!d) return { open() {}, close() {} };
    if (!d.dataset.wired) {
      d.dataset.wired = '1';
      d.addEventListener('click', (e) => {
        if (e.target === d) d.close();
        if (e.target.closest('[data-close]')) d.close();
      });
    }
    return { el: d, open: () => d.showModal(), close: () => d.close() };
  };

  B.confirm = function (message, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'modal narrow';
      d.innerHTML = `
        <div class="modal-head"><div class="modal-title">${B.esc(opts.title || 'تأكيد')}</div></div>
        <div class="modal-body"><p style="white-space:pre-line">${B.esc(message)}</p></div>
        <div class="modal-foot">
          <button class="btn" data-v="0">${B.esc(opts.cancelText || 'إلغاء')}</button>
          <button class="btn ${opts.danger ? 'btn-danger-solid' : 'btn-primary'}" data-v="1">${B.esc(opts.okText || 'تأكيد')}</button>
        </div>`;
      document.body.appendChild(d);
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (b) done(b.dataset.v === '1');
        else if (e.target === d) done(false);
      });
      d.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
      d.showModal();
      d.querySelector('[data-v="1"]').focus();
    });
  };

  /** Pick one option from a list. Resolves with the value, or null if cancelled. */
  B.choose = function (title, options, current) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'modal narrow';
      d.innerHTML = `
        <div class="modal-head"><div class="modal-title">${B.esc(title)}</div></div>
        <div class="modal-body stack" style="gap:8px">${options.map(([v, l]) => `<button type="button" class="btn ${v === current ? 'btn-primary' : ''}" data-choice="${B.esc(v)}" style="justify-content:flex-start">${B.esc(l)}</button>`).join('')}</div>
        <div class="modal-foot"><button type="button" class="btn" data-cancel>إلغاء</button></div>`;
      document.body.appendChild(d);
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-choice]');
        if (b) done(b.dataset.choice);
        else if (e.target.closest('[data-cancel]') || e.target === d) done(null);
      });
      d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
      d.showModal();
    });
  };

  /** Ask for one line of text. Resolves with the text, or null if cancelled. */
  B.prompt = function (message, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'modal narrow';
      d.innerHTML = `
        <form method="dialog">
          <div class="modal-head"><div class="modal-title">${B.esc(opts.title || 'إدخال')}</div></div>
          <div class="modal-body stack"><label class="label" for="bPromptIn" style="white-space:pre-line">${B.esc(message)}</label>
            <input class="input" id="bPromptIn" value="${B.esc(opts.value || '')}" placeholder="${B.esc(opts.placeholder || '')}" required></div>
          <div class="modal-foot"><button type="button" class="btn" data-v="0">إلغاء</button><button class="btn btn-primary" data-v="1">${B.esc(opts.okText || 'حفظ')}</button></div>
        </form>`;
      document.body.appendChild(d);
      const input = d.querySelector('input');
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.querySelector('[data-v="0"]').addEventListener('click', () => done(null));
      d.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (v) done(v); });
      d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
      d.showModal();
      input.focus();
    });
  };

  // ------------------------------------------------------------------
  // Patient attachments (Storage bucket "patient-files" + legacy FileData)
  // ------------------------------------------------------------------
  B.files = {
    async list(patientId) {
      return B.q(B.db.from('PatientAttachments')
        .select('AttachmentID,SerialNo,Title,FileName,FileType,MimeType,StoragePath,CreatedBy,CreatedDate')
        .eq('PatientID', patientId).order('CreatedDate', { ascending: false }));
    },
    async url(a) {
      if (a.StoragePath) {
        const { data, error } = await B.db.storage.from('patient-files').createSignedUrl(a.StoragePath, 300);
        if (error) throw new Error(B.errMsg(error));
        return data.signedUrl;
      }
      const row = await B.q(B.db.from('PatientAttachments').select('FileData,FileType').eq('AttachmentID', a.AttachmentID).single());
      let s = String(row.FileData || '');
      if (s.startsWith('\\x')) {
        const hex = s.slice(2);
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
        if (new TextDecoder().decode(bytes.slice(0, 30)).startsWith('data:')) return new TextDecoder().decode(bytes);
        return URL.createObjectURL(new Blob([bytes], { type: row.FileType || 'application/octet-stream' }));
      }
      if (s.startsWith('data:')) return s;
      throw new Error('الملف فارغ أو غير متاح');
    },
    async open(a) {
      const w = window.open('', '_blank');
      try { const u = await B.files.url(a); if (w) w.location.href = u; else location.href = u; }
      catch (e) { if (w) w.close(); B.toast(e.message || B.errMsg(e), 'error'); }
    },
    /** file: File or Blob. Images above 1.5MB are compressed. */
    async upload(patientId, title, file, by) {
      if (!title) throw new Error('اكتب وصف المرفق');
      if (!file) throw new Error('اختر ملفاً أو التقط صورة');
      if (file.size > 10 * 1024 * 1024) throw new Error('حجم الملف أكبر من 10 ميجا');
      let blob = file, mime = file.type || 'application/octet-stream';
      let ext = (file.name && file.name.includes('.') ? file.name.split('.').pop() : (mime.split('/')[1] || 'bin')).toLowerCase();
      if (mime.startsWith('image/') && file.size > 1.5 * 1024 * 1024) {
        blob = await B.dataUrlToBlob(await B.downscaleImage(file, 2200, 0.85)); mime = 'image/jpeg'; ext = 'jpg';
      }
      const path = `${patientId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await B.db.storage.from('patient-files').upload(path, blob, { contentType: mime, upsert: false });
      if (error) throw new Error(B.errMsg(error));
      return B.q(B.db.from('PatientAttachments').insert({
        PatientID: patientId, Title: title, FileName: title, FileType: mime, MimeType: mime,
        StoragePath: path, FileSize: blob.size, CreatedBy: by || (B.user && B.user.FullName)
      }).select('SerialNo').single());
    },
    card(a) {
      const pdf = /pdf/i.test(a.MimeType || a.FileType || '');
      return `<div class="panel" style="padding:10px 12px;display:flex;align-items:center;gap:12px">
        <span class="avatar">${B.icon(pdf ? 'file' : 'image')}</span>
        <div class="grow" style="min-width:0"><div class="strong">${B.esc(a.Title || a.FileName)}</div>
          <div class="small muted"><span class="num">${B.esc(a.SerialNo || '')}</span> • ${B.esc(a.CreatedBy || '')} • ${B.fmtDate(a.CreatedDate)}</div></div>
        <button class="btn btn-sm" type="button" data-view-file="${a.AttachmentID}">${B.icon('eye')}عرض</button></div>`;
    }
  };

  // ------------------------------------------------------------------
  // Printing (hidden iframe + clinic letterhead)
  // ------------------------------------------------------------------
  const PRINT_CSS = `
    * { box-sizing: border-box; }
    html, body { margin: 0; }
    body { font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif; color: #15283C; font-size: 13px; line-height: 1.65;
      -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { position: relative; min-height: calc(var(--p-h) - 0.5mm); padding: var(--p-pad); display: flex; flex-direction: column; }
    .sheet::before { content: ""; position: absolute; inset: 0 0 auto 0; height: 5px; background: linear-gradient(90deg, var(--p-ink), var(--p-accent)); }
    .wm { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; z-index: 0; }
    .wm svg, .wm img { width: 62%; max-width: 120mm; opacity: .045; color: var(--p-accent); }
    .sheet > *:not(.wm) { position: relative; z-index: 1; }

    /* letterhead */
    .lh { display: grid; grid-template-columns: 1fr auto; gap: 16px; align-items: stretch; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px solid #D5DEE6; }
    .lh-brand { display: flex; align-items: center; gap: 12px; }
    .lh-brand svg, .lh-brand img { width: 52px; height: 52px; color: var(--p-accent); object-fit: contain; flex: none; }
    .lh .c-name { font-size: 19px; font-weight: 700; color: var(--p-ink); line-height: 1.3; }
    .lh .c-en { font-size: 11px; color: #5E6F80; letter-spacing: .06em; direction: ltr; text-align: right; }
    .lh .c-line { font-size: 11.5px; color: var(--p-accent); font-weight: 600; margin-top: 2px; }
    .lh-doc { background: var(--p-tint); border-inline-start: 3px solid var(--p-accent); border-radius: 8px; padding: 8px 14px; min-width: 62mm; }
    .lh-doc .doc-ar { font-size: 16px; font-weight: 700; color: var(--p-ink); line-height: 1.35; }
    .lh-doc .doc-en { font-size: 9.5px; color: #5E6F80; letter-spacing: .14em; direction: ltr; text-align: right; }
    .lh-doc .doc-meta { display: grid; grid-template-columns: auto 1fr; gap: 0 10px; margin-top: 6px; font-size: 11px; color: #5E6F80; }
    .lh-doc .doc-meta b { color: #15283C; font-weight: 600; }
    .pp-space { display: block; }
    .pp-title { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1.5px solid var(--p-ink); padding-bottom: 6px; margin-bottom: 14px; }
    .pp-title .doc-ar { font-size: 17px; font-weight: 700; color: var(--p-ink); }
    .pp-title .doc-en { font-size: 10px; color: #5E6F80; letter-spacing: .14em; }

    /* patient panel */
    .pt { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid #D5DEE6; border-radius: 10px; overflow: hidden; margin-bottom: 16px; }
    .pt > div { padding: 7px 12px; border-inline-start: 1px solid #E6ECF1; border-bottom: 1px solid #E6ECF1; }
    .pt > div:nth-child(4n + 1) { border-inline-start: 0; }
    .pt > div.wide { grid-column: span 2; }
    .pt small { display: block; font-size: 9.5px; color: #6B7C8D; letter-spacing: .02em; }
    .pt b { display: block; font-size: 13px; font-weight: 700; color: #15283C; }
    .pt .name b { font-size: 15px; }
    .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 20px; padding: 10px 14px; border: 1px solid #D5DEE6; border-radius: 10px; margin-bottom: 14px; }
    .meta b { color: #5E6F80; font-weight: 600; }

    /* sections */
    .sec { margin-bottom: 14px; break-inside: avoid; }
    .sec-h { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: var(--p-accent); margin-bottom: 6px; }
    .sec-h::before { content: ""; width: 8px; height: 8px; border-radius: 2px; background: var(--p-accent); }
    .sec-h::after { content: ""; flex: 1; height: 1px; background: #E1E8EE; }
    .sec-b { padding-inline-start: 16px; }
    .box { border: 1px solid #D5DEE6; border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; break-inside: avoid; }
    .box h4 { margin: 0 0 4px; font-size: 12px; color: var(--p-accent); }
    .pre { white-space: pre-wrap; }
    .big { font-size: 17px; font-weight: 700; color: var(--p-ink); }
    .item { display: flex; align-items: flex-start; gap: 12px; padding: 10px 12px; border: 1px solid #D5DEE6; border-radius: 10px; margin-bottom: 8px; break-inside: avoid; }
    .item .n { width: 26px; height: 26px; border-radius: 50%; background: var(--p-tint); color: var(--p-accent); font-weight: 700; display: grid; place-items: center; flex: none; font-size: 12px; }
    .item .t { flex: 1; }
    .item .n svg { width: 14px; height: 14px; }
    .item .en { direction: ltr; text-align: right; font-weight: 700; font-size: 14.5px; color: #15283C; }
    .item .ar { color: #4A5C6E; font-size: 12.5px; }
    .item .d { color: #4A5C6E; font-size: 12px; margin-top: 2px; }
    .eye { display: inline-block; font-size: 10.5px; font-weight: 700; border-radius: 5px; padding: 1px 7px; margin-inline: 0 7px; direction: ltr; }
    .eye.od { background: #E3EDFA; color: #2563A8; } .eye.os { background: #FBE6E6; color: #B83A3A; } .eye.ou { background: #ECE8F8; color: #5B4AA8; }

    /* tables */
    table { width: 100%; border-collapse: separate; border-spacing: 0; margin: 4px 0 12px; border: 1px solid #D5DEE6; border-radius: 10px; overflow: hidden; }
    th, td { padding: 7px 9px; text-align: center; border-bottom: 1px solid #E6ECF1; border-inline-start: 1px solid #E6ECF1; }
    tr > :first-child { border-inline-start: 0; } tr:last-child > * { border-bottom: 0; }
    th { background: var(--p-tint); font-weight: 600; font-size: 11.5px; color: #3E5266; }
    .od { color: #2563A8; } .os { color: #B83A3A; }
    table.rhead td { text-align: start; }
    .rx { font-size: 26px; font-weight: 700; color: var(--p-accent); font-family: Georgia, serif; line-height: 1; margin: 2px 0 8px; }
    .med { padding: 8px 0; border-bottom: 1px dashed #DCE4EA; }

    /* closing */
    .end { margin-top: auto; padding-top: 22px; }
    .sign { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; break-inside: avoid; }
    .sign .doc-sig { min-width: 64mm; }
    .sign .doc-sig .line { border-bottom: 1px solid #8A99A8; height: 34px; margin-bottom: 4px; }
    .sign .doc-sig b { display: block; color: #15283C; font-size: 13px; }
    .sign .doc-sig small { color: #6B7C8D; font-size: 11px; }
    .sign .stamp { width: 34mm; height: 34mm; border: 1.5px dashed #B6C3CF; border-radius: 50%; display: grid; place-items: center; color: #9AA9B7; font-size: 11px; }
    .foot { margin-top: 14px; display: flex; justify-content: space-between; gap: 12px; font-size: 9.5px; color: #7D8E9E; border-top: 1px solid #E1E8EE; padding-top: 6px; }
    .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
    .muted { color: #6B7C8D; }
    /* thermal ticket */
    body.ticket { width: var(--t-w); font-size: 12px; }
    body.ticket .t-kind { text-align: center; font-weight: 700; font-size: 14px; }
    body.ticket .t-head { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 6px; }
    body.ticket .t-num { border: 2px solid #000; border-radius: 10px; text-align: center; margin: 8px 0; padding: 4px; }
    body.ticket .t-num div:last-child { font-size: 42px; font-weight: 800; line-height: 1.1; }
    body.ticket .t-row { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px dotted #999; padding: 3px 0; }
    body.ticket .t-foot { text-align: center; border-top: 1px dashed #000; margin-top: 8px; padding-top: 6px; font-size: 11px; }`;

  B.letterhead = function (titleAr, titleEn, meta) {
    meta = meta || {};
    const now = new Date();
    const docMeta = `<div class="doc-meta">${meta.no ? `<span>رقم المستند</span><b class="ltr">${B.esc(meta.no)}</b>` : ''}
      <span>التاريخ</span><b>${B.fmtDate(now)} • <span class="ltr">${B.fmtTime(now)}</span></b></div>`;
    if (C.printPreprinted) {
      // Paper with a ready-printed header: leave the space empty, keep only the document title
      return `<div class="pp-space" style="height:${Math.max(0, +C.printTopSpace || 0)}mm"></div>
        <div class="pp-title"><div><div class="doc-ar">${B.esc(titleAr || '')}</div><div class="doc-en">${B.esc(titleEn || '')}</div></div>
        <div class="muted" style="font-size:11px">${meta.no ? `رقم <span class="ltr">${B.esc(meta.no)}</span> • ` : ''}${B.fmtDate(now)}</div></div>`;
    }
    return `<header class="lh">
      <div class="lh-brand">${C.printShowLogo !== false ? B.mark() : ''}
        <div><div class="c-name">${B.esc((C.clinicName || C.systemName))}</div>${C.clinicNameEn ? `<div class="c-en">${B.esc(C.clinicNameEn)}</div>` : ''}
        ${C.printHeaderLine ? `<div class="c-line">${B.esc(C.printHeaderLine)}</div>` : ''}</div></div>
      <div class="lh-doc"><div class="doc-ar">${B.esc(titleAr || '')}</div><div class="doc-en">${B.esc(titleEn || '')}</div>${docMeta}</div>
    </header>`;
  };
  /** Patient panel at the top of every medical document. extra = [[label, value, wide?], …] */
  B.patientPanel = function (p, extra) {
    p = p || {};
    const age = [p.Age ? p.Age + ' سنة' : '', p.Gender || ''].filter(Boolean).join(' • ') || '—';
    const ins = p.InsuranceType === 'تأمين' ? (p.InsuranceCompany || 'تأمين') : 'نقدي';
    const cells = [
      ['اسم المريض', B.esc(p.FullName || '—'), 'wide name'],
      ['رقم الملف', `<span class="ltr">${B.esc(p.PatientID || '—')}</span>`],
      ['السن / النوع', B.esc(age)],
      ['الموبايل', `<span class="ltr">${B.esc(p.Mobile1 || '—')}</span>`],
      ['الحساب', B.esc(ins)],
      ...(extra || []).map(([l, v, w]) => [l, v, w ? 'wide' : ''])
    ];
    // fill the last row so the grid stays square
    let used = cells.reduce((n, c) => n + (String(c[2] || '').includes('wide') ? 2 : 1), 0);
    while (used % 4) { cells.push(['', '', '']); used++; }
    return `<section class="pt">${cells.map(([l, v, cls]) => `<div class="${cls || ''}">${l ? `<small>${l}</small><b>${v}</b>` : ''}</div>`).join('')}</section>`;
  };
  /** Multi-line text where each line follows its own language direction (Arabic / English) */
  B.lines = (t) => String(t || '').split('\n').map((l) => `<div dir="auto" style="text-align:start">${B.esc(l) || '&nbsp;'}</div>`).join('');
  /** A titled section */
  B.sec = function (title, html) { return html ? `<section class="sec"><div class="sec-h">${B.esc(title)}</div><div class="sec-b">${html}</div></section>` : ''; };
  B.drName = (n) => 'د. ' + String(n || '').replace(/^\s*(د\.?|دكتور)\s*/, '');
  B.eyeText = (eye) => B.eyeTag(eye) + B.esc(String(eye || '').replace(/\s*\((OD|OS|OU)\)\s*/i, '').replace(/\s*(فقط|معاً)\s*$/, ''));
  B.eyeTag = function (eye) {
    const e = String(eye || '');
    const k = /OU|العينين/i.test(e) ? 'ou' : /OS|اليسرى|شمال/i.test(e) ? 'os' : /OD|اليمنى|يمين/i.test(e) ? 'od' : '';
    return k ? `<span class="eye ${k}">${k.toUpperCase()}</span>` : (e ? `<span class="eye">${B.esc(e)}</span>` : '');
  };
  /** Signature + stamp boxes and the footer line, as set in هوية المركز ← المطبوعات */
  B.printEnd = function (doctorName, doctorTitle) {
    const sign = C.printSignature !== false
      ? `<div class="sign"><div class="doc-sig"><div class="line"></div>${doctorName ? `<b>${B.esc(B.drName(doctorName))}</b>` : '<b>التوقيع</b>'}<small>${B.esc(doctorTitle || 'توقيع الطبيب')}</small></div>
         <div class="stamp">ختم المركز</div></div>` : '';
    const contact = [C.address, C.phone].filter(Boolean).map(B.esc).join(' • ');
    const foot = C.printPreprinted ? '' : `<div class="foot"><span>${B.esc(C.printFooter || contact || (C.clinicName || C.systemName))}</span>
      <span>طُبع بواسطة ${B.esc((B.user && B.user.FullName) || '')} • ${B.fmtDate(new Date())} <span class="ltr">${B.fmtTime(new Date())}</span></span></div>`;
    return `<div class="end">${sign}${foot}</div>`;
  };
  /** Header of a thermal ticket */
  B.ticketHead = function () {
    const logo = C.ticketShowLogo !== false && C.logo ? `<img src="${String(C.logo).replace(/"/g, '')}" style="width:42px;height:42px;object-fit:contain"><br>` : '';
    return `<div class="t-head">${logo}<div style="font-weight:800;font-size:15px">${B.esc((C.clinicName || C.systemName))}</div><div>${B.fmtDateTime(new Date())}</div></div>`;
  };
  B.ticketFoot = function (note) {
    const lines = [note, C.ticketFooter, C.phone].filter(Boolean).map(B.esc);
    return lines.length ? `<div class="t-foot">${lines.join('<br>')}</div>` : '';
  };

  /** Paper size for medical documents: the centre's setting, or ask the user each time (A4 / A5). */
  B.pickPaper = function () {
    const fixed = C.printPaper === 'A4' || C.printPaper === 'A5' ? C.printPaper : null;
    if (fixed) return Promise.resolve(fixed);
    const mine = localStorage.getItem('begol-paper');
    if (mine === 'A4' || mine === 'A5') return Promise.resolve(mine);
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'modal narrow';
      d.innerHTML = `
        <div class="modal-head"><div class="modal-title">${B.icon('printer')}حجم الورق</div></div>
        <div class="modal-body stack">
          <div class="paper-pick">
            <button type="button" data-paper="A4"><span class="paper a4"></span><b>A4</b><small>ورقة كاملة</small></button>
            <button type="button" data-paper="A5"><span class="paper a5"></span><b>A5</b><small>نص ورقة</small></button>
          </div>
          <label class="check"><input type="checkbox" data-remember>افتكر اختياري على الجهاز ده</label>
        </div>
        <div class="modal-foot"><button type="button" class="btn" data-cancel>إلغاء</button></div>`;
      document.body.appendChild(d);
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-paper]');
        if (b) { if (d.querySelector('[data-remember]').checked) localStorage.setItem('begol-paper', b.dataset.paper); done(b.dataset.paper); }
        else if (e.target.closest('[data-cancel]') || e.target === d) done(null);
      });
      d.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
      d.showModal();
      d.querySelector('[data-paper="A4"]').focus();
    });
  };

  B.print = async function (bodyHtml, opts) {
    opts = opts || {};
    if (!opts.ticket && !opts.paper) {
      const paper = await B.pickPaper();
      if (!paper) return;
      opts.paper = paper;
    }
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;inset-inline-start:-9999px;';
    document.body.appendChild(f);
    const tw = +C.ticketWidth === 58 ? 58 : 80;
    const a5 = opts.paper === 'A5';
    // margin 0 hides the browser's own date / title / URL lines; the sheet has its own padding
    const pageCss = (opts.ticket ? `@page { size: ${tw}mm auto; margin: 2mm; }` : `@page { size: ${a5 ? 'A5' : 'A4'}; margin: 0; }`)
      + `:root { --p-accent: ${B.brandColor('primary')}; --p-ink: ${B.brandColor('sidebar')}; --p-tint: ${hexMix(B.brandColor('primary'), 'white', 0.92)};
         --t-w: ${tw - 4}mm; --p-h: ${a5 ? '210mm' : '297mm'}; --p-pad: ${a5 ? '9mm 10mm 8mm' : '14mm 15mm 10mm'}; }`
      + (a5 && !opts.ticket ? `body { font-size: 11px; line-height: 1.55; }
          .lh { grid-template-columns: 1fr; gap: 8px; } .lh-brand svg, .lh-brand img { width: 40px; height: 40px; } .lh .c-name { font-size: 15.5px; }
          .lh-doc { min-width: 0; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 6px 10px; }
          .lh-doc .doc-meta { margin-top: 0; } .lh-doc .doc-ar { font-size: 14px; }
          .pt { grid-template-columns: repeat(2, minmax(0, 1fr)); } .pt > div { border-inline-start: 0; } .pt > div:nth-child(2n) { border-inline-start: 1px solid #E6ECF1; }
          .pt > div:empty { display: none; } .pt > div.wide { grid-column: 1 / -1; } .pt b { font-size: 12px; } .pt .name b { font-size: 13.5px; }
          .item { padding: 7px 9px; } .item .en { font-size: 13px; } .rx { font-size: 21px; }
          .sign .doc-sig { min-width: 46mm; } .sign .stamp { width: 24mm; height: 24mm; font-size: 9.5px; } .end { padding-top: 14px; }
          .foot { font-size: 8.5px; } .wm svg, .wm img { width: 70%; }` : '');
    if (!opts.ticket && !/class="sheet"/.test(bodyHtml)) {
      const wm = C.printPreprinted ? '' : `<div class="wm">${B.mark()}</div>`;
      bodyHtml = `<main class="sheet">${wm}${bodyHtml}</main>`;
    }
    const doc = f.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${B.esc(opts.title || (C.clinicName || C.systemName))}</title>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap">
      <style>${PRINT_CSS}${pageCss} .iris-mark .ring-1{fill:none;stroke:currentColor;stroke-width:2.4;opacity:.55}.iris-mark .ring-2{fill:none;stroke:currentColor;stroke-width:6}.iris-mark .pupil{fill:currentColor}.iris-mark .glint{fill:#fff}</style>
      </head><body class="${opts.ticket ? 'ticket' : ''}">${bodyHtml}</body></html>`);
    doc.close();
    const go = () => {
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.error(e); }
      setTimeout(() => f.remove(), 2000);
    };
    if (doc.fonts && doc.fonts.ready) Promise.race([doc.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(go);
    else setTimeout(go, 400);
  };

  // ------------------------------------------------------------------
  // Images (patient photo / scanned documents)
  // ------------------------------------------------------------------
  B.downscaleImage = function (fileOrDataUrl, maxSide, quality) {
    maxSide = maxSide || 480;
    quality = quality || 0.82;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      if (typeof fileOrDataUrl === 'string') img.src = fileOrDataUrl;
      else {
        const r = new FileReader();
        r.onload = () => (img.src = r.result);
        r.onerror = () => reject(new Error('تعذر قراءة الملف'));
        r.readAsDataURL(fileOrDataUrl);
      }
    });
  };
  B.dataUrlToBlob = async (dataUrl) => (await fetch(dataUrl)).blob();

  /** Adds row.patient = {PatientID, FullName, ...} to every row that has PatientID. */
  B.attachPatients = async function (rows, cols) {
    const ids = [...new Set((rows || []).map((r) => r.PatientID).filter(Boolean))];
    const map = {};
    if (ids.length) {
      const pts = await B.q(B.db.from('Patients')
        .select(cols || 'PatientID,FullName,Mobile1,NationalID,Age,Gender,InsuranceType,InsuranceCompany')
        .in('PatientID', ids));
      (pts || []).forEach((p) => (map[p.PatientID] = p));
    }
    (rows || []).forEach((r) => (r.patient = map[r.PatientID] || { PatientID: r.PatientID, FullName: 'ملف #' + r.PatientID }));
    return rows || [];
  };

  /** Egyptian national ID → { birthDate, gender, age } or null */
  B.parseNationalId = function (nid) {
    const s = String(nid || '').replace(/\D/g, '');
    if (s.length !== 14) return null;
    const century = { 2: 1900, 3: 2000 }[s[0]];
    if (!century) return null;
    const y = century + Number(s.slice(1, 3)), m = Number(s.slice(3, 5)), d = Number(s.slice(5, 7));
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
    return { birthDate: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, gender: Number(s[12]) % 2 ? 'ذكر' : 'أنثى', age };
  };

  // ------------------------------------------------------------------
  // Live updates: Supabase Realtime + polling fallback
  // ------------------------------------------------------------------
  B.live = function (table, onChange, everyMs) {
    const fire = B.debounce(onChange, 400);
    let channel = null;
    try {
      channel = B.db
        .channel('live-' + table + '-' + Math.random().toString(36).slice(2, 7))
        .on('postgres_changes', { event: '*', schema: 'public', table }, fire)
        .subscribe();
    } catch (e) { console.warn('realtime unavailable', e); }
    const timer = setInterval(() => { if (!document.hidden) onChange(); }, everyMs || 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) fire(); });
    return () => { clearInterval(timer); if (channel) B.db.removeChannel(channel); };
  };

  // ------------------------------------------------------------------
  // Screens, permissions and the app shell
  // ------------------------------------------------------------------
  // ------------------------------------------------------------------
  // Waiting-room calls: text, voice and chime (shared by the TV and the settings test)
  // ------------------------------------------------------------------
  const TV_LETTER = { A: 'إيه', B: 'بي', C: 'سي', D: 'دي', E: 'إي', F: 'إف', G: 'جي', H: 'إتش', I: 'آي', J: 'جيه', K: 'كيه', L: 'إل', M: 'إم',
    N: 'إن', O: 'أو', P: 'بي', Q: 'كيو', R: 'آر', S: 'إس', T: 'تي', U: 'يو', V: 'في', W: 'دبليو', X: 'إكس', Y: 'واي', Z: 'زد' };
  B.callText = function (kind, d, cfg) {
    cfg = cfg || C;
    const tpl = kind === 'counter' ? (cfg.tvCounterText || 'رقم {الرقم}، تفضل إلى {الشباك}') : (cfg.tvClinicText || 'رقم {الرقم}، تفضل إلى {القسم}');
    const num = kind === 'counter' ? `${TV_LETTER[d.prefix] || d.prefix || ''} ${d.number}`.trim() : String(d.number);
    const map = { 'الرقم': num, 'الشباك': d.counter || 'الاستقبال', 'الاسم': d.name || '', 'القسم': d.dept || '', 'الطبيب': d.doctor ? 'دكتور ' + d.doctor : '' };
    return tpl.replace(/\{([^}]+)\}/g, (m, k) => (k.trim() in map ? map[k.trim()] : m))
      .replace(/[،,]\s*(?=[،,]|$)/g, '').replace(/\s{2,}/g, ' ').trim();
  };
  B.tvVoices = function () {
    if (!('speechSynthesis' in window)) return [];
    return speechSynthesis.getVoices().filter((v) => /^ar/i.test(v.lang));
  };
  B.tvPickVoice = function () {
    const vs = B.tvVoices();
    const saved = localStorage.getItem('begol-tv-voice');
    return vs.find((v) => v.name === saved)
      || vs.find((v) => /natural|online/i.test(v.name) && /EG/i.test(v.lang))
      || vs.find((v) => /natural|online/i.test(v.name))
      || vs.find((v) => /EG/i.test(v.lang)) || vs[0] || null;
  };
  B.tvSay = function (text, cfg) {
    cfg = cfg || C;
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window) || !text) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      const v = B.tvPickVoice();
      u.lang = v ? v.lang : 'ar-EG';
      if (v) u.voice = v;
      u.rate = Math.min(1.5, Math.max(0.5, +cfg.tvRate || 0.9));
      u.pitch = Math.min(1.5, Math.max(0.5, +cfg.tvPitch || 1));
      const done = () => resolve();
      u.onend = done; u.onerror = done;
      setTimeout(done, 12000);
      speechSynthesis.speak(u);
    });
  };
  let tvCtx = null;
  B.tvAudio = function () {
    try {
      tvCtx = tvCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (tvCtx.state === 'suspended') tvCtx.resume();
    } catch (e) { tvCtx = null; }
    return tvCtx;
  };
  /** Plays the chosen chime and returns how long it lasts (ms). */
  B.tvChime = function (style) {
    const ctx = tvCtx;
    style = style || C.tvChime || 'airport';
    if (!ctx || style === 'none') return 0;
    const t0 = ctx.currentTime + 0.05;
    const notes = {
      airport: [[784, 0, 1.1], [988, 0.32, 1.1], [1175, 0.64, 1.3]],
      ding: [[1319, 0, 0.9], [1047, 0.45, 1.4]],
      bell: [[880, 0, 2.2], [1760, 0, 1.2], [2637, 0, 0.6]]
    }[style] || [];
    notes.forEach(([f, d, len]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(style === 'bell' ? 0.22 : 0.35, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + len);
      o.start(t0 + d); o.stop(t0 + d + len + 0.05);
    });
    return { airport: 1500, ding: 1500, bell: 1800 }[style] || 0;
  };

  B.SCREENS = [
    { id: 'doctor',     href: 'doctor.html',     label: 'العيادة',        icon: 'stethoscope' },
    { id: 'reception',  href: 'reception.html',  label: 'الاستقبال',     icon: 'users' },
    { id: 'flow',       href: 'flow.html',       label: 'إدارة الطوابير', icon: 'activity', alsoFor: ['reception'] },
    { id: 'callcenter', href: 'callcenter.html', label: 'الكول سنتر',     icon: 'phone' },
    { id: 'dilation',   href: 'dilation.html',   label: 'القطرات',        icon: 'droplet' },
    { id: 'queue',      href: 'queue.html',      label: 'شاشة الانتظار',  icon: 'tv', open: true },
    { id: 'kiosk',      href: 'kiosk.html',      label: 'ماكينة الأرقام', icon: 'ticket' },
    { id: 'admin',      href: 'admin.html',      label: 'الإدارة',        icon: 'shield' }
  ];

  // ------------------------------------------------------------------
  // Features the owner turns on / off for every clinic (or one clinic)
  // ------------------------------------------------------------------
  B.FEATURES = [
    { id: 'callcenter', label: 'الكول سنتر', desc: 'حجز المواعيد بالتليفون وجداول الأطباء', icon: 'phone', screen: 'callcenter' },
    { id: 'flow', label: 'إدارة الطوابير', desc: 'شاشة متابعة المرضى في المركز', icon: 'activity', screen: 'flow' },
    { id: 'kiosk', label: 'ماكينة الأرقام', desc: 'سحب أرقام الحضور', icon: 'ticket', screen: 'kiosk' },
    { id: 'queue', label: 'شاشة الانتظار', desc: 'التليفزيون اللي بينادي الأرقام', icon: 'tv', screen: 'queue' },
    { id: 'medfile', label: 'الملف الطبي في الاستقبال', desc: 'الاستقبال يشوف ويطبع ملف المريض القديم', icon: 'clipboard' },
    { id: 'bio', label: 'الدخول بالبصمة', desc: 'فتح البرنامج ببصمة الموبايل', icon: 'key' },
    { id: 'starter', label: 'المحتوى الجاهز', desc: 'مدير العيادة يحمّل أدوية وروشتات تخصصه', icon: 'sparkles' },
    { id: 'signup', label: 'طلب حساب جديد', desc: 'رابط "اطلب حساب" في صفحة الدخول', icon: 'user-plus' }
  ];
  /** Is a feature on for the current clinic? (clinic exception → all clinics → on) */
  B.feature = function (id) {
    const per = ((C.featuresByTenant || {})[String(B.tenantId())] || {});
    if (id in per) return per[id] !== false;
    return (C.features || {})[id] !== false;
  };
  const SCREEN_FEATURE = {};
  B.FEATURES.forEach((f) => { if (f.screen) SCREEN_FEATURE[f.screen] = f.id; });

  B.can = function (screen) {
    const u = B.user;
    if (!u) return false;
    if (SCREEN_FEATURE[screen] && !B.feature(SCREEN_FEATURE[screen])) return false;
    const s = B.SCREENS.find((x) => x.id === screen);
    if (s && s.open) return true;
    if (u.IsAdmin) return true;
    const list = String(u.AllowedScreens || '').toLowerCase().replace(/\s/g, '').split(',');
    return list.includes('all') || list.includes(screen) || !!(s && s.alsoFor && s.alsoFor.some((x) => list.includes(x)));
  };

  B.homeFor = function (u) {
    const prev = B.user;
    B.user = u;
    const order = u && u.IsAdmin ? ['admin', 'reception', 'doctor'] : ['doctor', 'reception', 'callcenter', 'dilation', 'kiosk', 'queue'];
    const id = order.find((s) => B.can(s)) || 'queue';
    B.user = prev;
    return (B.SCREENS.find((s) => s.id === id) || {}).href || 'queue.html';
  };

  // ------------------------------------------------------------------
  // Fingerprint / face unlock (WebAuthn on this device).
  // The password logs in once; after that the session stays on this phone and
  // the app opens only after the phone's own fingerprint / face / screen lock.
  // ------------------------------------------------------------------
  const BIO_KEY = () => C.store('begol-bio');
  const UNLOCK_KEY = 'begol-unlocked';
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (str) => { const s2 = String(str).replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s2 + '==='.slice((s2.length + 3) % 4)); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
  B.bio = {
    async supported() {
      if (!B.feature('bio')) return false;
      try {
        return !!(window.PublicKeyCredential && window.isSecureContext &&
          await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      } catch (e) { return false; }
    },
    get() { try { return JSON.parse(localStorage.getItem(BIO_KEY()) || 'null'); } catch (e) { return null; } },
    on() { return B.feature('bio') && !!(this.get() && this.get().id); },
    unlocked() { try { return sessionStorage.getItem(UNLOCK_KEY) === '1'; } catch (e) { return true; } },
    markUnlocked() { try { sessionStorage.setItem(UNLOCK_KEY, '1'); } catch (e) { /* ignore */ } },
    lockNow() { try { sessionStorage.removeItem(UNLOCK_KEY); } catch (e) { /* ignore */ } },
    declined(user) { try { return localStorage.getItem(BIO_KEY() + ':no:' + user) === '1'; } catch (e) { return false; } },
    decline(user) { try { localStorage.setItem(BIO_KEY() + ':no:' + user, '1'); } catch (e) { /* ignore */ } },
    off() { try { localStorage.removeItem(BIO_KEY()); } catch (e) { /* ignore */ } },
    /** Registers this phone's fingerprint for the user (asks the phone to confirm). */
    async enable(me) {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: rnd(32),
        rp: { name: C.systemName || 'Begol' },
        user: { id: rnd(16), name: me.Username || 'user', displayName: me.FullName || me.Username || 'user' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000, attestation: 'none'
      } });
      if (!cred) throw new Error('لم يتم تفعيل البصمة');
      localStorage.setItem(BIO_KEY(), JSON.stringify({ id: b64(cred.rawId), user: me.Username || '', name: me.FullName || '', at: new Date().toISOString() }));
      this.markUnlocked();
    },
    /** Asks for the fingerprint; resolves true when the phone confirmed it. */
    async verify() {
      const st = this.get(); if (!st) return false;
      const res = await navigator.credentials.get({ publicKey: {
        challenge: rnd(32), timeout: 60000, userVerification: 'required',
        allowCredentials: [{ type: 'public-key', id: unb64(st.id), transports: ['internal'] }]
      } });
      if (!res) return false;
      const flags = new Uint8Array(res.response.authenticatorData)[32];
      if (!(flags & 0x04)) return false; // the phone did not verify the person
      this.markUnlocked();
      return true;
    }
  };

  /** Locks the app (fingerprint on): keeps the session, asks for the fingerprint next time. */
  B.lock = function () { B.bio.lockNow(); location.replace('index.html'); };

  B.signOut = async function () {
    B.bio.lockNow();
    try { await B.db.auth.signOut(); } catch (e) { /* ignore */ }
    location.replace('index.html');
  };

  function splash() {
    const s = document.createElement('div');
    s.className = 'splash';
    s.innerHTML = B.iris();
    s.style.color = '#5FD0D6';
    document.body.appendChild(s);
    return s;
  }

  function renderShell(screen, opts) {
    const page = B.$('main.page');
    const u = B.user;
    // "القطرات" (dilation) belongs to eye clinics only
    const hasEye = B.activeDepts().some((d) => (d.specialty || 'eye') === 'eye');
    const allowed = B.SCREENS.filter((s) => B.can(s.id) && (s.id !== 'dilation' || hasEye));
    const nav = allowed.map((s) =>
      `<a class="nav-link ${s.id === screen ? 'active' : ''}" href="${s.href}" ${s.id === screen ? 'aria-current="page"' : ''}>${B.icon(s.icon)}<span>${s.label}</span></a>`).join('');
    // phone bar: العيادة، الاستقبال، إدارة الطوابير، الكول سنتر، ثم الإدارة (القطرات وماكينة الأرقام والشاشة في القايمة بس)
    const BOTTOM_ORDER = ['doctor', 'reception', 'flow', 'callcenter', 'admin'];
    const bottom = BOTTOM_ORDER.map((id) => allowed.find((s) => s.id === id)).filter(Boolean).slice(0, 5).map((s) =>
      `<a class="${s.id === screen ? 'active' : ''}" href="${s.href}">${B.icon(s.icon)}<span>${s.label}</span></a>`).join('');
    const current = B.SCREENS.find((s) => s.id === screen) || { label: opts.title || '' };

    const app = document.createElement('div');
    app.className = 'app';
    app.innerHTML = `
      <aside class="sidebar" aria-label="القائمة الرئيسية">
        <a class="brand ${B.sysLogo() ? 'has-logo' : ''}" href="${B.homeFor(u)}">${B.sysLogo()
          ? `<span class="side-logo"><img src="${B.esc(B.sysLogo())}" alt="${B.esc(C.systemName)}"></span><span class="brand-sub">${B.esc(C.clinicName || 'نظام إدارة العيادات')}</span>`
          : `${B.mark()}<span><span class="brand-name">${B.esc(C.systemName)}</span><br><span class="brand-sub">${B.esc(C.clinicName || 'نظام إدارة العيادات')}</span></span>`}</a>
        <nav class="nav">${nav}</nav>
        <div class="sidebar-foot">
          <button class="btn btn-sm install-btn" data-install hidden>${B.icon('download')}تثبيت التطبيق على الجهاز</button>
          <div class="user-card">
            <span class="avatar">${B.esc(B.initials(u.FullName))}</span>
            <div style="min-width:0"><div class="u-name">${B.esc(u.FullName)}</div><div class="u-role">${B.esc(roleLabel(u.RoleName))}</div></div>
            <button class="btn-icon" data-theme-toggle title="الوضع الليلي / النهاري" aria-label="تبديل الوضع الليلي">${B.icon('moon')}</button>
            <button class="btn-icon" data-logout title="تسجيل الخروج" aria-label="تسجيل الخروج" style="margin-inline-start:0">${B.icon('logout')}</button>
          </div>
          <div class="credit">تطوير وبرمجة <b>${B.esc(C.developer)}</b></div>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button type="button" class="tb-user" data-whoami aria-label="حسابي: ${B.esc(u.FullName)}">${B.icon('user')}</button>
          <a class="tb-brand" href="${B.homeFor(u)}" aria-label="${B.esc(C.systemName)}">
            <span class="logo-3d" aria-hidden="true"><span class="logo-3d-coin ${B.sysMark() ? 'has-mark' : ''}">${B.sysMark() ? `<img src="${B.esc(B.sysMark())}" alt="">` : B.mark()}</span></span>
            <span class="tb-text"><span class="tb-name">${B.esc(C.systemName || 'بيجول')}</span>
              <span class="tb-page">${B.esc(C.clinicName || current.label)}</span></span>
          </a>
          <span class="tb-actions">
            <button class="btn-icon" data-install hidden aria-label="تثبيت التطبيق">${B.icon('download')}</button>
            <button class="btn-icon" data-theme-toggle aria-label="تبديل الوضع الليلي">${B.icon('moon')}</button>
            <button class="btn-icon" data-logout aria-label="تسجيل الخروج">${B.icon('logout')}</button>
          </span>
        </header>
      </div>
      <nav class="bottom-nav" aria-label="التنقل">${bottom}</nav>`;
    document.body.insertBefore(app, document.body.firstChild);
    app.querySelector('.main').appendChild(page);
    B.$$('[data-whoami]').forEach((b) => b.addEventListener('click', async () => {
      const who = `${u.FullName} — ${roleLabel(u.RoleName)}${u.TenantName ? ' • ' + u.TenantName : ''}`;
      if (u.RoleName === 'Kiosk' || !(await B.bio.supported())) { B.toast(who, 'info'); return; }
      const on = B.bio.on();
      const ok = await B.confirm(on ? 'البرنامج بيفتح على الجهاز ده ببصمتك.' : 'تقدر تخلّي البرنامج يفتح على الجهاز ده ببصمتك (أو وشّك) بدل كلمة المرور.',
        { title: who, okText: on ? 'إلغاء الدخول بالبصمة' : 'تفعيل الدخول بالبصمة', cancelText: 'إغلاق', danger: on });
      if (!ok) return;
      if (on) { B.bio.off(); B.toast('اتلغى الدخول بالبصمة على الجهاز ده', 'success'); return; }
      try { await B.bio.enable(u); B.toast('اتفعّل الدخول بالبصمة', 'success'); }
      catch (e) { B.toast('ما اتفعّلتش البصمة — جرّب تاني', 'warn'); }
    }));
    B.$$('[data-logout]').forEach((b) => b.addEventListener('click', async () => {
      if (B.bio.on()) { B.lock(); return; } // fingerprint on: just lock, it opens again with the fingerprint
      if (await B.confirm('هل تريد تسجيل الخروج من النظام؟', { title: 'تسجيل الخروج', okText: 'خروج' })) B.signOut();
    }));
    const syncThemeIcon = () => B.$$('[data-theme-toggle]').forEach((b) => { b.innerHTML = B.icon(B.themeMode() === 'dark' ? 'sun' : 'moon'); });
    B.$$('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => {
      B.setMyTheme(B.themeMode() === 'dark' ? 'light' : 'dark');
      syncThemeIcon();
    }));
    syncThemeIcon();
    wireInstall();
    B.renderAnnounce();
  }

  // ------------------------------------------------------------------
  // The owner's message to every clinic (banner on top of every screen)
  // ------------------------------------------------------------------
  B.announceFor = function (a) {
    a = a || C.announce;
    if (!a || !a.id || !String(a.text || '').trim()) return null;
    if (a.until && B.today && a.until < B.today()) return null;
    if (Array.isArray(a.tenants) && a.tenants.length && !a.tenants.map(String).includes(String(B.tenantId()))) return null;
    return a;
  };
  B.renderAnnounce = function () {
    const main = document.querySelector('.app .main'); if (!main) return;
    let bar = document.getElementById('annBar');
    const a = B.announceFor();
    let seen = false; try { seen = a && localStorage.getItem('begol-ann:' + a.id) === '1'; } catch (e) { /* ignore */ }
    if (!a || seen) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'annBar'; main.insertBefore(bar, main.firstChild); }
    const lv = ['info', 'warn', 'danger'].includes(a.level) ? a.level : 'info';
    bar.className = 'ann-bar ann-' + lv;
    bar.setAttribute('role', lv === 'danger' ? 'alert' : 'status');
    bar.innerHTML = `${B.icon(lv === 'info' ? 'sparkles' : 'alert')}<div class="ann-text">${a.title ? `<b>${B.esc(a.title)}</b>` : ''}<span>${B.esc(a.text)}</span></div>
      <button type="button" class="ann-x" aria-label="إخفاء الرسالة">${B.icon('x')}</button>`;
    bar.querySelector('.ann-x').addEventListener('click', () => { try { localStorage.setItem('begol-ann:' + a.id, '1'); } catch (e) { /* ignore */ } bar.remove(); });
  };
  document.addEventListener('begol:settings', () => { if (B.user) B.renderAnnounce(); });
  // pick up the owner's changes (look, features, message) while the app stays open
  let lastSettings = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastSettings < 60000) return;
    lastSettings = Date.now(); B.loadSettings();
  });
  setInterval(() => { if (document.visibilityState === 'visible') { lastSettings = Date.now(); B.loadSettings(); } }, 5 * 60 * 1000);

  function roleLabel(r) {
    return ({ Admin: 'مدير النظام', Consultant: 'استشاري', Specialist: 'أخصائي', Resident: 'طبيب نائب',
              Reception: 'الاستقبال', CallCenter: 'الكول سنتر', CallCenterSupervisor: 'مشرف الكول سنتر', Dilation: 'التمريض', Kiosk: 'جهاز الأرقام' })[r] || r || 'موظف';
  }
  B.roleLabel = roleLabel;

  /**
   * Every protected screen calls: const me = await B.boot('reception');
   * Resolves with the logged-in profile, or redirects to the login page.
   */
  B.boot = async function (screen, opts) {
    opts = opts || {};
    document.body.classList.add('booting');
    const s = splash();
    try {
      const { data } = await B.db.auth.getSession();
      if (!data.session) {
        location.replace('index.html?next=' + encodeURIComponent(location.pathname.split('/').pop() || ''));
        return new Promise(() => {});
      }
      if (B.bio.on() && !B.bio.unlocked() && !opts.noLock && !opts.bare) {
        location.replace('index.html?next=' + encodeURIComponent(location.pathname.split('/').pop() || ''));
        return new Promise(() => {});
      }
      const me = await B.rpc('app_me');
      if (me && me.TenantID) {
        B.user = me;
        try { localStorage.setItem(C.store('begol-tenant'), String(me.TenantID)); } catch (e) { /* ignore */ }
        try { B.applySettings(JSON.parse(localStorage.getItem(settingsKey()) || 'null')); } catch (e) { /* ignore */ }
      }
      await Promise.race([B.loadSettings(), new Promise((r) => setTimeout(r, 2500))]);
      if (!me) {
        B.flash('حسابك غير مفعّل أو غير مرتبط بالنظام. تواصل مع مدير النظام.', 'error');
        await B.db.auth.signOut();
        location.replace('index.html');
        return new Promise(() => {});
      }
      B.user = me;
      const lic = me.License || null;
      if (lic && lic.ok === false) {
        // expired licence: nothing clinical works until it is renewed
        s.innerHTML = `<div class="empty" style="color:#C9D6E2;max-width:520px;margin:auto">${B.icon('key')}<div class="e-title" style="color:#fff">انتهى ترخيص البرنامج</div>
          <p>انتهى الترخيص بتاريخ <b>${B.esc(lic.expiresAt || '')}</b>. بياناتك محفوظة بالكامل، وهترجع تشتغل أول ما يتجدد الترخيص.</p>
          <p>للتجديد تواصل مع مطوّر البرنامج${C.developer ? ': <b>' + B.esc(C.developer) + '</b>' : ''}.</p>
          <p style="margin-top:14px"><button class="btn" id="licOut">${B.icon('logout')}تسجيل الخروج</button></p></div>`;
        s.querySelector('#licOut').addEventListener('click', async () => { await B.db.auth.signOut(); location.replace('index.html'); });
        return new Promise(() => {});
      }
      if (screen && !B.can(screen)) {
        B.flash('ليس لديك صلاحية لفتح هذه الشاشة.', 'warn');
        location.replace(B.homeFor(me));
        return new Promise(() => {});
      }
      if (!opts.bare) renderShell(screen, opts);
      B.fillBrand();
      // the owner is working inside another clinic → always show it, with a way back
      if (me.IsSuperAdmin && me.HomeTenantID && Number(me.TenantID) !== Number(me.HomeTenantID) && !opts.bare) {
        const bar = document.createElement('div');
        bar.className = 'tenant-bar';
        bar.innerHTML = `${B.icon('building')}<span>إنت دلوقتي جوه <b>${B.esc(me.TenantName || '')}</b> — أي حاجة تعملها بتتسجل في العيادة دي</span>
          <button type="button" class="btn btn-sm">${B.icon('arrow-right')}رجوع لمركزي</button>`;
        bar.querySelector('button').addEventListener('click', async () => {
          try { await B.rpc('owner_switch_tenant', { p_tenant: null }); localStorage.removeItem(C.store('begol-tenant')); location.href = 'admin.html#tenants'; }
          catch (err) { B.toast(B.errMsg(err), 'error'); }
        });
        document.body.prepend(bar);
      }
      B.db.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_OUT') location.replace('index.html'); });
      if (lic && lic.daysLeft !== null && lic.daysLeft !== undefined && lic.daysLeft <= 14 && me.IsAdmin && !sessionStorage.getItem('begol-lic-warned')) {
        sessionStorage.setItem('begol-lic-warned', '1');
        setTimeout(() => B.toast(`الترخيص بينتهي بعد ${lic.daysLeft} يوم. تواصل مع مطوّر البرنامج للتجديد.`, 'warn'), 800);
      }
      const f = sessionStorage.getItem('begol-flash');
      if (f) { sessionStorage.removeItem('begol-flash'); const j = JSON.parse(f); setTimeout(() => B.toast(j.msg, j.type), 300); }
      return me;
    } catch (err) {
      console.error(err);
      s.innerHTML = `<div class="empty" style="color:#C9D6E2">${B.icon('wifi_off')}<div class="e-title" style="color:#fff">تعذر فتح النظام</div><p>${B.esc(err.message || B.errMsg(err))}</p><p style="margin-top:14px"><button class="btn" onclick="location.reload()">${B.icon('refresh')}إعادة المحاولة</button></p></div>`;
      return new Promise(() => {});
    } finally {
      if (B.user) {
        document.body.classList.remove('booting');
        s.classList.add('out');
        setTimeout(() => s.remove(), 300);
      }
    }
  };

  // ------------------------------------------------------------------
  // PWA: service worker + install prompt
  // ------------------------------------------------------------------
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    B.$$('[data-install]').forEach((b) => (b.hidden = false));
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    B.$$('[data-install]').forEach((b) => (b.hidden = true));
    B.toast('تم تثبيت التطبيق على الجهاز', 'success');
  });
  function wireInstall() {
    B.$$('[data-install]').forEach((b) => {
      b.hidden = !deferredPrompt;
      b.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
      });
    });
  }
  // ------------------------------------------------------------------
  // Automatic updates: the app checks GitHub for a new version when it opens,
  // when it comes back to the front and every few minutes. A new version
  // installs in the background and the page reloads by itself at a safe moment
  // (nobody typing, no window open). The doctor's visit is kept as a draft.
  // ------------------------------------------------------------------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    let lastTyping = 0, pending = false, bar = null;
    ['input', 'keydown', 'pointerdown'].forEach((ev) => document.addEventListener(ev, () => { lastTyping = Date.now(); }, { capture: true, passive: true }));
    const busy = () => {
      const a = document.activeElement;
      return (a && (a.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable]'))) ||
        !!document.querySelector('dialog[open]') || Date.now() - lastTyping < 20000;
    };
    const reloadNow = () => { try { sessionStorage.setItem('begol-updated', '1'); } catch (e) { /* ignore */ } location.reload(); };
    const tryApply = () => {
      if (!pending) return;
      if (document.visibilityState === 'hidden' || !busy()) { reloadNow(); return; }
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'update-bar';
        bar.innerHTML = `${B.icon('download')}<span>نزلت نسخة جديدة من البرنامج — هتتحدث لوحدها أول ما تخلّص.</span><button type="button" class="btn btn-sm btn-primary">حدّث دلوقتي</button>`;
        bar.querySelector('button').addEventListener('click', reloadNow);
        document.body.appendChild(bar);
      }
      setTimeout(tryApply, 5000);
    };
    try { if (sessionStorage.getItem('begol-updated')) { sessionStorage.removeItem('begol-updated'); setTimeout(() => B.toast('البرنامج اتحدّث لآخر نسخة', 'success'), 800); } } catch (e) { /* ignore */ }
    window.addEventListener('load', async () => {
      try {
        const hadController = !!navigator.serviceWorker.controller;
        const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!hadController || pending) return; // first install: nothing to refresh
          pending = true; tryApply();
        });
        const check = () => reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); else tryApply(); });
        window.addEventListener('online', check);
        setInterval(check, 3 * 60 * 1000);
      } catch (e) { console.warn('SW', e); }
    });
  }
  window.addEventListener('offline', () => B.toast('انقطع الاتصال بالإنترنت. لن يتم حفظ أي بيانات حتى يعود الاتصال.', 'warn'));
  window.addEventListener('online', () => B.toast('عاد الاتصال بالإنترنت', 'success'));
})();
