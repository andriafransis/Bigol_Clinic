(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('callcenter');
  const C = B.config;
  const $ = B.$, esc = B.esc;
  const state = { patientId: null, slot: null, booked: [], dayAppts: [], weekly: [], daySchedules: [] };
  // Supervisor (or admin) plans clinic hours; agents only book
  const supervisor = !!(me.IsAdmin || B.can('callcenter_admin'));
  $('#btnSchedule').hidden = !supervisor;
  const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
  async function loadWeekly() {
    try { state.weekly = await B.q(B.db.from('DoctorWeeklySchedules').select('*').eq('IsActive', true)); }
    catch (e) { state.weekly = []; }
  }
  /** The clinic that applies to a doctor on a date: day override first, then the weekly template. */
  function effective(doctor, day) {
    if (!doctor || !day) return null;
    const wd = new Date(day + 'T12:00:00').getDay();
    const w = state.weekly.find((x) => x.DoctorName === doctor && x.Weekday === wd);
    const d = state.daySchedules.find((x) => x.DoctorName === doctor);
    if (!w && !d) return null;
    const start = hhmm((d && d.StartTime) || (w && w.StartTime)) || C.slotStart;
    const end = hhmm((d && d.EndTime) || (w && w.EndTime)) || C.slotEnd;
    const step = (d && d.SlotMinutes) || (w && w.SlotMinutes) || C.slotStep;
    const maxNew = d ? d.MaxNewConsultations : w.MaxNewConsultations;
    const maxFol = d ? d.MaxFollowups : w.MaxFollowups;
    return {
      source: d ? 'day' : 'week', Department: (d && d.Department) || (w && w.Department) || ((B.activeDepts().find((x) => x.form === 'clinic') || {}).id || ''),
      Specialty: (d && d.Specialty) || (w && w.Specialty) || '', start, end, step,
      capacity: Number(maxNew || 0) + Number(maxFol || 0) || null, maxNew, maxFol,
      MaxScansOrLaser: d ? d.MaxScansOrLaser : null, locked: !!(d && d.IsLocked),
      slots: window.BEGOL_SLOTS({ slotStart: start, slotEnd: end, slotStep: step })
    };
  }

  $('#callDate').value = B.today();
  $('#callDate').min = B.today();
  $('#callDept').innerHTML = B.activeDepts().filter((d) => d.form !== 'surgery')
    .map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');

  const allDoctors = (await B.run(null, () => B.rpc('list_doctors'))) || [];
  // Each clinic sees only its own doctors (doctor with no clinic picked = works in all clinics)
  const worksIn = (d, dept) => !d.AllowedDepts || String(d.AllowedDepts).split(',').map((x) => x.trim()).includes(dept);
  let doctors = allDoctors;
  function fillDoctors() {
    const dept = $('#callDept').value, cur = $('#callDoctor').value;
    doctors = allDoctors.filter((d) => worksIn(d, dept));
    $('#callDoctor').innerHTML = '<option value="">اختر الطبيب</option>' +
      doctors.map((d) => `<option value="${esc(d.FullName)}" ${d.FullName === cur ? 'selected' : ''}>د. ${esc(d.FullName)}${d.Title ? ' — ' + esc(d.Title) : ''}</option>`).join('');
  }
  // Clinic tabs: one per clinic this user may see; hidden when there is only one
  // one tab per clinic: eye scans / laser / surgery units stay under العيون (booked from its clinic)
  const ccGroups = B.deptGroups();
  const ccDepts = (() => {
    const clinics = B.activeDepts().filter((d) => d.form === 'clinic');
    return (clinics.length ? clinics : B.activeDepts().filter((d) => d.form !== 'surgery')).map((d) => {
      const g = B.deptGroupOf(d.id, ccGroups);
      return g && g.depts.length > 1 ? { ...d, label: g.label, icon: g.icon } : d;
    });
  })();
  function renderClinicTabs() {
    const bar = $('#ccClinics');
    bar.hidden = ccDepts.length < 2;
    bar.innerHTML = ccDepts.map((d) => `<button type="button" data-cc="${esc(d.id)}" class="${d.id === $('#callDept').value ? 'on' : ''}" aria-pressed="${d.id === $('#callDept').value}">
      ${B.icon(d.icon || B.specIcon(d.specialty))}<span>${esc(d.label)}</span></button>`).join('');
  }
  $('#ccClinics').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cc]'); if (!b) return;
    $('#callDept').value = b.dataset.cc; $('#callDept').dispatchEvent(new Event('change'));
  });
  fillDoctors(); renderClinicTabs();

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
    state.schedule = effective(doctor, day);
    // only this clinic's bookings (plus old bookings that have no clinic)
    state.dayAppts = ccDepts.length > 1 ? all.filter((a) => !a.Department || a.Department === $('#callDept').value) : all;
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
    const sc = state.schedule;
    const info = $('#scheduleInfo');
    info.hidden = false;
    if (!sc && !supervisor) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${B.icon('calendar')}<div class="e-title">د. ${esc(doctor)} ليس لديه عيادة في هذا اليوم</div><p>اختر يوماً آخر أو طبيباً آخر. جداول العيادات يحددها مشرف الكول سنتر.</p></div>`;
      info.hidden = true;
      $('#capacity').textContent = '—';
      return;
    }
    if (sc && sc.locked) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${B.icon('alert')}<div class="e-title">الحجز موقوف لـ د. ${esc(doctor)} في هذا اليوم</div></div>`;
      info.className = 'callout danger'; info.innerHTML = `${B.icon('alert')} الطبيب غير متاح أو الحجز موقوف في هذا اليوم.`;
      $('#capacity').textContent = '—';
      return;
    }
    const slots = sc ? sc.slots : C.appointmentSlots;
    // keep bookings made outside the hours visible
    const extra = state.booked.map((a) => a.TimeSlot).filter((t) => t && !slots.includes(t));
    const all = [...new Set([...slots, ...extra])].sort();
    let free = 0;
    grid.innerHTML = all.map((t) => {
      const b = state.booked.find((a) => a.TimeSlot === t);
      const past = isToday && t <= nowHHMM;
      if (!b && !past) free++;
      return b ? `<div class="slot booked" title="${esc(b.PatientName || '')}"><span class="slot-time num">${B.fmtSlot(t)}</span><span class="chip chip-red">محجوز</span><span class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%">${esc(b.PatientName || '')}</span></div>`
        : past ? `<div class="slot booked"><span class="slot-time num">${B.fmtSlot(t)}</span><span class="chip">انتهى</span></div>`
        : `<button type="button" class="slot ${state.slot === t ? 'selected' : ''}" data-slot="${t}"><span class="slot-time num">${B.fmtSlot(t)}</span><span class="chip chip-green">متاح</span></button>`;
    }).join('');
    state.capacity = sc && sc.capacity ? sc.capacity : 25;
    $('#capacity').textContent = `الحجوزات ${state.booked.length} / ${state.capacity} • ${free} ميعاد متاح`;
    if (!sc) { info.className = 'callout warn'; info.innerHTML = `${B.icon('info')} لا توجد عيادة مسجلة لهذا الطبيب في هذا اليوم — المواعيد المعروضة هي المواعيد العامة. اضغط "جداول العيادات" لتحديد أيام ومواعيد الطبيب.`; }
    else {
      info.className = 'callout info';
      info.innerHTML = `${B.icon('calendar')} ${esc(sc.Department)}${sc.Specialty ? ' — ' + esc(sc.Specialty) : ''} • من <b class="num">${B.fmtSlot(sc.start)}</b> إلى <b class="num">${B.fmtSlot(sc.end)}</b> كل ${sc.step} دقيقة
        • كشف جديد <b class="num">${sc.maxNew ?? 0}</b> • استشارات <b class="num">${sc.maxFol ?? 0}</b>${sc.source === 'day' ? ' <span class="chip chip-amber">تعديل خاص بهذا اليوم</span>' : ''}`;
    }
  }

  // 14-day strip with the number of bookings on each day
  async function renderStrip(day) {
    const days = [];
    for (let i = 0; i < 14; i++) { const d = new Date(B.today() + 'T12:00:00'); d.setDate(d.getDate() + i); days.push(d.toISOString().slice(0, 10)); }
    let rows = [];
    try {
      rows = await B.q(B.db.from('Appointments').select('AppointmentDay').gte('AppointmentDay', days[0]).lte('AppointmentDay', days[13]).neq('Status', 'Cancelled').limit(5000));
    } catch (e) { rows = []; }
    $('#dayStrip').innerHTML = days.map((d) => {
      const dt = new Date(d + 'T12:00:00');
      const n = rows.filter((r) => r.AppointmentDay === d).length;
      const open = doctors.some((x) => { const sc = effectiveFor(x.FullName, d); return sc && !sc.locked; });
      return `<button type="button" class="ds-day ${d === day ? 'active' : ''} ${open ? '' : 'closed'}" data-day="${d}">
        <small>${d === B.today() ? 'النهارده' : dt.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'short' })}</small>
        <b>${dt.getDate()}</b><span>${n ? n + ' حجز' : open ? 'فاضي' : '—'}</span></button>`;
    }).join('');
  }
  // weekly template only (day overrides are loaded for the selected day)
  function effectiveFor(doctor, day) {
    if (day === $('#callDate').value) return effective(doctor, day);
    const wd = new Date(day + 'T12:00:00').getDay();
    return state.weekly.find((x) => x.DoctorName === doctor && x.Weekday === wd) ? { locked: false } : null;
  }
  $('#dayStrip').addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]'); if (!b) return;
    $('#callDate').value = b.dataset.day;
    if (!state.moving) state.slot = null;
    B.run(null, loadSlots);
  });

  /** Day timeline: one row per doctor, every slot of his clinic as a block. */
  function renderOverview(day) {
    $('#dayTitle').innerHTML = `${B.icon('calendar')}${new Date(day + 'T12:00:00').toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}`;
    renderStrip(day);
    const cur = $('#callDoctor').value;
    const list = doctors.map((d) => ({ d, sc: effective(d.FullName, day) }))
      .sort((a, b) => (b.sc && !b.sc.locked ? 1 : 0) - (a.sc && !a.sc.locked ? 1 : 0));
    if (!doctors.length) { $('#docsOverview').innerHTML = '<div class="muted">لا يوجد أطباء مسجلون. أضفهم من الإدارة ← المستخدمون.</div>'; return; }
    const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
    const open = list.filter((x) => x.sc && !x.sc.locked);
    let from = open.length ? Math.min(...open.map((x) => toMin(x.sc.start))) : toMin(C.slotStart);
    let to = open.length ? Math.max(...open.map((x) => toMin(x.sc.end))) : toMin(C.slotEnd);
    from = Math.floor(from / 60) * 60; to = Math.ceil(to / 60) * 60;
    const span = Math.max(60, to - from);
    const pos = (m) => ((m - from) / span) * 100;
    const nowM = toMin(new Intl.DateTimeFormat('en-GB', { timeZone: C.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()));
    const isToday = day === B.today();
    const ticks = [];
    for (let m = from; m <= to; m += 60) ticks.push(`<span style="inset-inline-start:${pos(m)}%">${B.fmtSlot(String(Math.floor(m / 60)).padStart(2, '0') + ':00')}</span>`);
    $('#docsOverview').innerHTML = `<div class="tl-row tl-ticks"><div></div><div class="tl-scale">${ticks.join('')}</div></div>` + list.map(({ d, sc }) => {
      const mine = state.dayAppts.filter((a) => a.DoctorName === d.FullName);
      const cap = sc ? sc.capacity : null;
      const pct = cap ? Math.min(100, Math.round((mine.length / cap) * 100)) : 0;
      let track = '';
      if (!sc) track = '<div class="tl-off">مفيش عيادة اليوم ده</div>';
      else if (sc.locked) track = '<div class="tl-off locked">الحجز موقوف</div>';
      else {
        track = `<div class="tl-clinic" style="inset-inline-start:${pos(toMin(sc.start))}%;width:${(toMin(sc.end) - toMin(sc.start)) / span * 100}%"></div>`
          + sc.slots.map((t) => {
            const b = mine.find((a) => a.TimeSlot === t);
            const past = isToday && toMin(t) <= nowM;
            const w = (sc.step / span) * 100;
            const style = `inset-inline-start:${pos(toMin(t))}%;width:calc(${w}% - 2px)`;
            if (b) return `<span class="tl-slot booked" style="${style}" title="${B.fmtSlot(t)} — ${esc(b.PatientName || '')}"></span>`;
            if (past) return `<span class="tl-slot past" style="${style}" title="${B.fmtSlot(t)}"></span>`;
            return `<button type="button" class="tl-slot free ${d.FullName === cur && state.slot === t ? 'selected' : ''}" style="${style}" data-doc="${esc(d.FullName)}" data-tslot="${t}" title="${B.fmtSlot(t)} متاح" aria-label="حجز د. ${esc(d.FullName)} الساعة ${B.fmtSlot(t)}"></button>`;
          }).join('')
          + (isToday && nowM > from && nowM < to ? `<span class="tl-now" style="inset-inline-start:${pos(nowM)}%"></span>` : '');
      }
      return `<div class="tl-row ${d.FullName === cur ? 'current' : ''}">
        <button type="button" class="tl-doc" data-doc="${esc(d.FullName)}">
          <b>د. ${esc(d.FullName)}</b>
          <small>${sc && !sc.locked ? `${B.fmtSlot(sc.start)} – ${B.fmtSlot(sc.end)}${sc.Specialty ? ' • ' + esc(sc.Specialty) : ''}` : esc(d.Title || '')}</small>
          ${cap ? `<span class="tl-cap"><span class="progress"><span style="width:${pct}%;background:${pct >= 100 ? 'var(--red)' : 'var(--iris)'}"></span></span><span class="num">${mine.length}/${cap}</span></span>` : ''}
        </button>
        <div class="tl-track">${track}</div>
      </div>`;
    }).join('') + `<div class="tl-legend"><span><i class="tl-slot free"></i>متاح</span><span><i class="tl-slot booked"></i>محجوز</span><span><i class="tl-slot past"></i>فات</span></div>`;
  }
  $('#docsOverview').addEventListener('click', (e) => {
    const b = e.target.closest('[data-doc]');
    if (!b) return;
    $('#callDoctor').value = b.dataset.doc;
    if (b.dataset.tslot) {
      if (state.moving) {
        // reuse the slot grid's move flow
        B.run(null, loadSlots).then(() => { const s = document.querySelector(`#slotsGrid [data-slot="${b.dataset.tslot}"]`); if (s) s.click(); });
        return;
      }
      state.slot = b.dataset.tslot;
      B.run(null, loadSlots).then(() => { $('#callName').focus(); });
      return;
    }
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
  const services = (await B.run(null, () => B.q(B.db.from('ClinicServices').select('*').eq('IsActive', true).order('ServiceName')))) || [];
  function fillServices() {
    const list = services.filter((x) => x.Category === $('#callDept').value && x.BookingAllowed !== false);
    $('#callService').innerHTML = '<option value="">غير محدد</option>' + list.map((x) => `<option>${esc(x.ServiceName)}</option>`).join('');
  }
  $('#callDept').addEventListener('change', () => {
    fillServices(); fillDoctors(); renderClinicTabs();
    if (!doctors.some((d) => d.FullName === $('#callDoctor').value)) { $('#callDoctor').value = ''; state.slot = null; }
    B.run(null, loadSlots);
  });
  fillServices();

  // WhatsApp confirmation (Egyptian numbers 01xxxxxxxxx → 201xxxxxxxxx)
  function waLink(a) {
    let m = String(a.Mobile || '').replace(/\D/g, '');
    if (m.startsWith('0')) m = '2' + m;
    const msg = `مرحباً ${a.PatientName || ''}،\nنؤكد حجزك في ${(C.clinicName || C.systemName)}\nيوم ${B.fmtDate($('#callDate').value)} الساعة ${B.fmtSlot(a.TimeSlot || '00:00')}${a.DoctorName ? '\nمع د. ' + a.DoctorName : ''}\nبرجاء الحضور قبل الميعاد بـ 15 دقيقة.${C.phone ? '\nللاستفسار: ' + C.phone : ''}`;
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
    if (state.schedule && state.schedule.locked) throw new Error('الحجز موقوف لهذا الطبيب في هذا اليوم');
    if (!state.schedule) {
      if (!supervisor) throw new Error('الطبيب ليس لديه عيادة في هذا اليوم');
      if (!(await B.confirm('لا توجد عيادة مسجلة لهذا الطبيب في هذا اليوم. هل تريد الحجز رغم ذلك؟', { okText: 'احجز' }))) return;
    }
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
  // Clinic schedules (supervisor / admin only)
  // ------------------------------------------------------------------
  const deptOptions = B.activeDepts().map((d) => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('');
  $('#schDept').innerHTML = deptOptions; $('#wDept').innerHTML = deptOptions;
  $('#schDoc').innerHTML = $('#callDoctor').innerHTML;
  $('#wDays').innerHTML = DAYS.map((n, i) => `<label class="check"><input type="checkbox" value="${i}">${n}</label>`).join('');

  $('#schTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sch]'); if (!b) return;
    B.$$('#schTabs button').forEach((x) => x.classList.toggle('active', x === b));
    B.$$('[data-schpane]').forEach((p) => (p.hidden = p.dataset.schpane !== b.dataset.sch));
  });

  function renderWeekTable() {
    const doc = $('#schDoc').value;
    const rows = state.weekly.filter((w) => w.DoctorName === doc).sort((a, b) => ((a.Weekday + 1) % 7) - ((b.Weekday + 1) % 7));
    B.$$('#wDays input').forEach((i) => (i.checked = rows.some((r) => r.Weekday === +i.value)));
    if (rows[0]) {
      $('#wStart').value = hhmm(rows[0].StartTime); $('#wEnd').value = hhmm(rows[0].EndTime); $('#wStep').value = rows[0].SlotMinutes;
      $('#wDept').value = rows[0].Department; $('#wSpec').value = rows[0].Specialty || '';
      $('#wMaxNew').value = rows[0].MaxNewConsultations ?? 15; $('#wMaxFollow').value = rows[0].MaxFollowups ?? 10;
    }
    $('#weekTable tbody').innerHTML = rows.length ? rows.map((r) => `<tr>
      <td data-label="اليوم" class="strong">${DAYS[r.Weekday]}</td>
      <td data-label="المواعيد">من ${B.fmtSlot(hhmm(r.StartTime))} إلى ${B.fmtSlot(hhmm(r.EndTime))} <span class="small muted">كل ${r.SlotMinutes} د</span></td>
      <td data-label="القسم">${esc((C.departments.find((d) => d.id === r.Department) || {}).label || r.Department)}${r.Specialty ? `<div class="small muted">${esc(r.Specialty)}</div>` : ''}</td>
      <td data-label="السعة"><span class="num">${Number(r.MaxNewConsultations || 0) + Number(r.MaxFollowups || 0)}</span></td>
      <td class="actions"><button class="btn btn-sm btn-danger" data-del-week="${r.WeeklyID}">${B.icon('trash')}حذف</button></td></tr>`).join('')
      : `<tr><td colspan="5"><div class="empty">${B.icon('calendar')}<div class="e-title">لا توجد أيام عيادة لهذا الطبيب</div><p>حدد الأيام والمواعيد واضغط حفظ.</p></div></td></tr>`;
  }

  async function fillDay() {
    const doc = $('#schDoc').value, date = $('#schDate').value;
    if (!doc || !date) return;
    const rows = await B.q(B.db.from('DoctorDailySchedules').select('*').eq('DoctorName', doc).eq('ScheduleDate', date).limit(1));
    const r = rows[0];
    const wd = new Date(date + 'T12:00:00').getDay();
    const w = state.weekly.find((x) => x.DoctorName === doc && x.Weekday === wd);
    $('#dStart').value = r ? hhmm(r.StartTime) : ''; $('#dEnd').value = r ? hhmm(r.EndTime) : ''; $('#dStep').value = r ? r.SlotMinutes || '' : '';
    $('#dStart').placeholder = w ? hhmm(w.StartTime) : ''; $('#dEnd').placeholder = w ? hhmm(w.EndTime) : '';
    $('#schDept').value = r ? r.Department : w ? w.Department : $('#callDept').value;
    $('#schSpec').value = r ? r.Specialty || '' : w ? w.Specialty || '' : '';
    $('#schMaxNew').value = r ? r.MaxNewConsultations ?? 15 : w ? w.MaxNewConsultations ?? 15 : 15;
    $('#schMaxFollow').value = r ? r.MaxFollowups ?? 10 : w ? w.MaxFollowups ?? 10 : 10;
    $('#schMaxScans').value = r ? r.MaxScansOrLaser ?? 20 : 20;
    $('#schLocked').checked = !!(r && r.IsLocked);
    $('#btnDayDelete').hidden = !r;
    $('#btnDayDelete').dataset.id = r ? r.ScheduleID : '';
  }

  $('#btnSchedule').addEventListener('click', () => {
    if (!$('#schDoc').options.length) { B.toast('أضف الأطباء أولاً من الإدارة ← المستخدمون', 'warn'); return; }
    $('#schDoc').value = $('#callDoctor').value || ($('#schDoc').options[1] || {}).value || '';
    $('#schDate').value = $('#callDate').value || B.today();
    renderWeekTable();
    B.run(null, fillDay);
    B.modal('schModal').open();
  });
  $('#schDoc').addEventListener('change', () => { renderWeekTable(); B.run(null, fillDay); });
  $('#schDate').addEventListener('change', () => B.run(null, fillDay));

  $('#btnWeekSave').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const doc = $('#schDoc').value;
    const days = B.$$('#wDays input:checked').map((i) => +i.value);
    if (!doc) throw new Error('اختر الطبيب');
    if (!days.length) throw new Error('اختر يوماً واحداً على الأقل');
    const start = $('#wStart').value, end = $('#wEnd').value;
    if (!start || !end || end <= start) throw new Error('وقت النهاية لازم يكون بعد وقت البداية');
    const base = {
      DoctorName: doc, Department: $('#wDept').value, Specialty: $('#wSpec').value.trim() || null,
      StartTime: start, EndTime: end, SlotMinutes: Math.max(5, +$('#wStep').value || 20),
      MaxNewConsultations: +$('#wMaxNew').value || 0, MaxFollowups: +$('#wMaxFollow').value || 0, IsActive: true, UpdatedAt: new Date().toISOString()
    };
    const rows = days.map((d) => ({ ...base, Weekday: d }));
    try { await B.q(B.db.from('DoctorWeeklySchedules').upsert(rows, { onConflict: 'TenantID,DoctorName,Weekday' })); }
    catch (err) {
      // before update 009 the schedule is unique per doctor + day only
      if (!/TenantID|constraint|conflict/i.test(err.message || '')) throw err;
      await B.q(B.db.from('DoctorWeeklySchedules').upsert(rows, { onConflict: 'DoctorName,Weekday' }));
    }
    // days that were unticked are removed
    const removed = state.weekly.filter((w) => w.DoctorName === doc && !days.includes(w.Weekday)).map((w) => w.WeeklyID);
    if (removed.length) await B.q(B.db.from('DoctorWeeklySchedules').delete().in('WeeklyID', removed));
    await loadWeekly();
    renderWeekTable();
    await loadSlots();
  }, 'تم حفظ الجدول الأسبوعي'));

  $('#weekTable').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del-week]'); if (!b) return;
    if (!(await B.confirm('حذف هذا اليوم من جدول الطبيب الأسبوعي؟', { danger: true, okText: 'حذف' }))) return;
    B.run(b, async () => { await B.q(B.db.from('DoctorWeeklySchedules').delete().eq('WeeklyID', +b.dataset.delWeek)); await loadWeekly(); renderWeekTable(); await loadSlots(); }, 'تم الحذف');
  });

  $('#btnSchSave').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    const doc = $('#schDoc').value, date = $('#schDate').value;
    if (!doc || !date) throw new Error('اختر الطبيب والتاريخ');
    const start = $('#dStart').value || null, end = $('#dEnd').value || null;
    if (start && end && end <= start) throw new Error('وقت النهاية لازم يكون بعد وقت البداية');
    const payload = {
      Department: $('#schDept').value, Specialty: $('#schSpec').value.trim() || null, DoctorName: doc, ScheduleDate: date,
      StartTime: start, EndTime: end, SlotMinutes: +$('#dStep').value || null,
      MaxNewConsultations: +$('#schMaxNew').value || 0, MaxFollowups: +$('#schMaxFollow').value || 0,
      MaxScansOrLaser: +$('#schMaxScans').value || 0, IsLocked: $('#schLocked').checked
    };
    const ex = await B.q(B.db.from('DoctorDailySchedules').select('ScheduleID').eq('DoctorName', doc).eq('ScheduleDate', date).limit(1));
    if (ex.length) await B.q(B.db.from('DoctorDailySchedules').update(payload).eq('ScheduleID', ex[0].ScheduleID));
    else await B.q(B.db.from('DoctorDailySchedules').insert(payload));
    B.modal('schModal').close();
    B.toast(`تم حفظ عيادة د. ${doc} ليوم ${B.fmtDate(date)}`, 'success');
    $('#callDoctor').value = doc; $('#callDate').value = date; state.slot = null;
    await loadSlots();
  }));
  $('#btnDayDelete').addEventListener('click', (e) => B.run(e.currentTarget, async () => {
    await B.q(B.db.from('DoctorDailySchedules').delete().eq('ScheduleID', +e.currentTarget.dataset.id));
    await fillDay(); await loadSlots();
  }, 'تم إرجاع اليوم للجدول الأسبوعي'));

  await loadWeekly();
  await B.run(null, loadSlots);
  B.live('Appointments', () => loadSlots().catch(() => {}), 30000);
})();
