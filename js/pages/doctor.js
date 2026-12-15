(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('doctor');
  const C = B.config;
  const $ = B.$, esc = B.esc;

  const state = {
    dept: localStorage.getItem('begol-dept') || 'عيادة الكشف',
    qtab: 'waiting', rows: [], finished: [],
    sel: null,           // { patient, queue|null }
    meds: [],
    timer: null, timerStart: null, elapsed: 0,
    refType: null
  };
  const isMobile = () => window.matchMedia('(max-width: 1180px)').matches;

  $('#doctorSub').textContent = `${me.FullName}${me.Title ? ' • ' + me.Title : ''}`;
  // Queue filter: all / my patients / a consultant's patients (residents preparing cases)
  const doctorsList = (await B.run(null, () => B.rpc('list_doctors'))) || [];
  const isDoctor = ['Consultant', 'Specialist', 'Resident'].includes(me.RoleName);
  $('#cmbDocFilter').innerHTML = '<option value="">كل الحالات</option>' +
    doctorsList.map((d) => `<option value="${esc(d.FullName)}">${d.FullName === me.FullName ? 'مرضاي فقط' : 'د. ' + esc(d.FullName)}</option>`).join('');
  $('#cmbDocFilter').value = localStorage.getItem('begol-docfilter') ?? (isDoctor && me.RoleName !== 'Resident' ? me.FullName : '');
  const asDoc = new URLSearchParams(location.search).get('as');
  if (asDoc && me.IsAdmin) {
    $('#cmbDocFilter').value = asDoc;
    B.toast(`بتشوف دلوقتي شاشة د. ${asDoc} زي ما هي قدامه`, 'info');
  }
  $('#docsList').innerHTML = doctorsList.map((d) => `<option value="${esc(d.FullName)}">${esc(d.Title || '')}</option>`).join('');
  if (![...$('#cmbDocFilter').options].some((o) => o.value === $('#cmbDocFilter').value)) $('#cmbDocFilter').value = '';

  // ------------------------------------------------------------------
  // Department tabs
  // ------------------------------------------------------------------
  if (!B.activeDepts().some((d) => d.id === state.dept)) state.dept = (B.activeDepts()[0] || {}).id;
  // Clinic tabs on top (العيون، الباطنة، الجراحة…); the eye units (كشف / فحوصات / ليزر / عمليات) are a second row under العيون
  const GROUPS = B.deptGroups();
  function renderDeptTabs() {
    const g = B.deptGroupOf(state.dept, GROUPS) || GROUPS[0];
    $('#deptTabs').hidden = GROUPS.length < 2;
    $('#deptTabs').innerHTML = GROUPS.map((x) =>
      `<button type="button" data-group="${esc(x.key)}" class="${x === g ? 'active' : ''}">${B.icon(x.icon)}${esc(x.label)} <span class="count" data-group-count="${esc(x.key)}">0</span></button>`).join('');
    $('#deptSub').hidden = !g || g.depts.length < 2;
    $('#deptSub').innerHTML = g && g.depts.length > 1 ? g.depts.map((d) =>
      `<button type="button" data-dept="${esc(d.id)}" class="${d.id === state.dept ? 'active' : ''}">${B.icon(d.icon)}${esc(d.label)} <span class="count" data-dept-count="${esc(d.id)}">0</span></button>`).join('') : '';
  }
  function switchDept(id) {
    if (id === state.dept) return;
    if (state.sel && !confirmLeave()) return;
    state.dept = id;
    localStorage.setItem('begol-dept', state.dept);
    renderDeptTabs();
    clearSelection();
    loadQueue();
  }
  renderDeptTabs();
  $('#deptTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-group]'); if (!b) return;
    const g = GROUPS.find((x) => x.key === b.dataset.group); if (g) switchDept(g.depts[0].id);
  });
  $('#deptSub').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dept]'); if (b) switchDept(b.dataset.dept);
  });

  // Refraction inputs
  const REF = ['SPH', 'CYL', 'AXIS', 'ADD', 'VA', 'IOP'];
  const PH = { SPH: '0.00', CYL: '0.00', AXIS: '180', ADD: '+2.00', VA: '6/6', IOP: '15' };
  ['od', 'os'].forEach((eye) => {
    $(`#${eye}Grid`).innerHTML = REF.map((k) =>
      `<div class="field"><label for="${eye}_${k}">${k}</label><input class="input" id="${eye}_${k}" placeholder="${PH[k]}" inputmode="${k === 'VA' ? 'text' : 'decimal'}"></div>`).join('');
  });

  // ------------------------------------------------------------------
  // Queue
  // ------------------------------------------------------------------
  async function loadQueue() {
    const rows = await B.q(B.db.from('PatientQueue')
      .select('QueueID,QueueNumber,PatientID,Department,DoctorName,ServiceType,VisitType,EyeSide,Status,DilationType,DilationEye,ArrivedTime,DilationReadyAt,CalledAt')
      .eq('VisitDate', B.today()).order('QueueNumber'));
    await B.attachPatients(rows);
    const f = $('#cmbDocFilter').value;
    const mineAll = rows.filter((r) => !f || !r.DoctorName || r.DoctorName === f);
    const waitingIn = (id) => mineAll.filter((r) => r.Department === id && r.Status !== 'Finished').length;
    C.departments.forEach((d) => {
      const el = document.querySelector(`[data-dept-count="${CSS.escape(d.id)}"]`);
      if (el) el.textContent = waitingIn(d.id);
    });
    GROUPS.forEach((g) => {
      const el = document.querySelector(`[data-group-count="${CSS.escape(g.key)}"]`);
      if (el) el.textContent = g.depts.reduce((n, d) => n + waitingIn(d.id), 0);
    });
    const visible = mineAll.filter((r) => r.Department === state.dept);
    state.rows = visible.filter((r) => r.Status !== 'Finished');
    state.finished = visible.filter((r) => r.Status === 'Finished').reverse();
    $('#cntWaiting').textContent = state.rows.length;
    $('#cntFinished').textContent = state.finished.length;
    renderQueue();
  }

  function renderQueue() {
    const list = state.qtab === 'waiting' ? state.rows : state.finished;
    const selQ = state.sel && state.sel.queue ? state.sel.queue.QueueID : null;
    $('#queueList').innerHTML = list.length ? list.map((r) => {
      const st = B.STATUS[r.Status] || {};
      const wait = B.minutesSince(r.ArrivedTime);
      return `<li><button class="list-item ${r.QueueID === selQ ? 'active' : ''}" data-q="${r.QueueID}">
        <span class="lens ${st.lens || ''}">${r.QueueNumber}</span>
        <span class="grow"><span class="li-title">${esc(r.patient.FullName)}</span>
          <span class="li-sub">${esc(r.ServiceType || r.VisitType || '')}${r.DoctorName ? ' • د. ' + esc(r.DoctorName) : ''}</span></span>
        <span class="stack" style="gap:4px;align-items:flex-end">${B.statusChip(r.Status)}${state.qtab === 'waiting' && wait != null ? `<span class="small faint num">${wait} د</span>` : ''}</span>
      </button></li>`;
    }).join('') : `<li class="empty">${B.icon(state.qtab === 'waiting' ? 'clock' : 'check-circle')}<div class="e-title">${state.qtab === 'waiting' ? 'لا يوجد مرضى في الانتظار' : 'لم يتم إنهاء أي حالة بعد'}</div><p>${state.qtab === 'waiting' ? 'سيظهر المرضى هنا تلقائياً عند قطع التذاكر من الاستقبال.' : ''}</p></li>`;
  }

  $('#queueTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    state.qtab = b.dataset.q;
    B.$$('#queueTabs button').forEach((x) => x.classList.toggle('active', x === b));
    renderQueue();
  });
  $('#cmbDocFilter').addEventListener('change', () => { localStorage.setItem('begol-docfilter', $('#cmbDocFilter').value); loadQueue(); });

  $('#queueList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    const all = [...state.rows, ...state.finished];
    const q = all.find((r) => String(r.QueueID) === b.dataset.q);
    if (!q) return;
    if (q.Status === 'Finished') {
      if (await B.confirm(`إعادة المريض ${q.patient.FullName} إلى قائمة الانتظار؟`, { okText: 'إعادة للانتظار' })) {
        await B.run(null, () => B.q(B.db.from('PatientQueue').update({ Status: 'Waiting' }).eq('QueueID', q.QueueID)), 'تمت إعادة المريض للانتظار');
        state.qtab = 'waiting';
        B.$$('#queueTabs button').forEach((x) => x.classList.toggle('active', x.dataset.q === 'waiting'));
        await loadQueue();
      }
      return;
    }
    if (state.sel && state.sel.queue && state.sel.queue.QueueID === q.QueueID) return;
    if (state.sel && !confirmLeave()) return;
    selectPatient(q.patient, q);
  });

  // ------------------------------------------------------------------
  // Selection
  // ------------------------------------------------------------------
  function dirty() {
    if (!state.sel) return false;
    const ids = ['txtComplaint', 'txtFindings', 'txtDiagnosis', 'scanReport', 'laserNotes', 'surgNotes'];
    return state.meds.length > 0 || ids.some((id) => $('#' + id).value.trim());
  }
  function confirmLeave() {
    if (!dirty()) return true;
    const ok = window.confirm('لم يتم حفظ الكشف الحالي. هل تريد ترك المريض بدون حفظ؟\n(سيتم حذف المسودة)');
    if (ok) clearDraft();
    return ok;
  }
  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  async function selectPatient(patient, queue) {
    // fetch full patient row for banner details
    const full = await B.q(B.db.from('Patients').select('PatientID,FullName,Mobile1,NationalID,Age,Gender,PhotoData,InsuranceType,InsuranceCompany,Notes').eq('PatientID', patient.PatientID).maybeSingle());
    state.sel = { patient: full || patient, queue: queue || null };
    state.editVisit = null;
    clearForm();
    prefillFromTicket(queue);
    renderBanner();
    $('#docToolbar').hidden = false;
    $('#examForms').hidden = false;
    $('#editBanner').hidden = true;
    showDeptForm();
    restoreDraft();
    B.run(null, loadApptNote);
    B.run(null, countFiles);
    renderQueue();
    if (isMobile()) $('#examArea').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearSelection() {
    state.sel = null;
    state.editVisit = null;
    ['apptNote', 'editBanner', 'draftBanner'].forEach((id) => ($('#' + id).hidden = true));
    clearForm();
    renderBanner();
    $('#docToolbar').hidden = true;
    $('#examForms').hidden = true;
    renderQueue();
  }

  /** Before a patient is opened: what this clinic's exam file contains (sections of its specialty) */
  function renderPeek() {
    const el = $('#profilePeek'); if (!el) return;
    const d = B.dept(state.dept), spec = d.specialty || 'eye';
    const P = (window.BEGOL_SPECIALTIES || {})[spec];
    if (state.sel || !P || B.deptForm(state.dept) !== 'clinic') { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<div class="peek-head"><span class="peek-ic">${B.icon(B.specIcon(spec))}</span>
        <div><b>ملف الكشف في ${esc(d.label)}</b><div class="small muted">تخصص ${esc(P.label)} — ده اللي هيظهر للدكتور أول ما يفتح المريض</div></div></div>
      <div class="peek-groups">${(P.groups || []).map((g) => `<div class="peek-group"><div class="peek-gt">${esc(g.group)}</div>
        <div class="peek-items">${g.items.map((i) => `<span class="peek-item">${B.icon(i.icon || 'file')}${esc(i.label)}</span>`).join('')}</div></div>`).join('')}</div>
      ${P.complaints ? `<div class="small muted" style="margin-top:10px">شكاوى جاهزة: ${esc(P.complaints.slice(0, 8).join('، '))}…</div>` : ''}`;
  }
  function renderBanner() {
    const b = $('#docBanner');
    renderPeek();
    if (!state.sel) {
      b.innerHTML = `<span class="avatar lg">${B.icon('stethoscope')}</span><div><div class="pb-name">اختر مريضاً من الطابور</div><div class="muted small">أو افتح ملفاً مباشرة من خانة البحث بالأعلى.</div></div>`;
      return;
    }
    const p = state.sel.patient, q = state.sel.queue;
    b.innerHTML = `${B.avatarHtml(p.FullName, p.PhotoData, 'lg')}
      <div class="grow" style="min-width:200px"><div class="pb-name">${esc(p.FullName)}</div>
        <div class="pb-meta">
          ${p.Age ? `<span class="chip">${esc(p.Age)} سنة • ${esc(p.Gender || '')}</span>` : ''}
          ${q ? `<span class="chip chip-iris">${esc(q.ServiceType || q.Department)}</span>` : '<span class="chip">فتح مباشر بدون تذكرة</span>'}
          ${q && B.deptForm(q.Department) !== 'clinic' && q.EyeSide && q.EyeSide !== 'لا ينطبق' ? (B.isEyeDept(q.Department) ? B.eyeChip(q.EyeSide) : `<span class="chip">${esc(q.EyeSide)}</span>`) : ''}
          ${q ? B.statusChip(q.Status) : ''}
          ${p.Notes ? `<span class="chip chip-red" title="${esc(p.Notes)}">${B.icon('alert')}ملاحظات</span>` : ''}
        </div>
        ${p.Notes ? `<div class="small" style="margin-top:6px;color:var(--red)">${esc(p.Notes)}</div>` : ''}</div>
      <div class="pb-file">${q ? `<span class="lens lg ${(B.STATUS[q.Status] || {}).lens || ''}">${q.QueueNumber}</span>` : ''}
        <div><div class="muted small">رقم الملف</div><div class="file-no num">${p.PatientID}</div></div></div>`;
    renderDilation();
  }

  function renderDilation() {
    const q = state.sel && state.sel.queue;
    const s = $('#dilationStatus');
    if (!q) { s.innerHTML = '<span class="chip">متاح مع التذكرة فقط</span>'; $('#btnDilation').disabled = true; return; }
    $('#btnDilation').disabled = false;
    if (q.Status === 'DilationOrdered') s.innerHTML = `<span class="chip chip-amber">${B.icon('clock')}بانتظار التمريض</span>`;
    else if (q.Status === 'Dilating') s.innerHTML = `<span class="chip chip-amber">${B.icon('droplet')}جاري التوسيع</span>`;
    else if (q.Status === 'DilationReady') s.innerHTML = `<span class="chip chip-green">${B.icon('check')}اكتمل التوسيع</span>`;
    else s.innerHTML = '<span class="chip">لم يُطلب توسيع</span>';
  }

  const ANES = {
    eye: ['موضعي قطرات (Topical)', 'موضعي حقن (Peribulbar Block)', 'تخدير كلي (General Anesthesia)'],
    other: ['تخدير موضعي (Local)', 'موضعي مع تهدئة (Local + Sedation)', 'تخدير نصفي (Spinal)', 'تخدير فوق الجافية (Epidural)', 'تخدير كلي (General Anesthesia)', 'بدون تخدير']
  };
  function showDeptForm() {
    const dept = currentDept();
    const form = B.deptForm(dept), eye = B.isEyeDept(dept);
    B.$$('#examForms [data-form]').forEach((el) => (el.hidden = el.dataset.form !== form));
    B.$$('[data-eye-only], #refPanel').forEach((el) => (el.hidden = !eye));
    ['scanEye', 'laserEye', 'surgEye', 'refEye'].forEach((id) => B.fillSides($('#' + id), dept, true));
    const mode = eye ? 'eye' : 'other';
    ['surgAnes', 'refAnes'].forEach((id) => { const a = $('#' + id); if (a && a.dataset.mode !== mode) { a.dataset.mode = mode; a.innerHTML = ANES[mode].map((x) => `<option>${x}</option>`).join(''); } });
    const med = $('#medEye'), medMode = eye ? 'eye' : 'other';
    if (med.dataset.mode !== medMode) {
      med.dataset.mode = medMode;
      med.innerHTML = B.medSites(dept).map((m) => `<option>${m}</option>`).join('');
      const lab = document.querySelector('label[for="medEye"]'); if (lab) lab.textContent = eye ? 'العين' : 'طريقة الاستخدام';
    }
    // report templates follow the department
    B.$$('[data-rtpl-form]').forEach((el) => { if (el.dataset.rtplForm === form) { if (el.hasAttribute('data-rtpl')) el.dataset.rtpl = dept; else el.dataset.rtplSave = dept; } });
    if (window.BegolChart && form === 'clinic') window.BegolChart.setProfile(B.dept(dept).specialty || 'eye');
    try { renderTplOptions(); } catch (e) { /* templates not loaded yet */ }
    try { fillUnitLists(); } catch (e) { /* lists not loaded yet */ }
    $('#btnSave').innerHTML = B.icon('check') + ({ surgery: 'إنهاء العملية وحفظ التقرير', laser: 'حفظ الجلسة وإنهاء الزيارة', scans: 'حفظ التقرير وإنهاء الزيارة' }[form] || 'حفظ الكشف وإنهاء الزيارة');
  }
  function currentDept() {
    if (state.editVisit && state.editVisit.Department) return state.editVisit.Department;
    return state.sel && state.sel.queue ? state.sel.queue.Department : state.dept;
  }

  function clearForm() {
    state.suspendDraft = true;
    B.$$('#examForms textarea').forEach((t) => (t.value = ''));
    B.$$('#odGrid input, #osGrid input').forEach((i) => (i.value = ''));
    $('#ipd').value = '';
    $('#scanType').value = ''; $('#surgProc').value = ''; $('#laserType').value = '';
    ['laserEnergy', 'laserSpot', 'laserShots', 'laserIop', 'iolModel', 'iolPower', 'iolSerial', 'scanRef', 'laserRef', 'surgRef'].forEach((id) => ($('#' + id).value = ''));
    state.meds = [];
    renderMeds();
    stopTimer(true);
    if (window.BegolChart) window.BegolChart.clear();
    state.suspendDraft = false;
  }

  // ------------------------------------------------------------------
  // Medications
  // ------------------------------------------------------------------
  // Procedure suggestions for the unit being worked on (scans / laser / surgery):
  // the clinic's own priced services for that unit, then the shared catalog of that specialty.
  let svcRows = [];
  const UNIT_TYPES = { scans: ['scans', 'procedure'], laser: ['laser'], surgery: ['surgery', 'procedure'] };
  const UNIT_LIST = { scans: 'svcScans', laser: 'svcLaser', surgery: 'svcSurg' };
  const UNIT_FALLBACK = { scans: 'scansList', laser: 'lasersList', surgery: 'surgeriesList' };
  async function loadServiceLists() {
    svcRows = await B.q(B.db.from('ClinicServices').select('Category,ServiceName').eq('IsActive', true).order('ServiceName'));
    fillUnitLists();
  }
  function fillUnitLists() {
    const dept = currentDept();
    const d = B.dept(dept), spec = d.specialty || 'eye';
    const L = window.BEGOL_LISTS || {};
    Object.keys(UNIT_LIST).forEach((form) => {
      // the units of this clinic that use this form (or the current one)
      const units = B.activeDepts().filter((x) => x.form === form && (x.specialty || 'eye') === spec).map((x) => x.id);
      const own = svcRows.filter((x) => units.includes(x.Category) || x.Category === dept).map((x) => x.ServiceName);
      const cat = orderCat.filter((r) => UNIT_TYPES[form].includes(r.Type) && r.Specialty === spec)
        .sort((x, y) => UNIT_TYPES[form].indexOf(x.Type) - UNIT_TYPES[form].indexOf(y.Type)).map((r) => r.NameEn + (r.NameAr ? ' | ' + r.NameAr : ''));
      const extra = cat.length ? [] : (spec === 'eye' ? (L[UNIT_FALLBACK[form]] || []) : []);
      const all = [...new Set([...own, ...cat, ...extra])];
      const el = $('#' + UNIT_LIST[form]); if (el) el.innerHTML = all.map((v) => `<option value="${esc(v)}">`).join('');
      const inp = $('#' + { scans: 'scanType', laser: 'laserType', surgery: 'surgProc' }[form]);
      if (inp) inp.placeholder = all.length ? String(all[0]).split(' | ')[0] : 'اكتب اسم الإجراء';
    });
  }

  // Bring the ticket's service and eye into the procedure form
  function pickEye(selectId, eyeText) {
    const t = String(eyeText || '').toUpperCase();
    const key = t.includes('OU') || /العينين|كلتا/.test(eyeText || '') ? 'OU' : t.includes('OD') || /اليمنى/.test(eyeText || '') ? 'OD' : t.includes('OS') || /اليسرى/.test(eyeText || '') ? 'OS' : null;
    if (!key) return;
    const opt = [...$('#' + selectId).options].find((o) => o.value.includes(key));
    if (opt) $('#' + selectId).value = opt.value;
  }
  // Referring doctor: the doctor who ordered this scan / laser / surgery (last 60 days),
  // otherwise the last clinic doctor who examined the patient.
  async function prefillReferrer(q) {
    if (!q || B.deptForm(q.Department) === 'clinic') return;
    const id = { scans: 'scanRef', laser: 'laserRef', surgery: 'surgRef' }[B.deptForm(q.Department)];
    if (!id || $('#' + id).value.trim()) return;
    const since = new Date(Date.now() - 60 * 864e5).toISOString();
    const types = B.deptForm(q.Department) === 'surgery' ? ['surgery'] : ['scans', 'labs', 'surgery'];
    let name = '';
    try {
      const orders = await B.q(B.db.from('MedicalOrders').select('CreatedBy,TitleEn,TitleAr,CreatedAt')
        .eq('PatientID', q.PatientID).in('OrderType', types).gte('CreatedAt', since).order('CreatedAt', { ascending: false }).limit(10));
      const svc = String(q.ServiceType || '').toLowerCase();
      const match = orders.find((o) => svc && [o.TitleEn, o.TitleAr].some((t) => t && (svc.includes(t.toLowerCase()) || t.toLowerCase().includes(svc))));
      name = (match || orders[0] || {}).CreatedBy || '';
      if (!name) {
        const v = await B.q(B.db.from('Visits').select('DoctorName,CreatedBy').eq('PatientID', q.PatientID)
          .in('Department', B.allDepts().filter((d) => d.form === 'clinic').map((d) => d.id)).order('CreatedAt', { ascending: false }).limit(1));
        name = v[0] ? (v[0].DoctorName || v[0].CreatedBy || '') : '';
      }
    } catch (e) { /* leave empty */ }
    if (name && !$('#' + id).value.trim() && state.sel && state.sel.queue === q) $('#' + id).value = name;
  }

  function prefillFromTicket(q) {
    if (!q) return;
    prefillReferrer(q);
    const qf = B.deptForm(q.Department);
    if (qf === 'scans') { $('#scanType').value = q.ServiceType || ''; pickEye('scanEye', q.EyeSide); }
    if (qf === 'laser') { $('#laserType').value = q.ServiceType || ''; pickEye('laserEye', q.EyeSide); }
    if (qf === 'surgery') { $('#surgProc').value = q.ServiceType || ''; pickEye('surgEye', q.EyeSide); }
  }

  let medCatalog = [];
  async function loadMedCatalog() {
    medCatalog = await B.q(B.db.from('Medications').select('TradeName,DefaultDose,Instructions,Category').eq('IsActive', true).order('TradeName'));
    $('#medsList').innerHTML = medCatalog.map((m) => `<option value="${esc(m.TradeName)}">${esc(m.Category || '')}</option>`).join('');
  }
  $('#medName').addEventListener('change', () => {
    const m = medCatalog.find((x) => x.TradeName === $('#medName').value.trim());
    if (m) { if (m.DefaultDose && !$('#medDose').value) $('#medDose').value = m.DefaultDose; if (m.Instructions && !$('#medInst').value) $('#medInst').value = m.Instructions; }
  });
  $('#medForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#medName').value.trim();
    if (!name) { $('#medName').focus(); return; }
    state.meds.push({ name, eye: $('#medEye').value, dose: $('#medDose').value.trim() || 'حسب التعليمات', dur: $('#medDur').value.trim() || 'أسبوع', inst: $('#medInst').value.trim() });
    ['medName', 'medDose', 'medDur', 'medInst'].forEach((id) => ($('#' + id).value = ''));
    renderMeds();
    $('#medName').focus();
  });
  function renderMeds() {
    saveDraft();
    $('#medsCount').textContent = `${state.meds.length} دواء`;
    $('#medsTable tbody').innerHTML = state.meds.length ? state.meds.map((m, i) => `<tr>
      <td data-label="#">${i + 1}</td><td data-label="الدواء"><b>${esc(m.name)}</b>${m.inst ? `<div class="small muted">${esc(m.inst)}</div>` : ''}</td>
      <td data-label="العين">${B.eyeChip(m.eye)}</td><td data-label="الجرعة">${esc(m.dose)}</td><td data-label="المدة">${esc(m.dur)}</td>
      <td class="actions"><button class="btn-icon" data-del="${i}" aria-label="حذف">${B.icon('trash')}</button></td></tr>`).join('')
      : `<tr><td colspan="6" class="muted small" style="text-align:center">لم تتم إضافة أدوية بعد</td></tr>`;
  }
  $('#medsTable').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { state.meds.splice(+b.dataset.del, 1); renderMeds(); } });

  // ------------------------------------------------------------------
  // Actions on queue ticket
  // ------------------------------------------------------------------
  $('#btnDilation').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const q = state.sel.queue;
    await B.q(B.db.from('PatientQueue').update({ Status: 'DilationOrdered', DilationType: $('#cmbDilationType').value, DilationEye: $('#cmbDilationEye').value }).eq('QueueID', q.QueueID));
    q.Status = 'DilationOrdered';
    renderBanner();
    loadQueue();
  }, 'تم إرسال أمر التوسيع للتمريض'));

  $('#btnCall').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const q = state.sel.queue;
    if (!q) throw new Error('النداء متاح للمرضى الذين لديهم تذكرة اليوم');
    const patch = { CalledAt: new Date().toISOString(), DoctorName: q.DoctorName || me.FullName };
    const room = $('#cmbRoom').value;
    try { await B.q(B.db.from('PatientQueue').update(room ? { ...patch, Room: room } : patch).eq('QueueID', q.QueueID)); }
    catch (err) { if (room && /column|schema cache/i.test(err.message || '')) await B.q(B.db.from('PatientQueue').update(patch).eq('QueueID', q.QueueID)); else throw err; }
  }, 'تم نداء المريض على شاشة الانتظار'));

  // The room this doctor is sitting in today (عيادة 1، عيادة 2…)
  (async function initRooms() {
    let rooms = [];
    try { rooms = await B.q(B.db.from('ClinicRooms').select('Name,Department,IsActive').eq('IsActive', true).order('SortOrder').order('Name')); } catch (e) { return; }
    const allowed = String(me.AllowedRooms || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (allowed.length && !me.IsAdmin) rooms = rooms.filter((r) => allowed.includes(r.Name));
    if (!rooms.length) return;
    const saved = localStorage.getItem('begol-room');
    $('#cmbRoom').innerHTML = '<option value="">العيادة: غير محددة</option>' + rooms.map((r) => `<option value="${esc(r.Name)}" ${r.Name === saved ? 'selected' : ''}>${esc(r.Name)}</option>`).join('');
    if (!saved && rooms.length === 1) $('#cmbRoom').value = rooms[0].Name;
    $('#cmbRoom').hidden = false;
    $('#cmbRoom').addEventListener('change', () => {
      localStorage.setItem('begol-room', $('#cmbRoom').value);
      if ($('#cmbRoom').value) B.toast(`النداء هيقول "تفضل إلى ${$('#cmbRoom').value}"`, 'info');
    });
  })();

  $('#btnDismiss').addEventListener('click', async () => {
    const q = state.sel.queue;
    if (!q) { clearSelection(); return; }
    if (!(await B.confirm('إنهاء زيارة هذا المريض وإخفاؤه من الطابور بدون حفظ كشف؟', { danger: true, okText: 'إنهاء بدون حفظ' }))) return;
    await B.run(null, () => B.q(B.db.from('PatientQueue').update({ Status: 'Finished' }).eq('QueueID', q.QueueID)), 'تم إنهاء الزيارة');
    clearDraft();
    clearSelection(); loadQueue();
  });

  const pick = (map) => { const o = {}; Object.entries(map).forEach(([k, id]) => { const v = $('#' + id).value.trim(); if (v) o[k] = v; }); return Object.keys(o).length ? o : null; };
  const laserData = () => pick({ energy: 'laserEnergy', spot: 'laserSpot', shots: 'laserShots', postIOP: 'laserIop' });
  const iolData = () => pick({ iolModel: 'iolModel', iolPower: 'iolPower', iolSerial: 'iolSerial' });
  const withRef = (d, id) => { const r = $('#' + id).value.trim(); return r ? { ...(d || {}), referredBy: r } : d; };
  const dataLine = (d, labels) => (d ? Object.entries(d).filter(([k, v]) => k !== 'referredBy' && k !== 'exam' && typeof v !== 'object').map(([k, v]) => `${labels[k] || k}: <span class="ltr">${esc(v)}</span>`).join(' &nbsp;|&nbsp; ') : '');
  const LASER_LBL = { energy: 'الطاقة', spot: 'حجم البقعة', shots: 'الطلقات', postIOP: 'الضغط بعد الجلسة' };
  const IOL_LBL = { iolModel: 'العدسة', iolPower: 'القوة', iolSerial: 'المسلسل' };

  function refraction() {
    const r = { lens: $('#lensType').value, ipd: $('#ipd').value.trim() };
    ['od', 'os'].forEach((eye) => { r[eye] = {}; REF.forEach((k) => { const v = $(`#${eye}_${k}`).value.trim(); if (v) r[eye][k] = v; }); });
    const has = r.ipd || Object.keys(r.od).length || Object.keys(r.os).length;
    return has ? r : null;
  }

  $('#btnSave').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const dept = currentDept();
    const p = state.sel.patient, q = state.sel.queue;
    const payload = { PatientID: p.PatientID, QueueID: q ? q.QueueID : null, Department: dept };
    const form = B.deptForm(dept);
    if (form === 'clinic') {
      const chart = window.BegolChart && !window.BegolChart.isEmpty() ? window.BegolChart.get() : null;
      Object.assign(payload, { Complaint: $('#txtComplaint').value.trim(), Findings: $('#txtFindings').value.trim(), Diagnosis: $('#txtDiagnosis').value.trim(), Refraction: refraction(), Prescription: state.meds,
        ProcedureData: chart ? { exam: chart } : null });
      if (!payload.Diagnosis && !payload.Findings && !payload.Complaint && !state.meds.length && !payload.Refraction) throw new Error('املى الشكوى أو الفحص أو التشخيص أو أضف روشتة قبل الحفظ.');
    } else if (form === 'scans') {
      if (!$('#scanReport').value.trim()) throw new Error('اكتب نتائج الفحص أولاً.');
      Object.assign(payload, { ProcedureName: $('#scanType').value.trim(), ProcedureEye: $('#scanEye').value, Findings: $('#scanReport').value.trim(), Diagnosis: 'تقرير فحص: ' + $('#scanType').value.trim(), ProcedureData: withRef(null, 'scanRef') });
    } else if (form === 'laser') {
      Object.assign(payload, { ProcedureName: $('#laserType').value.trim(), ProcedureEye: $('#laserEye').value, Findings: $('#laserNotes').value.trim(), Diagnosis: 'جلسة ليزر: ' + $('#laserType').value.trim(), ProcedureData: withRef(laserData(), 'laserRef') });
    } else {
      if (!$('#surgProc').value.trim()) throw new Error('اكتب اسم العملية.');
      Object.assign(payload, { ProcedureName: $('#surgProc').value.trim(), ProcedureEye: $('#surgEye').value, Anesthesia: $('#surgAnes').value, Findings: $('#surgNotes').value.trim(), Diagnosis: 'عملية: ' + $('#surgProc').value.trim(), DurationMinutes: state.elapsed ? Math.max(1, Math.round(state.elapsed / 60)) : null, ProcedureData: withRef(iolData(), 'surgRef') });
    }
    if (state.editVisit) {
      const patch = { ...payload };
      delete patch.PatientID; delete patch.QueueID; delete patch.Department;
      const rows = await B.q(B.db.from('Visits').update(patch).eq('VisitID', state.editVisit.VisitID).select('VisitID'));
      if (!rows.length) throw new Error('لا يمكن تعديل هذا الكشف (التعديل متاح لكشوفاتك في نفس اليوم فقط)');
      clearDraft();
      endEdit();
      B.toast('تم حفظ التعديل على الكشف', 'success');
      return;
    }
    await B.rpc('save_visit', { p: payload });
    clearDraft();
    stopTimer(true);
    state.meds = [];
    B.toast('تم حفظ الكشف وإنهاء الزيارة', 'success');
    clearSelection();
    loadQueue();
  }));

  // ------------------------------------------------------------------
  // Surgery timer
  // ------------------------------------------------------------------
  function tick() {
    state.elapsed = Math.floor((Date.now() - state.timerStart) / 1000);
    const h = String(Math.floor(state.elapsed / 3600)).padStart(2, '0');
    const m = String(Math.floor((state.elapsed % 3600) / 60)).padStart(2, '0');
    const s = String(state.elapsed % 60).padStart(2, '0');
    $('#surgTimer').textContent = `${h}:${m}:${s}`;
  }
  function stopTimer(reset) {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    if (reset) { state.elapsed = 0; $('#surgTimer').textContent = '00:00:00'; }
    $('#btnSurgTimer').innerHTML = B.icon('play') + 'بدء العملية';
    $('#btnSurgTimer').className = 'btn btn-sm btn-primary';
  }
  $('#btnSurgTimer').addEventListener('click', () => {
    if (state.timer) { stopTimer(false); return; }
    state.timerStart = Date.now() - state.elapsed * 1000;
    state.timer = setInterval(tick, 1000);
    $('#btnSurgTimer').innerHTML = B.icon('stop') + 'إيقاف المؤقت';
    $('#btnSurgTimer').className = 'btn btn-sm btn-danger';
  });

  // ------------------------------------------------------------------
  // Printing
  // ------------------------------------------------------------------
  const docTitle = () => me.Title || B.roleLabel(me.RoleName) || '';
  function metaBlock(extra) { return B.patientPanel(state.sel.patient, extra); }
  const signBlock = () => B.printEnd(me.FullName, docTitle());
  const visitNo = () => (state.sel.queue ? `Q-${B.today().replace(/-/g, '').slice(2)}-${state.sel.queue.QueueNumber}` : '');
  const chartNow = () => (window.BegolChart ? window.BegolChart.get() : null);
  const dxHtml = () => {
    const c = chartNow();
    if (c && c.dx && c.dx.length) return c.dx.map((d) => `<div>${B.eyeTag(d.eye)}<b class="ltr">${esc(d.name)}</b>${d.code ? ` <span class="muted ltr">[${esc(d.code)}]</span>` : ''}${d.status === 'provisional' ? ' <span class="muted">(مبدئي)</span>' : ''}</div>`).join('');
    const t = $('#txtDiagnosis').value.trim();
    return t ? B.lines(t) : '';
  };

  $('#btnPrintRx').addEventListener('click', () => {
    if (!state.meds.length) { B.toast('أضف الأدوية للروشتة أولاً', 'warn'); return; }
    const c = chartNow();
    const fu = c && c.fu && c.fu.n ? `المتابعة بعد ${esc(c.fu.n)} ${esc(c.fu.unit)}${c.fu.note ? ' — ' + esc(c.fu.note) : ''}` : '';
    B.print(`${B.letterhead('روشتة علاجية', 'PRESCRIPTION', { no: visitNo() })}${metaBlock()}
      ${B.sec('التشخيص', dxHtml())}
      <section class="sec"><div class="sec-h">العلاج</div><div class="sec-b"><div class="rx">℞</div>
      ${state.meds.map((m, i) => `<div class="item"><span class="n">${i + 1}</span><div class="t">
        <div class="en">${esc(m.name)}</div>
        <div class="d">${B.eyeTag(m.eye)}${esc(m.dose || '')}${m.dur ? ' — لمدة ' + esc(m.dur) : ''}</div>
        ${m.inst ? `<div class="d">${esc(m.inst)}</div>` : ''}</div></div>`).join('')}</div></section>
      ${B.sec('تعليمات', [c && c.plan ? B.lines(c.plan) : '', fu ? `<div><b>${fu}</b></div>` : ''].join(''))}
      ${signBlock()}`, { title: 'روشتة' });
  });

  $('#btnPrintGlasses').addEventListener('click', () => {
    const r = refraction();
    if (!r) { B.toast('اكتب مقاسات النظارة أولاً', 'warn'); return; }
    const K = ['SPH', 'CYL', 'AXIS', 'ADD', 'VA'];
    const row = (eye, label, cls) => `<tr><th class="${cls}" style="text-align:start">${label}</th>${K.map((k) => `<td class="ltr" style="font-size:14px;font-weight:600">${esc((r[eye] || {})[k] || '—')}</td>`).join('')}</tr>`;
    B.print(`${B.letterhead('مقاس النظارة', 'SPECTACLE PRESCRIPTION', { no: visitNo() })}${metaBlock()}
      ${B.sec('المقاسات', `<table><tr><th></th>${K.map((k) => `<th>${k}</th>`).join('')}</tr>${row('od', 'العين اليمنى OD', 'od')}${row('os', 'العين اليسرى OS', 'os')}</table>`)}
      ${B.sec('تفاصيل العدسة', `<div class="pt" style="grid-template-columns:repeat(3,1fr);margin:0">
        <div><small>نوع العدسة</small><b>${esc($('#lensType').selectedOptions[0].text)}</b></div>
        <div><small>المسافة بين الحدقتين IPD</small><b class="ltr">${esc(r.ipd || '—')} mm</b></div>
        <div><small>صلاحية المقاس</small><b>سنة من تاريخه</b></div></div>`)}
      ${signBlock()}`, { title: 'مقاس النظارة' });
  });

  // Header block of every investigation / laser / surgery report
  function reportHead(procLabel, proc, eye, referrer) {
    return metaBlock([
      [procLabel, `<span class="ltr">${esc(proc || '—')}</span>`, true],
      [B.isEyeDept(currentDept()) ? 'العين' : 'الجهة', eye && eye !== 'لا ينطبق' ? B.eyeText(eye) : '—'],
      ['الطبيب المحوِّل', referrer ? esc(B.drName(referrer)) : '—']
    ]);
  }
  const REF_INPUT = { 'الفحص': 'scanRef', 'الجلسة': 'laserRef', 'العملية': 'surgRef' };
  function printReport(titleAr, titleEn, procLabel, proc, eye, body, extra) {
    B.print(`${B.letterhead(titleAr, titleEn, { no: visitNo() })}${reportHead(procLabel, proc, eye, $('#' + REF_INPUT[procLabel]).value.trim())}
      ${B.sec('بيانات الإجراء', extra || '')}
      ${B.sec('التقرير', `<div style="font-size:13.5px">${B.lines(body || '—')}</div>`)}
      ${signBlock()}`, { title: titleAr });
  }
  $('#btnPrintScan').addEventListener('click', () => printReport('تقرير فحص وأشعة', 'INVESTIGATION REPORT', 'الفحص', $('#scanType').value, $('#scanEye').value, $('#scanReport').value));
  $('#btnPrintLaser').addEventListener('click', () => printReport('تقرير جلسة ليزر', 'LASER REPORT', 'الجلسة', $('#laserType').value, $('#laserEye').value, $('#laserNotes').value,
    laserData() ? `<div>${dataLine(laserData(), LASER_LBL)}</div>` : ''));
  $('#btnPrintSurg').addEventListener('click', () => printReport('تقرير عملية جراحية', 'OPERATIVE REPORT', 'العملية', $('#surgProc').value, $('#surgEye').value, $('#surgNotes').value,
    `<div>التخدير: <b>${esc($('#surgAnes').value)}</b>${state.elapsed ? ` — المدة: <b>${Math.max(1, Math.round(state.elapsed / 60))} دقيقة</b>` : ''}</div>${iolData() ? `<div>${dataLine(iolData(), IOL_LBL)}</div>` : ''}`));

  // ------------------------------------------------------------------
  // Referrals / orders
  // ------------------------------------------------------------------
  const REF_TYPES = {
    scans:   { title: 'طلب فحوصات وأشعة', titleEn: 'INVESTIGATION REQUEST', label: 'الفحص المطلوب', list: 'scansList', eye: true },
    labs:    { title: 'طلب تحاليل معملية', titleEn: 'LABORATORY REQUEST', label: 'التحاليل المطلوبة', list: 'labsList', eye: false },
    doctor:  { title: 'خطاب تحويل لطبيب', titleEn: 'MEDICAL REFERRAL', label: '', list: '', eye: false },
    surgery: { title: 'قرار عملية جراحية', titleEn: 'SURGICAL ORDER', label: 'العملية المقررة', list: 'surgeriesList', eye: true, anes: true }
  };
  B.$$('[data-ref]').forEach((b) => b.addEventListener('click', () => openRef(b.dataset.ref)));
  // Orders catalog from the database (per specialty); falls back to the built-in lists
  let orderCat = [];
  (async function loadCatalogs() {
    try {
      const [dx, oc] = await Promise.all([
        B.q(B.db.from('DiagnosisCatalog').select('Specialty,Code,NameEn,NameAr').eq('IsActive', true).order('SortOrder').order('NameEn').limit(5000)),
        B.q(B.db.from('OrderCatalog').select('Specialty,Type,NameEn,NameAr').eq('IsActive', true).order('SortOrder').order('NameEn').limit(5000))
      ]);
      const map = {};
      dx.forEach((r) => { (map[r.Specialty] = map[r.Specialty] || []).push({ n: r.NameEn, code: r.Code, ar: r.NameAr }); });
      if (window.BegolChart && window.BegolChart.setCatalog) window.BegolChart.setCatalog(map);
      orderCat = oc;
      try { fillUnitLists(); } catch (e) { /* page not ready */ }
    } catch (e) { /* 007 not applied: built-in lists */ }
  })();
  function orderList(type) {
    const spec = B.dept(currentDept()).specialty || 'eye';
    const want = type === 'surgery' ? ['surgery', 'procedure'] : [type];
    const rows = orderCat.filter((r) => want.includes(r.Type) && (r.Specialty === spec || r.Specialty === 'all'));
    if (!rows.length) return null;
    let dl = document.getElementById('ocList');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'ocList'; document.body.appendChild(dl); }
    dl.innerHTML = rows.map((r) => `<option value="${esc(r.NameEn + (r.NameAr ? ' | ' + r.NameAr : ''))}">`).join('');
    return 'ocList';
  }
  function openRef(type) {
    const t = REF_TYPES[type];
    state.refType = type;
    $('#refTitle').textContent = t.title;
    $('#refDoctorBox').hidden = type !== 'doctor';
    $('#refTargetBox').hidden = type === 'doctor';
    $('#refTargetLabel').textContent = t.label;
    $('#refTarget').setAttribute('list', (t.list && orderList(type)) || t.list);
    $('#refTarget').value = '';
    $('#refEyeBox').hidden = !t.eye;
    $('#refAnesBox').hidden = !t.anes;
    $('#refDiagnosis').value = $('#txtDiagnosis').value.trim();
    $('#refDetails').value = type === 'doctor' ? 'نرجو التكرم بمناظرة الحالة وإفادتنا بالرأي، مع وافر الشكر.' : '';
    B.modal('refModal').open();
  }
  const splitBi = (s) => { const [en, ar] = String(s || '').split('|').map((x) => x.trim()); return { en: en || '', ar: ar || '' }; };

  $('#btnRefSave').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const type = state.refType, t = REF_TYPES[type], p = state.sel.patient;
    const target = type === 'doctor' ? splitBi($('#refSpecialty').value) : splitBi($('#refTarget').value);
    if (type !== 'doctor' && !target.en) throw new Error('حدد المطلوب أولاً.');
    if (type === 'doctor' && !$('#refDoctor').value.trim() && !target.en) throw new Error('اكتب اسم الطبيب أو التخصص.');
    const order = {
      PatientID: p.PatientID, QueueID: state.sel.queue ? state.sel.queue.QueueID : null, OrderType: type,
      TitleEn: target.en, TitleAr: target.ar, Eye: t.eye ? $('#refEye').value : null, Anesthesia: t.anes ? $('#refAnes').value : null,
      Diagnosis: $('#refDiagnosis').value.trim(), Details: $('#refDetails').value.trim(),
      ReferredDoctor: type === 'doctor' ? $('#refDoctor').value.trim() : null, CreatedBy: me.FullName, CreatedByUserID: me.UserID
    };
    let saved = null;
    try { saved = await B.q(B.db.from('MedicalOrders').insert(order).select('OrderID').single()); }
    catch (err) { await B.q(B.db.from('MedicalOrders').insert(order)); }
    B.modal('refModal').close();
    B.toast('تم حفظ الطلب في ملف المريض', 'success');
    const prefix = { scans: 'INV', labs: 'LAB', doctor: 'REF', surgery: 'SUR' }[type];
    const no = saved && saved.OrderID ? `${prefix}-${String(saved.OrderID).padStart(6, '0')}` : `${prefix}-${Date.now().toString().slice(-6)}`;
    const what = type === 'doctor'
      ? `<div class="item"><span class="n">${B.icon('send')}</span><div class="t"><div class="big">${esc(order.ReferredDoctor ? B.drName(order.ReferredDoctor) : '—')}</div><div class="ar">${esc(target.ar || target.en || '')}</div></div></div>`
      : `<div class="item"><span class="n">1</span><div class="t"><div class="en">${esc(target.en)}</div>${target.ar ? `<div class="ar">${esc(target.ar)}</div>` : ''}
          <div class="d">${order.Eye ? B.eyeText(order.Eye) : ''}${order.Anesthesia ? ` &nbsp;•&nbsp; التخدير: ${esc(order.Anesthesia)}` : ''}</div></div></div>`;
    B.print(`${B.letterhead(t.title, t.titleEn, { no })}${metaBlock([['الطبيب الطالب', esc(B.drName(me.FullName)), true]])}
      ${B.sec(type === 'doctor' ? 'إلى الزميل الفاضل' : t.label, what)}
      ${B.sec('التشخيص', order.Diagnosis ? B.lines(order.Diagnosis) : '')}
      ${B.sec(type === 'doctor' ? 'الرسالة' : 'ملاحظات للقسم', order.Details ? B.lines(order.Details) : '')}
      ${signBlock()}`, { title: t.title });
  }));

  // ------------------------------------------------------------------
  // Medical history
  // ------------------------------------------------------------------
  $('#btnHistory').addEventListener('click', () => B.run(null, async () => {
    const p = state.sel.patient;
    $('#historyTitle').textContent = `السجل الطبي — ${p.FullName}`;
    $('#historyBody').innerHTML = '<div class="skeleton"></div>';
    B.modal('historyModal').open();
    const [visits, orders] = state.historyRows = await Promise.all([
      B.q(B.db.from('Visits').select('*').eq('PatientID', p.PatientID).order('CreatedAt', { ascending: false }).limit(50)),
      B.q(B.db.from('MedicalOrders').select('*').eq('PatientID', p.PatientID).order('CreatedAt', { ascending: false }).limit(50))
    ]);
    const refLine = (r) => {
      if (!r) return '';
      const fmt = (o) => Object.entries(o || {}).map(([k, v]) => `${k} ${esc(v)}`).join(' / ') || '—';
      return `<div class="small"><span class="chip chip-od">OD</span> <span class="ltr">${fmt(r.od)}</span> &nbsp; <span class="chip chip-os">OS</span> <span class="ltr">${fmt(r.os)}</span>${r.ipd ? ` &nbsp; IPD <span class="ltr">${esc(r.ipd)}</span>` : ''}</div>`;
    };
    $('#historyBody').innerHTML = `
      <div class="section-label">الزيارات (${visits.length})</div>
      ${visits.length ? visits.map((v) => `<div class="panel" style="padding:12px 14px;margin-bottom:10px">
        <div class="row between"><b>${B.fmtDate(v.VisitDate)} — ${esc(v.Department || '')}</b>
          <span class="row" style="gap:6px"><span class="small muted">${esc(v.DoctorName || '')}${v.UpdatedAt ? ' • معدّل' : ''}</span>
          ${v.VisitDate === B.today() && (v.CreatedByUserID === me.UserID || me.IsAdmin) ? `<button class="btn btn-sm" data-edit-visit="${v.VisitID}">${B.icon('edit')}تعديل</button>` : ''}</span></div>
        ${v.Diagnosis ? `<div><b>التشخيص:</b> ${esc(v.Diagnosis)}</div>` : ''}
        ${v.Complaint ? `<div class="small muted">الشكوى: ${esc(v.Complaint)}</div>` : ''}
        ${v.Findings ? `<div class="small" style="white-space:pre-wrap">${esc(v.Findings)}</div>` : ''}
        ${refLine(v.Refraction)}
        ${v.ProcedureData ? `<div class="small">${dataLine(v.ProcedureData, { ...LASER_LBL, ...IOL_LBL })}</div>` : ''}
        ${Array.isArray(v.Prescription) && v.Prescription.length ? `<div class="small" style="margin-top:4px">${B.icon('pill')} ${v.Prescription.map((m) => esc(m.name) + ' (' + esc(m.dose) + ')').join('، ')}</div>` : ''}
      </div>`).join('') : '<p class="muted">لا توجد زيارات سابقة.</p>'}
      <div class="section-label">الطلبات والتحويلات (${orders.length})</div>
      ${orders.length ? `<div class="table-wrap"><table class="table cards"><thead><tr><th>التاريخ</th><th>النوع</th><th>المطلوب</th><th>الطبيب</th></tr></thead><tbody>
        ${orders.map((o) => `<tr><td data-label="التاريخ">${B.fmtDate(o.CreatedAt)}</td><td data-label="النوع">${esc((REF_TYPES[o.OrderType] || {}).title || o.OrderType)}</td>
          <td data-label="المطلوب"><span class="ltr">${esc(o.TitleEn || o.ReferredDoctor || '')}</span></td><td data-label="الطبيب">${esc(o.CreatedBy || '')}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">لا توجد طلبات.</p>'}`;
  }));

  // ------------------------------------------------------------------
  // Edit a saved visit (own visits of today)
  // ------------------------------------------------------------------
  $('#historyBody').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-visit]');
    if (!b) return;
    const v = (state.historyRows && state.historyRows[0] || []).find((x) => String(x.VisitID) === b.dataset.editVisit);
    if (!v) return;
    if (dirty() && !window.confirm('سيتم استبدال البيانات المكتوبة حالياً ببيانات الكشف المحفوظ. متابعة؟')) return;
    B.modal('historyModal').close();
    loadVisitIntoForm(v);
  });

  function loadVisitIntoForm(v) {
    clearForm();
    state.editVisit = v;
    showDeptForm();
    const set = (id, val) => { if (val != null) $('#' + id).value = val; };
    const pickSel = (id, val) => { if (val && [...$('#' + id).options].some((o) => o.value === val)) $('#' + id).value = val; };
    const vf = v.Department ? B.deptForm(v.Department) : 'clinic';
    if (vf === 'clinic') {
      set('txtComplaint', v.Complaint); set('txtFindings', v.Findings); set('txtDiagnosis', v.Diagnosis);
      if (window.BegolChart) {
        if (v.ProcedureData && v.ProcedureData.exam) window.BegolChart.set(v.ProcedureData.exam);
        else window.BegolChart.fromText(v);
      }
      const r = v.Refraction || {};
      ['od', 'os'].forEach((eye) => REF.forEach((k) => set(`${eye}_${k}`, (r[eye] || {})[k] || '')));
      set('ipd', r.ipd || ''); pickSel('lensType', r.lens);
      state.meds = Array.isArray(v.Prescription) ? v.Prescription.map((m) => ({ ...m })) : [];
      renderMeds();
    } else if (vf === 'scans') {
      set('scanType', v.ProcedureName); pickSel('scanEye', v.ProcedureEye); set('scanReport', v.Findings);
      set('scanRef', (v.ProcedureData || {}).referredBy);
    } else if (vf === 'laser') {
      set('laserType', v.ProcedureName); pickSel('laserEye', v.ProcedureEye); set('laserNotes', v.Findings);
      const d = v.ProcedureData || {};
      set('laserEnergy', d.energy); set('laserSpot', d.spot); set('laserShots', d.shots); set('laserIop', d.postIOP); set('laserRef', d.referredBy);
    } else {
      set('surgProc', v.ProcedureName); pickSel('surgEye', v.ProcedureEye); pickSel('surgAnes', v.Anesthesia); set('surgNotes', v.Findings);
      const d = v.ProcedureData || {};
      set('iolModel', d.iolModel); set('iolPower', d.iolPower); set('iolSerial', d.iolSerial); set('surgRef', d.referredBy);
    }
    $('#editBanner').hidden = false;
    $('#editBanner').innerHTML = `<div class="row between"><span>${B.icon('edit')} أنت تعدّل كشف يوم <b>${B.fmtDate(v.VisitDate)}</b> (${esc(v.Department || '')}). اضغط "حفظ التعديل" بعد الانتهاء.</span>
      <button class="btn btn-sm" type="button" data-end-edit>${B.icon('x')}إلغاء التعديل</button></div>`;
    $('#btnSave').innerHTML = B.icon('save') + 'حفظ التعديل';
    $('#editBanner').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function endEdit() {
    state.editVisit = null;
    $('#editBanner').hidden = true;
    clearForm();
    prefillFromTicket(state.sel && state.sel.queue);
    showDeptForm();
  }
  $('#editBanner').addEventListener('click', (e) => { if (e.target.closest('[data-end-edit]')) endEdit(); });

  // ------------------------------------------------------------------
  // Auto-saved draft (survives a closed tab / dead battery)
  // ------------------------------------------------------------------
  const SKIP_DRAFT = new Set(['medName', 'medEye', 'medDur', 'medDose', 'medInst', 'cmbExamTpl', 'cmbRxTpl']);
  const draftKey = () => state.sel ? `begol-draft-${state.sel.patient.PatientID}-${state.sel.queue ? state.sel.queue.QueueID : 'x'}` : null;
  const saveDraftNow = () => {
    const key = draftKey();
    if (!key || state.suspendDraft || state.editVisit) return;
    const fields = {};
    B.$$('#examForms input[id], #examForms textarea[id], #examForms select[id]').forEach((el) => {
      if (!SKIP_DRAFT.has(el.id) && el.value) fields[el.id] = el.value;
    });
    if (!Object.keys(fields).length && !state.meds.length) { localStorage.removeItem(key); return; }
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), fields, meds: state.meds }));
  };
  const saveDraftSoon = B.debounce(saveDraftNow, 500);
  function saveDraft() { if (!state.suspendDraft) saveDraftSoon(); }
  function clearDraft() { const k = draftKey(); if (k) localStorage.removeItem(k); $('#draftBanner').hidden = true; }
  function restoreDraft() {
    const k = draftKey();
    let d = null;
    try { d = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { d = null; }
    if (!d || Date.now() - d.t > 24 * 3600e3) { if (d) localStorage.removeItem(k); return; }
    state.suspendDraft = true;
    Object.entries(d.fields || {}).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
    state.meds = Array.isArray(d.meds) ? d.meds : [];
    if (window.BegolChart) window.BegolChart.loadFromHidden();
    state.suspendDraft = false;
    renderMeds();
    $('#draftBanner').hidden = false;
    $('#draftBanner').innerHTML = `<div class="row between"><span>${B.icon('save')} تم استرجاع كشف لم يُحفظ لهذا المريض (من ${B.fmtTime(d.t)}).</span>
      <button class="btn btn-sm btn-ghost" type="button" data-drop-draft>${B.icon('trash')}تجاهل المسودة</button></div>`;
  }
  $('#draftBanner').addEventListener('click', (e) => {
    if (!e.target.closest('[data-drop-draft]')) return;
    clearDraft(); clearForm(); prefillFromTicket(state.sel && state.sel.queue);
  });
  $('#examForms').addEventListener('input', saveDraft);
  $('#examForms').addEventListener('change', saveDraft);
  window.addEventListener('pagehide', saveDraftNow);

  // ------------------------------------------------------------------
  // Copy from the last visit
  // ------------------------------------------------------------------
  async function lastVisitWith(col) {
    const rows = await B.q(B.db.from('Visits').select(`VisitID,VisitDate,${col}`).eq('PatientID', state.sel.patient.PatientID)
      .not(col, 'is', null).order('CreatedAt', { ascending: false }).limit(5));
    return rows.find((r) => (col === 'Prescription' ? Array.isArray(r[col]) && r[col].length : r[col])) || null;
  }
  $('#btnCopyRef').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const v = await lastVisitWith('Refraction');
    if (!v) throw new Error('لا توجد مقاسات محفوظة في زيارات سابقة');
    const r = v.Refraction;
    ['od', 'os'].forEach((eye) => REF.forEach((k) => ($(`#${eye}_${k}`).value = (r[eye] || {})[k] || '')));
    $('#ipd').value = r.ipd || '';
    if (r.lens) $('#lensType').value = r.lens;
    saveDraft();
    B.toast(`تم نسخ المقاسات من زيارة ${B.fmtDate(v.VisitDate)}`, 'success');
  }));
  $('#btnCopyRx').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const v = await lastVisitWith('Prescription');
    if (!v) throw new Error('لا توجد روشتة في زيارات سابقة');
    const names = new Set(state.meds.map((m) => m.name));
    v.Prescription.forEach((m) => { if (!names.has(m.name)) state.meds.push({ ...m }); });
    renderMeds();
    B.toast(`تم نسخ روشتة ${B.fmtDate(v.VisitDate)}`, 'success');
  }));

  // ------------------------------------------------------------------
  // Templates (ready exam texts & prescriptions)
  // ------------------------------------------------------------------
  let templates = [];
  async function loadTemplates() {
    try { templates = await B.q(B.db.from('DoctorTemplates').select('*').order('Title')); }
    catch (e) { templates = []; ['cmbExamTpl', 'cmbRxTpl', 'btnSaveExamTpl', 'btnSaveRxTpl'].forEach((id) => ($('#' + id).hidden = true)); B.$$('[data-rtpl],[data-rtpl-save]').forEach((x) => (x.hidden = true)); return; }
    renderTplOptions();
  }
  function renderTplOptions() {
    const spec = B.dept(currentDept()).specialty || 'eye';
    const opts = (kind, ph, filter) => {
      const list = templates.filter((t) => t.Kind === kind && (!filter || filter(t)));
      const mine = list.filter((t) => t.OwnerUserID === me.UserID), shared = list.filter((t) => t.OwnerUserID !== me.UserID);
      const o = (t) => `<option value="${t.TemplateID}">${esc(t.Title)}</option>`;
      return `<option value="">${ph}</option>` +
        (mine.length ? `<optgroup label="قوالبي">${mine.map(o).join('')}</optgroup>` : '') +
        (shared.length ? `<optgroup label="قوالب المركز">${shared.map(o).join('')}</optgroup>` : '') +
        (list.length ? '<option value="__manage">حذف قالب…</option>' : '');
    };
    const sameSpec = (t) => ((t.Body && t.Body.Specialty) || 'eye') === spec;
    $('#cmbExamTpl').innerHTML = opts('exam', 'قوالب الكشف', sameSpec);
    B.$$('[data-rtpl]').forEach((sel) => { sel.innerHTML = opts('report', 'قوالب التقارير', (t) => t.Body && t.Body.Department === sel.dataset.rtpl); });
    $('#cmbRxTpl').innerHTML = opts('rx', 'روشتات جاهزة', sameSpec);
  }
  async function manageTemplates(kind) {
    const own = templates.filter((t) => t.Kind === kind && (t.OwnerUserID === me.UserID || me.IsAdmin));
    if (!own.length) { B.toast('لا توجد قوالب يمكنك حذفها', 'info'); return; }
    const title = await B.prompt(`اكتب اسم القالب المراد حذفه بالظبط:\n${own.map((t) => '• ' + t.Title).join('\n')}`, { title: 'حذف قالب', okText: 'حذف' });
    const t = own.find((x) => x.Title === title);
    if (!title) return;
    if (!t) { B.toast('لا يوجد قالب بهذا الاسم', 'warn'); return; }
    await B.run(null, async () => { await B.q(B.db.from('DoctorTemplates').delete().eq('TemplateID', t.TemplateID)); await loadTemplates(); }, 'تم حذف القالب');
  }
  $('#cmbExamTpl').addEventListener('change', () => {
    const v = $('#cmbExamTpl').value; $('#cmbExamTpl').value = '';
    if (v === '__manage') { manageTemplates('exam'); return; }
    const t = templates.find((x) => String(x.TemplateID) === v);
    if (!t) return;
    if (window.BegolChart) {
      if (t.Body.Chart) window.BegolChart.merge(t.Body.Chart);
      else window.BegolChart.merge({
        complaints: t.Body.Complaint ? [{ name: t.Body.Complaint, eye: 'OU', dur: '', unit: 'أسبوع' }] : [],
        notes: t.Body.Findings || '', dx: t.Body.Diagnosis ? [{ name: t.Body.Diagnosis, eye: 'OU', status: 'final' }] : []
      });
    }
    saveDraft();
    B.toast(`تم تطبيق قالب "${t.Title}"`, 'success');
  });
  $('#cmbRxTpl').addEventListener('change', () => {
    const v = $('#cmbRxTpl').value; $('#cmbRxTpl').value = '';
    if (v === '__manage') { manageTemplates('rx'); return; }
    const t = templates.find((x) => String(x.TemplateID) === v);
    if (!t) return;
    const names = new Set(state.meds.map((m) => m.name));
    (t.Body.meds || []).forEach((m) => { if (!names.has(m.name)) state.meds.push({ ...m }); });
    renderMeds();
    B.toast(`تمت إضافة روشتة "${t.Title}"`, 'success');
  });
  async function saveTemplate(kind, body, ph) {
    const shared = me.IsAdmin && (await B.confirm('هل تريد إتاحة القالب لكل أطباء المركز؟', { okText: 'قالب مشترك', cancelText: 'لي فقط' }));
    const title = await B.prompt('اسم القالب', { title: 'حفظ كقالب', placeholder: ph || (kind === 'rx' ? 'روشتة بعد الفاكو' : 'كشف مياه بيضاء') });
    if (!title) return;
    await B.run(null, async () => {
      await B.q(B.db.from('DoctorTemplates').insert({ Kind: kind, Title: title, Body: body, OwnerUserID: shared ? null : me.UserID }));
      await loadTemplates();
    }, `تم حفظ القالب "${title}"`);
  }
  // Report templates (scans / laser / surgery): ready texts the doctor writes once
  const REPORT_FIELDS = {
    scans: { proc: 'scanType', text: 'scanReport', ph: 'تقرير طبيعي' },
    laser: { proc: 'laserType', text: 'laserNotes', ph: 'جلسة روتينية' },
    surgery: { proc: 'surgProc', text: 'surgNotes', ph: 'عملية بدون مضاعفات' }
  };
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-rtpl]'); if (!sel) return;
    const v = sel.value; sel.value = '';
    if (v === '__manage') { manageTemplates('report'); return; }
    const t = templates.find((x) => String(x.TemplateID) === v);
    const f = REPORT_FIELDS[sel.dataset.rtplForm];
    if (!t || !f) return;
    if (t.Body.Proc && !$('#' + f.proc).value.trim()) $('#' + f.proc).value = t.Body.Proc;
    const el = $('#' + f.text);
    el.value = el.value.trim() ? el.value.trim() + '\n' + (t.Body.Text || '') : (t.Body.Text || '');
    saveDraft();
    B.toast(`تم تطبيق قالب "${t.Title}"`, 'success');
  });
  B.$$('[data-rtpl-save]').forEach((b) => b.addEventListener('click', () => {
    const dept = b.dataset.rtplSave, f = REPORT_FIELDS[b.dataset.rtplForm];
    const text = $('#' + f.text).value.trim();
    if (!text) { B.toast('اكتب نص التقرير أولاً، وبعدين احفظه كقالب', 'warn'); return; }
    saveTemplate('report', { Department: dept, Proc: $('#' + f.proc).value.trim(), Text: text }, f.ph);
  }));

  $('#btnSaveExamTpl').addEventListener('click', () => {
    const body = { Complaint: $('#txtComplaint').value.trim(), Findings: $('#txtFindings').value.trim(), Diagnosis: $('#txtDiagnosis').value.trim(),
      Chart: window.BegolChart ? window.BegolChart.get() : null };
    if (!body.Complaint && !body.Findings && !body.Diagnosis) { B.toast('اكتب الشكوى أو الفحص أو التشخيص أولاً', 'warn'); return; }
    saveTemplate('exam', { ...body, Specialty: B.dept(currentDept()).specialty || 'eye' });
  });
  $('#btnSaveRxTpl').addEventListener('click', () => {
    if (!state.meds.length) { B.toast('أضف أدوية للروشتة أولاً', 'warn'); return; }
    saveTemplate('rx', { meds: state.meds, Specialty: B.dept(currentDept()).specialty || 'eye' });
  });

  // ------------------------------------------------------------------
  // Attachments (view what reception uploaded, add from the clinic)
  // ------------------------------------------------------------------
  let fileRows = [];
  async function countFiles() {
    const p = state.sel && state.sel.patient;
    if (!p) return;
    fileRows = await B.files.list(p.PatientID);
    $('#cntFiles').textContent = fileRows.length;
    $('#cntFiles').hidden = !fileRows.length;
  }
  function renderFiles() {
    $('#docFilesList').innerHTML = fileRows.length ? fileRows.map(B.files.card).join('')
      : `<div class="empty">${B.icon('paperclip')}<div class="e-title">لا توجد مرفقات لهذا المريض</div></div>`;
  }
  $('#btnFiles').addEventListener('click', () => B.run(null, async () => {
    $('#filesTitle').textContent = `مرفقات — ${state.sel.patient.FullName}`;
    $('#docFilesList').innerHTML = '<div class="skeleton"></div>';
    B.modal('filesModal').open();
    await countFiles();
    renderFiles();
  }));
  $('#docFilesList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view-file]');
    if (b) B.files.open(fileRows.find((x) => String(x.AttachmentID) === b.dataset.viewFile));
  });
  $('#btnDocUpload').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const row = await B.files.upload(state.sel.patient.PatientID, $('#dFileTitle').value.trim(), $('#dFile').files[0], me.FullName);
    $('#dFileTitle').value = ''; $('#dFile').value = '';
    await countFiles(); renderFiles();
    B.toast(`تم حفظ المرفق ${row.SerialNo}`, 'success');
  }));

  // ------------------------------------------------------------------
  // Call-center booking note for today
  // ------------------------------------------------------------------
  async function loadApptNote() {
    const box = $('#apptNote');
    box.hidden = true;
    const p = state.sel && state.sel.patient;
    if (!p) return;
    const rows = await B.q(B.db.from('Appointments').select('TimeSlot,DoctorName,Notes,ServiceType,Source')
      .eq('PatientID', p.PatientID).eq('AppointmentDay', B.today()).neq('Status', 'Cancelled').limit(1));
    const a = rows[0];
    if (!a) return;
    box.hidden = false;
    box.innerHTML = `${B.icon('phone')} <b>حجز اليوم</b> الساعة <span class="num">${B.fmtSlot(a.TimeSlot || '00:00')}</span>${a.DoctorName ? ' مع د. ' + esc(a.DoctorName) : ''}${a.ServiceType ? ' — ' + esc(a.ServiceType) : ''}
      ${a.Notes ? `<div style="margin-top:4px"><b>ملاحظة الحجز:</b> ${esc(a.Notes)}</div>` : ''}`;
  }

  // ------------------------------------------------------------------
  // Direct open
  // ------------------------------------------------------------------
  $('#docSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(null, async () => {
      const term = $('#txtDocSearch').value.trim();
      if (!term) return;
      let q = B.db.from('Patients').select('PatientID,FullName,Mobile1').eq('IsArchived', false).limit(1);
      if (/^\d{1,7}$/.test(term)) q = q.eq('PatientID', +term);
      else if (/^[\d+]+$/.test(term)) q = q.ilike('Mobile1', `%${term}%`);
      else q = q.ilike('FullName', `%${term.replace(/\s+/g, '%')}%`);
      const rows = await B.q(q);
      if (!rows.length) throw new Error('لم يتم العثور على ملف بهذه البيانات');
      if (state.sel && !confirmLeave()) return;
      const todayQ = state.rows.find((r) => r.PatientID === rows[0].PatientID);
      await selectPatient(rows[0], todayQ || null);
      $('#txtDocSearch').value = '';
    });
  });

  $('#btnBackToQueue').addEventListener('click', () => $('#queuePanel').scrollIntoView({ behavior: 'smooth' }));

  // ------------------------------------------------------------------
  renderBanner();
  renderMeds();
  B.run(null, loadMedCatalog);
  B.run(null, loadServiceLists);
  B.run(null, loadTemplates);
  await B.run(null, loadQueue);
  B.live('PatientQueue', async () => {
    await loadQueue().catch(() => {});
    if (state.sel && state.sel.queue) {
      const fresh = state.rows.find((r) => r.QueueID === state.sel.queue.QueueID);
      if (fresh && fresh.Status !== state.sel.queue.Status) {
        const was = state.sel.queue.Status;
        state.sel.queue.Status = fresh.Status;
        renderBanner();
        if (fresh.Status === 'DilationReady' && was !== 'DilationReady') B.toast(`${fresh.patient.FullName}: اكتمل توسيع الحدقة`, 'info');
      }
    }
  }, 20000);
})();
