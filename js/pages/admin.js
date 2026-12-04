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
  const ROLE_SCREENS = { Consultant: ['doctor'], Specialist: ['doctor'], Resident: ['doctor', 'dilation'], Reception: ['reception'], CallCenter: ['callcenter'], Dilation: ['dilation'], Admin: ['admin', 'reception', 'doctor', 'callcenter', 'dilation'] };
  const isDoctorRole = (r) => ['Consultant', 'Specialist', 'Resident'].includes(r);
  function setScreens(list) { B.$$('#screensBox input').forEach((i) => (i.checked = list.includes(i.value))); }
  $('#uRole').addEventListener('change', () => { setScreens(ROLE_SCREENS[$('#uRole').value] || []); $('#scopeBox').hidden = !isDoctorRole($('#uRole').value); });

  async function loadUsers() {
    const [users, roles] = await Promise.all([
      B.q(B.db.from('Users').select('UserID,Username,FullName,RoleID,DoctorScope,Notes,AllowedScreens,IsActive,AuthUserId').order('FullName')),
      B.q(B.db.from('Roles').select('RoleID,RoleName'))
    ]);
    data.users = users; data.roles = roles;
    renderUsers();
  }
  const roleName = (u) => (data.roles.find((r) => r.RoleID === u.RoleID) || {}).RoleName || '';
  const SCREEN_LABEL = Object.fromEntries(B.SCREENS.map((s) => [s.id, s.label]));
  function renderUsers() {
    $('#userTable tbody').innerHTML = data.users.map((u) => `<tr>
      <td data-label="المستخدم"><div class="row" style="flex-wrap:nowrap"><span class="avatar">${esc(B.initials(u.FullName))}</span><div><b>${esc(u.FullName)}</b><div class="small muted ltr">${esc(u.Username)}</div></div></div></td>
      <td data-label="الدور"><span class="chip chip-iris">${esc(B.roleLabel(roleName(u)))}</span>${u.Notes ? `<div class="small muted">${esc(u.Notes)}</div>` : ''}</td>
      <td data-label="الشاشات"><div class="row" style="gap:4px">${String(u.AllowedScreens || '').split(',').filter(Boolean).map((s) => `<span class="chip">${esc(SCREEN_LABEL[s.trim()] || s)}</span>`).join('')}</div></td>
      <td data-label="الدخول">${u.IsActive === false ? '<span class="chip chip-red">موقوف</span>' : u.AuthUserId ? '<span class="chip chip-green">مفعّل</span>' : '<span class="chip chip-amber">بدون كلمة مرور</span>'}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-user="${u.UserID}">${B.icon('edit')}تعديل</button></td></tr>`).join('');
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
  // Audit
  // ------------------------------------------------------------------
  const ACTIONS = { TICKET: 'قطع تذكرة', VISIT_SAVE: 'حفظ كشف', PATIENT_MERGE: 'دمج ملفات', USER_SAVE: 'حفظ مستخدم', USER_DELETE: 'حذف مستخدم' };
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
  B.$$('[data-reset]').forEach((b) => b.addEventListener('click', () => ({ srv: resetSrv, med: resetMed, user: resetUser, ins: resetIns })[b.dataset.reset]()));
  resetSrv(); resetUser();
  const initial = location.hash.slice(1);
  switchTab(['services', 'meds', 'users', 'insurance', 'merge', 'audit'].includes(initial) ? initial : 'services');
  await Promise.all([loadStats, loadServices, loadMeds, loadUsers, loadIns].map((f) => B.run(null, f)));
})();
