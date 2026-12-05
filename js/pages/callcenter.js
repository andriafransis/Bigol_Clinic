(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('callcenter');
  const C = B.config;
  const $ = B.$, esc = B.esc;
  const state = { patientId: null, slot: null, booked: [], dayAppts: [] };

  $('#callDate').value = B.today();
  $('#callDate').min = B.today();
  $('#callDept').innerHTML = C.departments.filter((d) => d.id !== 'وحدة العمليات')
    .map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');

  const doctors = (await B.run(null, () => B.rpc('list_doctors'))) || [];
  $('#callDoctor').innerHTML = '<option value="">اختر الطبيب</option>' +
    doctors.map((d) => `<option value="${esc(d.FullName)}">د. ${esc(d.FullName)}${d.Title ? ' — ' + esc(d.Title) : ''}</option>`).join('');

  // Cairo wall-clock → ISO with the correct offset (handles summer time)
  function cairoIso(day, hhmm) {
    const probe = new Date(`${day}T${hhmm}:00Z`);
    const part = new Intl.DateTimeFormat('en-US', { timeZone: C.timeZone, timeZoneName: 'longOffset' })
      .formatToParts(probe).find((p) => p.type === 'timeZoneName');
    const off = (part && part.value.replace('GMT', '')) || '+02:00';
    return `${day}T${hhmm}:00${off === '' ? '+00:00' : off}`;
  }

  // ------------------------------------------------------------------
  // Caller search
  // ------------------------------------------------------------------
  $('#phoneForm').addEventListener('submit', (e) => {
    e.preventDefault();
    B.run(null, async () => {
      const phone = $('#txtPhone').value.trim();
      if (phone.length < 4) throw new Error('اكتب 4 أرقام على الأقل من رقم الموبايل');
      const rows = await B.q(B.db.from('Patients').select('PatientID,FullName,Mobile1,Age')
        .eq('IsArchived', false).ilike('Mobile1', `%${phone}%`).limit(20));
      const ul = $('#callerResults');
      ul.hidden = false;
      ul.innerHTML = rows.length ? rows.map((p) => `<li><button class="list-item" data-p="${p.PatientID}" data-name="${esc(p.FullName)}" data-mobile="${esc(p.Mobile1)}">
          <span class="avatar">${esc(B.initials(p.FullName))}</span>
          <span class="grow"><span class="li-title">${esc(p.FullName)}</span><span class="li-sub"><span class="num">${esc(p.Mobile1)}</span> • ملف ${p.PatientID}</span></span></button></li>`).join('')
        : `<li class="empty" style="padding:16px">${B.icon('user-plus')}<div class="e-title">متصل جديد</div><p>اكتب الاسم وسيُسجَّل الحجز بدون ملف، ويفتح الاستقبال الملف عند الحضور.</p></li>`;
      if (!rows.length) { state.patientId = null; $('#callMobile').value = phone; $('#callName').value = ''; $('#callName').focus(); $('#callerInfo').hidden = true; }
    });
  });

  $('#callerResults').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]');
    if (!b) return;
    B.$$('#callerResults .list-item').forEach((x) => x.classList.toggle('active', x === b));
    state.patientId = +b.dataset.p;
    $('#callName').value = b.dataset.name;
    $('#callMobile').value = b.dataset.mobile;
    B.run(null, async () => {
      const [visits, appts] = await Promise.all([
        B.q(B.db.from('Visits').select('VisitDate,Diagnosis,DoctorName').eq('PatientID', state.patientId).order('VisitDate', { ascending: false }).limit(3)),
        B.q(B.db.from('Appointments').select('AppointmentDay,TimeSlot,DoctorName,Status').eq('PatientID', state.patientId).gte('AppointmentDay', B.today()).neq('Status', 'Cancelled'))
      ]);
      const box = $('#callerInfo');
      box.hidden = false;
      box.innerHTML = `<div class="strong" style="margin-bottom:4px">آخر الزيارات</div>
        ${visits.length ? visits.map((v) => `<div class="small">${B.fmtDate(v.VisitDate)} — ${esc(v.Diagnosis || 'كشف')}${v.DoctorName ? ' (' + esc(v.DoctorName) + ')' : ''}</div>`).join('') : '<div class="small muted">لا توجد زيارات سابقة</div>'}
        ${appts.length ? `<div class="small" style="margin-top:6px;color:var(--amber)">${B.icon('alert')} لديه حجز قادم: ${appts.map((a) => `${B.fmtDate(a.AppointmentDay)} ${B.fmtSlot(a.TimeSlot)}`).join('، ')}</div>` : ''}`;
    });
  });

  // ------------------------------------------------------------------
  // Slots
  // ------------------------------------------------------------------
  async function loadSlots() {
    const doctor = $('#callDoctor').value, day = $('#callDate').value;
    if (!day) return;
    let q = B.db.from('Appointments').select('AppointmentID,PatientID,PatientName,Mobile,DoctorName,TimeSlot,Status,Department,Notes')
      .eq('AppointmentDay', day).neq('Status', 'Cancelled').order('TimeSlot');
    const [all, schAll] = await Promise.all([
      B.q(q),
      B.q(B.db.from('DoctorDailySchedules').select('*').eq('ScheduleDate', day))
    ]);
    state.daySchedules = schAll || [];
    state.schedule = doctor ? state.daySchedules.find((x) => x.DoctorName === doctor) || null : null;
    state.dayAppts = all;
    renderOverview(day);
    state.booked = doctor ? all.filter((a) => a.DoctorName === doctor) : [];
    if (state.slot && state.booked.some((a) => a.TimeSlot === state.slot)) state.slot = null;
    renderSlots(doctor, day);
    updateSummary();
    renderAppts();
  }

  function renderSlots(doctor, day) {
    const grid = $('#slotsGrid');
    if (!doctor) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${B.icon('calendar')}<div class="e-title">اختر الطبيب لعرض مواعيده</div></div>`;
      $('#capacity').textContent = '—';
      return;
    }
    const nowHHMM = new Intl.DateTimeFormat('en-GB', { timeZone: C.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    const isToday = day === B.today();
    let free = 0;
    grid.innerHTML = C.appointmentSlots.map((t) => {
      const b = state.booked.find((a) => a.TimeSlot === t);
      const past = isToday && t <= nowHHMM;
      if (!b && !past) free++;
      return b ? `<div class="slot booked" title="${esc(b.PatientName || '')}"><span class="slot-time num">${B.fmtSlot(t)}</span><span class="chip chip-red">محجوز</span><span class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%">${esc(b.PatientName || '')}</span></div>`
        : past ? `<div class="slot booked"><span class="slot-time num">${B.fmtSlot(t)}</span><span class="chip">انتهى</span></div>`
        : `<button type="button" class="slot ${state.slot === t ? 'selected' : ''}" data-slot="${t}"><span class="slot-time num">${B.fmtSlot(t)}</span><span class="chip chip-green">متاح</span></button>`;
    }).join('');
    const sc = state.schedule;
    state.capacity = sc ? Number(sc.MaxNewConsultations || 0) + Number(sc.MaxFollowups || 0) : 25;
    $('#capacity').textContent = `الحجوزات ${state.booked.length} / ${state.capacity} • ${free} ميعاد متاح`;
    const info = $('#scheduleInfo');
    info.hidden = false;
    if (!sc) { info.className = 'callout'; info.innerHTML = `${B.icon('info')} لا توجد جدولة لهذا الطبيب في هذا اليوم، والسعة الافتراضية 25 حالة. اضغط "جدولة عيادة طبيب" لتحديدها.`; }
    else if (sc.IsLocked) { info.className = 'callout danger'; info.innerHTML = `${B.icon('alert')} الحجز موقوف لهذا الطبيب في هذا اليوم.`; }
    else { info.className = 'callout info'; info.innerHTML = `${B.icon('calendar')} ${esc(sc.Department)}${sc.Specialty ? ' — ' + esc(sc.Specialty) : ''} • كشف جديد <b class="num">${sc.MaxNewConsultations ?? 0}</b> • استشارات <b class="num">${sc.MaxFollowups ?? 0}</b> • فحوصات/ليزر <b class="num">${sc.MaxScansOrLaser ?? 0}</b>`; }
  }

  function renderOverview(day) {
    $('#dayTitle').innerHTML = `${B.icon('calendar')}${new Date(day + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}`;
    const cur = $('#callDoctor').value;
    $('#docsOverview').innerHTML = doctors.length ? doctors.map((d) => {
      const sc = state.daySchedules.find((x) => x.DoctorName === d.FullName);
      const n = state.dayAppts.filter((a) => a.DoctorName === d.FullName).length;
      const cap = sc ? Number(sc.MaxNewConsultations || 0) + Number(sc.MaxFollowups || 0) : null;
      const pct = cap ? Math.min(100, Math.round((n / cap) * 100)) : 0;
      return `<button type="button" class="slot ${d.FullName === cur ? 'selected' : ''}" data-doc="${esc(d.FullName)}" style="align-items:stretch;text-align:start">
        <span class="strong" style="font-size:15px">د. ${esc(d.FullName)}</span>
        <span class="small muted">${sc ? esc(sc.Specialty || sc.Department) : 'لا توجد جدولة'}</span>
        ${sc && sc.IsLocked ? '<span class="chip chip-red">الحجز موقوف</span>'
          : `<span class="row between small"><span>محجوز <b class="num">${n}</b>${cap ? ` / <span class="num">${cap}</span>` : ''}</span></span>
             ${cap ? `<span class="progress"><span style="width:${pct}%;background:${pct >= 100 ? 'var(--red)' : 'var(--iris)'}"></span></span>` : ''}`}
      </button>`;
    }).join('') : '<div class="muted">لا يوجد أطباء مسجلون. أضفهم من الإدارة ← المستخدمون.</div>';
  }
  $('#docsOverview').addEventListener('click', (e) => {
    const b = e.target.closest('[data-doc]');
    if (!b) return;
    $('#callDoctor').value = b.dataset.doc;
    if (!state.moving) state.slot = null;
    B.run(null, loadSlots);
  });
  const shiftDay = (n) => {
    const d = new Date(($('#callDate').value || B.today()) + 'T12:00:00');
    d.setDate(d.getDate() + n);
    const iso = d.toISOString().slice(0, 10);
    if (iso < B.today()) return;
    $('#callDate').value = iso;
    if (!state.moving) state.slot = null;
    B.run(null, loadSlots);
  };
  $('#dayPrev').addEventListener('click', () => shiftDay(-1));
  $('#dayNext').addEventListener('click', () => shiftDay(1));
  $('#dayToday').addEventListener('click', () => { $('#callDate').value = B.today(); state.slot = null; B.run(null, loadSlots); });

  // Service list for the chosen department (the center's own services)
  const services = (await B.run(null, () => B.q(B.db.from('ClinicServices').select('Category,ServiceName').eq('IsActive', true).order('ServiceName')))) || [];
  function fillServices() {
    const list = services.filter((x) => x.Category === $('#callDept').value);
    $('#callService').innerHTML = '<option value="">غير محدد</option>' + list.map((x) => `<option>${esc(x.ServiceName)}</option>`).join('');
  }
  $('#callDept').addEventListener('change', fillServices);
  fillServices();

  // WhatsApp confirmation (Egyptian numbers 01xxxxxxxxx → 201xxxxxxxxx)
  function waLink(a) {
    let m = String(a.Mobile || '').replace(/\D/g, '');
    if (m.startsWith('0')) m = '2' + m;
    const msg = `مرحباً ${a.PatientName || ''}،\nنؤكد حجزك في ${C.clinicName}\nيوم ${B.fmtDate($('#callDate').value)} الساعة ${B.fmtSlot(a.TimeSlot || '00:00')}${a.DoctorName ? '\nمع د. ' + a.DoctorName : ''}\nبرجاء الحضور قبل الميعاد بـ 15 دقيقة.${C.phone ? '\nللاستفسار: ' + C.phone : ''}`;
    return m.length >= 11 ? `https://wa.me/${m}?text=${encodeURIComponent(msg)}` : null;
  }

  const STATUS_CHIP = { Completed: '<span class="chip">تم الكشف</span>', Arrived: '<span class="chip chip-iris">حضر</span>' };

  function renderAppts() {
    const f = ($('#apptFilter').value || '').trim();
    const rows = state.dayAppts.filter((a) => !f || String(a.PatientName || '').includes(f) || String(a.Mobile || '').includes(f));
    $('#apptTable tbody').innerHTML = rows.length ? rows.map((a) => `<tr>
      <td data-label="الميعاد" style="white-space:nowrap"><b class="num">${B.fmtSlot(a.TimeSlot || '00:00')}</b></td>
      <td data-label="المريض">${esc(a.PatientName || '')}${a.PatientID ? ` <span class="chip chip-iris num">${a.PatientID}</span>` : ' <span class="chip">بدون ملف</span>'}</td>
      <td data-label="الموبايل"><span class="num">${esc(a.Mobile || '')}</span></td>
      <td data-label="الطبيب" style="white-space:nowrap">${esc(a.DoctorName || '')}</td>
      <td data-label="الحالة">${STATUS_CHIP[a.Status] || '<span class="chip chip-green">مؤكد</span>'}</td>
      <td class="actions">${STATUS_CHIP[a.Status] ? '' : `
        ${waLink(a) ? `<a class="btn btn-sm" href="${waLink(a)}" target="_blank" rel="noopener" title="تأكيد بالواتساب">${B.icon('send')}واتساب</a>` : ''}
        <button class="btn btn-sm" data-move="${a.AppointmentID}">${B.icon('calendar')}نقل</button>
        <button class="btn btn-sm btn-danger" data-cancel="${a.AppointmentID}">${B.icon('x')}إلغاء</button>`}</td></tr>`).join('')
      : `<tr><td colspan="6"><div class="empty">${B.icon('calendar')}<div class="e-title">لا توجد حجوزات في هذا اليوم</div></div></td></tr>`;
  }

  function updateSummary() {
    const d = $('#callDoctor').value, day = $('#callDate').value;
    $('#slotSummary').innerHTML = state.slot && d
      ? `${B.icon('calendar')} <b>د. ${esc(d)}</b> — ${B.fmtDate(day)} الساعة <b class="num">${B.fmtSlot(state.slot)}</b>`
      : 'اختر الطبيب والتاريخ ثم اختر الميعاد من الجدول.';
  }

  $('#slotsGrid').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    if (state.moving) {
      const a = state.moving, doc = $('#callDoctor').value, day = $('#callDate').value, t = b.dataset.slot;
      if (!(await B.confirm(`نقل حجز ${a.PatientName || ''} إلى د. ${doc}\n${B.fmtDate(day)} الساعة ${B.fmtSlot(t)}؟`, { okText: 'نقل الحجز' }))) return;
      B.run(b, async () => {
        try {
          await B.q(B.db.from('Appointments').update({ DoctorName: doc, AppointmentDay: day, TimeSlot: t, AppointmentDate: cairoIso(day, t) }).eq('AppointmentID', a.AppointmentID));
        } catch (err) {
          if (err.raw && err.raw.code === '23505') throw new Error('هذا الميعاد محجوز بالفعل');
          throw err;
        }
        endMove();
        await loadSlots();
      }, 'تم نقل الحجز');
      return;
    }
    state.slot = b.dataset.slot;
    B.$$('#slotsGrid .slot').forEach((x) => x.classList.toggle('selected', x === b));
    updateSummary();
  });
  $('#callDoctor').addEventListener('change', () => { state.slot = null; B.run(null, loadSlots); });
  $('#callDate').addEventListener('change', () => { state.slot = null; B.run(null, loadSlots); });

  $('#btnBook').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const name = $('#callName').value.trim(), mobile = $('#callMobile').value.trim();
    const doctor = $('#callDoctor').value, day = $('#callDate').value;
    if (!name || !mobile) throw new Error('اكتب اسم المريض ورقم الموبايل');
    if (!doctor || !day || !state.slot) throw new Error('اختر الطبيب والتاريخ والميعاد');
    if (state.schedule && state.schedule.IsLocked) throw new Error('الحجز موقوف لهذا الطبيب في هذا اليوم');
    if (state.booked.length >= state.capacity &&
        !(await B.confirm(`عيادة د. ${doctor} وصلت للسعة المحددة (${state.capacity} حالة). هل تريد الحجز رغم ذلك؟`, { okText: 'احجز رغم ذلك' }))) return;
    if (!state.patientId) {
      const row = await B.q(B.db.from('Patients').insert({
        FirstNameAr: name.split(/\s+/)[0], SecondNameAr: name.split(/\s+/)[1] || null, FullName: name, Mobile1: mobile,
        CreatedBy: 'كول سنتر - ' + me.FullName
      }).select('PatientID').single());
      state.patientId = row.PatientID;
      B.toast(`تم فتح ملف جديد للمريض برقم ${row.PatientID}`, 'info');
    }
    try {
      await B.q(B.db.from('Appointments').insert({
        PatientID: state.patientId, PatientName: name, Mobile: mobile, DoctorName: doctor,
        Department: $('#callDept').value, ServiceType: $('#callService').value || $('#callDept').value, AppointmentDay: day, TimeSlot: state.slot,
        AppointmentDate: cairoIso(day, state.slot), Status: 'Confirmed', Source: 'كول سنتر',
        Notes: $('#callNotes').value.trim() || null, CreatedBy: me.FullName
      }));
    } catch (err) {
      if (err.raw && err.raw.code === '23505') { await loadSlots(); throw new Error('هذا الميعاد اتحجز للتو من موظف آخر. اختر ميعاداً غيره.'); }
      throw err;
    }
    B.toast(`تم حجز ${name} مع د. ${doctor} الساعة ${B.fmtSlot(state.slot)}`, 'success');
    ['callName', 'callMobile', 'callNotes', 'txtPhone'].forEach((id) => ($('#' + id).value = ''));
    state.patientId = null; $('#callerResults').hidden = true; $('#callerInfo').hidden = true;
    await loadSlots();
  }));

  function endMove() { state.moving = null; $('#moveBanner').hidden = true; }
  $('#apptFilter').addEventListener('input', B.debounce(renderAppts, 150));
  $('#moveBanner').addEventListener('click', (e) => { if (e.target.closest('[data-endmove]')) endMove(); });

  $('#apptTable').addEventListener('click', async (e) => {
    const mv = e.target.closest('[data-move]');
    if (mv) {
      state.moving = state.dayAppts.find((x) => String(x.AppointmentID) === mv.dataset.move);
      if (!state.moving) return;
      $('#moveBanner').hidden = false;
      $('#moveBanner').innerHTML = `<div class="row between"><span>${B.icon('calendar')} نقل حجز <b>${esc(state.moving.PatientName || '')}</b>: اختر اليوم والطبيب ثم الميعاد الجديد من الجدول.</span>
        <button class="btn btn-sm" data-endmove>${B.icon('x')}إلغاء النقل</button></div>`;
      $('#moveBanner').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const b = e.target.closest('[data-cancel]');
    if (!b) return;
    if (!(await B.confirm('إلغاء هذا الحجز؟', { danger: true, okText: 'إلغاء الحجز', cancelText: 'رجوع' }))) return;
    B.run(b, async () => { await B.q(B.db.from('Appointments').update({ Status: 'Cancelled' }).eq('AppointmentID', +b.dataset.cancel)); await loadSlots(); }, 'تم إلغاء الحجز');
  });

  // ------------------------------------------------------------------
  // Doctor clinic schedule (capacity per day)
  // ------------------------------------------------------------------
  $('#schDept').innerHTML = C.departments.map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');
  $('#schDoc').innerHTML = $('#callDoctor').innerHTML;
  async function fillSchedule() {
    const doc = $('#schDoc').value, date = $('#schDate').value;
    if (!doc || !date) return;
    const rows = await B.q(B.db.from('DoctorDailySchedules').select('*').eq('DoctorName', doc).eq('ScheduleDate', date).limit(1));
    const r = rows[0];
    $('#schDept').value = r ? r.Department : $('#callDept').value;
    $('#schSpec').value = r ? r.Specialty || '' : '';
    $('#schMaxNew').value = r ? r.MaxNewConsultations ?? 15 : 15;
    $('#schMaxFollow').value = r ? r.MaxFollowups ?? 10 : 10;
    $('#schMaxScans').value = r ? r.MaxScansOrLaser ?? 20 : 20;
    $('#schLocked').checked = !!(r && r.IsLocked);
  }
  $('#btnSchedule').addEventListener('click', () => {
    $('#schDoc').value = $('#callDoctor').value;
    $('#schDate').value = $('#callDate').value || B.today();
    B.run(null, fillSchedule);
    B.modal('schModal').open();
  });
  $('#schDoc').addEventListener('change', () => B.run(null, fillSchedule));
  $('#schDate').addEventListener('change', () => B.run(null, fillSchedule));
  $('#btnSchSave').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const doc = $('#schDoc').value, date = $('#schDate').value;
    if (!doc || !date) throw new Error('اختر الطبيب والتاريخ');
    const payload = {
      Department: $('#schDept').value, Specialty: $('#schSpec').value.trim() || null, DoctorName: doc, ScheduleDate: date,
      MaxNewConsultations: +$('#schMaxNew').value || 0, MaxFollowups: +$('#schMaxFollow').value || 0,
      MaxScansOrLaser: +$('#schMaxScans').value || 0, IsLocked: $('#schLocked').checked
    };
    const ex = await B.q(B.db.from('DoctorDailySchedules').select('ScheduleID').eq('DoctorName', doc).eq('ScheduleDate', date).limit(1));
    if (ex.length) await B.q(B.db.from('DoctorDailySchedules').update(payload).eq('ScheduleID', ex[0].ScheduleID));
    else await B.q(B.db.from('DoctorDailySchedules').insert(payload));
    B.modal('schModal').close();
    B.toast(`تم حفظ جدولة عيادة د. ${doc} ليوم ${B.fmtDate(date)}`, 'success');
    $('#callDoctor').value = doc; $('#callDate').value = date; state.slot = null;
    await loadSlots();
  }));

  await B.run(null, loadSlots);
  B.live('Appointments', () => loadSlots().catch(() => {}), 30000);
})();
