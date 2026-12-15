(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('reception');
  const MEDFILE = B.feature('medfile'); // the owner can turn the medical file off
  const C = B.config;
  const $ = B.$, esc = B.esc;

  const PATIENT_LIST_COLS = 'PatientID,FullName,Mobile1,NationalID,Age,Gender,CreatedDate';
  const state = { patient: null, mode: 'idle', services: [], doctors: [], insurers: [], photo: null, camStream: null, camShot: null, arrival: null, appt: null, arrivals: [], appts: [] };

  $('#todayLabel').textContent = `ملفات المرضى وقطع التذاكر • ${B.fmtDate(new Date())}`;

  // ------------------------------------------------------------------
  // Reference data
  // ------------------------------------------------------------------
  async function loadRefs() {
    const [services, doctors, insurers] = await Promise.all([
      B.q(B.db.from('ClinicServices').select('*').eq('IsActive', true).order('ServiceName')),
      B.rpc('list_doctors'),
      B.q(B.db.from('MasterInsurance').select('*').eq('IsActive', true).order('NameAr'))
    ]);
    state.services = services || [];
    state.doctors = doctors || [];
    state.insurers = insurers || [];

    $('#cmbDept').innerHTML = B.activeDepts().map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');
    $('#cmbDoctor').innerHTML = '<option value="">بدون تحديد (عيادة عامة)</option>' +
      state.doctors.map((d) => `<option value="${esc(d.FullName)}">د. ${esc(d.FullName)}${d.Title ? ' — ' + esc(d.Title) : ''}</option>`).join('');
    $('#insuranceCompany').innerHTML = '<option value="">اختر الجهة</option>' +
      state.insurers.map((c) => `<option value="${esc(c.NameAr)}" data-copay="${esc(c.DefaultCopay || '')}">${esc(c.NameAr)}${c.DefaultCopay ? ' (' + esc(c.DefaultCopay) + ')' : ''}</option>`).join('');
    onDeptChange();
  }

  // ------------------------------------------------------------------
  // Stats + today list
  // ------------------------------------------------------------------
  async function loadToday() {
    const rows = await B.q(B.db.from('PatientQueue')
      .select('QueueID,QueueNumber,PatientID,Department,ServiceType,Status,Price,ArrivedTime')
      .eq('VisitDate', B.today()).order('QueueNumber', { ascending: false }));
    await B.attachPatients(rows, 'PatientID,FullName');
    const waiting = rows.filter((r) => r.Status !== 'Finished').length;
    const revenue = rows.reduce((s, r) => s + Number(r.Price || 0), 0);
    $('#statsStrip').innerHTML = [
      ['ticket', rows.length, 'تذكرة اليوم'],
      ['clock', waiting, 'في الانتظار الآن'],
      ['check-circle', rows.length - waiting, 'تم خدمتهم'],
      ['receipt', B.money(revenue), 'إجمالي الرسوم']
    ].map(([i, v, l]) => `<div class="stat"><span class="avatar">${B.icon(i)}</span><div><div class="s-val">${esc(v)}</div><div class="s-lbl">${l}</div></div></div>`).join('');

    $('#todayList').innerHTML = rows.length ? rows.map((r) => {
      const st = B.STATUS[r.Status] || {};
      return `<li><button class="list-item" data-open="${r.PatientID}">
        <span class="lens ${st.lens || ''}">${r.QueueNumber}</span>
        <span class="grow"><span class="li-title">${esc(r.patient.FullName)}</span><span class="li-sub">${esc(r.ServiceType || r.Department)} • ${B.fmtTime(r.ArrivedTime)}</span></span>
        ${B.statusChip(r.Status)}</button></li>`;
    }).join('') : `<li class="empty">${B.icon('ticket')}<div class="e-title">لا توجد تذاكر اليوم</div><p>ابحث عن مريض أو سجّل ملفاً جديداً لقطع أول تذكرة.</p></li>`;
  }

  // ------------------------------------------------------------------
  // Patient banner + form
  // ------------------------------------------------------------------
  const F = {
    ar1: 'FirstNameAr', ar2: 'SecondNameAr', ar3: 'ThirdNameAr', ar4: 'FourthNameAr',
    nationalId: 'NationalID', mobile: 'Mobile1', birthDate: 'BirthDate', age: 'Age', gender: 'Gender',
    city: 'City', district: 'District', address: 'DetailedAddress',
    insuranceType: 'InsuranceType', insuranceCompany: 'InsuranceCompany', insuranceCardNo: 'InsuranceCardNo',
    insuranceCopay: 'InsuranceCopay', insuranceMemberType: 'InsuranceMemberType', insurancePrimaryHolder: 'InsurancePrimaryHolder',
    patientNotes: 'Notes'
  };

  function renderBanner() {
    const p = state.patient;
    const b = $('#patientBanner');
    if (state.mode === 'new') {
      b.innerHTML = `<span class="avatar lg">${B.icon('user-plus')}</span><div><div class="pb-name">ملف مريض جديد</div><div class="muted small">رقم الملف يُنشأ تلقائياً عند الحفظ</div></div>`;
      return;
    }
    if (!p) {
      b.innerHTML = `<button type="button" class="avatar lg" id="btnBannerSearch" title="بحث عن مريض" style="cursor:pointer;border:0">${B.icon('search')}</button>
        <div class="grow"><div class="pb-name">لم يتم اختيار مريض</div><div class="muted small">اضغط علامة البحث أو اكتب في خانة البحث فوق، أو اضغط "مريض جديد".</div></div>
        <button type="button" class="btn btn-primary" id="btnBannerSearch2" data-i="search">بحث عن مريض</button>`;
      B.decorate(b);
      const openSearch = () => B.modal('searchModal').open();
      b.querySelector('#btnBannerSearch').addEventListener('click', openSearch);
      b.querySelector('#btnBannerSearch2').addEventListener('click', openSearch);
      return;
    }
    const ins = p.InsuranceType === 'تأمين'
      ? `<span class="chip chip-amber">${B.icon('building')}${esc(p.InsuranceCompany || 'تأمين')} ${p.InsuranceCopay ? '• ' + esc(p.InsuranceCopay) : ''}</span>`
      : '<span class="chip">نقدي</span>';
    b.innerHTML = `${B.avatarHtml(p.FullName, p.PhotoData, 'lg')}
      <div class="grow" style="min-width:200px"><div class="pb-name">${esc(p.FullName)}</div>
        <div class="pb-meta">
          <span class="chip">${B.icon('phone')}<span class="num">${esc(p.Mobile1 || '—')}</span></span>
          ${p.NationalID ? `<span class="chip">${B.icon('key')}<span class="num">${esc(p.NationalID)}</span></span>` : ''}
          ${p.Age ? `<span class="chip">${esc(p.Age)} سنة • ${esc(p.Gender || '')}</span>` : ''}
          ${ins}
        </div></div>
      <div class="pb-file"><div class="muted small">رقم الملف</div><div class="file-no num">${p.PatientID}</div></div>`;
  }

  function fillForm(p) {
    Object.entries(F).forEach(([id, col]) => { $('#' + id).value = p && p[col] != null ? p[col] : ''; });
    if (!p) {
      $('#gender').value = 'ذكر'; $('#city').value = 'القاهرة'; $('#district').value = '';
      $('#insuranceType').value = 'نقدي'; $('#insuranceMemberType').value = 'عضو أصيل';
    } else if (p.FullName && !p.FirstNameAr) {
      const parts = p.FullName.split(/\s+/);
      $('#ar1').value = parts[0] || ''; $('#ar2').value = parts[1] || ''; $('#ar3').value = parts[2] || ''; $('#ar4').value = parts.slice(3).join(' ');
    }
    if (p && p.InsuranceCompany && !state.insurers.some((c) => c.NameAr === p.InsuranceCompany)) {
      $('#insuranceCompany').insertAdjacentHTML('beforeend', `<option value="${esc(p.InsuranceCompany)}">${esc(p.InsuranceCompany)}</option>`);
      $('#insuranceCompany').value = p.InsuranceCompany;
    }
    state.photo = p ? p.PhotoData || null : null;
    renderPhoto();
    toggleInsurance();
  }

  function renderPhoto() {
    const name = [$('#ar1').value, $('#ar2').value].join(' ');
    $('#photoPreview').innerHTML = B.avatarHtml(name || '؟', state.photo);
    $('#photoClear').hidden = !state.photo;
  }

  function setLocked(locked) {
    B.$$('#patientForm input, #patientForm select, #patientForm textarea').forEach((el) => (el.disabled = locked));
    $('#photoBtn').style.pointerEvents = locked ? 'none' : '';
    $('#photoBtn').style.opacity = locked ? '.5' : '';
  }

  function renderActions() {
    const a = $('#formActions');
    if (state.mode === 'new') {
      a.innerHTML = `<button class="btn" type="button" data-act="cancel">${B.icon('x')}إلغاء</button>
        <button class="btn btn-primary" type="button" data-act="create">${B.icon('save')}حفظ ملف المريض</button>`;
    } else if (state.mode === 'edit') {
      a.innerHTML = `<button class="btn" type="button" data-act="cancel">${B.icon('x')}إلغاء التعديل</button>
        <button class="btn btn-primary" type="button" data-act="update">${B.icon('save')}حفظ التعديلات</button>`;
    } else if (state.mode === 'view') {
      a.innerHTML = `<button class="btn" type="button" data-act="close">${B.icon('x')}إغلاق الملف</button>
        <button class="btn btn-dark" type="button" data-act="edit">${B.icon('edit')}تعديل البيانات</button>
        ${MEDFILE ? `<button class="btn" type="button" data-act="toFile">${B.icon('clipboard')}الملف الطبي</button>` : ''}
        <button class="btn btn-primary" type="button" data-act="toTicket">${B.icon('ticket')}قطع تذكرة</button>`;
    } else a.innerHTML = '';
  }

  function setMode(mode) {
    state.mode = mode;
    setLocked(!(mode === 'new' || mode === 'edit'));
    renderBanner();
    renderActions();
    const hasPatient = !!state.patient && mode !== 'new';
    B.$$('#tabs button').forEach((b) => { if (b.dataset.tab !== 'info') b.disabled = !hasPatient; });
    if (!hasPatient) switchTab('info');
  }

  function switchTab(tab) {
    B.$$('#tabs button').forEach((b) => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
    B.$$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== tab));
    if (tab === 'files') loadFiles();
    if (tab === 'history') loadHistory();
    if (tab === 'ticket') { calcPrice(); B.run(null, checkFollowup); }
    if (tab !== 'files') stopCamera();
  }

  async function openPatient(id) {
    const p = await B.q(B.db.from('Patients').select('*').eq('PatientID', id).maybeSingle());
    if (!p) { B.toast('الملف غير موجود', 'error'); return; }
    if (p.IsArchived) {
      B.toast(p.MergedInto ? `هذا الملف مدمج في الملف رقم ${p.MergedInto}، تم فتح الملف الأصلي.` : 'هذا الملف مؤرشف.', 'warn');
      if (p.MergedInto) return openPatient(p.MergedInto);
    }
    state.patient = p;
    fillForm(p);
    setMode('view');
    onDeptChange(); // services offered depend on cash / insurance
    switchTab(state.openTo || 'info');
    state.openTo = null;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function newPatient() {
    state.patient = null;
    fillForm(null);
    setMode('new');
    switchTab('info');
    $('#ar1').focus();
  }

  function collectForm() {
    const v = (id) => $('#' + id).value.trim();
    const names = ['ar1', 'ar2', 'ar3', 'ar4'].map(v).filter(Boolean);
    if (!v('ar1')) throw new Error('الاسم الأول مطلوب.');
    if (!v('mobile')) throw new Error('رقم الموبايل مطلوب.');
    if (!/^\+?\d{8,15}$/.test(v('mobile'))) throw new Error('رقم الموبايل غير صحيح (أرقام فقط، 8 إلى 15 رقم).');
    if (v('nationalId') && !/^\d{14}$/.test(v('nationalId'))) throw new Error('الرقم القومي يجب أن يكون 14 رقماً.');
    const isIns = v('insuranceType') === 'تأمين';
    if (isIns && !v('insuranceCompany')) throw new Error('اختر جهة التأمين.');
    if (isIns && v('insuranceMemberType') !== 'عضو أصيل' && !v('insurancePrimaryHolder')) throw new Error('اكتب اسم العضو الأصيل.');
    const out = {};
    Object.entries(F).forEach(([id, col]) => { out[col] = v(id) || null; });
    out.FullName = names.join(' ');
    out.Age = v('age') ? parseInt(v('age'), 10) : null;
    out.PhotoData = state.photo;
    if (!isIns) Object.assign(out, { InsuranceCompany: null, InsuranceCardNo: null, InsuranceCopay: null, InsurancePrimaryHolder: null, InsuranceMemberType: 'عضو أصيل' });
    return out;
  }

  async function createPatient(btn) {
    await B.run(btn, async () => {
      const data = collectForm();
      // duplicate guard
      let dupQ = B.db.from('Patients').select(PATIENT_LIST_COLS).eq('IsArchived', false).limit(5);
      const qv = (s) => `"${String(s).replace(/"/g, '')}"`;
      dupQ = data.NationalID ? dupQ.or(`NationalID.eq.${qv(data.NationalID)},and(Mobile1.eq.${qv(data.Mobile1)},FirstNameAr.eq.${qv(data.FirstNameAr)})`)
                             : dupQ.eq('Mobile1', data.Mobile1).eq('FirstNameAr', data.FirstNameAr);
      const dups = await B.q(dupQ);
      if (dups && dups.length) {
        const list = dups.map((d) => `#${d.PatientID} — ${d.FullName} (${d.Mobile1 || ''})`).join('\n');
        const go = await B.confirm(`يوجد ملف مشابه بالفعل:\n${list}\n\nهل تريد إنشاء ملف جديد رغم ذلك؟`, { title: 'ملف مكرر محتمل', okText: 'إنشاء ملف جديد' });
        if (!go) { openPatient(dups[0].PatientID); return; }
      }
      data.CreatedBy = me.FullName;
      const row = await B.q(B.db.from('Patients').insert(data).select('PatientID').single());
      B.toast(`تم حفظ ملف المريض برقم ${row.PatientID}`, 'success');
      await openPatient(row.PatientID);
      switchTab('ticket');
      prefillTicketFromAppt(state.appt);
    });
  }

  async function updatePatient(btn) {
    await B.run(btn, async () => {
      const data = collectForm();
      await B.q(B.db.from('Patients').update(data).eq('PatientID', state.patient.PatientID));
      B.toast('تم حفظ التعديلات', 'success');
      await openPatient(state.patient.PatientID);
    });
  }

  function toggleInsurance() {
    const ins = $('#insuranceType').value === 'تأمين';
    B.$$('.ins').forEach((el) => (el.hidden = !ins));
    $('#primaryHolderBox').hidden = !ins || $('#insuranceMemberType').value === 'عضو أصيل';
  }

  // ------------------------------------------------------------------
  // Search
  // ------------------------------------------------------------------
  async function quickSearch(term) {
    term = term.trim();
    if (!term) { B.modal('searchModal').open(); return; }
    let q = B.db.from('Patients').select(PATIENT_LIST_COLS).eq('IsArchived', false).order('PatientID', { ascending: false }).limit(30);
    if (/^\d{1,7}$/.test(term)) q = q.eq('PatientID', parseInt(term, 10));
    else if (/^[\d+]+$/.test(term)) q = q.or(`Mobile1.ilike.%${term}%,NationalID.ilike.%${term}%`);
    else q = q.ilike('FullName', `%${term.replace(/[%,()]/g, ' ').replace(/\s+/g, '%')}%`);
    const rows = await B.q(q);
    if (rows.length === 1) { openPatient(rows[0].PatientID); $('#txtQuickSearch').value = ''; return; }
    if (!rows.length) { B.toast('لم يتم العثور على مريض بهذه البيانات', 'warn'); return; }
    renderResults(rows);
    B.modal('searchModal').open();
  }

  async function advancedSearch() {
    const v = (id) => $('#' + id).value.trim();
    let q = B.db.from('Patients').select(PATIENT_LIST_COLS).eq('IsArchived', false).order('PatientID', { ascending: false }).limit(100);
    let any = false;
    ['sName1', 'sName2', 'sName3', 'sName4'].forEach((id) => { if (v(id)) { q = q.ilike('FullName', `%${v(id).replace(/[%,]/g, '')}%`); any = true; } });
    if (v('sMobile')) { q = q.ilike('Mobile1', `%${v('sMobile')}%`); any = true; }
    if (v('sNid')) { q = q.ilike('NationalID', `%${v('sNid')}%`); any = true; }
    if (v('sId')) { q = q.eq('PatientID', parseInt(v('sId'), 10) || 0); any = true; }
    if (!any) { B.toast('اكتب معياراً واحداً على الأقل للبحث', 'warn'); return; }
    renderResults(await B.q(q));
  }

  function renderResults(rows) {
    $('#resultsCount').textContent = `${rows.length} نتيجة`;
    $('#resultsTable tbody').innerHTML = rows.length ? rows.map((p) => `<tr>
        <td data-label="الملف"><span class="chip chip-iris num">${p.PatientID}</span></td>
        <td data-label="الاسم" class="strong">${esc(p.FullName)}</td>
        <td data-label="الموبايل"><span class="num">${esc(p.Mobile1 || '—')}</span></td>
        <td data-label="الرقم القومي"><span class="num">${esc(p.NationalID || '—')}</span></td>
        <td data-label="السن">${esc(p.Age || '—')}</td>
        <td class="actions"><button class="btn btn-sm btn-primary" data-pick="${p.PatientID}">${B.icon('check')}فتح الملف</button></td></tr>`).join('')
      : `<tr><td colspan="6"><div class="empty">${B.icon('search')}<div class="e-title">لا توجد نتائج</div><p>جرّب جزءاً من الاسم أو آخر أرقام الموبايل.</p></div></td></tr>`;
  }

  // ------------------------------------------------------------------
  // Ticket
  // ------------------------------------------------------------------
  function onDeptChange() {
    const dept = $('#cmbDept').value;
    const insured = state.patient && state.patient.InsuranceType === 'تأمين';
    const list = state.services.filter((s) => s.Category === dept && (!s.InsuranceOnly || insured))
      .sort((a, b) => (a.SortOrder || 0) - (b.SortOrder || 0) || String(a.ServiceName).localeCompare(String(b.ServiceName), 'ar'));
    $('#cmbService').innerHTML = list.length
      ? list.map((s) => `<option value="${s.ServiceID}">${esc(s.ServiceName)}</option>`).join('')
      : '<option value="">لا توجد خدمات مسعّرة لهذا القسم (أضفها من الإدارة)</option>';
    const form = B.deptForm(dept);
    $('#visitTypeBox').hidden = form !== 'clinic';
    $('#eyeScopeBox').hidden = form === 'clinic';
    B.fillSides($('#cmbEye'), dept, true);
    calcPrice();
  }

  function calcPrice() {
    const dept = $('#cmbDept').value;
    const s = state.services.find((x) => String(x.ServiceID) === $('#cmbService').value);
    let price = 0;
    if (s) {
      const form = B.deptForm(dept);
      if (form === 'clinic') {
        const vt = $('#cmbVisitType').value;
        price = vt === 'كشف جديد' ? Number(s.Price || 0) : vt === 'استشارة' ? Number(s.FollowupPrice || 0) : 0;
      } else if (form === 'surgery' || !B.isEyeDept(dept)) {
        price = Number(s.Price || s.PriceSingle || 0);
      } else {
        const single = Number(s.PriceSingle || s.Price || 0);
        price = $('#cmbEye').value.includes('OU') ? Number(s.PriceBoth || single * 2) : single;
      }
    }
    $('#txtPrice').value = price;
    // Price is locked unless the service allows changing it (admins can always edit)
    const canEdit = !s || s.PriceChangeAllowed || me.IsAdmin || s.PriceChangeAllowed === undefined;
    $('#txtPrice').readOnly = !canEdit;
    $('#txtPrice').title = canEdit ? '' : 'سعر الخدمة ثابت (من الإدارة)';
    const notes = [];
    if (s && s.InsurancePreApproval && state.patient && state.patient.InsuranceType === 'تأمين') notes.push(`${B.icon('alert')} الخدمة دي محتاجة <b>موافقة مسبقة من ${esc(state.patient.InsuranceCompany || 'التأمين')}</b> قبل التنفيذ.`);
    if (s && s.Description) notes.push(`${B.icon('info')} ${esc(s.Description)}`);
    $('#srvNote').hidden = !notes.length;
    $('#srvNote').innerHTML = notes.join('<br>');
    renderBreakdown();
  }

  // Follow-up window: if the patient had a "كشف جديد" for the same service within
  // the service's FollowupDays, switch to "استشارة" automatically.
  let followSeq = 0;
  async function checkFollowup() {
    const hint = $('#followupHint');
    hint.hidden = true;
    const p = state.patient;
    const s = state.services.find((x) => String(x.ServiceID) === $('#cmbService').value);
    if (!p || !s || B.deptForm($('#cmbDept').value) !== 'clinic') return;
    const seq = ++followSeq;
    const rows = await B.q(B.db.from('PatientQueue').select('VisitDate,ServiceType,VisitType')
      .eq('PatientID', p.PatientID).eq('ServiceType', s.ServiceName).eq('VisitType', 'كشف جديد')
      .order('VisitDate', { ascending: false }).limit(1));
    if (seq !== followSeq || !rows.length) return;
    const days = Math.round((new Date(B.today()) - new Date(rows[0].VisitDate)) / 864e5);
    if (s.FollowupDays === 0) return; // a procedure (extraction, session…) has no free follow-up
    const limit = Number(s.FollowupDays || 14);
    if (days <= limit) {
      if ($('#cmbVisitType').value === 'كشف جديد') { $('#cmbVisitType').value = 'استشارة'; calcPrice(); }
      hint.className = 'callout info';
      hint.innerHTML = `${B.icon('info')} آخر كشف جديد لنفس الخدمة كان من <b class="num">${days}</b> يوم (${B.fmtDate(rows[0].VisitDate)}) — الاستشارة سارية لمدة ${limit} يوم، فتم اختيار "استشارة".`;
    } else {
      hint.className = 'callout';
      hint.innerHTML = `${B.icon('clock')} آخر كشف لنفس الخدمة من <b class="num">${days}</b> يوم، ومدة الاستشارة (${limit} يوم) انتهت.`;
    }
    hint.hidden = false;
  }

  function patientShareRatio() {
    const p = state.patient;
    if (!p || p.InsuranceType !== 'تأمين') return 1;
    const n = parseFloat(String(p.InsuranceCopay || '').replace(/[^\d.]/g, ''));
    return isNaN(n) ? 1 : Math.min(Math.max(n / 100, 0), 1);
  }

  function renderBreakdown() {
    const price = Number($('#txtPrice').value || 0);
    const r = patientShareRatio();
    const p = state.patient;
    $('#priceBreakdown').innerHTML = r < 1
      ? `<div class="row between"><span>يدفع المريض (${Math.round(r * 100)}%)</span><b class="num">${B.money(price * r)}</b></div>
         <div class="row between muted small"><span>على ${esc(p.InsuranceCompany || 'جهة التأمين')}</span><span class="num">${B.money(price - price * r)}</span></div>`
      : `<div class="row between"><span>المطلوب من المريض (نقدي)</span><b class="num">${B.money(price)}</b></div>`;
  }

  async function issueTicket(btn) {
    const p = state.patient;
    if (!p) return;
    const s = state.services.find((x) => String(x.ServiceID) === $('#cmbService').value);
    if (!s) { B.toast('اختر الخدمة أولاً', 'warn'); return; }
    const dept = $('#cmbDept').value;
    const isClinic = B.deptForm(dept) === 'clinic';
    const eye = isClinic ? (B.isEyeDept(dept) ? 'العينين' : 'عام') : $('#cmbEye').value;
    const visitType = isClinic ? $('#cmbVisitType').value : null;
    const price = Number($('#txtPrice').value || 0);
    const doctor = $('#cmbDoctor').value;

    const args = {
      p_patient_id: p.PatientID, p_department: dept, p_service: s.ServiceName, p_visit_type: visitType,
      p_eye_side: eye, p_doctor_name: doctor, p_price: price
    };
    if (state.arrival) args.p_arrival_id = state.arrival.ArrivalID;
    const res = await B.run(btn, () => B.rpc('issue_queue_ticket', args));
    if (!res) return;
    if (state.appt) {
      await B.run(null, () => B.q(B.db.from('Appointments').update({ Status: 'Arrived', PatientID: p.PatientID }).eq('AppointmentID', state.appt.AppointmentID)));
      state.appt = null;
      loadAppts();
    }
    if (state.arrival) { state.arrival = null; loadArrivals(); }
    B.toast(`تم قطع التذكرة رقم ${res.QueueNumber}`, 'success');
    printTicket({ ...res, dept, service: s.ServiceName, eye, doctor, price, visitType });
    loadToday();
  }

  function printTicket(t) {
    const p = state.patient;
    const row = (k, v) => `<div class="t-row"><b>${k}</b><span>${esc(v)}</span></div>`;
    B.print(`${B.ticketHead()}
      <div class="t-num"><div>رقم الدور</div><div>${t.QueueNumber}</div></div>
      ${row('رقم الملف', p.PatientID)}
      ${row('المريض', p.FullName)}
      ${row('القسم', t.dept)}
      ${row('الخدمة', t.service + (t.visitType ? ' — ' + t.visitType : ''))}
      ${B.deptForm(t.dept) !== 'clinic' && t.eye !== 'لا ينطبق' ? row(B.isEyeDept(t.dept) ? 'العين' : 'الجهة', t.eye) : ''}
      ${row('الطبيب', t.doctor ? 'د. ' + t.doctor : 'عيادة عامة')}
      ${row('الرسوم', B.money(t.price))}
      ${t.PaymentMethod === 'تأمين' ? row('يدفع المريض', B.money(t.PatientShare)) : ''}
      ${row('رقم الإيصال', t.InvoiceID)}
      ${row('الموظف', me.FullName)}
      ${B.ticketFoot('')}`,
    { ticket: true, title: 'تذكرة ' + t.QueueNumber });
  }

  // ------------------------------------------------------------------
  // Attachments (Supabase Storage, bucket patient-files)
  // ------------------------------------------------------------------
  async function loadFiles() {
    const p = state.patient;
    const box = $('#filesList');
    if (!p) return;
    box.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    try {
      const rows = await B.q(B.db.from('PatientAttachments')
        .select('AttachmentID,SerialNo,Title,FileName,FileType,MimeType,StoragePath,CreatedBy,CreatedDate')
        .eq('PatientID', p.PatientID).order('CreatedDate', { ascending: false }));
      box.innerHTML = rows.length ? rows.map((a) => `
        <div class="panel" style="padding:10px 12px;display:flex;align-items:center;gap:12px">
          <span class="avatar">${B.icon(/pdf/i.test(a.MimeType || a.FileType || '') ? 'file' : 'image')}</span>
          <div class="grow"><div class="strong">${esc(a.Title || a.FileName)}</div>
            <div class="small muted"><span class="num">${esc(a.SerialNo)}</span> • ${esc(a.CreatedBy || '')} • ${B.fmtDate(a.CreatedDate)}</div></div>
          <button class="btn btn-sm" data-view="${a.AttachmentID}">${B.icon('eye')}عرض</button>
        </div>`).join('')
        : `<div class="empty">${B.icon('paperclip')}<div class="e-title">لا توجد مرفقات</div><p>ارفع صورة البطاقة أو أي تقرير خارجي للمريض.</p></div>`;
      box._rows = rows;
    } catch (e) { box.innerHTML = `<div class="callout danger">${esc(e.message)}</div>`; }
  }

  async function viewFile(id) {
    const a = ($('#filesList')._rows || []).find((x) => String(x.AttachmentID) === String(id));
    if (!a) return;
    const w = window.open('', '_blank');
    try {
      let url;
      if (a.StoragePath) {
        const { data, error } = await B.db.storage.from('patient-files').createSignedUrl(a.StoragePath, 300);
        if (error) throw error;
        url = data.signedUrl;
      } else {
        const row = await B.q(B.db.from('PatientAttachments').select('FileData,FileType').eq('AttachmentID', a.AttachmentID).single());
        url = legacyToUrl(row.FileData, row.FileType);
      }
      if (!url) throw new Error('الملف فارغ');
      if (w) w.location.href = url; else location.href = url;
    } catch (e) { if (w) w.close(); B.toast(B.errMsg(e), 'error'); }
  }

  function legacyToUrl(fileData, type) {
    if (!fileData) return null;
    let s = String(fileData);
    if (s.startsWith('\\x')) { // bytea hex → text (old rows stored data-URL text) or raw bytes
      const hex = s.slice(2);
      const bytes = new Uint8Array(hex.length / 2);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
      const asText = new TextDecoder().decode(bytes.slice(0, 30));
      if (asText.startsWith('data:')) return new TextDecoder().decode(bytes);
      return URL.createObjectURL(new Blob([bytes], { type: type || 'application/octet-stream' }));
    }
    return s.startsWith('data:') ? s : null;
  }

  async function uploadFile(btn) {
    const p = state.patient;
    const title = $('#attTitle').value.trim();
    if (!title) { B.toast('اكتب وصف المرفق', 'warn'); $('#attTitle').focus(); return; }
    const camMode = !$('#attCamBox').hidden;
    let blob, mime, ext;
    if (camMode) {
      if (!state.camShot) { B.toast('التقط صورة أولاً', 'warn'); return; }
      blob = await B.dataUrlToBlob(state.camShot); mime = 'image/jpeg'; ext = 'jpg';
    } else {
      const f = $('#attFile').files[0];
      if (!f) { B.toast('اختر ملفاً', 'warn'); return; }
      if (f.size > 10 * 1024 * 1024) { B.toast('حجم الملف أكبر من 10 ميجا', 'error'); return; }
      if (f.type.startsWith('image/') && f.size > 1.5 * 1024 * 1024) {
        blob = await B.dataUrlToBlob(await B.downscaleImage(f, 2200, 0.85)); mime = 'image/jpeg'; ext = 'jpg';
      } else { blob = f; mime = f.type || 'application/octet-stream'; ext = (f.name.split('.').pop() || 'bin').toLowerCase(); }
    }
    await B.run(btn, async () => {
      const path = `${p.PatientID}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await B.db.storage.from('patient-files').upload(path, blob, { contentType: mime, upsert: false });
      if (error) throw new Error(B.errMsg(error));
      const row = await B.q(B.db.from('PatientAttachments').insert({
        PatientID: p.PatientID, Title: title, FileName: title, FileType: mime, MimeType: mime,
        StoragePath: path, FileSize: blob.size, CreatedBy: me.FullName
      }).select('SerialNo').single());
      B.toast(`تم حفظ المرفق برقم ${row.SerialNo}`, 'success');
      $('#attTitle').value = ''; $('#attFile').value = '';
      state.camShot = null; $('#camShot').hidden = true; $('#camVideo').hidden = false;
      loadFiles();
    });
  }

  async function startCamera() {
    try {
      stopCamera();
      state.camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } });
      $('#camVideo').srcObject = state.camStream;
      $('#camVideo').hidden = false; $('#camShot').hidden = true;
    } catch (e) { B.toast('تعذر تشغيل الكاميرا. اسمح للمتصفح باستخدامها.', 'error'); }
  }
  function stopCamera() {
    if (state.camStream) { state.camStream.getTracks().forEach((t) => t.stop()); state.camStream = null; }
  }
  function snap() {
    const v = $('#camVideo');
    if (!state.camStream || !v.videoWidth) { B.toast('شغّل الكاميرا أولاً', 'warn'); return; }
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    state.camShot = c.toDataURL('image/jpeg', 0.88);
    $('#camShot').src = state.camShot; $('#camShot').hidden = false; $('#camVideo').hidden = true;
    stopCamera();
  }

  // ------------------------------------------------------------------
  // History
  // ------------------------------------------------------------------
  async function loadHistory() {
    const p = state.patient;
    if (MEDFILE) B.run(null, () => B.medfile.render($('#medFile'), p)); else $('#medFile').innerHTML = '';
    if (!p) { $('#ticketsTable tbody').innerHTML = ''; return; }
    const id = p.PatientID;
    const tickets = await B.q(B.db.from('PatientQueue').select('QueueID,QueueNumber,VisitDate,Department,ServiceType,EyeSide,DoctorName,Price,Status,ArrivedTime').eq('PatientID', id).order('ArrivedTime', { ascending: false }).limit(100));
    $('#ticketsTable tbody').innerHTML = tickets.length ? tickets.map((t) => `<tr>
      <td data-label="التاريخ">${B.fmtDate(t.VisitDate)}</td>
      <td data-label="الدور"><span class="num">${t.QueueNumber}</span></td>
      <td data-label="الخدمة"><b>${esc(t.ServiceType || '—')}</b><div class="small muted">${esc(t.Department)}</div></td>
      <td data-label="العين">${B.deptForm(t.Department) !== 'clinic' && B.isEyeDept(t.Department) ? B.eyeChip(t.EyeSide) : esc(B.deptForm(t.Department) !== 'clinic' && t.EyeSide !== 'لا ينطبق' ? t.EyeSide || '—' : '—')}</td>
      <td data-label="الطبيب">${esc(t.DoctorName || 'عيادة عامة')}</td>
      <td data-label="المبلغ"><span class="num">${B.money(t.Price)}</span></td>
      <td data-label="الحالة">${B.statusChip(t.Status)}</td></tr>`).join('')
      : `<tr><td colspan="7"><div class="empty">${B.icon('ticket')}<div class="e-title">لا توجد تذاكر سابقة</div></div></td></tr>`;
  }

  // ------------------------------------------------------------------
  // Arrival numbers (kiosk) — call next, no-show, recall
  // ------------------------------------------------------------------
  const KINDS = B.ARRIVAL_KINDS;
  const counterKey = 'begol-counter';
  $('#cmbCounter').innerHTML = (C.counters || ['شباك 1']).map((c) => `<option>${esc(c)}</option>`).join('');
  if (localStorage.getItem(counterKey)) $('#cmbCounter').value = localStorage.getItem(counterKey);
  $('#cmbCounter').addEventListener('change', () => { localStorage.setItem(counterKey, $('#cmbCounter').value); renderArrivals(); });
  const code = (a) => `${a.Prefix}-${a.Number}`;

  async function loadArrivals() {
    try {
      state.arrivals = await B.q(B.db.from('ArrivalTickets').select('*').eq('VisitDate', B.today())
        .in('Status', ['Waiting', 'Called']).order('ArrivalID'));
    } catch (e) {
      // migration 002 not applied yet → keep the panel visible with a clear note
      $('#arrivalPanel').hidden = false;
      $('#nowServing').innerHTML = `<div class="callout warn">نظام أرقام الحضور يحتاج تحديث قاعدة البيانات: شغّل ملف <b>002_branding_kiosk.sql</b> في Supabase ثم حدّث الصفحة.</div>`;
      $('#btnCallNext').disabled = true; $('#btnTakeNumber').disabled = true;
      $('#arrivalList').innerHTML = '';
      return;
    }
    $('#btnCallNext').disabled = false; $('#btnTakeNumber').disabled = false;
    const mine = state.arrivals.filter((a) => a.Status === 'Called' && a.Counter === $('#cmbCounter').value && a.CalledBy === me.FullName)
      .sort((a, b) => new Date(b.CalledAt) - new Date(a.CalledAt))[0];
    state.arrival = mine || (state.arrival && state.arrivals.find((a) => a.ArrivalID === state.arrival.ArrivalID)) || null;
    renderArrivals();
  }

  function renderArrivals() {
    const a = state.arrival;
    $('#nowServing').innerHTML = a ? `
      <div class="now-serving">
        <div class="ns-num num">${esc(code(a))}</div>
        <div class="grow"><div class="strong">${esc((KINDS[a.VisitKind] || {}).label || '')}</div><div class="small muted">${esc(a.Counter || '')} • نودي ${B.fmtTime(a.CalledAt)}</div></div>
      </div>
      <div class="row" style="gap:6px;margin-top:8px">
        <button class="btn btn-sm" data-arr="recall">${B.icon('refresh')}إعادة النداء</button>
        <button class="btn btn-sm" data-arr="served">${B.icon('check')}انتهى بدون تذكرة</button>
        <button class="btn btn-sm btn-danger" data-arr="noshow">${B.icon('x')}لم يحضر</button>
      </div>`
      : `<div class="callout small">${B.icon('info')} لا يوجد رقم معك الآن. اضغط "نداء الرقم التالي" ليظهر على شاشة الانتظار.</div>`;
    const waiting = state.arrivals.filter((x) => x.Status === 'Waiting');
    const others = state.arrivals.filter((x) => x.Status === 'Called' && (!a || x.ArrivalID !== a.ArrivalID));
    $('#btnCallNext').innerHTML = `${B.icon('tv')}نداء الرقم التالي${waiting.length ? ` <span class="count" style="background:rgba(255,255,255,.25);border-radius:999px;padding:0 8px">${waiting.length}</span>` : ''}`;
    $('#arrivalList').innerHTML = waiting.length || others.length
      ? waiting.map((x) => `<li><button class="list-item" data-call="${x.ArrivalID}">
          <span class="lens" style="--size:46px;font-size:14px">${esc(code(x))}</span>
          <span class="grow"><span class="li-title">${esc((KINDS[x.VisitKind] || {}).label || x.VisitKind)}</span><span class="li-sub">منذ ${B.minutesSince(x.CreatedAt)} دقيقة</span></span>
          <span class="chip ${(KINDS[x.VisitKind] || {}).chip || ''}">انتظار</span></button></li>`).join('') +
        others.map((x) => `<li><div class="list-item" style="cursor:default;opacity:.65">
          <span class="lens muted" style="--size:46px;font-size:14px">${esc(code(x))}</span>
          <span class="grow"><span class="li-title">${esc(x.Counter || '')}</span><span class="li-sub">${esc(x.CalledBy || '')}</span></span></div></li>`).join('')
      : `<li class="empty" style="padding:18px">${B.icon('ticket')}<div class="e-title">لا توجد أرقام في الانتظار</div></li>`;
  }

  async function callArrival(fn) {
    const r = await fn();
    if (!r) { B.toast('لا توجد أرقام في الانتظار', 'info'); return; }
    state.arrival = r;
    await loadArrivals();
    B.toast(`تم نداء الرقم ${code(r)} إلى ${r.Counter}`, 'success');
    if (r.VisitKind === 'booking') switchSide('appts');
    $('#txtQuickSearch').focus();
  }

  $('#btnCallNext').addEventListener('click', (e) => B.run(e.currentTarget, () =>
    callArrival(() => B.rpc('call_next_arrival', { p_counter: $('#cmbCounter').value }))));

  $('#arrivalList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-call]');
    if (!b) return;
    B.run(b, () => callArrival(async () => {
      const rows = await B.q(B.db.from('ArrivalTickets').update({
        Status: 'Called', Counter: $('#cmbCounter').value, CalledAt: new Date().toISOString(), CalledBy: me.FullName
      }).eq('ArrivalID', +b.dataset.call).eq('Status', 'Waiting').select());
      return rows[0] || null;
    }));
  });

  $('#nowServing').addEventListener('click', (e) => {
    const b = e.target.closest('[data-arr]');
    if (!b || !state.arrival) return;
    const id = state.arrival.ArrivalID;
    const patch = b.dataset.arr === 'recall' ? { CalledAt: new Date().toISOString() }
      : b.dataset.arr === 'served' ? { Status: 'Served', ServedAt: new Date().toISOString(), PatientID: state.patient ? state.patient.PatientID : null }
      : { Status: 'NoShow' };
    B.run(b, async () => {
      await B.q(B.db.from('ArrivalTickets').update(patch).eq('ArrivalID', id));
      if (b.dataset.arr !== 'recall') state.arrival = null;
      await loadArrivals();
    }, b.dataset.arr === 'recall' ? 'تم إعادة النداء على الشاشة' : null);
  });

  $('#btnTakeNumber').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const t = await B.rpc('take_arrival_ticket', { p_kind: 'new' });
    B.print(`${B.ticketHead()}
      <div class="t-num"><div>رقم الدور</div><div>${esc(code(t))}</div></div>
      ${B.ticketFoot(C.ticketNote)}`, { ticket: true, title: code(t) });
    B.toast(`تم سحب الرقم ${code(t)}`, 'success');
    loadArrivals();
  }));

  // ------------------------------------------------------------------
  // Today's call-center appointments → check-in
  // ------------------------------------------------------------------
  function switchSide(tab) {
    B.$$('#sideTabs button').forEach((x) => x.classList.toggle('active', x.dataset.side === tab));
    $('#todayList').hidden = tab !== 'today';
    $('#apptList').hidden = tab !== 'appts';
  }
  $('#sideTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-side]'); if (b) switchSide(b.dataset.side); });

  async function loadAppts() {
    const rows = await B.q(B.db.from('Appointments')
      .select('AppointmentID,PatientID,PatientName,Mobile,DoctorName,Department,TimeSlot,Status,Notes')
      .eq('AppointmentDay', B.today()).neq('Status', 'Cancelled').order('TimeSlot'));
    state.appts = rows;
    const pending = rows.filter((a) => !['Arrived', 'Completed'].includes(a.Status));
    $('#cntAppts').textContent = pending.length;
    $('#apptList').innerHTML = rows.length ? rows.map((a) => {
      const done = ['Arrived', 'Completed'].includes(a.Status);
      return `<li><div class="list-item" style="cursor:default">
        <span class="chip ${done ? '' : 'chip-iris'} num" style="min-width:70px;justify-content:center">${B.fmtSlot(a.TimeSlot || '00:00')}</span>
        <span class="grow"><span class="li-title">${esc(a.PatientName || 'ملف #' + a.PatientID)}</span>
          <span class="li-sub">${a.DoctorName ? 'د. ' + esc(a.DoctorName) : ''}${a.Mobile ? ' • <span class="num">' + esc(a.Mobile) + '</span>' : ''}</span></span>
        ${done ? '<span class="chip chip-green">حضر</span>' : `<button class="btn btn-sm btn-primary" data-checkin="${a.AppointmentID}">${B.icon('check')}حضر</button>`}
      </div></li>`;
    }).join('') : `<li class="empty" style="padding:18px">${B.icon('calendar')}<div class="e-title">لا توجد مواعيد محجوزة اليوم</div></li>`;
  }

  $('#apptList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-checkin]');
    if (!b) return;
    const a = state.appts.find((x) => String(x.AppointmentID) === b.dataset.checkin);
    if (!a) return;
    B.run(b, async () => {
      state.appt = a;
      if (a.PatientID) {
        await openPatient(a.PatientID);
        switchTab('ticket');
        prefillTicketFromAppt(a);
      } else {
        newPatient();
        const parts = String(a.PatientName || '').trim().split(/\s+/);
        $('#ar1').value = parts[0] || ''; $('#ar2').value = parts[1] || ''; $('#ar3').value = parts[2] || ''; $('#ar4').value = parts.slice(3).join(' ');
        $('#mobile').value = a.Mobile || '';
        B.toast('أكمل بيانات المريض واحفظ الملف، ثم اقطع التذكرة', 'info');
      }
    });
  });

  function prefillTicketFromAppt(a) {
    if (!a) return;
    if (a.Department && C.departments.some((d) => d.id === a.Department)) { $('#cmbDept').value = a.Department; onDeptChange(); }
    if (a.DoctorName && [...$('#cmbDoctor').options].some((o) => o.value === a.DoctorName)) $('#cmbDoctor').value = a.DoctorName;
  }

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  $('#btnNewPatient').addEventListener('click', newPatient);
  $('#btnAdvanced').addEventListener('click', () => {
    state.openTo = null;
    $('#searchTitle').textContent = 'بحث متقدم عن ملف مريض';
    B.modal('searchModal').open();
  });
  // الملفات الطبية: search a patient and land straight on his medical file (all clinics)
  // the owner can turn the medical file off for this clinic
  if (!MEDFILE) {
    $('#btnMedFiles').hidden = true;
    const t = document.querySelector('[data-tab="history"]'); if (t) t.textContent = 'السجل';
  }
  $('#btnMedFiles').addEventListener('click', () => {
    if (state.patient && state.mode !== 'new') { switchTab('history'); $('#patientPanel').scrollIntoView({ behavior: 'smooth' }); }
    state.openTo = 'history';
    $('#searchTitle').textContent = 'الملفات الطبية — ابحث عن المريض';
    B.modal('searchModal').open();
    setTimeout(() => $('#sName1').focus(), 50);
  });
  $('#quickSearchForm').addEventListener('submit', (e) => { e.preventDefault(); B.run(null, () => quickSearch($('#txtQuickSearch').value)); });
  $('#advForm').addEventListener('submit', (e) => { e.preventDefault(); B.run($('#btnAdvSearch'), advancedSearch); });
  $('#resultsTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (b) { B.modal('searchModal').close(); openPatient(b.dataset.pick); $('#txtQuickSearch').value = ''; }
  });
  $('#todayList').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) B.run(null, () => openPatient(b.dataset.open)); });
  $('#btnReloadToday').addEventListener('click', () => B.run(null, () => Promise.all([loadToday(), loadAppts()])));
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b && !b.disabled) switchTab(b.dataset.tab); });

  $('#formActions').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'create') createPatient(b);
    else if (act === 'update') updatePatient(b);
    else if (act === 'edit') { setMode('edit'); $('#ar1').focus(); }
    else if (act === 'toTicket') switchTab('ticket');
    else if (act === 'toFile') switchTab('history');
    else if (act === 'cancel') { if (state.patient) { fillForm(state.patient); setMode('view'); } else { fillForm(null); setMode('idle'); } }
    else if (act === 'close') { state.patient = null; state.appt = null; fillForm(null); setMode('idle'); }
  });

  $('#insuranceType').addEventListener('change', toggleInsurance);
  $('#insuranceMemberType').addEventListener('change', toggleInsurance);
  $('#insuranceCompany').addEventListener('change', () => {
    const o = $('#insuranceCompany').selectedOptions[0];
    if (o && o.dataset.copay) $('#insuranceCopay').value = o.dataset.copay;
  });
  $('#nationalId').addEventListener('input', () => {
    const info = B.parseNationalId($('#nationalId').value);
    if (info) {
      $('#birthDate').value = info.birthDate; $('#age').value = info.age; $('#gender').value = info.gender;
    }
  });
  $('#birthDate').addEventListener('change', () => {
    const d = new Date($('#birthDate').value);
    if (!isNaN(d)) $('#age').value = Math.max(0, Math.floor((Date.now() - d) / (365.25 * 864e5)));
  });
  ['ar1', 'ar2'].forEach((id) => $('#' + id).addEventListener('input', () => { if (!state.photo) renderPhoto(); }));
  $('#photoInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { state.photo = await B.downscaleImage(f, 360, 0.82); renderPhoto(); } catch (err) { B.toast(err.message, 'error'); }
    e.target.value = '';
  });
  $('#photoClear').addEventListener('click', () => { state.photo = null; renderPhoto(); });

  $('#cmbDept').addEventListener('change', () => { onDeptChange(); B.run(null, checkFollowup); });
  $('#cmbService').addEventListener('change', () => B.run(null, checkFollowup));
  ['cmbService', 'cmbVisitType', 'cmbEye'].forEach((id) => $('#' + id).addEventListener('change', calcPrice));
  $('#txtPrice').addEventListener('input', renderBreakdown);
  $('#btnIssueTicket').addEventListener('click', (e) => issueTicket(e.currentTarget));

  $('#attMode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    B.$$('#attMode button').forEach((x) => x.classList.toggle('active', x === b));
    const cam = b.dataset.mode === 'cam';
    $('#attCamBox').hidden = !cam; $('#attFileBox').hidden = cam;
    if (cam) startCamera(); else stopCamera();
  });
  $('#btnCamStart').addEventListener('click', startCamera);
  $('#btnCamShot').addEventListener('click', snap);
  $('#btnUpload').addEventListener('click', (e) => uploadFile(e.currentTarget));
  $('#btnReloadFiles').addEventListener('click', loadFiles);
  $('#filesList').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) viewFile(b.dataset.view); });

  // keyboard: F2 new patient, / focus search
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F2') { e.preventDefault(); newPatient(); }
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#txtQuickSearch').focus(); }
  });

  // ------------------------------------------------------------------
  fillForm(null);
  setMode('idle');
  await B.run(null, loadRefs);
  B.run(null, loadToday);
  B.run(null, loadAppts);
  loadArrivals();
  B.live('PatientQueue', () => loadToday().catch(() => {}), 30000);
  B.live('ArrivalTickets', () => loadArrivals(), 15000);
  B.live('Appointments', () => loadAppts().catch(() => {}), 60000);
  const openId = +new URLSearchParams(location.search).get('patient');
  if (openId) { B.run(null, () => openPatient(openId)); history.replaceState(null, '', location.pathname); }
})();
