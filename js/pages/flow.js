(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('flow');
  const C = B.config;
  const $ = B.$, esc = B.esc;

  let rows = [], arrivals = [], doctors = [], dept = localStorage.getItem('begol-flow-dept') || '';

  // Stages of a visit, left to right in the patient's journey
  const STAGES = [
    { id: 'arrival', label: 'في الاستقبال', sub: 'سحب رقم ولسه ماقطعش تذكرة', icon: 'ticket' },
    { id: 'waiting', label: 'منتظر الطبيب', sub: 'معاه تذكرة', icon: 'clock' },
    { id: 'dilation', label: 'توسيع الحدقة', sub: 'مطلوب أو جاري', icon: 'droplet' },
    { id: 'ready', label: 'جاهز للكشف', sub: 'خلص التوسيع', icon: 'check' },
    { id: 'inroom', label: 'عند الطبيب', sub: 'اتنادى عليه', icon: 'stethoscope' },
    { id: 'done', label: 'خلص', sub: 'النهارده', icon: 'check-circle' }
  ];
  const stageOf = (r) => {
    if (r.Status === 'Finished') return 'done';
    if (r.Status === 'DilationOrdered' || r.Status === 'Dilating') return 'dilation';
    if (r.CalledAt && B.minutesSince(r.CalledAt) <= 90) return 'inroom';
    if (r.Status === 'DilationReady') return 'ready';
    return 'waiting';
  };
  const waitClass = (m) => (m >= 45 ? 'late' : m >= 20 ? 'warn' : 'ok');

  async function load() {
    const [q, a] = await Promise.all([
      B.q(B.db.from('PatientQueue').select('QueueID,QueueNumber,PatientID,Department,DoctorName,ServiceType,VisitType,EyeSide,Status,ArrivedTime,CalledAt,DilationType,DilationOrderedAt')
        .eq('VisitDate', B.today()).order('QueueNumber')),
      B.q(B.db.from('ArrivalTickets').select('ArrivalID,Prefix,Number,VisitKind,Status,Counter,CreatedAt,CalledAt')
        .eq('VisitDate', B.today()).in('Status', ['Waiting', 'Called']).order('ArrivalID')).catch(() => [])
    ]);
    await B.attachPatients(q, 'PatientID,FullName,Mobile1');
    rows = q; arrivals = a;
    render();
  }

  // tabs are clinics (العيون = كشف + فحوصات + ليزر + عمليات، الباطنة، الجراحة…)
  const GROUPS = B.deptGroups();
  const groupIds = (k) => { const g = GROUPS.find((x) => x.key === k); return g ? g.depts.map((d) => d.id) : null; };
  function render() {
    const term = $('#flSearch').value.trim();
    const doc = $('#flDoctor').value;
    if (dept && !groupIds(dept)) dept = '';
    if (GROUPS.length === 1) dept = GROUPS[0].key;
    const ids = dept ? groupIds(dept) : null;
    const inDept = rows.filter((r) => !ids || ids.includes(r.Department));
    const list = inDept.filter((r) => (!doc || r.DoctorName === doc)
      && (!term || String(r.QueueNumber) === term || String(r.patient.FullName).includes(term) || String(r.PatientID) === term));

    // KPIs
    const active = rows.filter((r) => r.Status !== 'Finished');
    const waits = active.map((r) => B.minutesSince(r.ArrivedTime)).filter((m) => m >= 0);
    const avg = waits.length ? Math.round(waits.reduce((x, y) => x + y, 0) / waits.length) : 0;
    const longest = waits.length ? Math.max(...waits) : 0;
    const kpi = (v, l, cls) => `<div class="flow-kpi ${cls || ''}"><b>${v}</b><span>${l}</span></div>`;
    $('#flKpis').innerHTML = kpi(active.length + arrivals.length, 'في المركز دلوقتي')
      + kpi(`${avg} د`, 'متوسط الانتظار', avg >= 45 ? 'late' : avg >= 20 ? 'warn' : '')
      + kpi(`${longest} د`, 'أطول انتظار', longest >= 45 ? 'late' : longest >= 20 ? 'warn' : '')
      + kpi(rows.filter((r) => r.Status === 'Finished').length, 'خلصوا النهارده');

    // Department tabs
    $('#flDepts').hidden = GROUPS.length < 2;
    $('#flDepts').innerHTML = [['', 'كل الأقسام'], ...GROUPS.map((g) => [g.key, g.label])].map(([id, l]) => {
      const gi = id ? groupIds(id) : null;
      const n = rows.filter((r) => (!gi || gi.includes(r.Department)) && r.Status !== 'Finished').length;
      return `<button type="button" data-dept="${esc(id)}" class="${dept === id ? 'active' : ''}">${esc(l)} <span class="count">${n}</span></button>`;
    }).join('');

    // Board
    const by = Object.fromEntries(STAGES.map((s) => [s.id, []]));
    list.forEach((r) => by[stageOf(r)].push(r));
    by.done.sort((x, y) => new Date(y.ArrivedTime) - new Date(x.ArrivedTime));
    by.arrival = (dept || doc || term) ? [] : arrivals;

    // eye-only stages (dilation) appear only where an eye clinic is in view
    const eyeInView = ids ? ids.some((id) => B.isEyeDept(id)) : B.activeDepts().some((d) => (d.specialty || 'eye') === 'eye');
    const stages = STAGES.filter((s) => eyeInView || (s.id !== 'dilation' && s.id !== 'ready'));
    if (!eyeInView) { by.waiting.push(...by.dilation, ...by.ready); }
    $('#flBoard').style.setProperty('--cols', stages.length);
    $('#flBoard').innerHTML = stages.map((s) => {
      const items = by[s.id];
      const cards = s.id === 'arrival'
        ? items.map((a) => `<div class="flow-card"><div class="flow-card-top"><span class="flow-code ltr">${esc(a.Prefix)}-${a.Number}</span>
            <div class="grow"><div class="strong">${esc((B.ARRIVAL_KINDS[a.VisitKind] || {}).label || '')}</div>
            <div class="small muted">${a.Status === 'Called' ? 'متنادي على ' + esc(a.Counter || 'الشباك') : 'مستني النداء'}</div></div>
            ${timer(a.CreatedAt)}</div></div>`).join('')
        : items.slice(0, s.id === 'done' ? 12 : 200).map(card).join('');
      return `<section class="flow-col ${s.id}">
        <div class="flow-col-head"><span class="flow-col-icon">${B.icon(s.icon)}</span><div class="grow"><b>${s.label}</b><small>${s.sub}</small></div><span class="flow-count">${items.length}</span></div>
        <div class="flow-col-body">${cards || '<div class="flow-empty">مفيش</div>'}${s.id === 'done' && items.length > 12 ? `<div class="small muted" style="text-align:center">و ${items.length - 12} كمان</div>` : ''}</div>
      </section>`;
    }).join('');
  }
  function timer(since) {
    const m = Math.max(0, B.minutesSince(since));
    return `<span class="flow-timer ${waitClass(m)}" title="مدة الانتظار">${m < 60 ? m + ' د' : Math.floor(m / 60) + ' س ' + (m % 60) + ' د'}</span>`;
  }
  function card(r) {
    const done = r.Status === 'Finished';
    const dLabel = (C.departments.find((d) => d.id === r.Department) || {}).label || r.Department;
    return `<div class="flow-card ${done ? 'is-done' : ''}" data-q="${r.QueueID}">
      <div class="flow-card-top">
        <span class="lens ${(B.STATUS[r.Status] || {}).lens || ''}">${r.QueueNumber}</span>
        <div class="grow" style="min-width:0"><div class="strong flow-name">${esc(r.patient.FullName)}</div>
          <div class="small muted ellipsis">${r.VisitType ? `<b class="flow-kind">${esc(r.VisitType)}</b> • ` : ''}${esc(r.ServiceType || dLabel)}</div></div>
        ${done ? '' : timer(r.ArrivedTime)}
      </div>
      <div class="flow-card-meta">
        ${dept && (groupIds(dept) || []).length < 2 ? '' : `<span class="chip">${esc(dLabel)}</span>`}
        ${r.DoctorName ? `<span class="chip chip-iris">د. ${esc(r.DoctorName)}</span>` : '<span class="chip">بدون طبيب</span>'}
        ${r.EyeSide && r.EyeSide !== 'عام' ? `<span class="chip">${esc(r.EyeSide)}</span>` : ''}
      </div>
      ${done ? '' : `<div class="flow-actions">
        <button type="button" class="btn-icon" data-act="move" title="تحويل لقسم تاني" aria-label="تحويل لقسم تاني">${B.icon('send')}</button>
        <button type="button" class="btn-icon" data-act="doctor" title="تغيير الطبيب" aria-label="تغيير الطبيب">${B.icon('user')}</button>
        ${r.CalledAt ? `<button type="button" class="btn-icon" data-act="back" title="رجوع للانتظار" aria-label="رجوع للانتظار">${B.icon('refresh')}</button>` : ''}
        <button type="button" class="btn-icon" data-act="finish" title="إنهاء الزيارة" aria-label="إنهاء الزيارة">${B.icon('check')}</button>
      </div>`}
    </div>`;
  }

  /* ---------------- actions ---------------- */
  async function update(id, patch, msg) {
    await B.run(null, async () => { await B.q(B.db.from('PatientQueue').update(patch).eq('QueueID', id)); await load(); }, msg);
  }
  const choose = B.choose;
  $('#flBoard').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = +b.closest('[data-q]').dataset.q;
    const r = rows.find((x) => x.QueueID === id); if (!r) return;
    const act = b.dataset.act;
    if (act === 'finish') {
      if (await B.confirm(`إنهاء زيارة ${r.patient.FullName} (رقم ${r.QueueNumber}) من غير كشف محفوظ؟`, { okText: 'إنهاء' })) update(id, { Status: 'Finished' }, 'تم إنهاء الزيارة');
    } else if (act === 'back') {
      update(id, { CalledAt: null, Status: r.Status === 'DilationReady' ? 'DilationReady' : 'Waiting' }, 'رجع للانتظار');
    } else if (act === 'move') {
      const v = await choose('تحويل المريض لقسم', B.allDepts().map((d) => [d.id, d.label]), r.Department);
      if (v && v !== r.Department) update(id, { Department: v, CalledAt: null }, 'تم التحويل');
    } else if (act === 'doctor') {
      const v = await choose('اختيار الطبيب', [['', 'بدون طبيب محدد'], ...doctors.map((d) => [d.FullName, 'د. ' + d.FullName])], r.DoctorName || '');
      if (v !== null && v !== (r.DoctorName || '')) update(id, { DoctorName: v || null }, 'تم تغيير الطبيب');
    }
  });
  $('#flDepts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dept]'); if (!b) return;
    dept = b.dataset.dept; localStorage.setItem('begol-flow-dept', dept); render();
  });
  $('#flSearch').addEventListener('input', render);
  $('#flDoctor').addEventListener('change', render);

  doctors = await B.rpc('list_doctors').catch(() => []) || [];
  $('#flDoctor').innerHTML = '<option value="">كل الأطباء</option>' + doctors.map((d) => `<option value="${esc(d.FullName)}">د. ${esc(d.FullName)}</option>`).join('');
  await B.run(null, load);
  let t = null;
  const reload = () => { clearTimeout(t); t = setTimeout(() => load().catch(() => {}), 300); };
  B.live('PatientQueue', reload, 20000);
  B.live('ArrivalTickets', reload, 20000);
  setInterval(render, 60000); // keep the wait timers fresh
})();
