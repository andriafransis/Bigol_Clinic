(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('admin');
  const C = B.config;
  const $ = B.$, esc = B.esc;
  const data = { services: [], meds: [], users: [], roles: [], ins: [] };
  let srvFilter = 'all';

  // ------------------------------------------------------------------
  // Tabs
  // ------------------------------------------------------------------
  function switchTab(tab) {
    B.$$('#adminTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    B.$$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== tab));
    if (tab === 'audit') B.run(null, loadAudit);
    if (tab === 'monitor') B.run(null, loadMonitor);
    if (tab === 'reports' && !reportLoaded) { reportLoaded = true; B.run(null, loadReport); }
    history.replaceState(null, '', '#' + tab);
  }
  $('#adminTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab); });

  // ------------------------------------------------------------------
  // Stats
  // ------------------------------------------------------------------
  async function loadStats() {
    const today = B.today();
    const [q, visits, patients] = await Promise.all([
      B.q(B.db.from('PatientQueue').select('Price,Status').eq('VisitDate', today)),
      B.q(B.db.from('Visits').select('VisitID', { count: 'exact', head: true }).eq('VisitDate', today)),
      B.q(B.db.from('Patients').select('PatientID', { count: 'exact', head: true }).eq('IsArchived', false))
    ]);
    const revenue = q.reduce((s, r) => s + Number(r.Price || 0), 0);
    $('#adminStats').innerHTML = [
      ['ticket', q.length, 'تذاكر اليوم'], ['stethoscope', visits, 'كشوفات محفوظة اليوم'],
      ['receipt', B.money(revenue), 'رسوم اليوم'], ['users', Number(patients).toLocaleString('en-US'), 'ملف مريض']
    ].map(([i, v, l]) => `<div class="stat"><span class="avatar">${B.icon(i)}</span><div><div class="s-val">${esc(v)}</div><div class="s-lbl">${l}</div></div></div>`).join('');
  }

  // ------------------------------------------------------------------
  // Services
  // ------------------------------------------------------------------
  const PRESETS = {
    'عيادة الكشف': ['عيادة العيون العامة', 'الشبكية والجسم الزجاجي', 'القرنية وتصحيح الإبصار', 'المياه البيضاء وزراعة العدسات', 'المياه الزرقاء والجلوكوما', 'تجميل العيون والحجاج', 'عيون الأطفال والحول', 'التهابات القزحية والمناعة', 'أعصاب العيون']
      .flatMap((s) => [`كشف استشاري - ${s}`, `كشف أخصائي - ${s}`]),
    'وحدة الفحوصات': ['أشعة مقطعية على الشبكية (OCT Macula)', 'أشعة مقطعية على العصب البصري (OCT Optic Disc)', 'أشعة مقطعية للأوعية الدموية (OCT-Angiography)', 'تصوير بنتاكام للقرنية (Pentacam)', 'فحص مجال الإبصار (Visual Field)', 'موجات فوق صوتية على العين (B-Scan)', 'حساب قوة العدسة (IOL Master)', 'تصوير قاع العين بالصبغة (FFA)'],
    'وحدة الليزر': ['أرجون ليزر على الشبكية (Argon Laser PRP)', 'أرجون ليزر موضعي (Focal Argon)', 'ياج ليزر مسح محفظة خلفية (YAG Capsulotomy)', 'ياج ليزر ثقب القزحية (YAG Laser PI)', 'ليزر سلكتيف للجلوكوما (SLT)', 'تثبيت القرنية (Cross-Linking)', 'فيمتو ليزك (Femto-LASIK)'],
    'وحدة العمليات': ['إزالة مياه بيضاء وزرع عدسة بالفاكو (Phaco)', 'مياه بيضاء بالفيمتو وعدسة متعددة البؤر (FLACS)', 'زرع عدسة توريك (Toric IOL)', 'استئصال الجسم الزجاجي (Vitrectomy)', 'حقن داخل العين (Anti-VEGF)', 'ترقيع القرنية (PKP)', 'زرع عدسات ICL', 'إصلاح الحول (Strabismus)']
  };

  $('#srvCategory').innerHTML = C.departments.map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');
  $('#srvFilter').innerHTML = `<button type="button" data-f="all" class="active">الكل</button>` + C.departments.map((d) => `<button type="button" data-f="${esc(d.id)}">${esc(d.label)}</button>`).join('');

  function onSrvCategory() {
    const cat = $('#srvCategory').value;
    B.$$('.cat-clinic').forEach((e) => (e.hidden = cat !== 'عيادة الكشف'));
    B.$$('.cat-eye').forEach((e) => (e.hidden = !(cat === 'وحدة الفحوصات' || cat === 'وحدة الليزر')));
    B.$$('.cat-surgery').forEach((e) => (e.hidden = cat !== 'وحدة العمليات'));
    $('#srvPresets').innerHTML = (PRESETS[cat] || []).map((v) => `<option value="${esc(v)}">`).join('');
  }
  $('#srvCategory').addEventListener('change', onSrvCategory);
  $('#btnDouble').addEventListener('click', () => { const s = +$('#srvSingle').value || 0; if (s) $('#srvBoth').value = s * 2; });

  async function loadServices() {
    data.services = await B.q(B.db.from('ClinicServices').select('*').order('Category').order('ServiceName'));
    renderServices();
  }
  function priceCell(s) {
    if (s.Category === 'عيادة الكشف') return `<b class="num">${B.money(s.Price)}</b><div class="small muted">استشارة <span class="num">${B.money(s.FollowupPrice)}</span> خلال ${esc(s.FollowupDays || 14)} يوم</div>`;
    if (s.Category === 'وحدة العمليات') return `<b class="num">${B.money(s.Price)}</b>`;
    return `<span class="chip chip-od">عين <span class="num">${B.money(s.PriceSingle || s.Price)}</span></span> <span class="chip chip-ou">عينين <span class="num">${B.money(s.PriceBoth || (s.PriceSingle || s.Price) * 2)}</span></span>`;
  }
  function renderServices() {
    const list = data.services.filter((s) => srvFilter === 'all' || s.Category === srvFilter);
    $('#srvTable tbody').innerHTML = list.length ? list.map((s) => `<tr>
      <td data-label="الخدمة" class="strong">${esc(s.ServiceName)}</td>
      <td data-label="القسم">${esc((C.departments.find((d) => d.id === s.Category) || {}).label || s.Category)}</td>
      <td data-label="التسعير">${priceCell(s)}</td>
      <td data-label="الحالة">${s.IsActive === false ? '<span class="chip">موقوفة</span>' : '<span class="chip chip-green">متاحة</span>'}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-srv="${s.ServiceID}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : `<tr><td colspan="5"><div class="empty">${B.icon('receipt')}<div class="e-title">لا توجد خدمات في هذا القسم</div><p>أضف أول خدمة من النموذج.</p></div></td></tr>`;
  }
  $('#srvFilter').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    srvFilter = b.dataset.f;
    B.$$('#srvFilter button').forEach((x) => x.classList.toggle('active', x === b));
    renderServices();
  });
  function resetSrv() {
    $('#srvForm').reset(); $('#srvId').value = ''; $('#srvFollowDays').value = 14; $('#srvActive').checked = true;
    $('#srvFormTitle').textContent = 'خدمة جديدة'; $('#srvDelete').hidden = true;
    if (srvFilter !== 'all') $('#srvCategory').value = srvFilter;
    onSrvCategory();
  }
  $('#srvTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-srv]'); if (!b) return;
    const s = data.services.find((x) => String(x.ServiceID) === b.dataset.editSrv); if (!s) return;
    $('#srvId').value = s.ServiceID; $('#srvCategory').value = s.Category; onSrvCategory();
    $('#srvName').value = s.ServiceName; $('#srvPrice').value = s.Price || 0; $('#srvFollowPrice').value = s.FollowupPrice || 0;
    $('#srvFollowDays').value = s.FollowupDays || 14; $('#srvSingle').value = s.PriceSingle || s.Price || 0;
    $('#srvBoth').value = s.PriceBoth || 0; $('#srvSurgPrice').value = s.Price || 0; $('#srvActive').checked = s.IsActive !== false;
    $('#srvFormTitle').textContent = 'تعديل خدمة'; $('#srvDelete').hidden = false;
    if (window.matchMedia('(max-width:1180px)').matches) $('#srvForm').scrollIntoView({ behavior: 'smooth' });
  });
  $('#srvForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const cat = $('#srvCategory').value, name = $('#srvName').value.trim();
      if (!name) throw new Error('اكتب اسم الخدمة');
      const n = (id) => Number($('#' + id).value || 0);
      const row = { Category: cat, ServiceName: name, IsActive: $('#srvActive').checked, EyeSide: 'عام' };
      if (cat === 'عيادة الكشف') Object.assign(row, { Price: n('srvPrice'), FollowupPrice: n('srvFollowPrice'), FollowupDays: n('srvFollowDays') || 14, PriceSingle: 0, PriceBoth: 0 });
      else if (cat === 'وحدة العمليات') Object.assign(row, { Price: n('srvSurgPrice'), PriceSingle: 0, PriceBoth: 0 });
      else Object.assign(row, { Price: n('srvSingle'), PriceSingle: n('srvSingle'), PriceBoth: n('srvBoth') || n('srvSingle') * 2 });
      const id = $('#srvId').value;
      if (id) await B.q(B.db.from('ClinicServices').update(row).eq('ServiceID', +id));
      else await B.q(B.db.from('ClinicServices').insert(row));
      B.toast('تم حفظ الخدمة', 'success');
      resetSrv(); await loadServices();
    });
  });
  $('#srvDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف هذه الخدمة نهائياً؟ يُفضَّل إيقافها بدلاً من حذفها للحفاظ على السجلات.', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from('ClinicServices').delete().eq('ServiceID', +$('#srvId').value)); resetSrv(); await loadServices(); }, 'تم حذف الخدمة');
  });

  // ------------------------------------------------------------------
  // Medications
  // ------------------------------------------------------------------
  async function loadMeds() { data.meds = await B.q(B.db.from('Medications').select('*').order('TradeName')); renderMeds(); }
  function renderMeds() {
    const t = $('#medSearch').value.trim().toLowerCase();
    const list = data.meds.filter((m) => !t || `${m.TradeName} ${m.Category || ''}`.toLowerCase().includes(t));
    $('#medTable tbody').innerHTML = list.length ? list.map((m) => `<tr>
      <td data-label="الدواء"><b class="ltr">${esc(m.TradeName)}</b>${m.IsActive === false ? ' <span class="chip">موقوف</span>' : ''}</td>
      <td data-label="التصنيف">${esc(m.Category || '—')}</td><td data-label="الجرعة">${esc(m.DefaultDose || '—')}</td><td data-label="التعليمات">${esc(m.Instructions || '—')}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-med="${m.MedicationID}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : `<tr><td colspan="5"><div class="empty">${B.icon('pill')}<div class="e-title">لا توجد أدوية</div><p>الأدوية المضافة هنا تظهر للأطباء كاقتراحات في الروشتة.</p></div></td></tr>`;
  }
  $('#medSearch').addEventListener('input', B.debounce(renderMeds, 150));
  function resetMed() { $('#medForm').reset(); $('#medId').value = ''; $('#medActive').checked = true; $('#medFormTitle').textContent = 'دواء جديد'; $('#medDelete').hidden = true; }
  $('#medTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-med]'); if (!b) return;
    const m = data.meds.find((x) => String(x.MedicationID) === b.dataset.editMed); if (!m) return;
    $('#medId').value = m.MedicationID; $('#medTrade').value = m.TradeName; $('#medCat').value = m.Category || '';
    $('#medDoseDef').value = m.DefaultDose || ''; $('#medInstr').value = m.Instructions || ''; $('#medActive').checked = m.IsActive !== false;
    $('#medFormTitle').textContent = 'تعديل دواء'; $('#medDelete').hidden = false;
  });
  $('#medForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const row = { TradeName: $('#medTrade').value.trim(), Category: $('#medCat').value.trim() || null, DefaultDose: $('#medDoseDef').value.trim() || null, Instructions: $('#medInstr').value.trim() || null, IsActive: $('#medActive').checked };
      if (!row.TradeName) throw new Error('اكتب اسم الدواء');
      const id = $('#medId').value;
      if (id) await B.q(B.db.from('Medications').update(row).eq('MedicationID', +id)); else await B.q(B.db.from('Medications').insert(row));
      B.toast('تم حفظ الدواء', 'success'); resetMed(); await loadMeds();
    });
  });
  $('#medDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف هذا الدواء من القائمة؟', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from('Medications').delete().eq('MedicationID', +$('#medId').value)); resetMed(); await loadMeds(); }, 'تم حذف الدواء');
  });

  // ------------------------------------------------------------------
  // Users
  // ------------------------------------------------------------------
  const ROLE_SCREENS = { Consultant: ['doctor'], Specialist: ['doctor'], Resident: ['doctor', 'dilation'], Reception: ['reception'], CallCenter: ['callcenter'], CallCenterSupervisor: ['callcenter', 'callcenter_admin'], Dilation: ['dilation'], Kiosk: ['kiosk'], Admin: ['admin', 'reception', 'doctor', 'callcenter', 'dilation'] };
  const isDoctorRole = (r) => ['Consultant', 'Specialist', 'Resident'].includes(r);
  function setScreens(list) { B.$$('#screensBox input').forEach((i) => (i.checked = list.includes(i.value))); }
  $('#uRole').addEventListener('change', () => { setScreens(ROLE_SCREENS[$('#uRole').value] || []); $('#scopeBox').hidden = !isDoctorRole($('#uRole').value); });

  async function loadUsers() {
    const [users, roles] = await Promise.all([
      B.q(B.db.from('Users').select('*').order('FullName')),
      B.q(B.db.from('Roles').select('RoleID,RoleName'))
    ]);
    data.users = users; data.roles = roles;
    renderUsers();
  }
  const roleName = (u) => (data.roles.find((r) => r.RoleID === u.RoleID) || {}).RoleName || '';
  const SCREEN_LABEL = { ...Object.fromEntries(B.SCREENS.map((s) => [s.id, s.label])), callcenter_admin: 'جداول العيادات' };
  function renderUsers() {
    $('#userTable tbody').innerHTML = data.users.map((u) => `<tr>
      <td data-label="المستخدم"><div class="row" style="flex-wrap:nowrap"><span class="avatar">${esc(B.initials(u.FullName))}</span><div><b>${esc(u.FullName)}</b>${u.IsSuperAdmin ? ' <span class="chip chip-ink">مالك النظام</span>' : ''}<div class="small muted ltr">${esc(u.Username)}</div></div></div></td>
      <td data-label="الدور"><span class="chip chip-iris">${esc(B.roleLabel(roleName(u)))}</span>${u.Notes ? `<div class="small muted">${esc(u.Notes)}</div>` : ''}</td>
      <td data-label="الشاشات"><div class="row" style="gap:4px">${String(u.AllowedScreens || '').split(',').filter(Boolean).map((s) => `<span class="chip">${esc(SCREEN_LABEL[s.trim()] || s)}</span>`).join('')}</div></td>
      <td data-label="الدخول">${u.IsActive === false ? '<span class="chip chip-red">موقوف</span>' : u.AuthUserId ? '<span class="chip chip-green">مفعّل</span>' : '<span class="chip chip-amber">بدون كلمة مرور</span>'}</td>
      <td class="actions">${u.IsSuperAdmin && !me.IsSuperAdmin ? '<span class="small muted">محمي</span>' : `<button class="btn btn-sm" data-edit-user="${u.UserID}">${B.icon('edit')}تعديل</button>`}</td></tr>`).join('');
  }
  function resetUser() {
    $('#userForm').reset(); $('#userId').value = ''; $('#uActive').checked = true;
    $('#userFormTitle').textContent = 'مستخدم جديد'; $('#userDelete').hidden = true;
    $('#uPasswordLbl').innerHTML = 'كلمة المرور<span class="req">*</span>'; $('#uPassword').placeholder = '6 أحرف على الأقل';
    $('#uRole').dispatchEvent(new Event('change'));
  }
  $('#userTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-user]'); if (!b) return;
    const u = data.users.find((x) => String(x.UserID) === b.dataset.editUser); if (!u) return;
    $('#userId').value = u.UserID; $('#uUsername').value = u.Username; $('#uFullName').value = u.FullName;
    $('#uPassword').value = ''; $('#uPassword').placeholder = u.AuthUserId ? 'اتركها فارغة لعدم التغيير' : 'مطلوبة لتفعيل الدخول';
    $('#uPasswordLbl').textContent = u.AuthUserId ? 'كلمة مرور جديدة' : 'كلمة المرور';
    $('#uRole').value = roleName(u) || 'Reception'; $('#scopeBox').hidden = !isDoctorRole($('#uRole').value);
    $('#uScope').value = u.DoctorScope || 'كشوفات وفحوصات'; $('#uTitle').value = u.Notes || '';
    const scr = String(u.AllowedScreens || '').toLowerCase();
    setScreens(scr === 'all' ? ['admin', 'reception', 'doctor', 'callcenter', 'dilation'] : scr.split(',').map((s) => s.trim()));
    $('#uActive').checked = u.IsActive !== false;
    $('#userFormTitle').textContent = 'تعديل مستخدم'; $('#userDelete').hidden = u.UserID === me.UserID;
  });
  $('#userForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const screens = B.$$('#screensBox input:checked').map((i) => i.value);
      if (!screens.length) throw new Error('اختر شاشة واحدة على الأقل');
      await B.rpc('admin_save_user', {
        p_user_id: +$('#userId').value || 0, p_username: $('#uUsername').value.trim(), p_full_name: $('#uFullName').value.trim(),
        p_role_name: $('#uRole').value, p_doctor_scope: isDoctorRole($('#uRole').value) ? $('#uScope').value : null,
        p_title: $('#uTitle').value.trim() || null, p_allowed_screens: screens.join(','), p_password: $('#uPassword').value || null,
        p_is_active: $('#uActive').checked
      });
      B.toast('تم حفظ المستخدم', 'success'); resetUser(); await loadUsers();
    });
  });
  $('#userDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف هذا المستخدم نهائياً؟ لإيقافه مؤقتاً ألغِ "الحساب مفعّل" بدلاً من الحذف.', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.rpc('admin_delete_user', { p_user_id: +$('#userId').value }); resetUser(); await loadUsers(); }, 'تم حذف المستخدم');
  });

  // ------------------------------------------------------------------
  // Insurance
  // ------------------------------------------------------------------
  async function loadIns() { data.ins = await B.q(B.db.from('MasterInsurance').select('*').order('NameAr')); renderIns(); }
  function renderIns() {
    $('#insTable tbody').innerHTML = data.ins.length ? data.ins.map((c) => `<tr>
      <td data-label="الجهة"><b>${esc(c.NameAr)}</b>${c.NameEn ? `<div class="small muted ltr">${esc(c.NameEn)}</div>` : ''}</td>
      <td data-label="نسبة التحمل"><span class="chip chip-amber num">${esc(c.DefaultCopay || '—')}</span></td>
      <td data-label="الشروط" class="small">${esc(c.Notes || '—')}</td>
      <td data-label="الحالة">${c.IsActive === false ? '<span class="chip">موقوف</span>' : '<span class="chip chip-green">سارٍ</span>'}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-ins="${c.Id}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : `<tr><td colspan="5"><div class="empty">${B.icon('building')}<div class="e-title">لا توجد جهات تأمين</div></div></td></tr>`;
  }
  function resetIns() { $('#insForm').reset(); $('#insId').value = ''; $('#insCopay').value = '10%'; $('#insActive').checked = true; $('#insFormTitle').textContent = 'جهة تأمين جديدة'; $('#insDelete').hidden = true; }
  $('#insTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-ins]'); if (!b) return;
    const c = data.ins.find((x) => String(x.Id) === b.dataset.editIns); if (!c) return;
    $('#insId').value = c.Id; $('#insNameAr').value = c.NameAr; $('#insNameEn').value = c.NameEn || '';
    $('#insCopay').value = c.DefaultCopay || ''; $('#insNotes').value = c.Notes || ''; $('#insActive').checked = c.IsActive !== false;
    $('#insFormTitle').textContent = 'تعديل جهة تأمين'; $('#insDelete').hidden = false;
  });
  $('#insForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const copay = $('#insCopay').value.trim();
      if (copay && !/^\d{1,3}(\.\d+)?\s*%?$/.test(copay)) throw new Error('نسبة التحمل يجب أن تكون رقماً مثل 10%');
      const row = { NameAr: $('#insNameAr').value.trim(), NameEn: $('#insNameEn').value.trim() || null, DefaultCopay: copay ? copay.replace(/\s/g, '').replace(/^(\d+(\.\d+)?)$/, '$1%') : null, Notes: $('#insNotes').value.trim() || null, IsActive: $('#insActive').checked };
      if (!row.NameAr) throw new Error('اكتب اسم الجهة');
      const id = $('#insId').value;
      if (id) await B.q(B.db.from('MasterInsurance').update(row).eq('Id', +id)); else await B.q(B.db.from('MasterInsurance').insert(row));
      B.toast('تم حفظ جهة التأمين', 'success'); resetIns(); await loadIns();
    });
  });
  $('#insDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف جهة التأمين؟', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from('MasterInsurance').delete().eq('Id', +$('#insId').value)); resetIns(); await loadIns(); }, 'تم الحذف');
  });

  // ------------------------------------------------------------------
  // Merge
  // ------------------------------------------------------------------
  async function preview(inputId, boxId) {
    const id = parseInt($('#' + inputId).value, 10);
    const box = $('#' + boxId);
    if (!id) { box.innerHTML = ''; return null; }
    const p = await B.q(B.db.from('Patients').select('PatientID,FullName,Mobile1,NationalID,Age,PhotoData,IsArchived').eq('PatientID', id).maybeSingle());
    if (!p) { box.innerHTML = `<div class="callout danger">لا يوجد ملف بهذا الرقم</div>`; return null; }
    const [tickets, visits] = await Promise.all([
      B.q(B.db.from('PatientQueue').select('QueueID', { count: 'exact', head: true }).eq('PatientID', id)),
      B.q(B.db.from('Visits').select('VisitID', { count: 'exact', head: true }).eq('PatientID', id))
    ]);
    box.innerHTML = `<div class="row" style="flex-wrap:nowrap">${B.avatarHtml(p.FullName, p.PhotoData, 'lg')}<div>
      <div class="strong">${esc(p.FullName)}</div><div class="small muted"><span class="num">${esc(p.Mobile1 || '—')}</span> • <span class="num">${esc(p.NationalID || 'بدون رقم قومي')}</span></div>
      <div class="row" style="gap:4px;margin-top:4px"><span class="chip">${tickets} تذكرة</span><span class="chip">${visits} كشف</span>${p.IsArchived ? '<span class="chip chip-red">مؤرشف</span>' : ''}</div></div></div>`;
    return p;
  }
  $('#mMaster').addEventListener('input', B.debounce(() => B.run(null, () => preview('mMaster', 'mMasterPreview')), 400));
  $('#mDup').addEventListener('input', B.debounce(() => B.run(null, () => preview('mDup', 'mDupPreview')), 400));
  $('#btnMerge').addEventListener('click', async (e) => {
    const m = +$('#mMaster').value, d = +$('#mDup').value;
    if (!m || !d || m === d) { B.toast('اكتب رقمي ملفين مختلفين', 'warn'); return; }
    if (!(await B.confirm(`سيتم نقل كل سجلات الملف ${d} إلى الملف ${m} وأرشفة الملف ${d}.\nلا يمكن التراجع عن هذه العملية.`, { title: 'تأكيد الدمج', danger: true, okText: 'دمج الملفين' }))) return;
    B.run(e.currentTarget, async () => {
      const r = await B.rpc('merge_patients', { p_master: m, p_duplicate: d });
      B.toast(`تم الدمج: ${r.queue || 0} تذكرة، ${r.visits || 0} كشف، ${r.attachments || 0} مرفق`, 'success');
      $('#mMaster').value = ''; $('#mDup').value = ''; $('#mMasterPreview').innerHTML = ''; $('#mDupPreview').innerHTML = '';
    });
  });

  // ------------------------------------------------------------------
  // Reports
  // ------------------------------------------------------------------
  let reportLoaded = false, lastReport = null;
  function setRange(kind) {
    const today = B.today();
    const d = new Date(today + 'T12:00:00');
    let from = today;
    if (kind === 'week') { d.setDate(d.getDate() - 6); from = d.toISOString().slice(0, 10); }
    if (kind === 'month') from = today.slice(0, 8) + '01';
    $('#rFrom').value = from; $('#rTo').value = today;
    B.$$('#rQuick button').forEach((b) => b.classList.toggle('active', b.dataset.range === kind));
  }
  setRange('today');
  $('#rQuick').addEventListener('click', (e) => { const b = e.target.closest('[data-range]'); if (b) { setRange(b.dataset.range); B.run(null, loadReport); } });
  $('#btnReport').addEventListener('click', (e) => B.run(e.currentTarget, loadReport));

  async function loadReport() {
    const from = $('#rFrom').value, to = $('#rTo').value;
    if (!from || !to || from > to) throw new Error('اختر فترة صحيحة');
    const [tickets, visits, invoices] = await Promise.all([
      B.q(B.db.from('PatientQueue').select('QueueID,Department,ServiceType,DoctorName,Price,Status,VisitDate,InvoiceID').gte('VisitDate', from).lte('VisitDate', to).limit(20000)),
      B.q(B.db.from('Visits').select('VisitID,DoctorName,Department').gte('VisitDate', from).lte('VisitDate', to).limit(20000)),
      B.q(B.db.from('Invoices').select('InvoiceID,Amount,PaymentMethod,InsuranceCompany,PatientShare,InsuranceShare,IsCancelled')
        .gte('CreatedDate', from + 'T00:00:00+02:00').lte('CreatedDate', to + 'T23:59:59+02:00').limit(20000))
    ]);
    const sum = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
    const group = (arr, key) => arr.reduce((m, x) => { const k = key(x) || '—'; (m[k] = m[k] || []).push(x); return m; }, {});
    const inv = invoices.filter((i) => !i.IsCancelled);
    const total = sum(tickets, (t) => t.Price);
    const patientPart = sum(inv, (i) => i.PatientShare ?? i.Amount);
    const days = Math.round((new Date(to) - new Date(from)) / 864e5) + 1;
    $('#rStats').innerHTML = [
      ['ticket', tickets.length, 'تذكرة'], ['stethoscope', visits.length, 'كشف محفوظ'],
      ['receipt', B.money(total), 'إجمالي الرسوم'], ['users', B.money(patientPart), 'المحصّل من المرضى']
    ].map(([i, v, l]) => `<div class="stat"><span class="avatar">${B.icon(i)}</span><div><div class="s-val">${esc(v)}</div><div class="s-lbl">${l}</div></div></div>`).join('');

    const deptRows = Object.entries(group(tickets, (t) => t.Department)).sort((a, b) => b[1].length - a[1].length);
    const invById = Object.fromEntries(inv.map((i) => [i.InvoiceID, i]));
    $('#rByDept tbody').innerHTML = deptRows.map(([k, list]) => `<tr><td data-label="القسم" class="strong">${esc((C.departments.find((d) => d.id === k) || {}).label || k)}</td>
      <td data-label="تذاكر"><span class="num">${list.length}</span></td><td data-label="الرسوم"><span class="num">${B.money(sum(list, (t) => t.Price))}</span></td>
      <td data-label="نصيب المرضى"><span class="num">${B.money(sum(list, (t) => (invById[t.InvoiceID] || {}).PatientShare ?? t.Price))}</span></td></tr>`).join('') || emptyRow(4);

    const visitsByDoc = group(visits, (v) => v.DoctorName);
    const docRows = Object.entries(group(tickets, (t) => t.DoctorName || 'عيادة عامة')).sort((a, b) => b[1].length - a[1].length);
    $('#rByDoc tbody').innerHTML = docRows.map(([k, list]) => `<tr><td data-label="الطبيب" class="strong">${esc(k)}</td>
      <td data-label="تذاكر"><span class="num">${list.length}</span></td><td data-label="كشوفات محفوظة"><span class="num">${(visitsByDoc[k] || []).length}</span></td>
      <td data-label="الرسوم"><span class="num">${B.money(sum(list, (t) => t.Price))}</span></td></tr>`).join('') || emptyRow(4);

    const srvRows = Object.entries(group(tickets, (t) => t.ServiceType)).sort((a, b) => b[1].length - a[1].length).slice(0, 15);
    $('#rBySrv tbody').innerHTML = srvRows.map(([k, list]) => `<tr><td data-label="الخدمة">${esc(k)}</td><td data-label="العدد"><span class="num">${list.length}</span></td>
      <td data-label="الرسوم"><span class="num">${B.money(sum(list, (t) => t.Price))}</span></td></tr>`).join('') || emptyRow(3);

    const payRows = Object.entries(group(inv, (i) => i.PaymentMethod === 'تأمين' ? 'تأمين — ' + (i.InsuranceCompany || 'غير محدد') : 'نقدي'))
      .sort((a, b) => sum(b[1], (i) => i.Amount) - sum(a[1], (i) => i.Amount));
    $('#rByPay tbody').innerHTML = payRows.map(([k, list]) => `<tr><td data-label="طريقة الدفع / الجهة" class="strong">${esc(k)}</td>
      <td data-label="فواتير"><span class="num">${list.length}</span></td><td data-label="الإجمالي"><span class="num">${B.money(sum(list, (i) => i.Amount))}</span></td>
      <td data-label="على الجهة"><span class="num">${B.money(sum(list, (i) => i.InsuranceShare))}</span></td></tr>`).join('') || emptyRow(4);
    lastReport = { from, to, days };
  }
  const emptyRow = (n) => `<tr><td colspan="${n}" class="muted" style="text-align:center;padding:18px">لا توجد بيانات في هذه الفترة</td></tr>`;

  $('#btnReportPrint').addEventListener('click', () => {
    if (!lastReport) { B.toast('اعرض التقرير أولاً', 'warn'); return; }
    const t = (id) => `<table>${$('#' + id).innerHTML}</table>`;
    B.print(`${B.letterhead('تقرير النشاط', 'ACTIVITY REPORT')}
      <div class="meta"><div><b>من:</b> ${B.fmtDate(lastReport.from)}</div><div><b>إلى:</b> ${B.fmtDate(lastReport.to)}</div></div>
      <div class="box">${B.$$('#rStats .stat').map((s) => `<b>${esc(s.querySelector('.s-lbl').textContent)}:</b> ${esc(s.querySelector('.s-val').textContent)}`).join(' &nbsp; | &nbsp; ')}</div>
      <h4>حسب القسم</h4>${t('rByDept')}<h4>حسب الطبيب</h4>${t('rByDoc')}<h4>أكثر الخدمات</h4>${t('rBySrv')}<h4>نقدي وتأمين</h4>${t('rByPay')}
      <div class="foot">طُبع بواسطة ${esc(me.FullName)} — ${B.fmtDateTime(new Date())}</div>`, { title: 'تقرير النشاط' });
  });

  // ------------------------------------------------------------------
  // Doctors monitor: what is in front of every doctor right now
  // ------------------------------------------------------------------
  async function loadMonitor() {
    const today = B.today();
    const [docs, q, v] = await Promise.all([
      B.rpc('list_doctors').catch(() => []),
      B.q(B.db.from('PatientQueue').select('QueueID,QueueNumber,PatientID,Department,DoctorName,ServiceType,Status,CalledAt,ArrivedTime').eq('VisitDate', today).order('QueueNumber')),
      B.q(B.db.from('Visits').select('VisitID,PatientID,DoctorName,Department,Diagnosis,ProcedureName,CreatedAt').eq('VisitDate', today).order('CreatedAt', { ascending: false }))
    ]);
    await B.attachPatients(q, 'PatientID,FullName');
    await B.attachPatients(v, 'PatientID,FullName');
    const names = [...new Set([...(docs || []).map((d) => d.FullName), ...q.map((r) => r.DoctorName).filter(Boolean)])];
    const cards = names.map((n) => {
      const d = (docs || []).find((x) => x.FullName === n) || {};
      const mine = q.filter((r) => r.DoctorName === n);
      const waiting = mine.filter((r) => r.Status !== 'Finished');
      const current = waiting.filter((r) => r.CalledAt).sort((a, b) => new Date(b.CalledAt) - new Date(a.CalledAt))[0];
      const visits = v.filter((x) => x.DoctorName === n);
      return { n, d, waiting, current, visits, done: mine.length - waiting.length };
    });
    const general = q.filter((r) => !r.DoctorName && r.Status !== 'Finished');
    $('#monitorGrid').innerHTML = (cards.length ? cards.map((c) => `
      <div class="panel">
        <div class="panel-head"><div class="row" style="gap:10px;flex-wrap:nowrap">
          <span class="avatar">${esc(B.initials(c.n))}</span>
          <div><div class="panel-title">د. ${esc(c.n)}</div><div class="small muted">${esc(B.roleLabel ? B.roleLabel(c.d.RoleName) : (c.d.RoleName || ''))}${c.d.Title ? ' • ' + esc(c.d.Title) : ''}</div></div></div>
          <a class="btn btn-sm" href="doctor.html?as=${encodeURIComponent(c.n)}">${B.icon('eye')}شاشته</a>
        </div>
        <div class="panel-body stack" style="gap:10px">
          <div class="row" style="gap:8px">
            <span class="chip chip-amber">${c.waiting.length} منتظر</span>
            <span class="chip chip-green">${c.done} تم</span>
            <span class="chip">${c.visits.length} كشف محفوظ</span>
          </div>
          <div class="callout ${c.current ? 'info' : ''}">${c.current
            ? `<b>قدامه دلوقتي:</b> رقم ${c.current.QueueNumber} — ${esc(c.current.patient.FullName)}<br><span class="small muted">${esc(c.current.ServiceType || c.current.Department)} • نودي ${B.fmtTime(c.current.CalledAt)}</span>`
            : '<span class="muted">مفيش مريض متنادي حالياً</span>'}</div>
          ${c.waiting.length ? `<div class="small"><b>المنتظرين:</b> ${c.waiting.slice(0, 8).map((r) => `${r.QueueNumber} ${esc(String(r.patient.FullName).split(' ')[0])}`).join('، ')}</div>` : ''}
          ${c.visits.length ? `<div class="small"><b>آخر كشف:</b> ${esc(c.visits[0].patient.FullName)} — ${esc(c.visits[0].Diagnosis || c.visits[0].ProcedureName || 'بدون تشخيص')} <span class="muted">(${B.fmtTime(c.visits[0].CreatedAt)})</span></div>` : ''}
        </div>
      </div>`).join('') : `<div class="empty"><div class="e-title">لا يوجد أطباء</div>أضف الأطباء من تبويب المستخدمين بدور استشاري أو أخصائي.</div>`)
      + (general.length ? `<div class="panel"><div class="panel-head"><div class="panel-title">${B.icon('users')}عيادة عامة (بدون طبيب محدد)</div></div>
        <div class="panel-body small">${general.map((r) => `${r.QueueNumber} ${esc(r.patient.FullName)} <span class="muted">(${esc(r.Department)})</span>`).join('<br>')}</div></div>` : '');
  }
  $('#btnMonitor').addEventListener('click', () => B.run(null, loadMonitor));
  B.live('PatientQueue', () => { if (!$('[data-pane="monitor"]').hidden) loadMonitor().catch(() => {}); }, 20000);

  // ------------------------------------------------------------------
  // Audit
  // ------------------------------------------------------------------
  const ACTIONS = { TICKET: 'قطع تذكرة', VISIT_SAVE: 'حفظ كشف', VISIT_EDIT: 'تعديل كشف', PATIENT_MERGE: 'دمج ملفات', USER_SAVE: 'حفظ مستخدم', USER_DELETE: 'حذف مستخدم', SETTINGS_SAVE: 'تعديل هوية المركز' };
  async function loadAudit() {
    const rows = await B.q(B.db.from('SystemAuditLogs').select('*').order('LogDateTime', { ascending: false }).limit(200));
    $('#auditTable tbody').innerHTML = rows.length ? rows.map((r) => `<tr>
      <td data-label="الوقت" class="small">${B.fmtDateTime(r.LogDateTime)}</td><td data-label="المستخدم">${esc(r.UserName || '')}<div class="small muted">${esc(B.roleLabel(r.UserRole))}</div></td>
      <td data-label="العملية"><span class="chip chip-iris">${esc(ACTIONS[r.ActionType] || r.ActionType)}</span></td>
      <td data-label="التفاصيل" class="small">${esc(r.ActionDetails || '')}</td><td data-label="الملف">${r.PatientId ? `<span class="num">${r.PatientId}</span>` : '—'}</td></tr>`).join('')
      : `<tr><td colspan="5"><div class="empty">${B.icon('activity')}<div class="e-title">لا توجد عمليات مسجلة بعد</div></div></td></tr>`;
  }
  $('#btnAudit').addEventListener('click', () => B.run(null, loadAudit));

  // ------------------------------------------------------------------
  // Center identity (owner only)
  // ------------------------------------------------------------------
  const PRESETS_COLORS = [
    ['#0E7C86', '#0B2239', 'تركواز وكحلي'], ['#2563A8', '#0F1F3A', 'أزرق طبي'], ['#1F8A52', '#0E2A20', 'أخضر'],
    ['#7A2E4A', '#2A0F1C', 'نبيتي'], ['#B26B00', '#2B1D0A', 'ذهبي'], ['#5B3FA0', '#1B1238', 'بنفسجي هادئ']
  ];
  let brandLogo = '', brandTheme = 'light';
  function initBrand() {
    $('#bDepts').innerHTML = C.departments.map((d, i) =>
      `<div class="field"><label for="bDept${i}">اسم قسم: ${esc(B.DEFAULTS.deptLabels[d.id] || d.id)}</label><input class="input" id="bDept${i}" data-dept="${esc(d.id)}"></div>`).join('');
    $('#bPresets').innerHTML = PRESETS_COLORS.map(([p, sdb, n]) =>
      `<button type="button" class="chip" data-preset="${p}|${sdb}" title="${n}" style="padding:4px 10px;cursor:pointer;border:1px solid var(--line)">
        <span class="dot" style="background:${p};width:14px;height:14px"></span><span class="dot" style="background:${sdb};width:14px;height:14px"></span>${n}</button>`).join('');
    fillBrandForm(C);
    B.decorate($('[data-pane="brand"]'));
  }
  function fillBrandForm(c) {
    const set = (id, v) => ($('#' + id).value = v ?? '');
    set('bClinic', c.clinicName); set('bClinicEn', c.clinicNameEn); set('bSystem', c.systemName); set('bSystemEn', c.systemNameEn);
    set('bPhone', c.phone); set('bAddress', c.address); set('bFooter', c.ticketFooter); set('bDev', c.developer);
    set('bPrimary', c.primaryColor); set('bPrimaryHex', c.primaryColor); set('bSidebar', c.sidebarColor); set('bSidebarHex', c.sidebarColor);
    set('bSlotStart', c.slotStart); set('bSlotEnd', c.slotEnd); set('bSlotStep', c.slotStep); set('bCurrency', c.currency);
    set('bCounters', (c.counters || []).join('، '));
    set('bDilDefault', (c.dilationMinutes || {}).default); set('bDilCyclo', (c.dilationMinutes || {}).cyclo);
    B.$$('#bDepts input').forEach((i) => {
      const d = C.departments.find((x) => x.id === i.dataset.dept);
      i.value = (c.deptLabels && c.deptLabels[i.dataset.dept]) || (d ? d.label : '');
    });
    brandTheme = c.theme || 'light';
    B.$$('#bTheme [data-theme-opt]').forEach((b) => b.classList.toggle('active', b.dataset.themeOpt === brandTheme));
    set('bTvRepeat', String(c.tvRepeat || 2)); set('bTvVoice', c.tvVoice === false ? '0' : '1'); set('bTvTicker', c.tvTicker);
    set('bPaper', c.printPaper === 'A5' ? 'A5' : 'A4'); set('bHeaderLine', c.printHeaderLine); set('bPrintFooter', c.printFooter);
    $('#bPrintLogo').checked = c.printShowLogo !== false; $('#bPrintSign').checked = c.printSignature !== false;
    $('#bPreprinted').checked = !!c.printPreprinted; set('bTopSpace', c.printTopSpace ?? 40);
    $('#bTopSpaceWrap').hidden = !c.printPreprinted;
    set('bTicketWidth', String(+c.ticketWidth === 58 ? 58 : 80)); set('bTicketNote', c.ticketNote);
    $('#bTicketLogo').checked = c.ticketShowLogo !== false;
    brandLogo = c.logo || '';
    renderBrandPreview();
  }
  function collectBrand() {
    const v = (id) => $('#' + id).value.trim();
    if (!v('bClinic') || !v('bSystem')) throw new Error('اسم المركز واسم النظام مطلوبان');
    const hex = (x, d) => (/^#[0-9a-f]{6}$/i.test(x) ? x : d);
    const deptLabels = {};
    B.$$('#bDepts input').forEach((i) => { if (i.value.trim()) deptLabels[i.dataset.dept] = i.value.trim(); });
    return {
      clinicName: v('bClinic'), clinicNameEn: v('bClinicEn'), systemName: v('bSystem'), systemNameEn: v('bSystemEn'),
      phone: v('bPhone'), address: v('bAddress'), ticketFooter: v('bFooter'), developer: v('bDev'), logo: brandLogo,
      primaryColor: hex(v('bPrimaryHex'), B.DEFAULTS.primaryColor), sidebarColor: hex(v('bSidebarHex'), B.DEFAULTS.sidebarColor),
      slotStart: v('bSlotStart') || '16:00', slotEnd: v('bSlotEnd') || '22:00', slotStep: Math.max(5, +v('bSlotStep') || 20),
      currency: v('bCurrency') || 'ج.م',
      counters: v('bCounters').split(/[,،]/).map((x) => x.trim()).filter(Boolean),
      dilationMinutes: { default: Math.max(1, +v('bDilDefault') || 15), cyclo: Math.max(1, +v('bDilCyclo') || 45) },
      deptLabels,
      theme: brandTheme,
      tvRepeat: +v('bTvRepeat') || 2, tvVoice: v('bTvVoice') !== '0', tvTicker: v('bTvTicker'),
      printPaper: v('bPaper') === 'A5' ? 'A5' : 'A4', printHeaderLine: v('bHeaderLine'), printFooter: v('bPrintFooter'),
      printShowLogo: $('#bPrintLogo').checked, printSignature: $('#bPrintSign').checked,
      printPreprinted: $('#bPreprinted').checked, printTopSpace: Math.min(120, Math.max(0, +v('bTopSpace') || 0)),
      ticketWidth: +v('bTicketWidth') === 58 ? 58 : 80, ticketNote: v('bTicketNote'), ticketShowLogo: $('#bTicketLogo').checked
    };
  }
  $('#bTheme').addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-opt]'); if (!b) return;
    brandTheme = b.dataset.themeOpt;
    B.$$('#bTheme [data-theme-opt]').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#bPreprinted').addEventListener('change', () => { $('#bTopSpaceWrap').hidden = !$('#bPreprinted').checked; });
  // Print previews use the values in the form (before saving)
  function withDraft(fn) {
    let d; try { d = collectBrand(); } catch (e) { B.toast(e.message, 'warn'); return; }
    const keep = {}; Object.keys(d).forEach((k) => { keep[k] = C[k]; C[k] = d[k]; });
    try { fn(); } finally { Object.assign(C, keep); }
  }
  const SAMPLE = `<div class="meta"><div><b>المريض:</b> محمد أحمد علي</div><div><b>رقم الملف:</b> <span class="ltr">1024</span></div>
    <div><b>السن:</b> 45</div><div><b>التاريخ:</b> ${B.fmtDate(new Date())}</div></div>`;
  $('#bPreviewRx').addEventListener('click', () => withDraft(() => B.print(`${B.letterhead('روشتة علاجية', 'PRESCRIPTION')}${SAMPLE}
    <div class="box"><h4>التشخيص</h4>التهاب ملتحمة تحسسي</div><div class="rx">℞</div>
    <div class="med"><b class="ltr">1. Optipred eye drops</b><div>العينين — نقطة 4 مرات يومياً — لمدة أسبوع</div></div>
    <div class="med"><b class="ltr">2. Systane Ultra</b><div>العينين — نقطة عند اللزوم — لمدة شهر</div></div>
    ${B.printEnd(me.FullName)}`, { title: 'معاينة روشتة' })));
  $('#bPreviewReport').addEventListener('click', () => withDraft(() => B.print(`${B.letterhead('تقرير فحص وأشعة', 'INVESTIGATION REPORT')}${SAMPLE}
    <div class="box"><h4>الفحص</h4><b>OCT Macula</b> — العين اليمنى</div>
    <div class="box"><h4>التقرير</h4><div class="pre">سمك الماكولا في الحدود الطبيعية، لا يوجد ارتشاح.</div></div>
    ${B.printEnd(me.FullName)}`, { title: 'معاينة تقرير' })));
  $('#bPreviewTicket').addEventListener('click', () => withDraft(() => B.print(`${B.ticketHead()}
    <div class="t-num"><div>رقم الدور</div><div>A-12</div></div>
    <div class="t-row"><b>نوع الزيارة</b><span>كشف جديد</span></div><div class="t-row"><b>أمامك</b><span>3</span></div>
    ${B.ticketFoot(C.ticketNote)}`, { ticket: true, title: 'معاينة تذكرة' })));
  function renderBrandPreview() {
    let d;
    try { d = collectBrand(); } catch (e) { d = { clinicName: $('#bClinic').value, systemName: $('#bSystem').value, primaryColor: $('#bPrimaryHex').value, sidebarColor: $('#bSidebarHex').value }; }
    const mark = brandLogo ? `<img src="${brandLogo.replace(/"/g, '')}" alt="" style="width:40px;height:40px;object-fit:contain;background:#fff;border-radius:10px;padding:3px">`
                           : `<span style="width:40px;height:40px;display:block;color:#5FD0D6">${B.iris()}</span>`;
    $('#bLogoPreview').innerHTML = brandLogo ? `<img src="${brandLogo.replace(/"/g, '')}" alt="" style="width:64px;height:64px;object-fit:contain">` : B.iris();
    $('#bPreview').innerHTML = `
      <div style="background:${esc(d.sidebarColor)};color:#fff;padding:18px;display:flex;gap:12px;align-items:center">${mark}
        <div><div style="font-weight:700">${esc(d.systemName || '')}</div><div style="font-size:12px;opacity:.7">${esc(d.clinicName || '')}</div></div></div>
      <div style="padding:18px" class="stack">
        <div style="font-weight:700;font-size:18px">${esc(d.clinicName || '')}</div>
        <div class="small muted">${esc([d.phone, d.address].filter(Boolean).join(' • '))}</div>
        <div class="row"><span class="btn" style="background:${esc(d.primaryColor)};border-color:${esc(d.primaryColor)};color:#fff">زر أساسي</span>
          <span class="lens" style="background:radial-gradient(circle,#fff 0 54%,transparent 55%),conic-gradient(${esc(d.primaryColor)} 0 100%)">12</span></div>
        <div class="small muted">مواعيد الكول سنتر: ${(d.slotStart && d.slotEnd) ? `${B.fmtSlot(d.slotStart)} إلى ${B.fmtSlot(d.slotEnd)} كل ${d.slotStep} دقيقة` : ''}</div>
      </div>`;
  }
  $('#brandForm').addEventListener('input', (e) => {
    if (e.target.id === 'bPrimary') $('#bPrimaryHex').value = e.target.value;
    if (e.target.id === 'bSidebar') $('#bSidebarHex').value = e.target.value;
    if (e.target.id === 'bPrimaryHex' && /^#[0-9a-f]{6}$/i.test(e.target.value)) $('#bPrimary').value = e.target.value;
    if (e.target.id === 'bSidebarHex' && /^#[0-9a-f]{6}$/i.test(e.target.value)) $('#bSidebar').value = e.target.value;
    renderBrandPreview();
  });
  $('#bPresets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    const [p, sb] = b.dataset.preset.split('|');
    $('#bPrimary').value = $('#bPrimaryHex').value = p; $('#bSidebar').value = $('#bSidebarHex').value = sb;
    renderBrandPreview();
  });
  $('#bLogoFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      if (f.type === 'image/svg+xml') {
        if (f.size > 200000) throw new Error('ملف SVG كبير جداً');
        brandLogo = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
      } else {
        brandLogo = await new Promise((res, rej) => {
          const img = new Image();
          img.onload = () => {
            const k = Math.min(1, 320 / Math.max(img.width, img.height));
            const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            res(c.toDataURL('image/png'));
          };
          img.onerror = () => rej(new Error('تعذر قراءة الصورة'));
          img.src = URL.createObjectURL(f);
        });
      }
      renderBrandPreview();
    } catch (err) { B.toast(err.message, 'error'); }
  });
  $('#bLogoClear').addEventListener('click', () => { brandLogo = ''; renderBrandPreview(); });
  $('#bReset').addEventListener('click', async () => {
    if (!(await B.confirm('استرجاع الإعدادات الافتراضية في النموذج؟ لن يتم الحفظ إلا بعد الضغط على "حفظ هوية المركز".', { okText: 'استرجاع' }))) return;
    fillBrandForm(B.DEFAULTS);
  });
  $('#brandForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run($('#bSave'), async () => {
      const data = collectBrand();
      const saved = await B.rpc('save_app_settings', { p_data: data });
      localStorage.setItem('begol-settings', JSON.stringify(saved || data));
      B.applySettings(saved || data);
      B.$$('.sidebar .brand, .topbar').forEach((el) => {
        const old = el.querySelector('.iris-mark, .brand-logo');
        if (old) old.outerHTML = B.mark();
      });
      B.$$('.brand-name').forEach((el) => (el.textContent = C.systemName));
      B.$$('.brand-sub').forEach((el) => (el.textContent = C.clinicName));
    }, 'تم حفظ هوية المركز — ستظهر في كل الشاشات');
  });

  // ------------------------------------------------------------------
  B.$$('[data-reset]').forEach((b) => b.addEventListener('click', () => ({ srv: resetSrv, med: resetMed, user: resetUser, ins: resetIns })[b.dataset.reset]()));
  resetSrv(); resetUser();
  const initial = location.hash.slice(1);
  const tabs = ['monitor', 'services', 'meds', 'users', 'insurance', 'merge', 'reports', 'audit'].concat(me.IsSuperAdmin ? ['brand'] : []);
  if (me.IsSuperAdmin) { $('#tabBrand').hidden = false; initBrand(); }
  switchTab(tabs.includes(initial) ? initial : 'services');
  await Promise.all([loadStats, loadServices, loadMeds, loadUsers, loadIns].map((f) => B.run(null, f)));
})();
