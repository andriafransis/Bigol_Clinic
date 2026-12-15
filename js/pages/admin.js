(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('admin');
  // owner always; a clinic's own admin when the owner allowed it (update 009)
  const CAN_BRAND = me.CanBrand === undefined ? !!me.IsSuperAdmin : !!me.CanBrand;
  const C = B.config;
  const $ = B.$, esc = B.esc;
  const data = { services: [], meds: [], users: [], roles: [], ins: [] };
  let srvFilter = 'all';

  // ------------------------------------------------------------------
  // Tabs
  // ------------------------------------------------------------------
  // Admin home = hero + section cards. Opening a section shows that section alone at the top
  // (no long scroll), with a back button and quick chips to jump between sections.
  function showHome(push) {
    B.$$('[data-pane]').forEach((p) => (p.hidden = true));
    B.$$('#adminTabs button').forEach((b) => b.classList.remove('active'));
    document.body.classList.remove('adm-in-section');
    $('#admSection').hidden = true;
    if (push !== false) history.pushState(null, '', location.pathname + location.search);
    window.scrollTo({ top: 0 });
  }
  function renderSectionBar(tab) {
    const btn = $(`#adminTabs [data-tab="${tab}"]`);
    $('#admSection').hidden = false;
    document.body.classList.add('adm-in-section');
    $('#admSecTitle').textContent = btn ? btn.querySelector('b').childNodes[0].textContent.trim() : '';
    $('#admSecSub').textContent = btn && btn.querySelector('small') ? btn.querySelector('small').textContent : '';
    $('#admSecIc').innerHTML = btn && btn.querySelector('svg') ? btn.querySelector('svg').outerHTML : '';
    $('#admChips').innerHTML = B.$$('#adminTabs [data-tab]').filter((b) => !b.hidden && !b.closest('[hidden]')).map((b) =>
      `<button type="button" data-chip="${b.dataset.tab}" class="${b.dataset.tab === tab ? 'on' : ''}" ${b.dataset.tab === tab ? 'aria-current="page"' : ''}>${esc(b.querySelector('b').childNodes[0].textContent.trim())}</button>`).join('');
    const on = $('#admChips .on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    renderScope(tab);
  }
  // Which clinic am I editing? Prices, medicines, insurance, users… always belong to ONE clinic.
  // The owner can switch the clinic right here (no "general" list for everybody).
  const SHARED_TABS = { catalog: 'مشترك لكل العيادات (المالك بس بيعدّله)', tenants: '', control: '' };
  let scopeList = null;
  async function renderScope(tab) {
    const box = $('#admScope');
    if (tab in SHARED_TABS) { box.innerHTML = SHARED_TABS[tab] ? `<span class="scope-chip shared">${B.icon('building')}${esc(SHARED_TABS[tab])}</span>` : ''; return; }
    const name = me.TenantName || C.clinicName || '';
    if (!me.IsSuperAdmin) { box.innerHTML = `<span class="scope-chip">${B.icon('stethoscope')}بتعدّل في: <b>${esc(name)}</b></span>`; return; }
    if (!scopeList) { try { scopeList = (await B.rpc('owner_list_tenants')) || []; } catch (e) { scopeList = []; } }
    if (!scopeList.length) { box.innerHTML = name ? `<span class="scope-chip">${B.icon('stethoscope')}بتعدّل في: <b>${esc(name)}</b></span>` : ''; return; }
    const home = Number(me.HomeTenantID || 1);
    box.innerHTML = `<label class="scope-pick">${B.icon('stethoscope')}<span>بتعدّل في</span>
      <select class="select" id="scopeSel" aria-label="العيادة اللي بتعدّل فيها">${scopeList.map((t) =>
        `<option value="${t.TenantID}" ${Number(t.TenantID) === Number(me.TenantID) ? 'selected' : ''}>${Number(t.TenantID) === home ? 'إدارة المنظومة (عندي)' : esc(t.Name)}</option>`).join('')}</select></label>`;
    $('#scopeSel').addEventListener('change', async (e) => {
      const t = +e.target.value;
      try {
        await B.rpc('owner_switch_tenant', { p_tenant: t === home ? null : t });
        localStorage.setItem(C.store('begol-tenant'), String(t));
        location.reload();
      } catch (err) { B.toast(B.errMsg(err), 'error'); }
    });
  }
  $('#admBack').addEventListener('click', () => showHome());
  $('#admChips').addEventListener('click', (e) => { const b = e.target.closest('[data-chip]'); if (b) switchTab(b.dataset.chip); });
  window.addEventListener('popstate', () => { const t = location.hash.slice(1); if (t && $(`[data-pane="${t}"]`)) switchTab(t, false); else showHome(false); });
  function switchTab(tab, push) {
    B.$$('#adminTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    B.$$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== tab));
    renderSectionBar(tab);
    window.scrollTo({ top: 0 });
    if (tab === 'audit') B.run(null, loadAudit);
    if (tab === 'monitor') B.run(null, loadMonitor);
    if (tab === 'signups') B.run(null, loadSignups);
    if (tab === 'tenants') B.run(null, loadTenants);
    if (tab === 'rooms') B.run(null, loadRooms);
    if (tab === 'starter') B.run(null, loadStarter);
    if (tab === 'control') B.run(null, loadControl);
    if (tab === 'catalog') { renderSpecGrid(); resetCat(); B.run(null, async () => { await loadCatCounts(); await loadCatalog(); }); }
    if (tab === 'patients' && !ptLoaded) { ptLoaded = true; B.run(null, loadPatients); }
    if (tab === 'reports' && !reportLoaded) { reportLoaded = true; B.run(null, loadReport); }
    if (push === false) return;
    if (location.hash.slice(1) !== tab) history.pushState(null, '', '#' + tab);
  }
  $('#adminTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab); });

  // ------------------------------------------------------------------
  // Stats
  // ------------------------------------------------------------------
  async function loadStats() {
    const today = B.today();
    const from = new Date(Date.now() - 13 * 864e5).toLocaleDateString('en-CA', { timeZone: C.timeZone });
    const [q, visits, patients, trend] = await Promise.all([
      B.q(B.db.from('PatientQueue').select('Price,Status').eq('VisitDate', today)),
      B.q(B.db.from('Visits').select('VisitID', { count: 'exact', head: true }).eq('VisitDate', today)),
      B.q(B.db.from('Patients').select('PatientID', { count: 'exact', head: true }).eq('IsArchived', false)),
      B.q(B.db.from('PatientQueue').select('VisitDate').gte('VisitDate', from).lte('VisitDate', today).limit(20000)).catch(() => [])
    ]);
    const revenue = q.reduce((s, r) => s + Number(r.Price || 0), 0);
    const waiting = q.filter((r) => r.Status !== 'Finished').length;
    const kpi = (icon, val, lbl, accent) => `<div class="adm-kpi ${accent ? 'accent' : ''}"><div class="adm-kpi-val">${esc(val)}</div><div class="adm-kpi-lbl">${B.icon(icon)}${lbl}</div></div>`;
    $('#adminStats').innerHTML = kpi('ticket', q.length, 'تذاكر النهارده', true) + kpi('clock', waiting, 'منتظرين دلوقتي')
      + kpi('stethoscope', visits, 'كشوفات محفوظة') + kpi('receipt', B.money(revenue), 'رسوم النهارده')
      + kpi('users', Number(patients).toLocaleString('en-US'), 'ملف مريض');

    // 14-day bars
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA', { timeZone: C.timeZone }));
    const counts = days.map((d) => trend.filter((r) => r.VisitDate === d).length);
    const max = Math.max(1, ...counts);
    $('#admBars').innerHTML = counts.map((c, i) => `<div class="adm-bar ${i === 13 ? 'today' : ''}" style="height:${Math.max(4, (c / max) * 100)}%" title="${days[i]}: ${c}">${c ? `<span>${c}</span>` : ''}</div>`).join('');
    $('#admBars').insertAdjacentHTML('afterend', '');
    let lab = $('#admBarDays');
    if (!lab) { $('#admBars').insertAdjacentHTML('afterend', '<div class="adm-bar-days" id="admBarDays"></div>'); lab = $('#admBarDays'); }
    lab.innerHTML = days.map((d, i) => `<span>${i === 13 ? 'النهارده' : new Date(d + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric' })}</span>`).join('');
    $('#admTrendTotal').textContent = `${counts.reduce((a, b) => a + b, 0)} تذكرة`;
  }
  (function hello() {
    const h = +new Date().toLocaleTimeString('en-GB', { timeZone: C.timeZone, hour: '2-digit', hour12: false });
    $('#admHello').textContent = `${h < 12 ? 'صباح الخير' : 'مساء الخير'}، ${(() => { const w = String(me.FullName || '').trim().split(/\s+/); return /^(د\.?|دكتور|د)$/.test(w[0]) ? 'د. ' + (w[1] || '') : w[0]; })()}`;
    $('#admDate').textContent = `${new Date().toLocaleDateString('ar-EG-u-nu-latn', { timeZone: C.timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • ${(C.clinicName || C.systemName)}`;
  })();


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

  // clinic → new / follow-up prices, eye procedures → one eye / both eyes, others → one price
  const priceMode = (cat) => { const f = B.deptForm(cat); return f === 'clinic' ? 'clinic' : (f !== 'surgery' && B.isEyeDept(cat) ? 'eyes' : 'single'); };
  $('#srvCategory').innerHTML = B.allDepts().map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');
  $('#srvFilter').innerHTML = `<button type="button" data-f="all" class="active">الكل</button>` + C.departments.map((d) => `<button type="button" data-f="${esc(d.id)}">${esc(d.label)}</button>`).join('');

  function onSrvCategory() {
    const cat = $('#srvCategory').value;
    const mode = priceMode(cat);
    B.$$('.cat-clinic').forEach((e) => (e.hidden = mode !== 'clinic'));
    B.$$('.cat-eye').forEach((e) => (e.hidden = mode !== 'eyes'));
    B.$$('.cat-surgery').forEach((e) => (e.hidden = mode !== 'single'));
    const lab = document.querySelector('label[for="srvSurgPrice"]'); if (lab) lab.textContent = B.deptForm(cat) === 'surgery' ? 'سعر العملية الإجمالي' : 'سعر الخدمة';
    $('#srvPresets').innerHTML = (PRESETS[cat] || []).map((v) => `<option value="${esc(v)}">`).join('');
  }
  $('#srvCategory').addEventListener('change', onSrvCategory);
  $('#btnDouble').addEventListener('click', () => { const s = +$('#srvSingle').value || 0; if (s) $('#srvBoth').value = s * 2; });

  async function loadServices() {
    data.services = await B.q(B.db.from('ClinicServices').select('*').order('Category').order('ServiceName'));
    renderServices();
  }
  function priceCell(s) {
    if (priceMode(s.Category) === 'clinic') return `<b class="num">${B.money(s.Price)}</b><div class="small muted">استشارة <span class="num">${B.money(s.FollowupPrice)}</span> خلال ${esc(s.FollowupDays || 14)} يوم</div>`;
    if (priceMode(s.Category) === 'single') return `<b class="num">${B.money(s.Price)}</b>`;
    return `<span class="chip chip-od">عين <span class="num">${B.money(s.PriceSingle || s.Price)}</span></span> <span class="chip chip-ou">عينين <span class="num">${B.money(s.PriceBoth || (s.PriceSingle || s.Price) * 2)}</span></span>`;
  }
  function renderServices() {
    const list = data.services.filter((s) => srvFilter === 'all' || s.Category === srvFilter);
    $('#srvTable tbody').innerHTML = list.length ? list.map((s) => `<tr>
      <td data-label="الخدمة"><span class="strong">${s.Color ? `<i class="srv-dot" style="background:${esc(s.Color)}"></i>` : ''}${esc(s.ServiceName)}</span>
        ${s.NameEn || s.Code ? `<div class="small muted ltr">${esc([s.Code, s.NameEn].filter(Boolean).join(' • '))}</div>` : ''}</td>
      <td data-label="القسم">${esc((C.departments.find((d) => d.id === s.Category) || {}).label || s.Category)}</td>
      <td data-label="التسعير">${priceCell(s)}</td>
      <td data-label="الإعدادات"><div class="row" style="gap:4px">${s.BookingAllowed === false ? '<span class="chip">بدون حجز</span>' : ''}${s.InsuranceOnly ? '<span class="chip chip-amber">تأمين فقط</span>' : ''}${s.PriceChangeAllowed ? '<span class="chip chip-iris">سعر مرن</span>' : ''}${s.InsurancePreApproval ? '<span class="chip chip-red">موافقة مسبقة</span>' : ''}</div></td>
      <td data-label="الحالة">${s.IsActive === false ? '<span class="chip">موقوفة</span>' : '<span class="chip chip-green">متاحة</span>'}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-srv="${s.ServiceID}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : `<tr><td colspan="6"><div class="empty">${B.icon('receipt')}<div class="e-title">لا توجد خدمات في هذا القسم</div><p>أضف أول خدمة من النموذج.</p></div></td></tr>`;
  }
  $('#srvFilter').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    srvFilter = b.dataset.f;
    B.$$('#srvFilter button').forEach((x) => x.classList.toggle('active', x === b));
    renderServices();
  });
  function resetSrv() {
    $('#srvForm').reset(); $('#srvId').value = ''; $('#srvFollowDays').value = 14; $('#srvActive').checked = true;
    $('#srvBooking').checked = true; $('#srvColor').value = '#0E7C86'; $('#srvSort').value = 0; $('#srvAdv').open = false;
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
    $('#srvNameEn').value = s.NameEn || ''; $('#srvCode').value = s.Code || ''; $('#srvDesc').value = s.Description || '';
    $('#srvBooking').checked = s.BookingAllowed !== false; $('#srvInsOnly').checked = !!s.InsuranceOnly;
    $('#srvPriceEdit').checked = !!s.PriceChangeAllowed; $('#srvPreApproval').checked = !!s.InsurancePreApproval;
    $('#srvColor').value = s.Color || '#0E7C86'; $('#srvSort').value = s.SortOrder || 0;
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
      if (priceMode(cat) === 'clinic') Object.assign(row, { Price: n('srvPrice'), FollowupPrice: n('srvFollowPrice'), FollowupDays: $('#srvFollowDays').value.trim() === '0' ? 0 : (n('srvFollowDays') || 14), PriceSingle: 0, PriceBoth: 0 });
      else if (priceMode(cat) === 'single') Object.assign(row, { Price: n('srvSurgPrice'), PriceSingle: 0, PriceBoth: 0 });
      else Object.assign(row, { Price: n('srvSingle'), PriceSingle: n('srvSingle'), PriceBoth: n('srvBoth') || n('srvSingle') * 2 });
      const id = $('#srvId').value;
      const adv = {
        NameEn: $('#srvNameEn').value.trim() || null, Code: $('#srvCode').value.trim() || null, Description: $('#srvDesc').value.trim() || null,
        BookingAllowed: $('#srvBooking').checked, InsuranceOnly: $('#srvInsOnly').checked, PriceChangeAllowed: $('#srvPriceEdit').checked,
        InsurancePreApproval: $('#srvPreApproval').checked, Color: $('#srvColor').value, SortOrder: +$('#srvSort').value || 0
      };
      const write = (r) => (id ? B.q(B.db.from('ClinicServices').update(r).eq('ServiceID', +id)) : B.q(B.db.from('ClinicServices').insert(r)));
      try { await write({ ...row, ...adv }); }
      catch (err) {
        // database not updated yet (006): save the basics and tell the admin
        if (!/column|schema cache/i.test(err.message || '')) throw err;
        await write(row);
        B.toast('اتحفظت الأسعار بس. الإعدادات المتقدمة محتاجة تشغيل ملف 006 في Supabase', 'warn');
      }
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
      : `<tr><td colspan="5"><div class="empty">${B.icon('pill')}<div class="e-title">لا توجد أدوية</div><p>الأدوية المضافة هنا تظهر للأطباء كاقتراحات في الروشتة.</p><button type="button" class="btn btn-primary btn-sm" data-go-starter>${B.icon('sparkles')}حمّل أدوية تخصصك الجاهزة</button></div></td></tr>`;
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
  function scrSummary() {
    const on = B.$$('#screensBox input:checked').map((i) => i.parentElement.textContent.trim());
    $('#scrSummary').textContent = on.length ? '(' + on.join('، ') + ')' : '';
  }
  function setScreens(list) { B.$$('#screensBox input').forEach((i) => (i.checked = list.includes(i.value))); scrSummary(); }
  $('#screensBox').addEventListener('change', scrSummary);
  // no eye clinic → no "القطرات" screen to give
  if (!B.allDepts().some((d) => (d.specialty || 'eye') === 'eye')) {
    const dil = $('#screensBox input[value="dilation"]'); if (dil) dil.closest('label').hidden = true;
  }
  // Clinic picker: "all" card vs specific clinics; rooms follow the picked clinics
  function syncClinicPick(src) {
    const all = $('#deptAll'), boxes = B.$$('#deptsBox input[data-dept]');
    if (src === all && all.checked) boxes.forEach((i) => (i.checked = false));
    const any = boxes.some((i) => i.checked);
    if (all) all.checked = !any;
    const picked = boxes.filter((i) => i.checked).map((i) => i.value);
    B.$$('#roomsBox label[data-dept]').forEach((l) => {
      const show = !picked.length || !l.dataset.dept || picked.includes(l.dataset.dept);
      l.hidden = !show; if (!show) l.querySelector('input').checked = false;
    });
    $('#deptsHint').textContent = picked.length
      ? 'هيشوف مرضى وكشوفات وتشخيصات: ' + picked.map((d) => B.deptLabel(d)).join(' + ') + ' بس.'
      : 'كل العيادات مفتوحة له (مناسب للمدير أو مستشفى).';
  }
  $('#deptsBox').addEventListener('change', (e) => syncClinicPick(e.target));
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
    // the owner's own row is not part of a clinic he is only visiting
    const list = data.users.filter((u) => !me.TenantID || u.TenantID === undefined || Number(u.TenantID) === Number(me.TenantID));
    $('#userTable tbody').innerHTML = list.map((u) => `<tr>
      <td data-label="المستخدم"><div class="row" style="flex-wrap:nowrap"><span class="avatar">${esc(B.initials(u.FullName))}</span><div><b>${esc(u.FullName)}</b>${u.IsSuperAdmin ? ' <span class="chip chip-ink">مالك النظام</span>' : ''}<div class="small muted ltr">${esc(u.Username)}</div></div></div></td>
      <td data-label="الدور"><span class="chip chip-iris">${esc(B.roleLabel(roleName(u)))}</span>${u.Notes ? `<div class="small muted">${esc(u.Notes)}</div>` : ''}</td>
      <td data-label="الشاشات"><div class="row" style="gap:4px">${String(u.AllowedScreens || '').split(',').filter(Boolean).map((s) => `<span class="chip">${esc(SCREEN_LABEL[s.trim()] || s)}</span>`).join('')}
        ${u.AllowedDepts ? String(u.AllowedDepts).split(',').map((r) => `<span class="chip chip-iris">${esc(B.deptLabel(r.trim()))}</span>`).join('') : ''}
        ${u.AllowedRooms ? String(u.AllowedRooms).split(',').map((r) => `<span class="chip chip-ink">${esc(r)}</span>`).join('') : ''}</div></td>
      <td data-label="الدخول">${u.IsActive === false ? '<span class="chip chip-red">موقوف</span>' : u.AuthUserId ? '<span class="chip chip-green">مفعّل</span>' : '<span class="chip chip-amber">بدون كلمة مرور</span>'}</td>
      <td class="actions">${u.IsSuperAdmin && !me.IsSuperAdmin ? '<span class="small muted">محمي</span>' : `<button class="btn btn-sm" data-edit-user="${u.UserID}">${B.icon('edit')}تعديل</button>`}</td></tr>`).join('');
  }
  function resetUser() {
    $('#userForm').reset(); $('#userId').value = ''; $('#uActive').checked = true;
    $('#userFormTitle').textContent = 'مستخدم جديد'; $('#userDelete').hidden = true;
    $('#uPasswordLbl').innerHTML = 'كلمة المرور<span class="req">*</span>'; $('#uPassword').placeholder = '6 أحرف على الأقل';
    $('#uRole').dispatchEvent(new Event('change'));
    if ($('#deptAll')) syncClinicPick($('#deptAll'));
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
    const ur = String(u.AllowedRooms || '').split(',').map((x) => x.trim()).filter(Boolean);
    B.$$('#roomsBox input').forEach((i) => { i.checked = ur.includes(i.value); });
    const ud = String(u.AllowedDepts || '').split(',').map((x) => x.trim()).filter(Boolean);
    B.$$('#deptsBox input[data-dept]').forEach((i) => { i.checked = ud.includes(i.value); });
    syncClinicPick(); scrSummary();
    $('#userFormTitle').textContent = 'تعديل مستخدم'; $('#userDelete').hidden = u.UserID === me.UserID;
  });
  $('#userForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const screens = B.$$('#screensBox input:checked').map((i) => i.value);
      if (!screens.length) throw new Error('اختر شاشة واحدة على الأقل');
      const savedId = await B.rpc('admin_save_user', {
        p_user_id: +$('#userId').value || 0, p_username: $('#uUsername').value.trim(), p_full_name: $('#uFullName').value.trim(),
        p_role_name: $('#uRole').value, p_doctor_scope: isDoctorRole($('#uRole').value) ? $('#uScope').value : null,
        p_title: $('#uTitle').value.trim() || null, p_allowed_screens: screens.join(','), p_password: $('#uPassword').value || null,
        p_is_active: $('#uActive').checked
      });
      const uid = +$('#userId').value || +savedId || 0;
      if (uid) {
        const pickedRooms = B.$$('#roomsBox input:checked').map((i) => i.value).join(',');
        const pickedDepts = B.$$('#deptsBox input[data-dept]:checked').map((i) => i.value).join(',');
        try { await B.rpc('admin_set_user_access', { p_user_id: uid, p_rooms: pickedRooms, p_depts: pickedDepts }); }
        catch (err) {
          if (rooms.length) await B.rpc('admin_set_user_rooms', { p_user_id: uid, p_rooms: pickedRooms }).catch(() => {});
          if (pickedDepts) B.toast('تحديد الأقسام للمستخدم محتاج تشغيل ملف 007 في Supabase', 'warn');
        }
      }
      B.toast('تم حفظ المستخدم', 'success'); resetUser(); await loadUsers();
    });
  });
  $('#userDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف هذا المستخدم نهائياً؟ لإيقافه مؤقتاً ألغِ "الحساب مفعّل" بدلاً من الحذف.', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.rpc('admin_delete_user', { p_user_id: +$('#userId').value }); resetUser(); await loadUsers(); await loadSignups(); }, 'تم حذف المستخدم');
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
  // Departments & specialties (saved in the centre settings)
  // ------------------------------------------------------------------
  const SPEC = window.BEGOL_SPECIALTIES || {};
  const SPEC_LIST = window.BEGOL_SPECIALTY_LIST || [['eye', 'عيون']];
  const FORM_LABEL = { clinic: 'كشف', scans: 'فحوصات وتقارير', laser: 'جلسات وإجراءات', surgery: 'عمليات' };
  const FORM_ICON = { clinic: 'stethoscope', scans: 'scan', laser: 'zap', surgery: 'scalpel' };
  let depts = C.departments.map((d) => ({ ...d }));
  const LIC = me.License || null;
  const allowedSpec = LIC && Array.isArray(LIC.specialties) && LIC.specialties.length ? LIC.specialties : null;
  const SPEC_OK = SPEC_LIST.filter(([k]) => !allowedSpec || allowedSpec.includes(k));
  if (LIC) {
    const PLAN = { clinic: 'عيادة', center: 'مركز طبي', hospital: 'مستشفى' };
    const used = depts.filter((d) => !d.hidden).length;
    const left = LIC.daysLeft;
    $('#licCard').hidden = false;
    $('#licCard').innerHTML = `
      <div class="lic-main"><span class="lic-icon">${B.icon('key')}</span>
        <div><div class="small muted">الترخيص</div><b>${esc(PLAN[LIC.plan] || LIC.plan)}${LIC.customer ? ' — ' + esc(LIC.customer) : ''}</b></div></div>
      <div class="lic-stat"><small>الأقسام</small><b>${used}${LIC.maxDepartments ? ' / ' + LIC.maxDepartments : ' (بدون حد)'}</b></div>
      <div class="lic-stat"><small>المستخدمين</small><b>${LIC.users ?? '—'}${LIC.maxUsers ? ' / ' + LIC.maxUsers : ' (بدون حد)'}</b></div>
      <div class="lic-stat"><small>التخصصات</small><b>${allowedSpec ? allowedSpec.map((k) => esc((SPEC[k] || {}).label || k)).join('، ') : 'كل التخصصات'}</b></div>
      <div class="lic-stat ${left !== null && left !== undefined && left <= 14 ? 'warn' : ''}"><small>صالح حتى</small><b>${LIC.expiresAt ? esc(B.fmtDate(LIC.expiresAt)) + (left !== null ? ` (${left} يوم)` : '') : 'مفتوح'}</b></div>
      <div class="small muted lic-note">لتكبير الترخيص (أقسام أو تخصصات أو مستخدمين أكتر) تواصل مع مطوّر البرنامج.</div>`;
  }
  function fillDeptSpec() {
    $('#deptSpec').innerHTML = SPEC_OK.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('') +
      (allowedSpec ? '' : '<option value="__new">+ تخصص جديد مش في القائمة…</option>');
  }
  fillDeptSpec();
  // Owner adds a specialty that is not in the list (e.g. "سمعيات", "تخاطب"): it borrows the chart of a close one
  $('#deptSpec').addEventListener('change', async () => {
    if ($('#deptSpec').value !== '__new') return;
    $('#deptSpec').value = (SPEC_OK[0] || ['general'])[0];
    const name = await B.prompt('اسم التخصص الجديد', { title: 'تخصص جديد', placeholder: 'مثلاً: سمعيات وتخاطب', okText: 'التالي' });
    if (!name) return;
    const base = await B.choose('ملف الكشف بتاعه يبقى شبه أنهي تخصص؟', SPEC_LIST.filter(([k]) => !String(k).startsWith('x_')).map(([k, l]) => [k, l]), 'general');
    if (!base) return;
    B.run(null, async () => {
      const key = 'x_' + Date.now().toString(36);
      const list = (C.customSpecialties || []).concat([{ key, label: name, base }]);
      await B.rpc('save_app_settings', { p_data: { customSpecialties: list } });
      C.customSpecialties = list;
      window.BEGOL_registerSpecialties(list);
      SPEC[key] = window.BEGOL_SPECIALTIES[key];
      if (!SPEC_OK.some(([k]) => k === key)) SPEC_OK.push([key, name]);
      fillDeptSpec(); $('#deptSpec').value = key;
      if (!$('#deptLabel').value.trim()) $('#deptLabel').value = 'عيادة ' + name;
    }, 'اتضاف التخصص — اكتب اسم العيادة واحفظ');
  });
  $('#deptQuick').innerHTML = SPEC_OK.filter(([k]) => k !== 'eye' || allowedSpec).map(([k, l]) =>
    `<button type="button" class="btn btn-sm" data-quick="${k}">${B.icon('plus')}عيادة ${esc(l)}</button>`).join('');
  function renderDeptsBox() {
    const keep = B.$$('#deptsBox input[data-dept]:checked').map((i) => i.value);
    $('#deptsBox').innerHTML = `<label class="clinic-card all"><input type="checkbox" id="deptAll" ${keep.length ? '' : 'checked'}><span class="cc-ic">${B.icon('building')}</span><b>كل العيادات</b><small>مدير / مستشفى</small></label>` +
      depts.filter((d) => !d.hidden).map((d) => `<label class="clinic-card"><input type="checkbox" data-dept value="${esc(d.id)}" ${keep.includes(d.id) ? 'checked' : ''}>
        <span class="cc-ic">${B.icon(d.icon || B.specIcon(d.specialty))}</span><b>${esc(d.label)}</b><small>${esc((SPEC[d.specialty] || {}).label || '')}</small></label>`).join('');
    syncClinicPick();
  }
  function renderDepts() {
    renderDeptsBox();
    $('#deptCount').textContent = depts.length;
    $('#deptTable tbody').innerHTML = depts.map((d, i) => `<tr>
      <td data-label="القسم"><span class="strong">${B.icon(d.icon || FORM_ICON[d.form])} ${esc(d.label)}</span>${d.label !== d.id ? `<div class="small muted">الاسم الأصلي: ${esc(d.id)}</div>` : ''}</td>
      <td data-label="نوع الشغل">${esc(FORM_LABEL[d.form] || d.form)}</td>
      <td data-label="التخصص"><span class="chip chip-iris">${esc((SPEC[d.specialty] || {}).label || d.specialty)}</span></td>
      <td data-label="الحالة">${d.hidden ? '<span class="chip">موقوف</span>' : '<span class="chip chip-green">شغال</span>'}</td>
      <td class="actions"><div class="row" style="gap:4px;justify-content:flex-end">
        <button class="btn-icon" data-move="${i}" data-dir="-1" title="لفوق" ${i === 0 ? 'disabled' : ''}>${B.icon('chevron-up')}</button>
        <button class="btn-icon" data-move="${i}" data-dir="1" title="لتحت" ${i === depts.length - 1 ? 'disabled' : ''}>${B.icon('chevron-down')}</button>
        <button class="btn btn-sm" data-edit-dept="${i}">${B.icon('edit')}تعديل</button></div></td></tr>`).join('');
  }
  async function saveDepts(msg) {
    if (!CAN_BRAND) throw new Error('تعديل الأقسام لمالك النظام أو مدير العيادة فقط');
    const clean = depts.map((d) => ({ id: d.id, label: d.label, form: d.form, specialty: d.specialty, icon: d.icon || FORM_ICON[d.form], hidden: !!d.hidden }));
    await B.rpc('save_app_settings', { p_data: { departments: clean } });
    C.departments = clean.map((d) => ({ ...d }));
    try { const st = JSON.parse(localStorage.getItem(B.settingsKey()) || '{}'); st.departments = clean; localStorage.setItem(B.settingsKey(), JSON.stringify(st)); } catch (e) { /* ignore */ }
    renderDepts();
    B.toast(msg || 'تم حفظ الأقسام', 'success');
  }
  const resetDept = () => { $('#deptForm').reset(); $('#deptId').value = ''; $('#deptForm2').value = 'clinic'; $('#deptSpec').value = (SPEC_OK[0] || ['general'])[0]; $('#deptFormTitle').textContent = 'قسم جديد'; $('#deptDelete').hidden = true; };
  $('#deptNew').addEventListener('click', resetDept);
  /* Quick add: a clinic of a specialty + the units it really has (فحوصات / ليزر / عمليات).
     Units are grouped under their clinic in every screen (العيون ← الكشف، الفحوصات، الليزر، العمليات). */
  const UNIT_TYPES = [
    { form: 'scans', label: 'فحوصات وأشعة', icon: 'scan', hint: { eye: 'أشعة العيون', obgyn: 'سونار', cardio: 'رسم قلب وإيكو', ent: 'سمعيات ومناظير', gastro: 'مناظير', uro: 'سونار مسالك', ortho: 'أشعة عظام' } },
    { form: 'laser', label: 'ليزر وجلسات', icon: 'zap', hint: { eye: 'ليزر العيون', derma: 'ليزر الجلدية والتجميل', physio: 'جلسات العلاج الطبيعي', dental: 'ليزر الأسنان', uro: 'تفتيت الحصوات' } },
    { form: 'surgery', label: 'عمليات', icon: 'scalpel', hint: { eye: 'عمليات العيون', surgery: 'العمليات الجراحية', obgyn: 'ولادة وعمليات', ortho: 'عمليات العظام', ent: 'عمليات الأنف والأذن', uro: 'عمليات المسالك' } }
  ];
  const UNIT_DEFAULT = { eye: ['scans', 'laser', 'surgery'], derma: ['laser'], surgery: ['surgery'], obgyn: ['scans'] };
  let dbSpec = null;
  $('#deptQuick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    dbSpec = b.dataset.quick;
    const short = ((SPEC[dbSpec] || {}).label || '').split(' / ')[0];
    $('#dbName').value = 'عيادة ' + short;
    $('#dbUnits').innerHTML = UNIT_TYPES.map((u) => {
      const name = u.hint[dbSpec] || `${u.label} ${short}`;
      return `<label class="db-unit"><input type="checkbox" value="${u.form}" ${(UNIT_DEFAULT[dbSpec] || []).includes(u.form) ? 'checked' : ''}>
        <span class="cc-ic">${B.icon(u.icon)}</span><span class="grow"><b>${u.label}</b><input class="input input-sm" data-unit-name="${u.form}" value="${esc(name)}" aria-label="اسم الوحدة"></span></label>`;
    }).join('');
    $('#deptBuilder').hidden = false;
    B.$$('#deptQuick [data-quick]').forEach((x) => x.classList.toggle('btn-primary', x === b));
    $('#dbName').focus();
  });
  $('#dbCancel').addEventListener('click', () => { $('#deptBuilder').hidden = true; B.$$('#deptQuick [data-quick]').forEach((x) => x.classList.remove('btn-primary')); });
  $('#dbAdd').addEventListener('click', (e) => {
    B.run(e.target.closest('button'), async () => {
      const name = $('#dbName').value.trim();
      if (!name || !dbSpec) throw new Error('اكتب اسم العيادة');
      const add = [{ id: name, label: name, form: 'clinic', specialty: dbSpec, icon: B.specIcon(dbSpec) }];
      B.$$('#dbUnits input[type=checkbox]:checked').forEach((c) => {
        const u = UNIT_TYPES.find((x) => x.form === c.value);
        const label = ($(`[data-unit-name="${c.value}"]`).value || u.label).trim();
        add.push({ id: label, label, form: u.form, specialty: dbSpec, icon: u.icon });
      });
      add.forEach((d) => { if (depts.some((x) => x.id === d.id || x.label === d.label)) throw new Error(`فيه قسم اسمه "${d.label}" — غيّر الاسم`); });
      depts.push(...add);
      await saveDepts(`اتضافت ${name}${add.length > 1 ? ' و' + (add.length - 1) + ' وحدة' : ''}`);
      await seedServices(name, add[0]);
      $('#deptBuilder').hidden = true; B.$$('#deptQuick [data-quick]').forEach((x) => x.classList.remove('btn-primary'));
    });
  });
  $('#deptTable').addEventListener('click', (e) => {
    const mv = e.target.closest('[data-move]');
    if (mv) {
      const i = +mv.dataset.move, j = i + +mv.dataset.dir;
      if (j < 0 || j >= depts.length) return;
      [depts[i], depts[j]] = [depts[j], depts[i]];
      B.run(null, () => saveDepts('تم تغيير الترتيب'));
      return;
    }
    const b = e.target.closest('[data-edit-dept]'); if (!b) return;
    const d = depts[+b.dataset.editDept];
    $('#deptId').value = d.id; $('#deptLabel').value = d.label; $('#deptForm2').value = d.form; $('#deptSpec').value = d.specialty || 'eye';
    $('#deptHidden').checked = !!d.hidden; $('#deptFormTitle').textContent = 'تعديل ' + d.label; $('#deptDelete').hidden = false;
  });
  $('#deptForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const label = $('#deptLabel').value.trim();
      if (!label) throw new Error('اكتب اسم القسم');
      const row = { label, form: $('#deptForm2').value, specialty: $('#deptSpec').value, hidden: $('#deptHidden').checked };
      if (row.specialty === '__new') throw new Error('اختار التخصص');
      row.icon = row.form === 'clinic' ? B.specIcon(row.specialty) : FORM_ICON[row.form];
      const id = $('#deptId').value;
      if (id) Object.assign(depts.find((d) => d.id === id), row);
      else {
        if (depts.some((d) => d.id === label || d.label === label)) throw new Error('فيه قسم بنفس الاسم');
        depts.push({ id: label, ...row });
      }
      await saveDepts();
      if (!id) await seedServices(label, row);
      resetDept();
    });
  });
  /* A new clinic starts with its usual services (prices 0 until the admin sets them) */
  const SRV_PRESETS = {
    eye: [], surgery: ['غيار على جرح', 'فك غرز', 'فتح وتصريف خراج'],
    dental: ['خلع', 'خلع جراحي', 'حشو عادي', 'حشو عصب', 'تنظيف جير', 'تركيبات', 'تبييض'],
    derma: ['جلسة ليزر', 'جلسة تقشير', 'جلسة تجميل'], obgyn: ['سونار متابعة حمل', 'سونار مهبلي', 'تركيب لولب'],
    peds: ['تطعيم'], ent: ['رسم سمع', 'منظار أنف', 'غسيل أذن'], cardio: ['رسم قلب', 'إيكو', 'هولتر'],
    ortho: ['تركيب جبس', 'فك جبس', 'حقن مفصل'], physio: ['جلسة علاج طبيعي'], uro: ['سونار مسالك', 'قسطرة بولية'],
    neuro: ['رسم مخ', 'رسم أعصاب'], chest: ['وظائف تنفس', 'جلسة بخار'], gastro: ['فيبروسكان', 'منظار معدة', 'منظار قولون'],
    nephro: ['جلسة غسيل كلوي'], psych: ['جلسة علاج نفسي'], nutrition: ['قياس InBody', 'متابعة نظام غذائي'], onco: ['جلسة كيماوي'], rheuma: ['حقن مفصل'],
    general: ['حقنة', 'جلسة بخار', 'غيار على جرح'], internal: ['رسم قلب', 'سونار بطن', 'محاليل'], endocrine: ['قياس سكر', 'متابعة سكر', 'فحص القدم السكري']
  };
  async function seedServices(deptId, row) {
    try {
      const have = await B.q(B.db.from('ClinicServices').select('ServiceID', { count: 'exact', head: true }).eq('Category', deptId)).catch(() => 0);
      if (have) return;
      const spec = (SPEC[row.specialty] || {}).label || '';
      const base = { Category: deptId, IsActive: true, EyeSide: 'عام', Price: 0, PriceSingle: 0, PriceBoth: 0 };
      const rows = row.form === 'clinic'
        ? [{ ...base, ServiceName: 'كشف ' + spec.split(' / ')[0], FollowupPrice: 0, FollowupDays: 14 },
          ...(SRV_PRESETS[row.specialty] || []).map((n) => ({ ...base, ServiceName: n, FollowupPrice: 0, FollowupDays: 0 }))]
        : [];
      if (!rows.length) return;
      await B.q(B.db.from('ClinicServices').insert(rows));
      await loadServices();
      B.toast(`اتعمل ${rows.length} خدمة جاهزة لـ ${deptId} — حط أسعارها من "الخدمات والأسعار"`, 'success');
    } catch (e) { /* services are optional */ }
  }
  $('#deptDelete').addEventListener('click', async (e) => {
    const id = $('#deptId').value;
    const used = await B.q(B.db.from('PatientQueue').select('QueueID', { count: 'exact', head: true }).eq('Department', id)).catch(() => 0);
    if (used) { B.toast('القسم ده عليه زيارات في السجل. استخدم "إيقاف القسم" بدل الحذف.', 'warn'); return; }
    if (!(await B.confirm(`حذف قسم "${id}"؟`, { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { depts = depts.filter((d) => d.id !== id); await saveDepts('تم حذف القسم'); resetDept(); });
  });
  renderDepts();

  // ------------------------------------------------------------------
  // Ready content per specialty (StarterContent, migration 015)
  // ------------------------------------------------------------------
  const STARTER_KINDS = [['med', 'الأدوية', 'pill'], ['rx', 'روشتات جاهزة', 'clipboard'], ['report', 'قوالب التقارير', 'file'], ['svc', 'خدمات العيادة', 'receipt']];
  let starter = { rows: [], specs: [] };
  const liveDepts = () => depts.filter((d) => !d.hidden);
  async function loadStarter() {
    const box = $('#starterBox');
    const specs = [...new Set(liveDepts().map((d) => d.specialty || 'eye'))];
    if (!specs.length) { box.innerHTML = `<div class="empty">${B.icon('stethoscope')}<div class="e-title">مفيش عيادات لسه</div><p>ضيف العيادة الأول من "الأقسام والتخصصات".</p></div>`; return; }
    box.innerHTML = '<div class="skeleton"></div>';
    let rows;
    try { rows = await B.q(B.db.from('StarterContent').select('*').in('Specialty', specs).order('SortOrder')); }
    catch (e) { box.innerHTML = `<div class="callout warn">${B.icon('alert')}<div>المحتوى الجاهز محتاج تحديث قاعدة البيانات: شغّل ملف <b class="ltr">015_specialty_content.sql</b> في Supabase.</div></div>`; return; }
    const [meds, tpls, svcs] = await Promise.all([
      B.q(B.db.from('Medications').select('TradeName')).catch(() => []),
      B.q(B.db.from('DoctorTemplates').select('Kind,Title,Body,OwnerUserID')).catch(() => []),
      B.q(B.db.from('ClinicServices').select('Category,ServiceName')).catch(() => [])
    ]);
    const haveMed = new Set(meds.map((m) => String(m.TradeName).trim().toLowerCase()));
    const haveTpl = new Set(tpls.map((t) => t.Kind + '|' + t.Title + '|' + ((t.Body && t.Body.Department) || '')));
    starter = { rows, specs, haveMed, haveTpl, svcs };
    box.innerHTML = specs.map((sp) => {
      const of = (k) => rows.filter((r) => r.Specialty === sp && r.Kind === k);
      const svcNames = svcPlan(sp);
      const counts = {
        med: [of('med').length, of('med').filter((r) => !haveMed.has(String(r.Title).trim().toLowerCase())).length],
        rx: [of('rx').length, of('rx').filter((r) => !haveTpl.has('rx|' + r.Title + '|')).length],
        report: [reportPlan(sp).length, reportPlan(sp).filter((x) => !haveTpl.has('report|' + x.title + '|' + x.dept)).length],
        svc: [svcNames.length, svcNames.filter((x) => !svcs.some((v) => v.Category === x.dept && v.ServiceName === x.name)).length]
      };
      const allIn = STARTER_KINDS.every(([k]) => !counts[k][1]);
      return `<article class="starter-card" data-spec="${esc(sp)}">
        <div class="starter-head"><span class="ic">${B.icon(B.specIcon(sp))}</span><div><b>${esc((SPEC[sp] || {}).label || sp)}</b>
          <div class="small muted">${allIn ? 'كل المحتوى الجاهز متحمّل عندك' : 'اختار اللي عايز تحمّله'}</div></div></div>
        <div class="starter-list">${STARTER_KINDS.map(([k, l, ic]) => {
          const [all, missing] = counts[k];
          const dis = !missing;
          return `<label class="starter-row ${dis ? 'done' : ''}"><input type="checkbox" data-k="${k}" ${dis ? 'disabled' : 'checked'}>
            ${B.icon(ic)}<span>${l}</span><span class="chip">${dis ? (all ? 'موجود' : 'مفيش') : missing + ' جديد'}</span></label>`;
        }).join('')}</div>
        ${k_hint(sp)}
        <button type="button" class="btn btn-primary" data-load-starter="${esc(sp)}" ${allIn ? 'disabled' : ''}>${B.icon('download')}حمّل</button>
      </article>`;
    }).join('');
  }
  function k_hint(sp) {
    const units = liveDepts().filter((d) => (d.specialty || 'eye') === sp && d.form !== 'clinic');
    const want = [...new Set(starter.rows.filter((r) => r.Specialty === sp && r.Kind === 'report').map((r) => r.Body.Form))];
    const missing = want.filter((f) => !units.some((u) => u.form === f));
    if (!missing.length) return '';
    const name = { scans: 'فحوصات', laser: 'ليزر', surgery: 'عمليات' };
    return `<div class="small muted">قوالب تقارير ${missing.map((f) => name[f]).join(' و')} بتتحمّل لما يبقى عندك قسم ${missing.map((f) => name[f]).join(' أو ')} للتخصص ده.</div>`;
  }
  // report templates go to every unit (scans / laser / surgery) of that specialty
  function reportPlan(sp) {
    const out = [];
    starter.rows.filter((r) => r.Specialty === sp && r.Kind === 'report').forEach((r) => {
      liveDepts().filter((d) => (d.specialty || 'eye') === sp && d.form === r.Body.Form)
        .forEach((d) => out.push({ title: r.Title, dept: d.id, body: { Department: d.id, Proc: r.Body.Proc || '', Text: r.Body.Text || '' } }));
    });
    return out;
  }
  function svcPlan(sp) {
    const out = [];
    liveDepts().filter((d) => (d.specialty || 'eye') === sp && d.form === 'clinic').forEach((d) => {
      const label = String((SPEC[sp] || {}).label || '').split(' / ')[0];
      const has = (w) => (starter.svcs || []).some((v) => v.Category === d.id && String(v.ServiceName).trim().startsWith(w));
      [['كشف ' + label, 14], ['استشارة', 0], ...(SRV_PRESETS[sp] || []).map((n) => [n, 0])]
        .filter(([name], i) => !(i === 0 && has('كشف')) && !(i === 1 && has('استشارة')))
        .forEach(([name, fu]) => out.push({ dept: d.id, name, fu }));
    });
    return out;
  }
  $('#starterBox').addEventListener('click', (e) => {
    const b = e.target.closest('[data-load-starter]'); if (!b) return;
    const sp = b.dataset.loadStarter;
    const card = b.closest('.starter-card');
    const want = B.$$('input[data-k]:checked', card).map((i) => i.dataset.k);
    if (!want.length) { B.toast('اختار حاجة واحدة على الأقل', 'warn'); return; }
    B.run(b, async () => {
      const rows = starter.rows.filter((r) => r.Specialty === sp);
      let n = 0;
      if (want.includes('med')) {
        const add = rows.filter((r) => r.Kind === 'med' && !starter.haveMed.has(String(r.Title).trim().toLowerCase()))
          .map((r) => ({ TradeName: r.Body.TradeName || r.Title, Category: r.Body.Category || null, DefaultDose: r.Body.DefaultDose || null, Instructions: r.Body.Instructions || null, IsActive: true }));
        if (add.length) { await B.q(B.db.from('Medications').insert(add)); n += add.length; }
      }
      if (want.includes('rx')) {
        const add = rows.filter((r) => r.Kind === 'rx' && !starter.haveTpl.has('rx|' + r.Title + '|'))
          .map((r) => ({ Kind: 'rx', Title: r.Title, Body: { meds: r.Body.meds || [], Specialty: sp }, OwnerUserID: null }));
        if (add.length) { await B.q(B.db.from('DoctorTemplates').insert(add)); n += add.length; }
      }
      if (want.includes('report')) {
        const add = reportPlan(sp).filter((x) => !starter.haveTpl.has('report|' + x.title + '|' + x.dept))
          .map((x) => ({ Kind: 'report', Title: x.title, Body: x.body, OwnerUserID: null }));
        if (add.length) { await B.q(B.db.from('DoctorTemplates').insert(add)); n += add.length; }
      }
      if (want.includes('svc')) {
        const add = svcPlan(sp).filter((x) => !starter.svcs.some((v) => v.Category === x.dept && v.ServiceName === x.name))
          .map((x) => ({ Category: x.dept, ServiceName: x.name, IsActive: true, EyeSide: 'عام', Price: 0, PriceSingle: 0, PriceBoth: 0, FollowupPrice: 0, FollowupDays: x.fu }));
        if (add.length) { await B.q(B.db.from('ClinicServices').insert(add)); n += add.length; }
      }
      await loadStarter();
      if (want.includes('med')) loadMeds().catch(() => {});
      if (want.includes('svc')) loadServices().catch(() => {});
      B.toast(n ? `اتحمّل ${n} عنصر لـ ${(SPEC[sp] || {}).label || sp}${want.includes('svc') ? ' — حط أسعار الخدمات من "الخدمات والأسعار"' : ''}` : 'كله موجود عندك قبل كده', 'success');
    });
  });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-go-starter], #medStarterGo')) switchTab('starter'); });

  // ------------------------------------------------------------------
  // Diagnosis & orders catalogs
  // ------------------------------------------------------------------
  let catRows = [], catCounts = {}, catShowAll = false;
  const KIND_LABEL = { dx: 'التشخيصات', scans: 'الفحوصات والأشعة', labs: 'التحاليل', laser: 'الليزر', surgery: 'العمليات', procedure: 'الإجراءات والجلسات' };
  const specOpts = [['all', 'مشترك لكل العيادات'], ...SPEC_OK];
  const specName = (k) => (specOpts.find(([x]) => x === k) || [k, k])[1];
  $('#catSpec').innerHTML = specOpts.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
  $('#catFSpec').innerHTML = specOpts.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
  const catTable = (kind) => (kind === 'dx' ? 'DiagnosisCatalog' : 'OrderCatalog');
  const catKey = (kind) => (kind === 'dx' ? 'DxID' : 'OrderItemID');
  const usedSpecs = () => [...new Set(depts.filter((d) => !d.hidden).map((d) => d.specialty || 'eye'))].filter((k) => SPEC_OK.some(([x]) => x === k));
  async function loadCatCounts() {
    try {
      const [dx, oc] = await Promise.all([
        B.q(B.db.from('DiagnosisCatalog').select('Specialty').limit(10000)),
        B.q(B.db.from('OrderCatalog').select('Specialty,Type').limit(10000))]);
      catCounts = {};
      const add = (sp, k) => { const c = (catCounts[sp] = catCounts[sp] || { dx: 0, scans: 0, labs: 0, surgery: 0, procedure: 0 }); c[k] = (c[k] || 0) + 1; };
      dx.forEach((r) => add(r.Specialty, 'dx')); oc.forEach((r) => add(r.Specialty, r.Type));
      $('#catMissing').hidden = true;
    } catch (e) { catCounts = {}; $('#catMissing').hidden = false; }
    renderSpecGrid();
  }
  function renderSpecGrid() {
    const used = usedSpecs();
    const list = catShowAll ? specOpts.map(([k]) => k) : ['all', ...used];
    if (!list.includes($('#catFSpec').value)) $('#catFSpec').value = used[0] || 'all';
    const cur = $('#catFSpec').value;
    $('#catMore').hidden = SPEC_OK.length <= used.length;
    $('#catMore').innerHTML = B.icon(catShowAll ? 'chevron-up' : 'plus') + (catShowAll ? 'عيادات المركز بس' : 'تخصصات تانية');
    $('#specGrid').innerHTML = list.map((k) => {
      const c = catCounts[k] || {}, orders = (c.scans || 0) + (c.labs || 0) + (c.surgery || 0) + (c.procedure || 0);
      const clinics = depts.filter((d) => !d.hidden && (d.specialty || 'eye') === k).map((d) => d.label);
      return `<button type="button" class="spec-card ${k === cur ? 'on' : ''} ${k === 'all' ? 'shared' : ''}" data-spec="${k}">
        <span class="sc-ic">${B.icon(B.specIcon(k))}</span>
        <span class="sc-txt"><b>${esc(specName(k))}</b><small>${k === 'all' ? 'بيظهر في كل العيادات' : clinics.length ? esc(clinics.join('، ')) : 'مش مستخدم في عيادة'}</small></span>
        <span class="sc-num"><b>${c.dx || 0}</b><small>تشخيص</small></span>
        <span class="sc-num"><b>${orders}</b><small>طلب</small></span></button>`;
    }).join('');
    renderKinds();
  }
  function renderKinds() {
    const c = catCounts[$('#catFSpec').value] || {}, cur = $('#catFKind').value;
    $('#catKinds').innerHTML = Object.entries(KIND_LABEL).map(([k, l]) =>
      `<button type="button" role="tab" class="seg ${k === cur ? 'on' : ''}" data-kind="${k}" aria-selected="${k === cur}">${l} <span class="count">${c[k] || 0}</span></button>`).join('');
    const sp = $('#catFSpec').value;
    $('#catSpecIcon').innerHTML = B.icon(B.specIcon(sp)); $('#catSpecName').textContent = specName(sp) + ' — ' + KIND_LABEL[cur];
  }
  $('#specGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-spec]'); if (!b) return;
    $('#catFSpec').value = b.dataset.spec; $('#catFText').value = '';
    renderSpecGrid(); resetCat(); B.run(null, loadCatalog);
    if (window.innerWidth < 900) $('#catWork').scrollIntoView({ behavior: 'smooth' });
  });
  $('#catKinds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    $('#catFKind').value = b.dataset.kind; renderKinds(); resetCat(); B.run(null, loadCatalog);
  });
  $('#catMore').addEventListener('click', () => { catShowAll = !catShowAll; renderSpecGrid(); });
  async function loadCatalog() {
    const kind = $('#catFKind').value;
    let q = B.db.from(catTable(kind)).select('*').eq('Specialty', $('#catFSpec').value).order('SortOrder').order('NameEn').limit(3000);
    if (kind !== 'dx') q = q.eq('Type', kind);
    try { catRows = await B.q(q); $('#catMissing').hidden = true; } catch (e) { catRows = []; $('#catMissing').hidden = false; }
    renderCatalog();
  }
  function renderCatalog() {
    const t = $('#catFText').value.trim().toLowerCase();
    const rows = catRows.filter((r) => !t || [r.NameEn, r.NameAr, r.Code].some((x) => String(x || '').toLowerCase().includes(t)));
    $('#catCount').textContent = rows.length;
    $('#catTable tbody').innerHTML = rows.length ? rows.map((r) => `<tr class="${r.IsActive === false ? 'muted' : ''}">
      <td data-label="الكود"><span class="ltr strong">${esc(r.Code || '—')}</span></td>
      <td data-label="الاسم"><b class="ltr" style="display:block">${esc(r.NameEn)}</b>${r.NameAr ? `<span class="small muted">${esc(r.NameAr)}</span>` : ''}${r.IsActive === false ? ' <span class="chip">موقوف</span>' : ''}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-cat="${r[catKey($('#catFKind').value)]}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : `<tr><td colspan="3" class="muted" style="text-align:center;padding:24px">مفيش ${KIND_LABEL[$('#catFKind').value]} لسه في ${esc(specName($('#catFSpec').value))} — ضيف من الفورم.</td></tr>`;
  }
  function resetCat() {
    const kind = $('#catFKind').value;
    $('#catForm').reset(); $('#catId').value = ''; $('#catKind').value = kind; $('#catKind').disabled = false;
    $('#catSpec').value = $('#catFSpec').value || 'all'; $('#catActive').checked = true;
    $('#catFormTitle').textContent = 'إضافة لـ ' + specName($('#catSpec').value); $('#catDelete').hidden = true; $('#catCodeHint').hidden = kind !== 'dx';
  }
  $('#catNew').addEventListener('click', resetCat);
  $('#catFText').addEventListener('input', renderCatalog);
  $('#catKind').addEventListener('change', () => { $('#catCodeHint').hidden = $('#catKind').value !== 'dx'; });
  $('#catTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-cat]'); if (!b) return;
    const kind = $('#catFKind').value;
    const r = catRows.find((x) => String(x[catKey(kind)]) === b.dataset.editCat); if (!r) return;
    $('#catId').value = r[catKey(kind)]; $('#catKind').value = kind; $('#catKind').disabled = true;
    $('#catSpec').value = r.Specialty; $('#catEn').value = r.NameEn; $('#catAr').value = r.NameAr || ''; $('#catCode').value = r.Code || '';
    $('#catActive').checked = r.IsActive !== false; $('#catFormTitle').textContent = 'تعديل'; $('#catDelete').hidden = false;
  });
  $('#catForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const kind = $('#catKind').value;
      const row = { Specialty: $('#catSpec').value, NameEn: $('#catEn').value.trim(), NameAr: $('#catAr').value.trim() || null,
        Code: $('#catCode').value.trim() || null, IsActive: $('#catActive').checked };
      if (!row.NameEn) throw new Error('اكتب الاسم بالإنجليزي');
      if (kind !== 'dx') row.Type = kind;
      const id = $('#catId').value;
      if (id) await B.q(B.db.from(catTable(kind)).update(row).eq(catKey(kind), +id));
      else await B.q(B.db.from(catTable(kind)).insert(row));
      $('#catFKind').value = kind; $('#catFSpec').value = row.Specialty;
      if (row.Specialty !== 'all' && !usedSpecs().includes(row.Specialty)) catShowAll = true;
      await loadCatCounts(); resetCat(); await loadCatalog();
    }, 'تم الحفظ');
  });
  $('#catDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف العنصر ده من القائمة؟', { danger: true, okText: 'حذف' }))) return;
    const kind = $('#catKind').value;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from(catTable(kind)).delete().eq(catKey(kind), +$('#catId').value)); await loadCatCounts(); resetCat(); await loadCatalog(); }, 'تم الحذف');
  });

  // ------------------------------------------------------------------
  // Clinic rooms & medical devices
  // ------------------------------------------------------------------
  let rooms = [], devices = [], devConn = 'serial', lib = [];
  $('#roomDept').innerHTML = '<option value="">أي قسم</option>' + C.departments.map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');
  async function loadRooms() {
    try {
      [rooms, devices] = await Promise.all([
        B.q(B.db.from('ClinicRooms').select('*').order('SortOrder').order('Name')),
        B.q(B.db.from('MedicalDevices').select('*').order('Name'))
      ]);
      $('#roomsMissing').hidden = true;
    } catch (e) { rooms = []; devices = []; $('#roomsMissing').hidden = false; }
    try { lib = await B.q(B.db.from('DeviceModels').select('*').order('Manufacturer').order('Model')); } catch (e) { lib = []; }
    renderRooms(); renderLib();
  }
  function renderRooms() {
    const doctorsIn = (name) => data.users.filter((u) => String(u.AllowedRooms || '').split(',').map((x) => x.trim()).includes(name)).map((u) => u.FullName);
    $('#roomTable tbody').innerHTML = rooms.length ? rooms.map((r) => `<tr>
      <td data-label="العيادة"><b>${esc(r.Name)}</b>${r.IsActive === false ? ' <span class="chip">موقوفة</span>' : ''}</td>
      <td data-label="القسم">${esc((C.departments.find((d) => d.id === r.Department) || {}).label || r.Department || 'أي قسم')}</td>
      <td data-label="المكان">${esc(r.Floor || '—')}</td>
      <td data-label="الأطباء المسموح لهم">${doctorsIn(r.Name).map((n) => `<span class="chip">${esc(n)}</span>`).join(' ') || '<span class="muted small">الكل</span>'}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-room="${r.RoomID}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : '<tr><td colspan="5" class="muted" style="text-align:center;padding:20px">لا توجد عيادات بعد</td></tr>';
    $('#devTable tbody').innerHTML = devices.length ? devices.map((d) => `<tr>
      <td data-label="الجهاز"><b>${esc(d.Name)}</b><div class="small muted ltr">${esc(d.Model || '')}</div></td>
      <td data-label="النوع">${esc(KIND[d.Kind] || d.Kind)}</td>
      <td data-label="الربط">${d.Connection === 'serial' ? `<span class="chip chip-iris">كابل • <span class="ltr">${d.BaudRate || 9600}</span></span>` : '<span class="chip">ملف من الشبكة</span>'}</td>
      <td data-label="العيادة">${esc(d.Room || '—')}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-dev="${d.DeviceID}">${B.icon('edit')}تعديل</button></td></tr>`).join('')
      : '<tr><td colspan="5" class="muted" style="text-align:center;padding:20px">لا توجد أجهزة متسجلة</td></tr>';
    $('#devRoom').innerHTML = '<option value="">—</option>' + rooms.map((r) => `<option>${esc(r.Name)}</option>`).join('');
    const keep = B.$$('#roomsBox input:checked').map((i) => i.value);
    $('#roomsBox').innerHTML = rooms.length ? rooms.filter((r) => r.IsActive !== false).map((r) => `<label class="check" data-dept="${esc(r.Department || '')}"><input type="checkbox" value="${esc(r.Name)}" ${keep.includes(r.Name) ? 'checked' : ''}>${esc(r.Name)}</label>`).join('')
      : '<span class="small muted">أضف العيادات من "العيادات والأجهزة"</span>';
    if ($('#deptAll')) syncClinicPick();
  }
  const KIND = { autoref: 'أوتورف', tonometer: 'ضغط العين', lensmeter: 'لينسميتر', keratometer: 'كيراتوميتر', biometer: 'بيوميتر', oct: 'OCT', perimeter: 'مجال إبصار',
    fundus: 'تصوير قاع', laser: 'ليزر', lab: 'تحاليل', ecg: 'رسم قلب', ultrasound: 'سونار', xray: 'أشعة', vitals: 'علامات حيوية', other: 'آخر' };
  const FMT = { text: 'نص', xml: 'XML', csv: 'CSV', hl7: 'HL7', astm: 'ASTM', dicom: 'DICOM', pdf: 'PDF', image: 'صورة', binary: 'Binary' };
  const CONN = { serial: 'كابل RS-232', usb: 'USB', network: 'شبكة', file: 'ملف' };
  // ---- device library (reference for every model) ----
  function renderLib() {
    const t = ($('#libSearch').value || '').trim().toLowerCase();
    const rows = lib.filter((m) => !t || `${m.Manufacturer} ${m.Model}`.toLowerCase().includes(t));
    $('#libCount').textContent = lib.length;
    $('#libTable tbody').innerHTML = rows.length ? rows.map((m) => `<tr>
      <td data-label="الجهاز"><b class="ltr">${esc(m.Manufacturer)} ${esc(m.Model)}</b>${m.Notes ? `<div class="small muted">${esc(m.Notes.slice(0, 90))}${m.Notes.length > 90 ? '…' : ''}</div>` : ''}</td>
      <td data-label="النوع">${esc(KIND[m.Kind] || m.Kind)}</td>
      <td data-label="الربط والشكل"><span class="chip">${esc(CONN[m.Connection] || m.Connection)}</span> <span class="chip chip-iris">${esc(FMT[m.DataFormat] || m.DataFormat)}</span>${m.BaudRate ? ` <span class="chip ltr">${m.BaudRate} ${m.DataBits || ''}${(m.Parity || 'n')[0].toUpperCase()}${m.StopBits || ''}</span>` : ''}</td>
      <td data-label="الحالة">${m.Verified ? '<span class="chip chip-green">متجرّب</span>' : '<span class="chip chip-amber">مبدئي</span>'}${m.SampleOutput ? ' <span class="chip">فيه عينة</span>' : ''}${m.DocUrl ? ' <span class="chip">فيه Manual</span>' : ''}</td>
      <td class="actions"><button class="btn btn-sm" data-edit-lib="${m.ModelID}">${B.icon('edit')}فتح</button></td></tr>`).join('')
      : `<tr><td colspan="5" class="muted" style="text-align:center;padding:20px">${lib.length ? 'مفيش نتيجة' : 'المكتبة محتاجة تشغيل ملف 008 في Supabase'}</td></tr>`;
    $('#devLib').innerHTML = '<option value="">— اختار لو الجهاز موجود في المكتبة —</option>' +
      lib.map((m) => `<option value="${m.ModelID}">${esc(m.Manufacturer)} ${esc(m.Model)} — ${esc(KIND[m.Kind] || m.Kind)}</option>`).join('');
  }
  $('#libSearch').addEventListener('input', renderLib);
  const resetLib = () => { $('#libForm').reset(); $('#libId').value = ''; $('#libFormTitle').textContent = 'نوع جهاز جديد في المكتبة'; $('#libDelete').hidden = true; $('#libTestOut').innerHTML = ''; };
  $('#libNew').addEventListener('click', resetLib);
  $('#libTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-lib]'); if (!b) return;
    const m = lib.find((x) => String(x.ModelID) === b.dataset.editLib); if (!m) return;
    const set = (id, v) => ($('#' + id).value = v == null ? '' : String(v));
    set('libId', m.ModelID); set('libMaker', m.Manufacturer); set('libModel', m.Model); set('libKind', m.Kind); set('libConn', m.Connection); set('libFormat', m.DataFormat);
    set('libBaud', m.BaudRate); set('libBits', m.DataBits); set('libParity', m.Parity); set('libStop', m.StopBits);
    set('libNotes', m.Notes); set('libSample', m.SampleOutput); set('libDocUrl', m.DocUrl); $('#libVerified').checked = !!m.Verified;
    $('#libFormTitle').textContent = `${m.Manufacturer} ${m.Model}`; $('#libDelete').hidden = false; $('#libTestOut').innerHTML = '';
    $('#libForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#libTest').addEventListener('click', () => {
    const txt = $('#libSample').value;
    if (!txt.trim()) { B.toast('الصق عينة الأول', 'warn'); return; }
    const r = window.BegolDevices ? window.BegolDevices.parse(txt) : { od: {}, os: {} };
    const show = (o) => Object.entries(o || {}).map(([k, v]) => `${k} <b class="ltr">${esc(v)}</b>`).join(' • ') || '<span class="muted">—</span>';
    const any = Object.keys(r.od || {}).length || Object.keys(r.os || {}).length;
    $('#libTestOut').innerHTML = any ? `<div class="callout info small">البرنامج فهم العينة:<br>العين اليمنى: ${show(r.od)}<br>العين اليسرى: ${show(r.os)}${r.ipd ? `<br>PD <b>${esc(r.ipd)}</b>` : ''}</div>`
      : '<div class="callout warn small">البرنامج مافهمش أرقام مقاسات من العينة دي. احفظها في المكتبة وابعتهالي، وأنا أضيف طريقة قراءتها.</div>';
  });
  $('#libRead').addEventListener('click', async (e) => {
    if (!window.BegolDevices || !window.BegolDevices.readSerial) return;
    const btn = e.target.closest('button'); btn.disabled = true;
    try {
      const txt = await window.BegolDevices.readSerial({ BaudRate: +$('#libBaud').value || 9600, DataBits: +$('#libBits').value || 8, Parity: $('#libParity').value || 'none', StopBits: +$('#libStop').value || 1 });
      $('#libSample').value = txt; B.toast(`اتقرا ${txt.length} حرف من الجهاز`, 'success'); $('#libTest').click();
    } catch (err) { if (err && err.name !== 'NotFoundError') B.toast(err.message || String(err), 'error'); }
    finally { btn.disabled = false; }
  });
  $('#libDoc').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    B.run(null, async () => {
      const path = `${Date.now()}-${f.name.replace(/[^\w.-]+/g, '_')}`;
      const { error } = await B.db.storage.from('device-docs').upload(path, f, { contentType: f.type || 'application/octet-stream' });
      if (error) throw new Error('رفع الملف محتاج ملف 008 في Supabase (' + error.message + ')');
      $('#libDocUrl').value = 'storage:device-docs/' + path;
    }, 'اترفع الملف — دوس حفظ في المكتبة');
    e.target.value = '';
  });
  $('#libForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const n = (id) => ($('#' + id).value ? +$('#' + id).value : null);
      const row = { Manufacturer: $('#libMaker').value.trim(), Model: $('#libModel').value.trim(), Kind: $('#libKind').value, Connection: $('#libConn').value,
        DataFormat: $('#libFormat').value, BaudRate: n('libBaud'), DataBits: n('libBits'), Parity: $('#libParity').value || null, StopBits: n('libStop'),
        Notes: $('#libNotes').value.trim() || null, SampleOutput: $('#libSample').value || null, DocUrl: $('#libDocUrl').value.trim() || null, Verified: $('#libVerified').checked };
      if (!row.Manufacturer || !row.Model) throw new Error('اكتب الشركة والموديل');
      const id = $('#libId').value;
      if (id) await B.q(B.db.from('DeviceModels').update(row).eq('ModelID', +id)); else await B.q(B.db.from('DeviceModels').insert(row));
      resetLib(); await loadRooms();
    }, 'اتحفظ في المكتبة');
  });
  $('#libDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف نوع الجهاز ده من المكتبة؟', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from('DeviceModels').delete().eq('ModelID', +$('#libId').value)); resetLib(); await loadRooms(); }, 'تم الحذف');
  });
  // pick a model → fill the device form
  $('#devLib').addEventListener('change', () => {
    const m = lib.find((x) => String(x.ModelID) === $('#devLib').value);
    $('#devLibNote').textContent = m ? (m.Notes || '') : '';
    if (!m) return;
    if ([...$('#devKind').options].some((o) => o.value === m.Kind)) $('#devKind').value = m.Kind;
    $('#devModel').value = `${m.Manufacturer} ${m.Model}`;
    if (!$('#devName').value) $('#devName').value = `${KIND[m.Kind] || ''} ${m.Manufacturer}`.trim();
    setConn(m.Connection === 'serial' || m.Connection === 'usb' ? 'serial' : 'file');
    if (m.BaudRate) $('#devBaud').value = String(m.BaudRate);
    if (m.DataBits) $('#devBits').value = String(m.DataBits);
    if (m.Parity) $('#devParity').value = m.Parity;
    if (m.StopBits) $('#devStop').value = String(m.StopBits);
    if (!m.BaudRate && m.Connection === 'serial') B.toast('السرعة (Baud) مش متسجلة للجهاز ده — شوفها من إعدادات الجهاز', 'warn');
  });
  const resetRoom = () => { $('#roomForm').reset(); $('#roomId').value = ''; $('#roomActive').checked = true; $('#roomFormTitle').textContent = 'عيادة / غرفة جديدة'; $('#roomDelete').hidden = true; };
  const resetDev = () => { $('#devForm').reset(); $('#devId').value = ''; $('#devLibNote').textContent = ''; $('#devActive').checked = true; setConn('serial'); $('#devFormTitle').textContent = 'جهاز جديد'; $('#devDelete').hidden = true; };
  function setConn(c) {
    devConn = c;
    B.$$('#devConn [data-conn]').forEach((b) => b.classList.toggle('active', b.dataset.conn === c));
    B.$$('[data-conn-box]').forEach((x) => (x.hidden = x.dataset.connBox !== c));
  }
  $('#devConn').addEventListener('click', (e) => { const b = e.target.closest('[data-conn]'); if (b) setConn(b.dataset.conn); });
  $('#roomNew').addEventListener('click', resetRoom);
  $('#devNew').addEventListener('click', resetDev);
  $('#roomTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-room]'); if (!b) return;
    const r = rooms.find((x) => String(x.RoomID) === b.dataset.editRoom); if (!r) return;
    $('#roomId').value = r.RoomID; $('#roomName').value = r.Name; $('#roomDept').value = r.Department || '';
    $('#roomFloor').value = r.Floor || ''; $('#roomActive').checked = r.IsActive !== false;
    $('#roomFormTitle').textContent = 'تعديل ' + r.Name; $('#roomDelete').hidden = false;
  });
  $('#devTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-dev]'); if (!b) return;
    const d = devices.find((x) => String(x.DeviceID) === b.dataset.editDev); if (!d) return;
    $('#devId').value = d.DeviceID; $('#devName').value = d.Name; $('#devLib').value = d.ModelID ? String(d.ModelID) : ''; $('#devKind').value = d.Kind; $('#devModel').value = d.Model || '';
    setConn(d.Connection === 'serial' ? 'serial' : 'file');
    $('#devBaud').value = String(d.BaudRate || 9600); $('#devBits').value = String(d.DataBits || 8); $('#devParity').value = d.Parity || 'none';
    $('#devStop').value = String(d.StopBits || 1); $('#devRoom').value = d.Room || ''; $('#devNotes').value = d.Notes || '';
    $('#devActive').checked = d.IsActive !== false; $('#devFormTitle').textContent = 'تعديل ' + d.Name; $('#devDelete').hidden = false;
  });
  $('#roomForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const row = { Name: $('#roomName').value.trim(), Department: $('#roomDept').value || null, Floor: $('#roomFloor').value.trim() || null, IsActive: $('#roomActive').checked };
      if (!row.Name) throw new Error('اكتب اسم العيادة');
      const id = $('#roomId').value;
      if (id) await B.q(B.db.from('ClinicRooms').update(row).eq('RoomID', +id)); else await B.q(B.db.from('ClinicRooms').insert(row));
      resetRoom(); await loadRooms();
    }, 'تم حفظ العيادة');
  });
  $('#roomDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف العيادة دي؟', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from('ClinicRooms').delete().eq('RoomID', +$('#roomId').value)); resetRoom(); await loadRooms(); }, 'تم الحذف');
  });
  $('#devForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(e.submitter, async () => {
      const row = { Name: $('#devName').value.trim(), Kind: $('#devKind').value, Model: $('#devModel').value.trim() || null, Connection: devConn,
        BaudRate: +$('#devBaud').value, DataBits: +$('#devBits').value, Parity: $('#devParity').value, StopBits: +$('#devStop').value,
        Room: $('#devRoom').value || null, Notes: $('#devNotes').value.trim() || null, IsActive: $('#devActive').checked };
      if (!row.Name) throw new Error('اكتب اسم الجهاز');
      const id = $('#devId').value;
      const write = (r) => (id ? B.q(B.db.from('MedicalDevices').update(r).eq('DeviceID', +id)) : B.q(B.db.from('MedicalDevices').insert(r)));
      const m = lib.find((x) => String(x.ModelID) === $('#devLib').value);
      try { await write(m ? { ...row, ModelID: m.ModelID, DataFormat: m.DataFormat } : row); }
      catch (err) { if (!/column|schema cache|check/i.test(err.message || '')) throw err; await write({ ...row, Kind: ['autoref', 'tonometer', 'lensmeter', 'keratometer', 'oct'].includes(row.Kind) ? row.Kind : 'other' }); }
      resetDev(); await loadRooms();
    }, 'تم حفظ الجهاز');
  });
  $('#devDelete').addEventListener('click', async (e) => {
    if (!(await B.confirm('حذف الجهاز ده؟', { danger: true, okText: 'حذف' }))) return;
    B.run(e.target.closest('button'), async () => { await B.q(B.db.from('MedicalDevices').delete().eq('DeviceID', +$('#devId').value)); resetDev(); await loadRooms(); }, 'تم الحذف');
  });

  // ------------------------------------------------------------------
  // Patients registry: every file, old and new
  // ------------------------------------------------------------------
  const PT_PAGE = 50;
  let ptLoaded = false, ptPage = 0, ptTotal = 0;
  function ptQuery(cols, opts) {
    let q = B.db.from('Patients').select(cols, opts);
    const st = $('#ptState').value;
    if (st === 'active') q = q.eq('IsArchived', false); else if (st === 'archived') q = q.eq('IsArchived', true);
    if ($('#ptIns').value) q = q.eq('InsuranceType', $('#ptIns').value);
    const term = $('#ptSearch').value.trim().replace(/[%,()]/g, ' ').trim();
    if (term) {
      if (/^\d+$/.test(term)) {
        q = term.length >= 7 ? q.or(`Mobile1.ilike.%${term}%,NationalID.ilike.%${term}%`) : q.or(`PatientID.eq.${term},Mobile1.ilike.%${term}%,FileNumber.eq.${term}`);
      } else {
        term.split(/\s+/).forEach((w) => { q = q.ilike('FullName', `%${w}%`); });
      }
    }
    const sort = $('#ptSort').value;
    if (sort === 'name') q = q.order('FullName');
    else if (sort === 'id') q = q.order('PatientID');
    else q = q.order('PatientID', { ascending: sort === 'old' });
    return q;
  }
  async function loadPatients() {
    const from = ptPage * PT_PAGE;
    const { data, count, error } = await ptQuery('PatientID,FileNumber,FullName,Mobile1,Age,Gender,InsuranceType,InsuranceCompany,CreatedDate,IsArchived', { count: 'exact' })
      .range(from, from + PT_PAGE - 1);
    if (error) throw error;
    ptTotal = count || 0;
    const rows = data || [];
    // last visit per patient on this page
    const last = {};
    if (rows.length) {
      const ids = rows.map((r) => r.PatientID);
      const q = await B.q(B.db.from('PatientQueue').select('PatientID,VisitDate,ArrivedTime').in('PatientID', ids).order('ArrivedTime', { ascending: false }).limit(1000)).catch(() => []);
      q.forEach((r) => { if (!last[r.PatientID]) last[r.PatientID] = r.VisitDate || r.ArrivedTime; });
    }
    $('#ptCount').textContent = ptTotal.toLocaleString('en-US');
    $('#ptRange').textContent = ptTotal ? `عرض ${from + 1}–${from + rows.length} من ${ptTotal.toLocaleString('en-US')} ملف` : '';
    $('#ptPrev').disabled = ptPage === 0;
    $('#ptNext').disabled = from + rows.length >= ptTotal;
    $('#ptTable tbody').innerHTML = rows.length ? rows.map((r) => `<tr>
      <td data-label="الملف"><b class="ltr">${r.PatientID}</b>${r.FileNumber && String(r.FileNumber) !== String(r.PatientID) ? `<div class="small muted ltr">${esc(r.FileNumber)}</div>` : ''}</td>
      <td data-label="الاسم"><span class="strong">${esc(r.FullName)}</span>${r.IsArchived ? ' <span class="chip">مؤرشف</span>' : ''}</td>
      <td data-label="الموبايل"><span class="ltr">${esc(r.Mobile1 || '—')}</span></td>
      <td data-label="السن">${esc(r.Age || '—')}${r.Gender ? ' <span class="muted small">' + esc(r.Gender) + '</span>' : ''}</td>
      <td data-label="الحساب">${r.InsuranceType === 'تأمين' ? `<span class="chip chip-amber">${esc(r.InsuranceCompany || 'تأمين')}</span>` : '<span class="chip">نقدي</span>'}</td>
      <td data-label="تاريخ الفتح">${r.CreatedDate ? B.fmtDate(r.CreatedDate) : '—'}</td>
      <td data-label="آخر زيارة">${last[r.PatientID] ? B.fmtDate(last[r.PatientID]) : '<span class="muted">—</span>'}</td>
      <td class="actions"><a class="btn btn-sm" href="reception.html?patient=${r.PatientID}">${B.icon('user')}فتح الملف</a></td></tr>`).join('')
      : `<tr><td colspan="8" class="muted" style="text-align:center;padding:24px">مفيش ملفات بالبحث ده. جرّب "الكل" بدل "الملفات الفعّالة".</td></tr>`;
  }
  let ptT = null;
  $('#ptFilter').addEventListener('input', () => { clearTimeout(ptT); ptT = setTimeout(() => { ptPage = 0; B.run(null, loadPatients); }, 300); });
  $('#ptFilter').addEventListener('submit', (e) => { e.preventDefault(); ptPage = 0; B.run(null, loadPatients); });
  $('#ptPrev').addEventListener('click', () => { if (ptPage > 0) { ptPage--; B.run(null, loadPatients); } });
  $('#ptNext').addEventListener('click', () => { ptPage++; B.run(null, loadPatients); });
  $('#ptExport').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const rows = [];
    for (let from = 0; from < 50000; from += 1000) {
      const { data, error } = await ptQuery('PatientID,FileNumber,FullName,Mobile1,NationalID,Age,Gender,City,District,InsuranceType,InsuranceCompany,CreatedDate')
        .range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    const head = ['رقم الملف', 'رقم قديم', 'الاسم', 'الموبايل', 'الرقم القومي', 'السن', 'النوع', 'المحافظة', 'الحي', 'الحساب', 'شركة التأمين', 'تاريخ الفتح'];
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '\ufeff' + [head.map(cell).join(','), ...rows.map((r) => [r.PatientID, r.FileNumber, r.FullName, r.Mobile1, r.NationalID, r.Age, r.Gender, r.City, r.District, r.InsuranceType, r.InsuranceCompany, r.CreatedDate ? String(r.CreatedDate).slice(0, 10) : ''].map(cell).join(','))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `patients-${B.today()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, 'تم تصدير ملف المرضى'));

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
  let brandLogo = '', brandTheme = 'light', counterList = [];
  // system logo + login picture (owner): stored as public files in the "branding" bucket
  const SYS_LOGO_DEFAULT = 'assets/bigol-logo.png', SYS_MARK_DEFAULT = 'assets/bigol-mark.png', SYS_SCENE_DEFAULT = '';
  let sysLogo = C.systemLogo || '', sysMark = C.systemMark || '', sysScene = C.loginScene || '';
  const slaShow = () => {
    $('#slaImg').src = sysLogo || ''; $('#slaImg').hidden = !sysLogo;
    $('#slaMark').src = sysMark || ''; $('#slaMark').closest('.sla-mark').hidden = !sysMark;
  };
  async function uploadBranding(file, prefix) {
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${prefix}-${Date.now()}.${ext}`;
    const { error } = await B.db.storage.from('branding').upload(path, file, { contentType: file.type || 'image/png', upsert: true });
    if (error) throw new Error('الرفع محتاج ملف 007 في Supabase (' + error.message + ')');
    return B.db.storage.from('branding').getPublicUrl(path).data.publicUrl;
  }
  $('#slaFile').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 3 * 1024 * 1024) { B.toast('الشعار كبير (أكتر من 3 ميجا) — صغّره الأول', 'warn'); e.target.value = ''; return; }
    B.run(null, async () => { sysLogo = await uploadBranding(f, 'system-logo'); slaShow(); }, 'اترفع — دوس حفظ هوية المركز');
    e.target.value = '';
  });
  $('#slaScene').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    B.run(null, async () => { sysScene = await uploadBranding(f, 'login-scene'); }, 'اترفعت الصورة — دوس حفظ هوية المركز');
    e.target.value = '';
  });
  $('#slaMarkFile').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    B.run(null, async () => { sysMark = await uploadBranding(f, 'system-mark'); slaShow(); }, 'اترفعت العلامة — دوس حفظ هوية المركز');
    e.target.value = '';
  });
  $('#slaDefault').addEventListener('click', () => { sysLogo = SYS_LOGO_DEFAULT; sysMark = SYS_MARK_DEFAULT; slaShow(); });
  $('#slaAva').addEventListener('click', () => { sysLogo = 'assets/ava-bigol-logo.png'; sysMark = SYS_MARK_DEFAULT; slaShow(); });
  $('#slaNone').addEventListener('click', () => { sysLogo = ''; sysMark = ''; slaShow(); });
  $('#slaSceneAva').addEventListener('click', () => { sysScene = 'assets/ava-bigol-scene.jpg'; B.toast('هتظهر بعد الحفظ', 'info'); });
  $('#slaSceneNone').addEventListener('click', () => { sysScene = ''; B.toast('هترجع العلامة الكبيرة بعد الحفظ', 'info'); });
  // Ticket-machine buttons: [] = automatic by the clinic specialty
  let kbList = [], kbAuto = true;
  const KB_ICONS = ['stethoscope', 'refresh', 'calendar', 'file', 'scan', 'zap', 'scalpel', 'tooth', 'sparkles', 'baby', 'heart', 'ear', 'bone', 'droplet', 'activity', 'ticket', 'pill', 'eye'];
  const KB_ICON_AR = { stethoscope: 'سماعة', refresh: 'متابعة', calendar: 'حجز', file: 'ورقة', scan: 'أشعة', zap: 'ليزر', scalpel: 'جراحة', tooth: 'سنة', sparkles: 'تجميل',
    baby: 'طفل', heart: 'قلب', ear: 'أذن', bone: 'عظام', droplet: 'نقطة', activity: 'نبض', ticket: 'تذكرة', pill: 'دواء', eye: 'عين' };
  const KB_PRESET_LABEL = { eye: 'عيون', surgery: 'جراحة', dental: 'أسنان', derma: 'جلدية وتجميل', obgyn: 'نساء وتوليد', peds: 'أطفال', ent: 'أنف وأذن', cardio: 'قلب', ortho: 'عظام', physio: 'علاج طبيعي', generic: 'عام (أي عيادة)' };
  $('#kbPreset').innerHTML = '<option value="">تلقائي حسب تخصص العيادة</option>' + Object.keys(B.KIOSK_PRESETS).map((k) => `<option value="${k}">جاهز: ${esc(KB_PRESET_LABEL[k] || k)}</option>`).join('');
  function renderKb() {
    const list = kbAuto ? B.KIOSK_PRESETS[B.kioskPresetKey()] : kbList;
    $('#kbHint').textContent = kbAuto ? `دلوقتي الأزرار بتتحدد لوحدها حسب التخصص (${KB_PRESET_LABEL[B.kioskPresetKey()] || ''}). عدّل أي زرار وهتتحول لأزرارك إنت.` : 'كل زرار له حرف بيتكتب قبل الرقم (مثلاً X-3 للخلع) والنداء بيقول الحرف.';
    $('#kbList').innerHTML = list.map((k, i) => `<div class="kb-row" data-row="${i}">
      <select class="select kb-ic" data-k="icon" aria-label="الأيقونة">${KB_ICONS.map((n) => `<option value="${n}" ${n === k.icon ? 'selected' : ''}>${KB_ICON_AR[n] || n}</option>`).join('')}</select>
      <span class="kb-prev">${B.icon(k.icon || 'ticket')}</span>
      <input class="input" data-k="label" value="${esc(k.label)}" aria-label="اسم الزرار">
      <input class="input" data-k="sub" value="${esc(k.sub || '')}" placeholder="سطر صغير تحت الاسم" aria-label="الوصف">
      <input class="input ltr kb-pre" data-k="prefix" value="${esc(k.prefix || 'A')}" maxlength="1" aria-label="حرف التذكرة">
      <button type="button" class="btn-icon" data-kb-del="${i}" title="حذف">${B.icon('trash')}</button></div>`).join('');
  }
  function kbMakeOwn() { if (kbAuto) { kbList = B.KIOSK_PRESETS[B.kioskPresetKey()].map((k) => ({ ...k })); kbAuto = false; } }
  $('#kbList').addEventListener('input', (e) => {
    const row = e.target.closest('.kb-row'), key = e.target.dataset.k; if (!row || !key) return;
    kbMakeOwn();
    let val = e.target.value;
    if (key === 'prefix') { val = val.toUpperCase().replace(/[^A-Z]/g, ''); e.target.value = val; }
    kbList[+row.dataset.row][key] = val;
    if (key === 'icon') row.querySelector('.kb-prev').innerHTML = B.icon(val);
    $('#kbPreset').value = '_own';
  });
  $('#kbList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kb-del]'); if (!b) return;
    kbMakeOwn(); kbList.splice(+b.dataset.kbDel, 1); renderKb();
  });
  $('#kbAdd').addEventListener('click', () => {
    kbMakeOwn();
    const used = kbList.map((k) => k.prefix);
    const letter = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((l) => !used.includes(l)) || 'Z';
    kbList.push({ kind: 'k' + Date.now().toString(36), label: 'خدمة جديدة', sub: '', icon: 'ticket', prefix: letter }); renderKb();
  });
  $('#kbPreset').addEventListener('change', () => {
    const p = $('#kbPreset').value;
    if (!p) { kbAuto = true; kbList = []; } else if (B.KIOSK_PRESETS[p]) { kbAuto = false; kbList = B.KIOSK_PRESETS[p].map((k) => ({ ...k })); }
    renderKb();
  });
  // App icon: source image (data URL) → rendered PNGs uploaded on save
  let icoSrc = null, icoDirty = false, icoUrls = null;
  function drawIcon(size, scale, img) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = $('#icoBg').value; g.fillRect(0, 0, size, size);
    if (img) {
      const box = size * scale, r = Math.min(box / img.width, box / img.height);
      const w = img.width * r, h = img.height * r;
      g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    }
    return c;
  }
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  async function renderIcon() {
    const v = (id) => ($('#' + id) ? $('#' + id).value.trim() : '');
    $('#icoName').textContent = v('bIconLabel') === 'system' ? (v('bAppName') || v('bSystem') || B.appName())
      : (v('bClinicShort') || v('bClinic').split(/\s+/).slice(0, 3).join(' ') || B.appName());
    $('#icoZoomVal').textContent = $('#icoZoom').value + '%';
    if (!icoSrc) {
      $('#icoPreview').innerHTML = icoUrls && icoUrls.i192 ? `<img src="${icoUrls.i192}" alt="">` : '<img src="assets/icons/icon-192.png" alt="">';
      return;
    }
    const img = await loadImg(icoSrc).catch(() => null);
    $('#icoPreview').innerHTML = '';
    $('#icoPreview').appendChild(drawIcon(192, $('#icoZoom').value / 100, img));
  }
  async function uploadIcons() {
    if (!icoDirty) return null;
    if (!icoSrc) return { appIcon192: '', appIcon512: '', appIconMaskable: '' };
    const img = await loadImg(icoSrc);
    const z = $('#icoZoom').value / 100, stamp = Date.now();
    const blob = (cv) => new Promise((res) => cv.toBlob(res, 'image/png'));
    const files = [['i192', drawIcon(192, z, img)], ['i512', drawIcon(512, z, img)], ['mask', drawIcon(512, Math.min(z, 0.62), img)], ['i180', drawIcon(180, z, img)]];
    const out = {};
    for (const [k, cv] of files) {
      const path = `app-icon-${k}-${stamp}.png`;
      const { error } = await B.db.storage.from('branding').upload(path, await blob(cv), { contentType: 'image/png', upsert: true });
      if (error) throw new Error('رفع الأيقونة محتاج تشغيل ملف 007 في Supabase (' + error.message + ')');
      out[k] = B.db.storage.from('branding').getPublicUrl(path).data.publicUrl;
    }
    return { appIcon192: out.i192, appIcon512: out.i512, appIconMaskable: out.mask, appIcon180: out.i180 };
  }
  $('#icoFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    icoSrc = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    icoDirty = true; renderIcon(); e.target.value = '';
  });
  $('#icoFromLogo').addEventListener('click', () => {
    if (!brandLogo) { B.toast('ارفع شعار المركز الأول من قسم "الشعار والألوان"', 'warn'); return; }
    icoSrc = brandLogo; icoDirty = true; renderIcon();
  });
  $('#icoReset').addEventListener('click', () => { icoSrc = null; icoUrls = null; icoDirty = true; renderIcon(); });
  $('#icoBgWhite').addEventListener('click', () => { $('#icoBg').value = '#ffffff'; if (icoSrc) icoDirty = true; renderIcon(); });
  ['icoBg', 'icoZoom'].forEach((id) => $('#' + id).addEventListener('input', () => { if (icoSrc) icoDirty = true; renderIcon(); }));
  ['bAppName', 'bIconLabel', 'bClinicShort', 'bClinic', 'bSystem'].forEach((id) => $('#' + id).addEventListener('input', renderIcon));
  $('#bIconLabel').addEventListener('change', renderIcon);
  function renderCounterList() {
    $('#bCounterList').innerHTML = counterList.length ? counterList.map((n, i) => `<span class="chip" style="font-size:14px;padding:6px 12px">${esc(n)}
      <button type="button" class="btn-icon" data-del-counter="${i}" aria-label="حذف ${esc(n)}" style="width:22px;height:22px;min-height:0">${B.icon('x')}</button></span>`).join('')
      : '<span class="muted small">لا توجد شبابيك، أضف شباك واحد على الأقل.</span>';
  }
  function initBrand() {
    $('#bPresets').innerHTML = PRESETS_COLORS.map(([p, sdb, n]) =>
      `<button type="button" class="chip" data-preset="${p}|${sdb}" title="${n}" style="padding:4px 10px;cursor:pointer;border:1px solid var(--line)">
        <span class="dot" style="background:${p};width:14px;height:14px"></span><span class="dot" style="background:${sdb};width:14px;height:14px"></span>${n}</button>`).join('');
    fillBrandForm(C);
    B.decorate($('[data-pane="brand"]'));
  }
  function fillBrandForm(c) {
    const set = (id, v) => ($('#' + id).value = v ?? '');
    set('bClinic', c.clinicName); set('bClinicEn', c.clinicNameEn); set('bAppName', c.appName); set('bIconLabel', c.iconLabel === 'system' ? 'system' : 'clinic'); set('bClinicShort', c.clinicShortName); set('bSystem', c.systemName); set('bSystemEn', c.systemNameEn);
    set('bPhone', c.phone); set('bAddress', c.address); set('bFooter', c.ticketFooter); set('bDev', c.developer);
    set('bPrimary', c.primaryColor); set('bPrimaryHex', c.primaryColor); set('bSidebar', c.sidebarColor); set('bSidebarHex', c.sidebarColor);
    set('bSlotStart', c.slotStart); set('bSlotEnd', c.slotEnd); set('bSlotStep', c.slotStep); set('bCurrency', c.currency);
    counterList = (c.counters || []).slice(); renderCounterList();
    kbAuto = !(Array.isArray(c.kioskButtons) && c.kioskButtons.length);
    kbList = kbAuto ? [] : c.kioskButtons.map((k) => ({ ...k }));
    $('#kbPreset').value = ''; if (!kbAuto) { $('#kbPreset').innerHTML.includes('_own') || $('#kbPreset').insertAdjacentHTML('beforeend', '<option value="_own">أزراري أنا</option>'); $('#kbPreset').value = '_own'; }
    renderKb();
    set('bCounterText', c.tvCounterText || B.DEFAULTS.tvCounterText); set('bClinicText', c.tvClinicText || B.DEFAULTS.tvClinicText);
    set('bTvRate', c.tvRate || 0.9); set('bTvPitch', c.tvPitch || 1); set('bTvChime', c.tvChime || 'airport');
    $('#bTvRateVal').textContent = c.tvRate || 0.9; $('#bTvPitchVal').textContent = c.tvPitch || 1;
    set('bDilDefault', (c.dilationMinutes || {}).default); set('bDilCyclo', (c.dilationMinutes || {}).cyclo);
    brandTheme = c.theme || 'light';
    B.$$('#bTheme [data-theme-opt]').forEach((b) => b.classList.toggle('active', b.dataset.themeOpt === brandTheme));
    set('bTvRepeat', String(c.tvRepeat || 2)); set('bTvVoice', c.tvVoice === false ? '0' : '1'); set('bTvTicker', c.tvTicker); set('bTvNames', c.tvShowNames === true ? '1' : '0');
    set('bPaper', c.printPaper === 'A5' || c.printPaper === 'A4' ? c.printPaper : 'ask'); set('bHeaderLine', c.printHeaderLine); set('bPrintFooter', c.printFooter);
    $('#bPrintLogo').checked = c.printShowLogo !== false; $('#bPrintSign').checked = c.printSignature !== false;
    $('#bPreprinted').checked = !!c.printPreprinted; set('bTopSpace', c.printTopSpace ?? 40);
    $('#bTopSpaceWrap').hidden = !c.printPreprinted;
    set('bTicketWidth', String(+c.ticketWidth === 58 ? 58 : 80)); set('bTicketNote', c.ticketNote);
    $('#bTicketLogo').checked = c.ticketShowLogo !== false;
    brandLogo = c.logo || '';
    sysLogo = c.systemLogo === undefined ? SYS_LOGO_DEFAULT : (c.systemLogo || ''); sysScene = c.loginScene === undefined ? SYS_SCENE_DEFAULT : (c.loginScene || '');
    sysMark = c.systemMark === undefined ? SYS_MARK_DEFAULT : (c.systemMark || ''); slaShow();
    icoUrls = c.appIcon192 ? { i192: c.appIcon192 } : null; icoSrc = null; icoDirty = false;
    $('#icoBg').value = c.appIconBg || c.sidebarColor || '#0B2239'; $('#icoZoom').value = c.appIconZoom || 70;
    renderIcon();
    renderBrandPreview();
  }
  function collectBrand() {
    const v = (id) => $('#' + id).value.trim();
    if (!v('bClinic') || !v('bSystem')) throw new Error('اسم المركز واسم النظام مطلوبان');
    const hex = (x, d) => (/^#[0-9a-f]{6}$/i.test(x) ? x : d);
    return {
      clinicName: v('bClinic'), clinicNameEn: v('bClinicEn'), appName: v('bAppName'), iconLabel: v('bIconLabel') === 'system' ? 'system' : 'clinic', clinicShortName: v('bClinicShort'), systemName: v('bSystem'), systemNameEn: v('bSystemEn'),
      systemLogo: sysLogo, systemMark: sysMark, loginScene: sysScene,
      phone: v('bPhone'), address: v('bAddress'), ticketFooter: v('bFooter'), developer: v('bDev'), logo: brandLogo,
      primaryColor: hex(v('bPrimaryHex'), B.DEFAULTS.primaryColor), sidebarColor: hex(v('bSidebarHex'), B.DEFAULTS.sidebarColor),
      slotStart: v('bSlotStart') || '16:00', slotEnd: v('bSlotEnd') || '22:00', slotStep: Math.max(5, +v('bSlotStep') || 20),
      currency: v('bCurrency') || 'ج.م',
      counters: counterList.length ? counterList.slice() : ['شباك 1'],
      tvCounterText: v('bCounterText') || B.DEFAULTS.tvCounterText, tvClinicText: v('bClinicText') || B.DEFAULTS.tvClinicText,
      tvRate: +v('bTvRate') || 0.9, tvPitch: +v('bTvPitch') || 1, tvChime: v('bTvChime') || 'airport',
      dilationMinutes: { default: Math.max(1, +v('bDilDefault') || 15), cyclo: Math.max(1, +v('bDilCyclo') || 45) },
      theme: brandTheme,
      tvRepeat: +v('bTvRepeat') || 2, tvVoice: v('bTvVoice') !== '0', tvTicker: v('bTvTicker'), tvShowNames: v('bTvNames') === '1',
      printPaper: ['A4', 'A5'].includes(v('bPaper')) ? v('bPaper') : 'ask', printHeaderLine: v('bHeaderLine'), printFooter: v('bPrintFooter'),
      printShowLogo: $('#bPrintLogo').checked, printSignature: $('#bPrintSign').checked,
      printPreprinted: $('#bPreprinted').checked, printTopSpace: Math.min(120, Math.max(0, +v('bTopSpace') || 0)),
      ticketWidth: +v('bTicketWidth') === 58 ? 58 : 80, ticketNote: v('bTicketNote'), ticketShowLogo: $('#bTicketLogo').checked,
      kioskButtons: kbAuto ? [] : kbCheck()
    };
  }
  function kbCheck() {
    const list = kbList.filter((k) => (k.label || '').trim());
    if (!list.length) throw new Error('ماكينة الأرقام محتاجة زرار واحد على الأقل');
    const seen = new Set();
    list.forEach((k) => {
      if (!/^[A-Z]$/.test(k.prefix || '')) throw new Error(`حرف التذكرة لزرار "${k.label}" لازم يكون حرف إنجليزي واحد`);
      if (seen.has(k.prefix)) throw new Error(`الحرف ${k.prefix} متكرر في أكتر من زرار`);
      seen.add(k.prefix);
    });
    return list.map((k) => ({ kind: k.kind, label: k.label.trim(), sub: (k.sub || '').trim(), icon: k.icon || 'ticket', prefix: k.prefix }));
  }
  $('#bCounterList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del-counter]'); if (!b) return;
    const n = counterList[+b.dataset.delCounter];
    if (!(await B.confirm(`حذف "${n}"؟ (اضغط حفظ هوية المركز بعدها)`, { danger: true, okText: 'حذف' }))) return;
    counterList.splice(+b.dataset.delCounter, 1); renderCounterList();
  });
  const addCounter = () => {
    const n = $('#bCounterNew').value.trim();
    if (!n) return;
    if (counterList.includes(n)) { B.toast('الشباك ده موجود بالفعل', 'warn'); return; }
    counterList.push(n); $('#bCounterNew').value = ''; renderCounterList();
    B.toast(`تمت إضافة "${n}" — اضغط حفظ هوية المركز`, 'info');
  };
  $('#bCounterAdd').addEventListener('click', addCounter);
  $('#bCounterNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCounter(); } });
  ['bTvRate', 'bTvPitch'].forEach((id) => $('#' + id).addEventListener('input', () => { $('#' + id + 'Val').textContent = $('#' + id).value; }));
  $('#bTestCall').addEventListener('click', async () => {
    let d; try { d = collectBrand(); } catch (e) { B.toast(e.message, 'warn'); return; }
    B.tvAudio();
    const w = (d.counters || [])[0] || 'شباك 1';
    await new Promise((r) => setTimeout(r, B.tvChime(d.tvChime)));
    if (d.tvVoice === false) return;
    if (!B.tvVoices().length) B.toast('الجهاز ده مفيهوش صوت عربي — جرّب من Microsoft Edge', 'warn');
    await B.tvSay(B.callText('counter', { prefix: 'A', number: 12, counter: w }, d), d);
    await new Promise((r) => setTimeout(r, 500));
    await B.tvSay(B.callText('clinic', { number: 7, name: 'محمد أحمد', dept: 'عيادة الكشف', doctor: 'سارة منير' }, d), d);
  });
  $('#bTheme').addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-opt]'); if (!b) return;
    brandTheme = b.dataset.themeOpt;
    B.$$('#bTheme [data-theme-opt]').forEach((x) => x.classList.toggle('active', x === b));
  });
  $('#bPaperReset').addEventListener('click', () => { localStorage.removeItem('begol-paper'); B.toast('هيسألك عن حجم الورق تاني على الجهاز ده', 'success'); });
  $('#bPreprinted').addEventListener('change', () => { $('#bTopSpaceWrap').hidden = !$('#bPreprinted').checked; });
  // Print previews use the values in the form (before saving)
  function withDraft(fn) {
    let d; try { d = collectBrand(); } catch (e) { B.toast(e.message, 'warn'); return; }
    const keep = {}; Object.keys(d).forEach((k) => { keep[k] = C[k]; C[k] = d[k]; });
    Promise.resolve().then(fn).finally(() => Object.assign(C, keep));
  }
  const SAMPLE_P = { FullName: 'محمد أحمد علي حسن', PatientID: 1024, Age: 45, Gender: 'ذكر', Mobile1: '01012345678', InsuranceType: 'نقدي' };
  $('#bPreviewRx').addEventListener('click', () => withDraft(() => B.print(`${B.letterhead('روشتة علاجية', 'PRESCRIPTION', { no: 'Q-261205-12' })}${B.patientPanel(SAMPLE_P)}
    ${B.sec('التشخيص', `<div>${B.eyeTag('OU')}<b class="ltr">Allergic conjunctivitis</b></div>`)}
    <section class="sec"><div class="sec-h">العلاج</div><div class="sec-b"><div class="rx">℞</div>
      <div class="item"><span class="n">1</span><div class="t"><div class="en">Optipred eye drops</div><div class="d">${B.eyeTag('OU')}نقطة 4 مرات يومياً — لمدة أسبوع</div></div></div>
      <div class="item"><span class="n">2</span><div class="t"><div class="en">Systane Ultra</div><div class="d">${B.eyeTag('OU')}نقطة عند اللزوم — لمدة شهر</div></div></div></div></section>
    ${B.printEnd(me.FullName, 'استشاري طب وجراحة العيون')}`, { title: 'معاينة روشتة' })));
  $('#bPreviewReport').addEventListener('click', () => withDraft(() => B.print(`${B.letterhead('تقرير فحص وأشعة', 'INVESTIGATION REPORT', { no: 'INV-000123' })}
    ${B.patientPanel(SAMPLE_P, [['الفحص', '<span class="ltr">OCT Macula</span>', true], ['العين', B.eyeText('العين اليمنى (OD)')], ['الطبيب المحوِّل', 'د. سارة منير']])}
    ${B.sec('التقرير', '<div class="pre">سمك الماكولا في الحدود الطبيعية، لا يوجد ارتشاح أو سوائل تحت الشبكية.</div>')}
    ${B.printEnd(me.FullName, 'أخصائي الفحوصات')}`, { title: 'معاينة تقرير' })));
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
      const icons = await uploadIcons();
      if (icons) Object.assign(data, icons, { appIconBg: $('#icoBg').value, appIconZoom: +$('#icoZoom').value });
      const saved = await B.rpc('save_app_settings', { p_data: data });
      icoDirty = false;
      localStorage.setItem(B.settingsKey(), JSON.stringify(saved || data));
      B.applySettings(saved || data);
      B.$$('.sidebar .brand, .topbar').forEach((el) => {
        const old = el.querySelector('.iris-mark, .brand-logo');
        if (old) old.outerHTML = B.mark();
      });
      B.$$('.brand-name').forEach((el) => (el.textContent = C.systemName));
      B.$$('.brand-sub').forEach((el) => (el.textContent = C.clinicName || 'نظام إدارة العيادات'));
    }, 'تم حفظ هوية المركز — ستظهر في كل الشاشات');
  });

  // ------------------------------------------------------------------
  B.$$('[data-reset]').forEach((b) => b.addEventListener('click', () => ({ srv: resetSrv, med: resetMed, user: resetUser, ins: resetIns })[b.dataset.reset]()));
  resetSrv(); resetUser();
  // ------------------------------------------------------------------
  // Sign-up requests (doctor / staff opened the link and asked for an account)
  // ------------------------------------------------------------------
  let suRows = [];
  const SU_ROLES = [['Consultant', 'استشاري'], ['Specialist', 'أخصائي'], ['Resident', 'طبيب نائب'], ['Reception', 'استقبال'], ['CallCenter', 'كول سنتر'], ['Dilation', 'تمريض / قطرات']];
  const signupLink = () => {
    const q = new URLSearchParams();
    if (C.clientId) q.set('c', C.clientId);
    // owner in his own center → link for new doctors (new clinics); any clinic admin → link to join his clinic
    if (!(me.IsSuperAdmin && Number(me.TenantID || 1) === Number(me.HomeTenantID || 1)) && me.TenantID) q.set('t', me.TenantID);
    return new URL('signup.html' + (q.toString() ? '?' + q : ''), location.href).href;
  };
  async function loadSignups() {
    try {
      suRows = await B.q(B.db.from('SignupRequests').select('*').order('CreatedAt', { ascending: false }).limit(100));
      $('#suMissing').hidden = true;
    } catch (e) { suRows = []; $('#suMissing').hidden = false; }
    renderSignups();
  }
  function suClinicCards(r) {
    // pre-pick the clinics whose specialty matches what the doctor chose
    const match = depts.filter((d) => !d.hidden && r.Specialty && d.specialty === r.Specialty).map((d) => d.id);
    return depts.filter((d) => !d.hidden).map((d) => `<label class="clinic-card"><input type="checkbox" value="${esc(d.id)}" ${match.includes(d.id) ? 'checked' : ''}>
      <span class="cc-ic">${B.icon(d.icon || B.specIcon(d.specialty))}</span><b>${esc(d.label)}</b><small>${esc((SPEC[d.specialty] || {}).label || '')}</small></label>`).join('');
  }
  function renderSignups() {
    const pending = suRows.filter((r) => r.Status === 'pending');
    $('#suCount').textContent = pending.length;
    $('#suBadge').textContent = pending.length; $('#suBadge').hidden = !pending.length;
    $('#suList').innerHTML = pending.length ? pending.map((r) => `<article class="su-card" data-su="${r.RequestID}">
      <div class="su-head"><span class="avatar">${esc(B.initials(r.FullName))}</span>
        <div class="grow"><b>${esc(r.FullName)}</b> <span class="chip chip-iris">${esc(B.roleLabel(r.WantedRole))}</span>
          ${r.Specialty ? `<span class="chip">${esc((SPEC[r.Specialty] || {}).label || r.Specialty)}</span>` : ''}
          <div class="small muted"><span class="ltr">${esc(r.Username)}</span>${r.Phone ? ` • <span class="ltr">${esc(r.Phone)}</span>` : ''} • ${B.fmtDate(r.CreatedAt)}</div>
          ${r.Title ? `<div class="small">${esc(r.Title)}</div>` : ''}${r.Message ? `<div class="small muted">"${esc(r.Message)}"</div>` : ''}</div></div>
      <div class="su-body">
        ${!r.TenantID && me.IsSuperAdmin ? `<div class="su-mode" role="radiogroup" aria-label="نوع الحساب">
          <label class="check"><input type="radio" name="sumode${r.RequestID}" value="new" ${['Consultant', 'Specialist'].includes(r.WantedRole) ? 'checked' : ''}><b>عيادة جديدة ليه</b> — مساحة فاضية، يبقى مديرها ويعمل يوزراته وأسعاره</label>
          <label class="check"><input type="radio" name="sumode${r.RequestID}" value="join" ${['Consultant', 'Specialist'].includes(r.WantedRole) ? '' : 'checked'}><b>يشتغل في المركز هنا</b></label>
        </div>
        <div class="su-new grid g-3 keep" data-su-new>
          <div class="field" style="grid-column:1/-1"><label>اسم العيادة</label><input class="input" data-nc="name" value="${esc(r.ClinicName || r.Title || ('عيادة ' + r.FullName))}"></div>
          <div class="field"><label>التخصص</label><select class="select" data-nc="specialty">${SPEC_LIST.map(([k, l]) => `<option value="${k}" ${k === (r.Specialty || 'general') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
          <div class="field"><label>عدد اليوزرات</label><input class="input ltr" type="number" min="1" data-nc="maxUsers" value="3"></div>
          <div class="field"><label>الترخيص لحد</label><input class="input ltr" type="date" data-nc="expiresAt" value="${new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10)}"></div>
        </div>` : ''}
        <div class="su-join stack" data-su-join>
        <div class="grid g-2">
          <div class="field"><label>الوظيفة</label><select class="select" data-su-role>${SU_ROLES.map(([k, l]) => `<option value="${k}" ${k === r.WantedRole ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label>الدرجة / التخصص</label><input class="input" data-su-title value="${esc(r.Title || '')}"></div>
        </div>
        <div class="field"><span class="label">العيادة اللي هيشتغل فيها (مفيش اختيار = كل العيادات)</span><div class="clinic-pick" data-su-depts>${suClinicCards(r)}</div></div>
        </div>
      </div>
      <div class="su-foot"><button type="button" class="btn btn-danger btn-sm" data-su-reject>${B.icon('x')}رفض</button>
        <button type="button" class="btn btn-primary" data-su-ok>${B.icon('check')}موافقة وتفعيل الحساب</button></div>
    </article>`).join('') : '<div class="empty small muted" style="padding:18px;text-align:center">مفيش طلبات جديدة. ابعت لينك التسجيل للدكتور أو الموظف.</div>';
    B.$$('#suList [data-su]').forEach(suSyncMode);
    // an approved request whose account was deleted afterwards is history only — say so
    const gone = (r) => r.Status === 'approved' && r.UserID && Array.isArray(data.users) && !data.users.some((u) => String(u.UserID) === String(r.UserID));
    const done = suRows.filter((r) => r.Status !== 'pending' && !gone(r)).slice(0, 20);
    $('#suDone tbody').innerHTML = done.length ? done.map((r) => `<tr><td data-label="الاسم">${esc(r.FullName)}</td><td data-label="اسم الدخول"><span class="ltr">${esc(r.Username)}</span></td>
      <td data-label="القرار">${r.Status === 'approved' ? '<span class="chip chip-green">اتفعّل</span>' : '<span class="chip chip-red">مرفوض</span>'}</td><td data-label="بواسطة">${esc(r.ReviewedBy || '')}</td></tr>`).join('')
      : '<tr><td colspan="4" class="muted" style="text-align:center;padding:16px">—</td></tr>';
  }
  function waApproved(r) {
    let m = String(r.Phone || '').replace(/\D/g, ''); if (m.startsWith('0')) m = '2' + m;
    if (m.length < 11) return null;
    const msg = `أهلاً ${r.FullName}،\nتم تفعيل حسابك على ${(C.clinicName || C.systemName)}.\nادخل من: ${new URL('index.html' + (C.clientId ? '?c=' + encodeURIComponent(C.clientId) : ''), location.href).href}\nاسم الدخول: ${r.Username}`;
    return `https://wa.me/${m}?text=${encodeURIComponent(msg)}`;
  }
  function suSyncMode(card) {
    const n = card.querySelector('[data-su-new]'); if (!n) return;
    const isNew = !!card.querySelector('input[value="new"]:checked');
    n.hidden = !isNew; card.querySelector('[data-su-join]').hidden = isNew;
  }
  $('#suList').addEventListener('change', (e) => { const c = e.target.closest('[data-su]'); if (c && e.target.type === 'radio') suSyncMode(c); });
  $('#suList').addEventListener('click', async (e) => {
    const card = e.target.closest('[data-su]'); if (!card) return;
    const r = suRows.find((x) => String(x.RequestID) === card.dataset.su); if (!r) return;
    if (e.target.closest('[data-su-reject]')) {
      if (!(await B.confirm(`رفض طلب ${r.FullName}؟`, { danger: true, okText: 'رفض' }))) return;
      B.run(e.target.closest('button'), async () => { await B.rpc('admin_reject_signup', { p_request_id: r.RequestID }); await loadSignups(); }, 'تم رفض الطلب');
      return;
    }
    if (!e.target.closest('[data-su-ok]')) return;
    const role = card.querySelector('[data-su-role]').value;
    const picked = B.$$('[data-su-depts] input:checked', card).map((i) => i.value).join(',');
    const modeNew = !!card.querySelector('input[value="new"]:checked');
    B.run(e.target.closest('button'), async () => {
      const title = card.querySelector('[data-su-title]').value.trim();
      if (modeNew) {
        const nc = {}; B.$$('[data-nc]', card).forEach((i) => (nc[i.dataset.nc] = i.value.trim()));
        if (!nc.name) throw new Error('اكتب اسم العيادة');
        nc.specialties = [nc.specialty]; nc.plan = 'clinic';
        await B.rpc('approve_signup', { p_request_id: r.RequestID, p: { role, title, newClinic: nc } });
      } else {
        const p = { role, title, screens: (ROLE_SCREENS[role] || ['doctor']).join(','), depts: picked };
        try { await B.rpc('approve_signup', { p_request_id: r.RequestID, p }); }
        catch (err) {
          if (!/approve_signup|schema cache|function/i.test(err.message || '')) throw err;
          await B.rpc('admin_approve_signup', { p_request_id: r.RequestID, p_role: role, p_title: title, p_screens: p.screens, p_depts: picked });
        }
      }
      await Promise.all([loadSignups(), loadUsers()]);
      if (modeNew) B.toast('اتعملت عيادة جديدة ليه، وهو مديرها. تقدر تدخلها من "العيادات والعملاء".', 'success');
      const wa = waApproved(r);
      if (wa && await B.confirm(`اتفعّل حساب ${r.FullName}. تبعتله رسالة واتساب بلينك الدخول؟`, { okText: 'ابعت واتساب' })) window.open(wa, '_blank', 'noopener');
      else B.toast('اتفعّل الحساب', 'success');
    });
  });
  $('#suCopyLink').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(signupLink()); B.toast('اتنسخ لينك التسجيل: ' + signupLink(), 'success'); }
    catch (e) { B.toast(signupLink(), 'info'); }
  });
  // new request → badge + toast right away
  B.run(null, loadSignups);
  try {
    B.db.channel('signups').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'SignupRequests' }, () => {
      B.toast('فيه طلب تسجيل جديد مستني موافقتك', 'info'); loadSignups();
    }).subscribe();
  } catch (e) { /* realtime off */ }

  // ------------------------------------------------------------------
  // Clinics (tenants) — owner only
  // ------------------------------------------------------------------
  let tenants = [];
  if (me.IsSuperAdmin) {
    $('#tnSpec').innerHTML = SPEC_LIST.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
    $('#tnSpecs').innerHTML = SPEC_LIST.map(([k, l]) => `<label class="check"><input type="checkbox" value="${k}">${esc(l)}</label>`).join('');
  }
  async function loadTenants() {
    try { tenants = (await B.rpc('owner_list_tenants')) || []; $('#tnMissing').hidden = true; }
    catch (e) { tenants = []; $('#tnMissing').hidden = false; }
    // are the isolation updates (009 → 014) installed in Supabase?
    try {
      const st = await B.rpc('begol_setup_status');
      const miss = [!st.isolation && '009', !st.cleanup && '011', !st.ownName && '013', !st.starter && '015', !st.control && '016'].filter(Boolean);
      $('#tnSetup').hidden = false;
      $('#tnSetup').className = 'callout ' + (miss.length ? 'warn' : 'success');
      $('#tnSetup').innerHTML = miss.length ? `ملفات لسه ما اتشغلتش في Supabase: <b>${miss.join('، ')}</b>. ${miss.some((x) => !['015', '016'].includes(x)) ? 'من غيرها العيادات ممكن تشوف بيانات بعض.' : 'من غيرها المحتوى الجاهز ومركز التحكم مش هيشتغلوا.'}`
        : `${B.icon('check')} كل عيادة معزولة: بياناتها وجداولها ليها لوحدها (التحديثات لحد 016 متشغلة).`;
    } catch (e) {
      $('#tnSetup').hidden = false; $('#tnSetup').className = 'callout warn';
      $('#tnSetup').innerHTML = 'شغّل ملف <b>014_clinic_tables_view.sql</b> في Supabase عشان البرنامج يقدر يتأكد إن العيادات معزولة.';
    }
    renderTenants();
  }
  const isHome = (t) => Number(t.TenantID) === Number(me.HomeTenantID || 1);
  function renderTenants() {
    const clinics = tenants.filter((t) => !isHome(t));
    $('#tnCount').textContent = clinics.length;
    const today = new Date().toISOString().slice(0, 10);
    // the owner's own space = system administration, not a client clinic (no licence / specialty)
    const home = tenants.find(isHome);
    const homeCard = home ? `<article class="tn-card tn-home ${Number(home.TenantID) === Number(me.TenantID) ? 'here' : ''}">
        <div class="tn-top"><span class="tn-ic">${B.icon('shield')}</span>
          <div class="grow"><b>إدارة المنظومة — ${esc(home.Name)}</b><div class="small muted">حسابك إنت كمالك ومطوّر البرنامج • مش عيادة عميل</div></div>
          <span class="chip chip-ink">المالك</span></div>
        <div class="tn-stats"><span><b>${clinics.length}</b>عيادة</span><span><b>${clinics.reduce((n, t) => n + (+t.Users || 0), 0)}</b>يوزر في العيادات</span>
          <span><b>${clinics.reduce((n, t) => n + (+t.Patients || 0), 0)}</b>مريض في العيادات</span><span><b>${home.Patients || 0}</b>مريض تجريبي عندك</span></div>
        <div class="tn-act">${Number(home.TenantID) === Number(me.TenantID) ? '' : `<button type="button" class="btn btn-primary btn-sm" data-tn-enter="${home.TenantID}">${B.icon('arrow-right')}رجوع للإدارة</button>`}
          <button type="button" class="btn btn-sm" data-tn-newlink>${B.icon('paperclip')}لينك تسجيل دكتور جديد</button>
          ${home.Patients ? `<button type="button" class="btn btn-sm btn-ghost danger-text" data-tn-reset="${home.TenantID}">${B.icon('refresh')}مسح المرضى التجريبيين</button>` : ''}</div>
      </article>` : '';
    $('#tnList').innerHTML = homeCard + (clinics.length ? clinics.map((t) => {
      const expired = t.ExpiresAt && t.ExpiresAt < today, here = Number(t.TenantID) === Number(me.TenantID);
      const specs = (t.AllowedSpecialties || []).map((k) => (SPEC[k] || {}).label || k).join('، ') || 'كل التخصصات';
      return `<article class="tn-card ${here ? 'here' : ''} ${t.IsActive === false || expired ? 'off' : ''}">
        <div class="tn-top"><span class="tn-ic">${B.icon(B.specIcon(t.Specialty || 'general'))}</span>
          <div class="grow"><b>${esc(t.Name)}</b><div class="small muted">#${t.TenantID} • ${esc(specs)}</div></div>
          ${here ? '<span class="chip chip-iris">إنت هنا</span>' : ''}${t.IsActive === false ? '<span class="chip">موقوفة</span>' : expired ? '<span class="chip chip-red">الترخيص خلص</span>' : ''}</div>
        <div class="tn-stats"><span><b>${t.Patients || 0}</b>مريض</span><span><b>${t.VisitsToday || 0}</b>النهارده</span>
          <span><b>${t.Users || 0}${t.MaxUsers ? '/' + t.MaxUsers : ''}</b>يوزر</span><span><b class="ltr">${t.ExpiresAt || '∞'}</b>الترخيص</span></div>
        <div class="tn-act">${here ? '' : `<button type="button" class="btn btn-primary btn-sm" data-tn-enter="${t.TenantID}">${B.icon('arrow-right')}ادخل العيادة</button>`}
          <button type="button" class="btn btn-sm" data-tn-edit="${t.TenantID}">${B.icon('edit')}الترخيص</button>
          <button type="button" class="btn btn-sm" data-tn-link="${t.TenantID}">${B.icon('paperclip')}لينك التسجيل</button>
          <button type="button" class="btn btn-sm" data-tn-tables="${t.TenantID}">${B.icon('list')}جداول العيادة</button>
          <button type="button" class="btn btn-sm btn-ghost danger-text" data-tn-reset="${t.TenantID}">${B.icon('refresh')}تصفير المرضى</button>
          <button type="button" class="btn btn-sm btn-danger" data-tn-del="${t.TenantID}">${B.icon('trash')}مسح العيادة</button></div>
      </article>`;
    }).join('') : '<div class="small muted" style="padding:8px">لسه مفيش عيادات. ابعت "لينك تسجيل دكتور جديد"، أو اعمل عيادة من الفورم.</div>');
  }
  const resetTenant = () => { $('#tnForm').reset(); $('#tnId').value = ''; $('#tnFormTitle').textContent = 'عيادة جديدة'; $('#tnBrand').checked = true; $('#tnActive').checked = true; B.$$('#tnSpecs input').forEach((i) => (i.checked = false)); };
  if (me.IsSuperAdmin) {
    $('#tnNew').addEventListener('click', resetTenant);
    $('#tnList').addEventListener('click', async (e) => {
      const en = e.target.closest('[data-tn-enter]'), ed = e.target.closest('[data-tn-edit]'), ln = e.target.closest('[data-tn-link]');
      const rs = e.target.closest('[data-tn-reset]'), dl = e.target.closest('[data-tn-del]');
      const tb = e.target.closest('[data-tn-tables]');
      if (tb) {
        const t = tenants.find((x) => String(x.TenantID) === tb.dataset.tnTables);
        B.run(tb, async () => {
          const rows = (await B.rpc('owner_tenant_tables', { p_tenant: +tb.dataset.tnTables })) || [];
          const d = document.createElement('dialog');
          d.className = 'modal';
          d.innerHTML = `<div class="modal-head"><div class="modal-title">جداول ${esc(t ? t.Name : '')}</div></div>
            <div class="modal-body"><p class="small muted" style="margin-top:0">ده كل اللي متسجل باسم العيادة دي بس. محدش غيرها (وغيرك كمالك) يشوفه، ومش بيتنسخ ولا بيتربط بأي عيادة تانية.</p>
            <table class="table"><thead><tr><th>الجدول</th><th>عدد السطور</th></tr></thead><tbody>${rows.map((r) =>
              `<tr><td>${esc(r.Label)} <span class="small muted ltr">${esc(r.Table)}</span></td><td><b>${r.Rows}</b></td></tr>`).join('')}</tbody></table></div>
            <div class="modal-foot"><button type="button" class="btn" data-close>قفل</button></div>`;
          document.body.appendChild(d);
          d.addEventListener('click', (ev) => { if (ev.target.closest('[data-close]') || ev.target === d) { d.close(); d.remove(); } });
          d.showModal();
        });
        return;
      }
      if (e.target.closest('[data-tn-newlink]')) {
        const url = new URL('signup.html' + (C.clientId ? '?c=' + encodeURIComponent(C.clientId) : ''), location.href).href;
        try { await navigator.clipboard.writeText(url); B.toast('اتنسخ لينك تسجيل دكتور جديد (كل دكتور بياخد عيادة لوحده): ' + url, 'success'); } catch (x) { B.toast(url, 'info'); }
        return;
      }
      if (rs || dl) {
        const t = tenants.find((x) => String(x.TenantID) === (rs || dl).dataset[rs ? 'tnReset' : 'tnDel']); if (!t) return;
        const what = rs ? `هيتمسح كل مرضى وكشوفات وفواتير وطوابير ومواعيد "${t.Name}" (${t.Patients || 0} مريض). اليوزرات والأسعار والإعدادات هتفضل.`
          : `هتتمسح عيادة "${t.Name}" بالكامل: مرضاها (${t.Patients || 0})، يوزراتها (${t.Users || 0})، أسعارها وإعداداتها.`;
        const typed = await B.prompt(`${what}\nالمسح نهائي ومفيش رجوع فيه. للتأكيد اكتب اسم العيادة بالظبط:`, { title: rs ? 'تصفير المرضى' : 'مسح العيادة', placeholder: t.Name, okText: rs ? 'صفّر' : 'امسح نهائي' });
        if (!typed) return;
        // ة/ه، أ/إ/ا، ى/ي والمسافات مش بتفرق في التأكيد
        const norm = (x) => String(x || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
        if (norm(typed) !== norm(t.Name)) { B.toast(`الاسم مش مطابق. اكتب: ${t.Name}`, 'warn'); return; }
        B.run(rs || dl, async () => {
          if (rs) await B.rpc('owner_reset_tenant_data', { p_tenant: t.TenantID, p_confirm: t.Name });
          else await B.rpc('owner_delete_tenant', { p_tenant: t.TenantID, p_confirm: t.Name });
          await loadTenants();
          if (rs && Number(t.TenantID) === Number(me.TenantID)) setTimeout(() => location.reload(), 600);
        }, rs ? 'اتصفّرت بيانات المرضى' : 'اتمسحت العيادة');
        return;
      }
      if (en) {
        B.run(en, async () => {
          const t = await B.rpc('owner_switch_tenant', { p_tenant: +en.dataset.tnEnter });
          localStorage.setItem(C.store('begol-tenant'), String(t)); location.href = 'admin.html';
        });
      } else if (ed) {
        const t = tenants.find((x) => String(x.TenantID) === ed.dataset.tnEdit); if (!t) return;
        $('#tnId').value = t.TenantID; $('#tnName').value = t.Name; $('#tnSpec').value = t.Specialty || 'general'; $('#tnPlan').value = t.Plan || 'clinic';
        $('#tnUsers').value = t.MaxUsers || ''; $('#tnDepts').value = t.MaxDepartments || ''; $('#tnExp').value = t.ExpiresAt || '';
        $('#tnBrand').checked = t.AdminCanBrand !== false; $('#tnActive').checked = t.IsActive !== false; $('#tnNotes').value = t.Notes || '';
        B.$$('#tnSpecs input').forEach((i) => (i.checked = (t.AllowedSpecialties || []).includes(i.value)));
        $('#tnFormTitle').textContent = t.Name; $('#tnForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (ln) {
        const url = new URL('signup.html?t=' + ln.dataset.tnLink, location.href).href;
        try { await navigator.clipboard.writeText(url); B.toast('اتنسخ لينك تسجيل يوزرات العيادة: ' + url, 'success'); } catch (x) { B.toast(url, 'info'); }
      }
    });
    $('#tnForm').addEventListener('submit', (e) => {
      e.preventDefault();
      B.run(e.submitter, async () => {
        const specs = B.$$('#tnSpecs input:checked').map((i) => i.value);
        const p = { name: $('#tnName').value.trim(), specialty: $('#tnSpec').value, plan: $('#tnPlan').value,
          maxUsers: $('#tnUsers').value, maxDepartments: $('#tnDepts').value, expiresAt: $('#tnExp').value,
          specialties: specs.length ? specs : ($('#tnId').value ? [] : [$('#tnSpec').value]),
          adminCanBrand: $('#tnBrand').checked, isActive: $('#tnActive').checked, notes: $('#tnNotes').value.trim() };
        if (!p.name) throw new Error('اكتب اسم العيادة');
        if ($('#tnId').value) await B.rpc('owner_save_tenant', { p_tenant: +$('#tnId').value, p });
        else await B.rpc('owner_create_tenant', { p });
        resetTenant(); await loadTenants();
      }, 'اتحفظت العيادة');
    });
  }

  // First run: no center name yet → ask the owner to write it
  // empty clinic: offer the ready content of its specialty
  B.run(null, async () => {
    const n = await B.q(B.db.from('Medications').select('MedicationID', { count: 'exact', head: true })).catch(() => null);
    const ownerHome = me.IsSuperAdmin && Number(me.TenantID || 1) === Number(me.HomeTenantID || 1);
    if (n === 0 && !ownerHome && B.feature('starter')) $('#starterMissing').hidden = false;
  });
  const checkName = () => { $('#nameMissing').hidden = !CAN_BRAND || !!String(C.clinicName || '').trim(); };
  checkName(); document.addEventListener('begol:settings', checkName);
  $('#nameMissingGo').addEventListener('click', () => {
    switchTab('brand');
    setTimeout(() => { const f = $('#bClinic'); if (f) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.focus(); } }, 150);
  });

  if (!B.feature('starter') && !me.IsSuperAdmin) { const t = document.querySelector('#adminTabs [data-tab="starter"]'); if (t) t.hidden = true; }

  // ==================================================================
  // Owner control centre — one change reaches every clinic
  // ==================================================================
  let ccTenants = [], ccLoaded = false;
  const ccG = () => window.BEGOL_CONFIG;
  async function saveGlobal(patch, okMsg) {
    let data;
    try { data = await B.rpc('owner_save_global', { p_data: patch }); }
    catch (e) {
      if (/owner_save_global|function|schema cache/i.test(String(e.message || e))) throw new Error('شغّل ملف 016_owner_control_center.sql في Supabase الأول');
      throw e;
    }
    Object.keys(patch).forEach((k) => { C[k] = patch[k]; });
    B.applyTheme(); B.renderAnnounce();
    await B.loadSettings();
    if (okMsg) B.toast(okMsg, 'success');
    return data;
  }
  async function loadControl() {
    if (!ccLoaded) {
      ccLoaded = true;
      try { ccTenants = ((await B.rpc('owner_list_tenants')) || []).filter((t) => Number(t.TenantID) !== Number(me.HomeTenantID || 1)); } catch (e) { ccTenants = []; }
      initLook(); initFeatures(); initContent(); initAnnounce();
    }
  }
  $('#ccTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cc]'); if (!b) return;
    B.$$('#ccTabs [data-cc]').forEach((x) => x.classList.toggle('active', x === b));
    B.$$('[data-ccp]').forEach((p2) => { p2.hidden = p2.dataset.ccp !== b.dataset.cc; });
  });

  // ---- look ----
  function initLook() {
    const L = B.look();
    let cur = { ...L };
    const box = $('#ccPalettes');
    box.innerHTML = Object.entries(B.LOOKS).map(([id, p2]) => `<button type="button" class="cc-pal" data-pal="${id}">
      <span class="sw" style="background:linear-gradient(135deg,${p2.a},${p2.b})"></span><span class="sw2" style="background:${p2.sidebar}"></span><span>${esc(p2.name)}</span></button>`).join('');
    const put = () => {
      $('#ccPrimary').value = cur.primary || '#0E7C86'; $('#ccSidebar').value = cur.sidebar || '#0B2239';
      $('#ccA').value = cur.a; $('#ccB').value = cur.b; $('#ccLock').value = cur.lock || 'clock'; $('#ccForce').checked = !!cur.force;
      B.$$('.cc-pal', box).forEach((x) => x.classList.toggle('active', x.dataset.pal === cur.palette));
      const ph = $('#ccPhone');
      ph.style.setProperty('--pa', cur.a); ph.style.setProperty('--pb', cur.b);
      ph.style.setProperty('--pp', cur.primary || '#0E7C86'); ph.style.setProperty('--ps', cur.sidebar || '#0B2239');
      ph.classList.toggle('simple', cur.lock === 'simple');
    };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pal]'); if (!b) return;
      const p2 = B.LOOKS[b.dataset.pal];
      cur = { ...cur, palette: b.dataset.pal, primary: p2.primary, sidebar: p2.sidebar, a: p2.a, b: p2.b }; put();
    });
    [['ccPrimary', 'primary'], ['ccSidebar', 'sidebar'], ['ccA', 'a'], ['ccB', 'b']].forEach(([id, k]) =>
      $('#' + id).addEventListener('input', (e) => { cur[k] = e.target.value; cur.palette = ''; put(); }));
    $('#ccLock').addEventListener('change', (e) => { cur.lock = e.target.value; put(); });
    $('#ccForce').addEventListener('change', (e) => { cur.force = e.target.checked; });
    $('#ccLookSave').addEventListener('click', (e) => B.run(e.currentTarget, () =>
      saveGlobal({ look: { palette: cur.palette, primary: cur.primary, sidebar: cur.sidebar, a: cur.a, b: cur.b, lock: cur.lock, force: cur.force } },
        'اتحفظ الشكل — هيظهر في كل العيادات')));
    $('#ccLookReset').addEventListener('click', async (e) => {
      if (!(await B.confirm('ترجع الألوان الأصلية في كل العيادات؟ أي عيادة ليها ألوانها الخاصة هتفضل زي ما هي.', { okText: 'رجّع' }))) return;
      B.run(e.currentTarget, async () => { await saveGlobal({ look: {} }, 'رجعت الألوان الأصلية'); cur = B.look(); put(); });
    });
    put();
  }

  // ---- features ----
  function initFeatures() {
    const glob = { ...(C.features || {}) };
    const per = JSON.parse(JSON.stringify(C.featuresByTenant || {}));
    const tName = (id) => (ccTenants.find((t) => String(t.TenantID) === String(id)) || {}).Name || ('عيادة ' + id);
    const render = () => {
      $('#ccFeats').innerHTML = B.FEATURES.map((f) => {
        const on = glob[f.id] !== false;
        const ex = Object.entries(per).filter(([, v]) => v && f.id in v).map(([tid, v]) => ({ tid, on: v[f.id] !== false }));
        return `<article class="cc-feat" data-f="${f.id}">
          <div class="cc-feat-top"><span class="ic">${B.icon(f.icon)}</span>
            <div class="grow"><b>${esc(f.label)}</b><small>${esc(f.desc)}</small></div>
            <label class="toggle" title="كل العيادات"><input type="checkbox" data-glob ${on ? 'checked' : ''}><span></span></label></div>
          <div class="cc-ex">${ex.map((x) => `<span class="cc-chip ${x.on ? 'on' : 'off'}">${esc(tName(x.tid))}: ${x.on ? 'شغالة' : 'مقفولة'}<button type="button" data-unex="${x.tid}" aria-label="شيل الاستثناء">${B.icon('x')}</button></span>`).join('')}
            ${ccTenants.length ? `<select class="select select-sm" data-addex aria-label="استثناء لعيادة"><option value="">+ استثناء لعيادة…</option>${ccTenants.filter((t) => !ex.some((x) => x.tid === String(t.TenantID))).map((t) => `<option value="${t.TenantID}">${esc(t.Name)}</option>`).join('')}</select>` : ''}
          </div></article>`;
      }).join('');
    };
    $('#ccFeats').addEventListener('change', (e) => {
      const card = e.target.closest('[data-f]'); if (!card) return;
      const f = card.dataset.f;
      if (e.target.matches('[data-glob]')) { glob[f] = e.target.checked; render(); }
      if (e.target.matches('[data-addex]') && e.target.value) {
        const tid = e.target.value; per[tid] = per[tid] || {}; per[tid][f] = !(glob[f] !== false); render();
      }
    });
    $('#ccFeats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-unex]'); if (!b) return;
      const f = b.closest('[data-f]').dataset.f;
      delete (per[b.dataset.unex] || {})[f];
      if (per[b.dataset.unex] && !Object.keys(per[b.dataset.unex]).length) delete per[b.dataset.unex];
      render();
    });
    $('#ccFeatSave').addEventListener('click', (e) => B.run(e.currentTarget, () =>
      saveGlobal({ features: glob, featuresByTenant: per }, 'اتحفظت المميزات لكل العيادات')));
    render();
  }

  // ---- ready content (StarterContent) ----
  function initContent() {
    let rows = [], kind = 'med', editing = null;
    const specs = Object.entries(SPEC).filter(([, v]) => v && v.label);
    $('#ccSpec').innerHTML = specs.map(([id, v]) => `<option value="${id}">${esc(v.label)}</option>`).join('');
    const spec = () => $('#ccSpec').value;
    async function load() {
      $('#ccItems').innerHTML = '<div class="skeleton"></div>';
      try { rows = await B.q(B.db.from('StarterContent').select('*').eq('Specialty', spec()).order('SortOrder')); }
      catch (e) { $('#ccItems').innerHTML = `<div class="callout warn">${B.icon('alert')}<div>شغّل ملف <b class="ltr">015_specialty_content.sql</b> في Supabase الأول.</div></div>`; return; }
      render();
    }
    const medsText = (meds) => (meds || []).map((m) => [m.name, m.dose, m.dur, m.inst].map((x) => x || '').join(' | ')).join('\n');
    function render() {
      const list = rows.filter((r) => r.Kind === kind);
      $('#ccItems').innerHTML = list.length ? list.map((r) => {
        const b = r.Body || {};
        const sub = kind === 'med' ? [b.Category, b.DefaultDose, b.Instructions].filter(Boolean).join(' • ')
          : kind === 'rx' ? (b.meds || []).map((m) => m.name).join('، ')
          : `${({ scans: 'الفحوصات', laser: 'الليزر', surgery: 'العمليات' })[b.Form] || b.Form} • ${b.Proc || ''}`;
        return `<div class="cc-item"><div class="grow"><b class="${kind === 'med' ? 'ltr' : ''}">${esc(r.Title)}</b><small>${esc(sub)}</small></div>
          <button type="button" class="btn-icon" data-edit="${r.ItemID}" aria-label="تعديل">${B.icon('edit')}</button>
          <button type="button" class="btn-icon" data-del="${r.ItemID}" aria-label="حذف">${B.icon('trash')}</button></div>`;
      }).join('') : `<div class="empty">${B.icon('clipboard')}<div class="e-title">مفيش حاجة هنا لسه</div><p>دوس "إضافة" عشان تضيف أول عنصر للتخصص ده.</p></div>`;
      $('#ccPushSpec').textContent = 'ابعت ' + ((SPEC[spec()] || {}).label || 'التخصص ده');
    }
    function openForm(r) {
      editing = r || null;
      const b = (r && r.Body) || {};
      const f = $('#ccItemForm');
      f.hidden = false;
      f.innerHTML = (kind === 'med' ? `
        <div class="grid g-2"><div class="field"><label>اسم الدواء التجاري <span class="req">*</span></label><input class="input ltr" name="TradeName" value="${esc(b.TradeName || '')}" required></div>
        <div class="field"><label>النوع</label><input class="input" name="Category" value="${esc(b.Category || '')}" placeholder="مضاد حيوي"></div>
        <div class="field"><label>الجرعة</label><input class="input" name="DefaultDose" value="${esc(b.DefaultDose || '')}" placeholder="قرص مرتين يومياً"></div>
        <div class="field"><label>تعليمات</label><input class="input" name="Instructions" value="${esc(b.Instructions || '')}" placeholder="بعد الأكل"></div></div>`
        : kind === 'rx' ? `
        <div class="field"><label>اسم الروشتة <span class="req">*</span></label><input class="input" name="Title" value="${esc((r && r.Title) || '')}" required placeholder="بعد الخلع"></div>
        <div class="field"><label>الأدوية — كل دواء في سطر: الاسم | الجرعة | المدة | تعليمات</label>
          <textarea class="textarea ltr" name="meds" rows="5" placeholder="Augmentin 1g | قرص مرتين يومياً | 5 أيام | بعد الأكل">${esc(medsText(b.meds))}</textarea></div>`
        : `
        <div class="grid g-2"><div class="field"><label>اسم القالب <span class="req">*</span></label><input class="input" name="Title" value="${esc((r && r.Title) || '')}" required></div>
        <div class="field"><label>القسم</label><select class="select" name="Form">${[['scans', 'الفحوصات'], ['laser', 'الليزر'], ['surgery', 'العمليات']].map(([v, l]) => `<option value="${v}" ${b.Form === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="field"><label>اسم الإجراء</label><input class="input ltr" name="Proc" value="${esc(b.Proc || '')}" placeholder="Upper GI endoscopy"></div>
        <div class="field"><label>نص التقرير</label><textarea class="textarea ltr" name="Text" rows="5">${esc(b.Text || '')}</textarea></div>`) +
        `<div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn" data-cancel>إلغاء</button><button class="btn btn-primary">${B.icon('check')}${r ? 'احفظ التعديل' : 'أضف'}</button></div>`;
      f.querySelector('input,textarea').focus();
      f.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    $('#ccItemForm').addEventListener('click', (e) => { if (e.target.closest('[data-cancel]')) { $('#ccItemForm').hidden = true; editing = null; } });
    $('#ccItemForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      let title, body;
      if (kind === 'med') { title = fd.TradeName.trim(); body = { TradeName: title, Category: fd.Category.trim(), DefaultDose: fd.DefaultDose.trim(), Instructions: fd.Instructions.trim() }; }
      else if (kind === 'rx') {
        title = fd.Title.trim();
        const meds = fd.meds.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((x) => x[0])
          .map(([name, dose, dur, inst]) => ({ name, dose: dose || '', dur: dur || '', inst: inst || '', eye: '' }));
        if (!meds.length) { B.toast('اكتب دواء واحد على الأقل', 'warn'); return; }
        body = { meds };
      } else { title = fd.Title.trim(); body = { Form: fd.Form, Proc: fd.Proc.trim(), Text: fd.Text }; }
      if (!title) return;
      B.run(e.submitter, async () => {
        if (editing) await B.q(B.db.from('StarterContent').update({ Title: title, Body: body }).eq('ItemID', editing.ItemID));
        else await B.q(B.db.from('StarterContent').insert({ Specialty: spec(), Kind: kind, Title: title, Body: body, SortOrder: rows.filter((r) => r.Kind === kind).length }));
        $('#ccItemForm').hidden = true; editing = null;
        await load();
      }, 'اتحفظ — ابعته للعيادات من تحت');
    });
    $('#ccItems').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
      if (ed) openForm(rows.find((r) => String(r.ItemID) === ed.dataset.edit));
      if (del) {
        const r = rows.find((x) => String(x.ItemID) === del.dataset.del);
        if (!(await B.confirm(`تمسح "${r.Title}" من القايمة الجاهزة؟ العيادات اللي حمّلته قبل كده هيفضل عندها.`, { okText: 'امسح', danger: true }))) return;
        B.run(null, async () => { await B.q(B.db.from('StarterContent').delete().eq('ItemID', r.ItemID)); await load(); }, 'اتمسح');
      }
    });
    $('#ccNewItem').addEventListener('click', () => openForm(null));
    $('#ccSpec').addEventListener('change', () => { $('#ccItemForm').hidden = true; load(); });
    $('#ccKind').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      kind = b.dataset.k; B.$$('#ccKind [data-k]').forEach((x) => x.classList.toggle('active', x === b));
      $('#ccItemForm').hidden = true; render();
    });
    const push = (btn, sp) => B.run(btn, async () => {
      let res;
      try { res = await B.rpc('owner_push_starter', { p_specialty: sp, p_kinds: ['med', 'rx', 'report'] }); }
      catch (err) { if (/owner_push_starter|function|schema cache/i.test(String(err.message || err))) throw new Error('شغّل ملف 016_owner_control_center.sql في Supabase الأول'); throw err; }
      const got = (res || []).filter((r) => r.meds || r.rx || r.reports);
      $('#ccPushResult').innerHTML = got.length
        ? `<div class="callout success">${B.icon('check')}<div><b>وصل لـ ${got.length} عيادة:</b><ul class="cc-push-list">${got.map((r) => `<li>${esc(r.name)} — ${[r.meds && r.meds + ' دواء', r.rx && r.rx + ' روشتة', r.reports && r.reports + ' تقرير'].filter(Boolean).join('، ')}</li>`).join('')}</ul></div></div>`
        : `<div class="callout info">${B.icon('info')}<div>كل العيادات عندها المحتوى ده بالفعل — مفيش حاجة جديدة تتبعت.</div></div>`;
    });
    $('#ccPushSpec').addEventListener('click', (e) => push(e.currentTarget, spec()));
    $('#ccPushAll').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (await B.confirm('هيتبعت الناقص من كل التخصصات لكل العيادات. مفيش حاجة هتتمسح.', { okText: 'ابعت' })) push(btn, null);
    });
    load();
  }

  // ---- announcement ----
  function initAnnounce() {
    const a = C.announce || {};
    $('#ccAnnTitle').value = a.title || ''; $('#ccAnnText').value = a.text || '';
    $('#ccAnnLevel').value = a.level || 'info'; $('#ccAnnUntil').value = a.until || '';
    const some = Array.isArray(a.tenants) && a.tenants.length;
    $('#ccAnnWho').value = some ? 'some' : 'all';
    $('#ccAnnTenants').innerHTML = ccTenants.length ? ccTenants.map((t) => `<label class="cc-tn"><input type="checkbox" value="${t.TenantID}" ${some && a.tenants.map(String).includes(String(t.TenantID)) ? 'checked' : ''}>${esc(t.Name)}</label>`).join('')
      : '<p class="muted small">مفيش عيادات لسه.</p>';
    const sync = () => {
      $('#ccAnnTenants').hidden = $('#ccAnnWho').value !== 'some';
      const lv = $('#ccAnnLevel').value, t = $('#ccAnnText').value.trim();
      $('#ccAnnPreview').innerHTML = t ? `<div class="ann-bar ann-${lv}" style="margin:0">${B.icon(lv === 'info' ? 'sparkles' : 'alert')}<div class="ann-text">${$('#ccAnnTitle').value.trim() ? `<b>${esc($('#ccAnnTitle').value.trim())}</b>` : ''}<span>${esc(t)}</span></div></div>`
        : '<p class="muted small" style="margin:0">اكتب الرسالة عشان تشوف شكلها.</p>';
    };
    ['ccAnnTitle', 'ccAnnText', 'ccAnnLevel', 'ccAnnWho'].forEach((id) => $('#' + id).addEventListener('input', sync));
    $('#ccAnnWho').addEventListener('change', sync);
    $('#ccAnnSend').addEventListener('click', (e) => {
      const text = $('#ccAnnText').value.trim();
      if (!text) { B.toast('اكتب الرسالة الأول', 'warn'); $('#ccAnnText').focus(); return; }
      const tenants = $('#ccAnnWho').value === 'some' ? B.$$('#ccAnnTenants input:checked').map((x) => Number(x.value)) : [];
      if ($('#ccAnnWho').value === 'some' && !tenants.length) { B.toast('اختار عيادة واحدة على الأقل', 'warn'); return; }
      B.run(e.currentTarget, () => saveGlobal({ announce: { id: 'a' + Date.now().toString(36), title: $('#ccAnnTitle').value.trim(), text,
        level: $('#ccAnnLevel').value, until: $('#ccAnnUntil').value || '', tenants } }, 'اتبعتت الرسالة — هتظهر لكل المستخدمين'));
    });
    $('#ccAnnOff').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
      await saveGlobal({ announce: {} }, 'الرسالة اتشالت من كل العيادات');
      $('#ccAnnText').value = ''; $('#ccAnnTitle').value = ''; sync();
    }));
    sync();
  }

  const initial = location.hash.slice(1);
  const tabs = ['signups', 'monitor', 'patients', 'depts', 'catalog', 'rooms', 'services', 'meds', 'starter', 'users', 'insurance', 'merge', 'reports', 'audit']
    .concat(CAN_BRAND ? ['brand'] : []).concat(me.IsSuperAdmin ? ['tenants', 'control'] : []);
  if (CAN_BRAND) { $('#tabBrand').hidden = false; initBrand(); }
  // the system name and the phone app's name / icon belong to the owner only
  if (CAN_BRAND && !me.IsSuperAdmin) {
    $('#iconLabelBox').hidden = true;
    ['bAppName', 'bSystem', 'bSystemEn', 'bDev'].forEach((id) => {
      const f = $('#' + id); if (!f) return;
      f.readOnly = true; f.classList.add('locked');
      f.title = 'اسم المنظومة واسم التطبيق بيتغيروا من المالك بس';
    });
    const ip = $('#icoPreview') && $('#icoPreview').closest('.panel'); if (ip) ip.hidden = true;
    $('#sysLogoPanel').hidden = true;
    const n = document.createElement('div');
    n.className = 'small muted'; n.textContent = 'اسم النظام واسم التطبيق على الموبايل ثابتين — بيتغيروا من مالك المنظومة بس.';
    const sys = $('#bSystem'); if (sys) sys.closest('.field').appendChild(n);
  }
  if (me.IsSuperAdmin) $('#ownerGroup').hidden = false;
  // shared reference lists (diagnoses, orders, device models) are edited by the owner only
  if (!me.IsSuperAdmin) {
    ['catForm', 'libForm'].forEach((id) => { const f = $('#' + id); if (f) f.hidden = true; });
    document.body.classList.add('not-owner');
  }
  if (tabs.includes(initial)) switchTab(initial, false); else showHome(false);
  await Promise.all([loadStats, loadServices, loadMeds, loadUsers, loadIns].map((f) => B.run(null, f)));
  loadRooms();
})();
