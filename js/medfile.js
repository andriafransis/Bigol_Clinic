/* =====================================================================
   Begol — الملف الطبي للمريض (Patient medical file)
   Every past visit in every clinic of this centre: exams, prescriptions,
   investigation / laser / surgery reports, orders and attachments,
   with re-print buttons. Used by the reception screen.
   ===================================================================== */
(function () {
  'use strict';
  const B = window.B; if (!B) return;
  const esc = B.esc;

  const DATA_LBL = {
    energy: 'الطاقة', spot: 'حجم البقعة', shots: 'الطلقات', postIOP: 'الضغط بعد الجلسة',
    iolModel: 'العدسة', iolPower: 'القوة', iolSerial: 'المسلسل'
  };
  const ORDER_TYPES = {
    scans: { t: 'طلب فحوصات وأشعة', en: 'INVESTIGATION REQUEST', label: 'الفحوصات المطلوبة', p: 'INV' },
    labs: { t: 'طلب تحاليل', en: 'LABORATORY REQUEST', label: 'التحاليل المطلوبة', p: 'LAB' },
    doctor: { t: 'خطاب تحويل', en: 'REFERRAL LETTER', label: 'إلى الزميل الفاضل', p: 'REF' },
    surgery: { t: 'طلب عملية', en: 'SURGERY REQUEST', label: 'العملية المطلوبة', p: 'SUR' }
  };
  const FORM_REPORT = {
    scans: ['تقرير فحص وأشعة', 'INVESTIGATION REPORT', 'الفحص'],
    laser: ['تقرير جلسة ليزر', 'LASER REPORT', 'الجلسة'],
    surgery: ['تقرير عملية جراحية', 'OPERATIVE REPORT', 'العملية']
  };
  const FILTERS = [
    ['all', 'الكل', 'list'], ['visits', 'الكشوفات', 'stethoscope'], ['rx', 'الروشتات', 'pill'],
    ['reports', 'التقارير والفحوصات', 'scan'], ['orders', 'الطلبات والتحويلات', 'send'], ['files', 'المرفقات', 'paperclip']
  ];

  const formOf = (v) => (v.Department ? B.deptForm(v.Department) : 'clinic');
  const isReport = (v) => formOf(v) !== 'clinic' || !!v.ProcedureName;
  const hasRx = (v) => Array.isArray(v.Prescription) && v.Prescription.length > 0;
  const exam = (v) => (v.ProcedureData && v.ProcedureData.exam) || null;
  const pad = (n) => String(n || 0).padStart(6, '0');
  const dayKey = (d) => String(d || '').slice(0, 10);

  function dataLine(d) {
    if (!d) return '';
    return Object.entries(d).filter(([k, v]) => DATA_LBL[k] && v !== '' && v != null)
      .map(([k, v]) => `${DATA_LBL[k]}: <b class="ltr">${esc(v)}</b>`).join(' &nbsp;•&nbsp; ');
  }
  function dxHtml(v) {
    const c = exam(v);
    if (c && Array.isArray(c.dx) && c.dx.length) {
      return c.dx.map((d) => `<div>${B.eyeTag(d.eye)}<b class="ltr">${esc(d.name)}</b>${d.code ? ` <span class="muted ltr">[${esc(d.code)}]</span>` : ''}${d.status === 'provisional' ? ' <span class="muted">(مبدئي)</span>' : ''}</div>`).join('');
    }
    return v.Diagnosis ? B.lines(v.Diagnosis) : '';
  }
  function fuText(v) {
    const c = exam(v);
    return c && c.fu && c.fu.n ? `المتابعة بعد ${esc(c.fu.n)} ${esc(c.fu.unit || '')}${c.fu.note ? ' — ' + esc(c.fu.note) : ''}` : '';
  }
  function meds(list) {
    return `<div class="rx">℞</div>${list.map((m, i) => `<div class="item"><span class="n">${i + 1}</span><div class="t">
      <div class="en">${esc(m.name)}</div>
      <div class="d">${B.eyeTag(m.eye)}${esc(m.dose || '')}${m.dur ? ' — لمدة ' + esc(m.dur) : ''}</div>
      ${m.inst ? `<div class="d">${esc(m.inst)}</div>` : ''}</div></div>`).join('')}`;
  }
  function refTable(r) {
    if (!r) return '';
    const K = ['SPH', 'CYL', 'AXIS', 'ADD', 'VA'];
    const row = (eye, label, cls) => `<tr><th class="${cls}" style="text-align:start">${label}</th>${K.map((k) => `<td class="ltr" style="font-size:14px;font-weight:600">${esc((r[eye] || {})[k] || '—')}</td>`).join('')}</tr>`;
    return `<table><tr><th></th>${K.map((k) => `<th>${k}</th>`).join('')}</tr>${row('od', 'العين اليمنى OD', 'od')}${row('os', 'العين اليسرى OS', 'os')}</table>${r.ipd ? `<div style="margin-top:6px">IPD: <b class="ltr">${esc(r.ipd)} mm</b></div>` : ''}`;
  }

  // ------------------------------------------------------------------
  // Printing an old document again (same layout as the doctor screen)
  // ------------------------------------------------------------------
  function visitMeta(p, v, extra) {
    return B.patientPanel(p, [
      ['تاريخ الزيارة', B.fmtDate(v.VisitDate || v.CreatedAt)],
      ['العيادة', esc(v.Department || '—')],
      ['الطبيب', v.DoctorName ? esc(B.drName(v.DoctorName)) : '—', true],
      ...(extra || [])
    ]);
  }
  const sign = (v) => B.printEnd(v.DoctorName || '', 'الطبيب المعالج');
  const vNo = (v) => 'V-' + pad(v.VisitID);

  const PRINTS = {
    /** Full medical report of one visit */
    report(p, v) {
      const c = exam(v);
      B.print(`${B.letterhead('تقرير طبي', 'MEDICAL REPORT', { no: vNo(v) })}${visitMeta(p, v)}
        ${B.sec('الشكوى', v.Complaint ? B.lines(v.Complaint) : '')}
        ${B.sec(isReport(v) ? 'الإجراء' : 'الفحص', [v.ProcedureName ? `<div><b class="ltr">${esc(v.ProcedureName)}</b>${v.ProcedureEye && v.ProcedureEye !== 'لا ينطبق' ? ' — ' + B.eyeText(v.ProcedureEye) : ''}</div>` : '', v.Findings ? B.lines(v.Findings) : '', dataLine(v.ProcedureData) ? `<div>${dataLine(v.ProcedureData)}</div>` : ''].join(''))}
        ${B.sec('التشخيص', dxHtml(v))}
        ${B.sec('مقاس النظارة', v.Refraction ? refTable(v.Refraction) : '')}
        ${B.sec('العلاج', hasRx(v) ? meds(v.Prescription) : '')}
        ${B.sec('الخطة والمتابعة', [c && c.plan ? B.lines(c.plan) : '', fuText(v) ? `<div><b>${fuText(v)}</b></div>` : ''].join(''))}
        ${sign(v)}`, { title: 'تقرير طبي' });
    },
    rx(p, v) {
      const c = exam(v);
      B.print(`${B.letterhead('روشتة علاجية', 'PRESCRIPTION', { no: vNo(v) })}${visitMeta(p, v)}
        ${B.sec('التشخيص', dxHtml(v))}
        <section class="sec"><div class="sec-h">العلاج</div><div class="sec-b">${meds(v.Prescription)}</div></section>
        ${B.sec('تعليمات', [c && c.plan ? B.lines(c.plan) : '', fuText(v) ? `<div><b>${fuText(v)}</b></div>` : ''].join(''))}
        ${sign(v)}`, { title: 'روشتة' });
    },
    glasses(p, v) {
      B.print(`${B.letterhead('مقاس النظارة', 'SPECTACLE PRESCRIPTION', { no: vNo(v) })}${visitMeta(p, v)}
        ${B.sec('المقاسات', refTable(v.Refraction))}
        ${sign(v)}`, { title: 'مقاس النظارة' });
    },
    proc(p, v) {
      const [ar, en, lbl] = FORM_REPORT[formOf(v)] || ['تقرير إجراء', 'PROCEDURE REPORT', 'الإجراء'];
      const d = v.ProcedureData || {};
      const extra = [v.Anesthesia ? `<div>التخدير: <b>${esc(v.Anesthesia)}</b>${v.DurationMinutes ? ` — المدة: <b>${esc(v.DurationMinutes)} دقيقة</b>` : ''}</div>` : '',
        dataLine(d) ? `<div>${dataLine(d)}</div>` : ''].join('');
      B.print(`${B.letterhead(ar, en, { no: vNo(v) })}${visitMeta(p, v, [
          [lbl, `<span class="ltr">${esc(v.ProcedureName || '—')}</span>`, true],
          [B.isEyeDept(v.Department) ? 'العين' : 'الجهة', v.ProcedureEye && v.ProcedureEye !== 'لا ينطبق' ? B.eyeText(v.ProcedureEye) : '—'],
          ['الطبيب المحوِّل', d.referredBy ? esc(B.drName(d.referredBy)) : '—']])}
        ${B.sec('بيانات الإجراء', extra)}
        ${B.sec('التقرير', `<div style="font-size:13.5px">${B.lines(v.Findings || '—')}</div>`)}
        ${sign(v)}`, { title: ar });
    },
    order(p, o) {
      const t = ORDER_TYPES[o.OrderType] || { t: 'طلب', en: 'REQUEST', label: 'المطلوب', p: 'ORD' };
      const what = o.OrderType === 'doctor'
        ? `<div class="item"><span class="n">${B.icon('send')}</span><div class="t"><div class="big">${esc(o.ReferredDoctor ? B.drName(o.ReferredDoctor) : '—')}</div><div class="ar">${esc(o.TitleAr || o.TitleEn || '')}</div></div></div>`
        : `<div class="item"><span class="n">1</span><div class="t"><div class="en">${esc(o.TitleEn || '')}</div>${o.TitleAr ? `<div class="ar">${esc(o.TitleAr)}</div>` : ''}
            <div class="d">${o.Eye ? B.eyeText(o.Eye) : ''}${o.Anesthesia ? ` &nbsp;•&nbsp; التخدير: ${esc(o.Anesthesia)}` : ''}</div></div></div>`;
      B.print(`${B.letterhead(t.t, t.en, { no: `${t.p}-${pad(o.OrderID)}` })}${B.patientPanel(p, [
          ['تاريخ الطلب', B.fmtDate(o.CreatedAt)], ['الطبيب الطالب', o.CreatedBy ? esc(B.drName(o.CreatedBy)) : '—', true]])}
        ${B.sec(t.label, what)}
        ${B.sec('التشخيص', o.Diagnosis ? B.lines(o.Diagnosis) : '')}
        ${B.sec(o.OrderType === 'doctor' ? 'الرسالة' : 'ملاحظات للقسم', o.Details ? B.lines(o.Details) : '')}
        ${B.printEnd(o.CreatedBy || '', 'الطبيب الطالب')}`, { title: t.t });
    }
  };

  // ------------------------------------------------------------------
  // Cards
  // ------------------------------------------------------------------
  function visitCard(v) {
    const f = formOf(v), rep = isReport(v);
    const kind = rep ? ({ scans: 'فحص / أشعة', laser: 'جلسة ليزر', surgery: 'عملية' }[f] || 'إجراء') : (v.VisitType || 'كشف');
    const icon = rep ? ({ scans: 'scan', laser: 'zap', surgery: 'scalpel' }[f] || 'clipboard') : 'stethoscope';
    const dx = exam(v) && exam(v).dx && exam(v).dx.length ? exam(v).dx.map((d) => d.name).join('، ') : (v.Diagnosis || '');
    const btn = (k, ic, t) => `<button class="btn btn-sm" type="button" data-mf-print="${k}" data-id="${v.VisitID}">${B.icon(ic)}${t}</button>`;
    return `<article class="mf-item" data-kind="visit${rep ? ' report' : ''}${hasRx(v) ? ' rx' : ''}" data-dept="${esc(v.Department || '')}">
      <div class="mf-ic">${B.icon(icon)}</div>
      <div class="mf-main">
        <div class="mf-head"><b>${esc(kind)}</b><span class="chip">${esc(v.Department || 'العيادة')}</span>
          <span class="muted small">${B.fmtDate(v.VisitDate || v.CreatedAt)}${v.DoctorName ? ' • ' + esc(B.drName(v.DoctorName)) : ''}</span></div>
        ${v.ProcedureName ? `<div><b class="ltr">${esc(v.ProcedureName)}</b>${v.ProcedureEye && v.ProcedureEye !== 'لا ينطبق' ? ' — ' + esc(v.ProcedureEye) : ''}</div>` : ''}
        ${dx && !rep ? `<div><span class="muted">التشخيص:</span> ${esc(dx)}</div>` : ''}
        ${v.Complaint ? `<div class="small muted">الشكوى: ${esc(v.Complaint)}</div>` : ''}
        ${rep && v.Findings ? `<div class="small mf-clip">${esc(v.Findings)}</div>` : ''}
        ${hasRx(v) ? `<div class="small">${B.icon('pill')} ${v.Prescription.map((m) => esc(m.name)).join('، ')}</div>` : ''}
        <div class="mf-actions">
          ${btn('report', 'printer', 'تقرير طبي')}
          ${hasRx(v) ? btn('rx', 'pill', 'الروشتة') : ''}
          ${rep ? btn('proc', 'file', 'تقرير ' + ({ scans: 'الفحص', laser: 'الجلسة', surgery: 'العملية' }[f] || 'الإجراء')) : ''}
          ${v.Refraction ? btn('glasses', 'glasses', 'مقاس النظارة') : ''}
        </div>
      </div></article>`;
  }
  function orderCard(o) {
    const t = ORDER_TYPES[o.OrderType] || { t: o.OrderType || 'طلب' };
    return `<article class="mf-item" data-kind="order">
      <div class="mf-ic">${B.icon(o.OrderType === 'doctor' ? 'send' : o.OrderType === 'labs' ? 'flask' : 'clipboard')}</div>
      <div class="mf-main">
        <div class="mf-head"><b>${esc(t.t)}</b><span class="muted small">${B.fmtDate(o.CreatedAt)}${o.CreatedBy ? ' • ' + esc(B.drName(o.CreatedBy)) : ''}</span></div>
        <div><span class="ltr">${esc(o.TitleEn || o.ReferredDoctor || '')}</span>${o.TitleAr ? ` <span class="muted">${esc(o.TitleAr)}</span>` : ''}</div>
        <div class="mf-actions"><button class="btn btn-sm" type="button" data-mf-order="${o.OrderID}">${B.icon('printer')}طباعة الطلب</button></div>
      </div></article>`;
  }
  function fileCard(a) {
    const pdf = /pdf/i.test(a.MimeType || a.FileType || '');
    return `<article class="mf-item" data-kind="file">
      <div class="mf-ic">${B.icon(pdf ? 'file' : 'image')}</div>
      <div class="mf-main">
        <div class="mf-head"><b>${esc(a.Title || a.FileName || 'مرفق')}</b><span class="muted small">${B.fmtDate(a.CreatedDate)}${a.CreatedBy ? ' • ' + esc(a.CreatedBy) : ''}</span></div>
        <div class="mf-actions"><button class="btn btn-sm" type="button" data-mf-file="${a.AttachmentID}">${B.icon('eye')}عرض / طباعة</button></div>
      </div></article>`;
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------
  /** Renders the medical file of patient p into el. */
  async function render(el, p) {
    if (!el) return;
    if (!p) { el.innerHTML = `<div class="empty">${B.icon('search')}<div class="e-title">ابحث عن المريض أولاً</div><p>اكتب الاسم أو رقم الملف أو الموبايل في البحث فوق.</p></div>`; return; }
    el.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    const safe = (pr) => pr.then((r) => r, () => []);
    const [visits, orders, files] = await Promise.all([
      safe(B.q(B.db.from('Visits').select('*').eq('PatientID', p.PatientID).order('CreatedAt', { ascending: false }).limit(200))),
      safe(B.q(B.db.from('MedicalOrders').select('*').eq('PatientID', p.PatientID).order('CreatedAt', { ascending: false }).limit(200))),
      safe(B.files.list(p.PatientID))
    ]);
    const st = { p, visits, orders, files, filter: el._mfFilter || 'all', dept: '' };
    el._mf = st;

    const items = [
      ...visits.map((v) => ({ at: v.CreatedAt || v.VisitDate, html: visitCard(v) })),
      ...orders.map((o) => ({ at: o.CreatedAt, html: orderCard(o) })),
      ...files.map((a) => ({ at: a.CreatedDate, html: fileCard(a) }))
    ].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

    const reports = visits.filter(isReport).length, rxs = visits.filter(hasRx).length;
    const depts = [...new Set(visits.map((v) => v.Department).filter(Boolean))];
    const last = visits[0];
    const stat = (n, l) => `<div class="mf-stat"><b class="num">${n}</b><span>${l}</span></div>`;

    // group by day
    let html = '', day = '';
    items.forEach((it) => {
      const d = dayKey(it.at);
      if (d !== day) { html += `<div class="mf-day">${B.fmtDate(d)}</div>`; day = d; }
      html += it.html;
    });

    el.innerHTML = `
      <div class="mf-stats">
        ${stat(visits.length - reports, 'كشف واستشارة')}${stat(reports, 'تقرير وفحص')}${stat(rxs, 'روشتة')}${stat(orders.length, 'طلب وتحويل')}${stat(files.length, 'مرفق')}
        <div class="mf-stat wide"><span>آخر زيارة</span><b>${last ? `${B.fmtDate(last.VisitDate || last.CreatedAt)} — ${esc(last.Department || '')}` : 'لا يوجد'}</b></div>
      </div>
      <div class="mf-bar">
        <div class="seg" data-mf-filters>${FILTERS.map(([k, t, ic]) => `<button type="button" data-f="${k}" class="${k === st.filter ? 'active' : ''}">${B.icon(ic)}${t}</button>`).join('')}</div>
        ${depts.length > 1 ? `<select class="select" data-mf-dept aria-label="العيادة" style="width:auto"><option value="">كل العيادات</option>${depts.map((d) => `<option>${esc(d)}</option>`).join('')}</select>` : ''}
      </div>
      <div class="mf-list" data-mf-list>${items.length ? html : `<div class="empty">${B.icon('clipboard')}<div class="e-title">الملف الطبي فاضي</div><p>مفيش كشوفات أو تقارير أو مرفقات متسجلة للمريض ده لسه.</p></div>`}</div>`;
    applyFilter(el);

    if (!el._mfBound) {
      el._mfBound = true;
      el.addEventListener('click', (e) => {
        const s = el._mf; if (!s) return;
        const f = e.target.closest('[data-f]');
        if (f) { el._mfFilter = f.dataset.f; B.$$('[data-f]', el).forEach((b) => b.classList.toggle('active', b === f)); applyFilter(el); return; }
        const pb = e.target.closest('[data-mf-print]');
        if (pb) { const v = s.visits.find((x) => String(x.VisitID) === pb.dataset.id); if (v) PRINTS[pb.dataset.mfPrint](s.p, v); return; }
        const ob = e.target.closest('[data-mf-order]');
        if (ob) { const o = s.orders.find((x) => String(x.OrderID) === ob.dataset.mfOrder); if (o) PRINTS.order(s.p, o); return; }
        const fb = e.target.closest('[data-mf-file]');
        if (fb) { const a = s.files.find((x) => String(x.AttachmentID) === fb.dataset.mfFile); if (a) B.files.open(a); }
      });
      el.addEventListener('change', (e) => { if (e.target.matches('[data-mf-dept]')) applyFilter(el); });
    }
  }

  function applyFilter(el) {
    const f = el._mfFilter || 'all';
    const sel = el.querySelector('[data-mf-dept]'), dept = sel ? sel.value : '';
    const want = { all: null, visits: 'visit', rx: 'rx', reports: 'report', orders: 'order', files: 'file' }[f];
    let shown = 0;
    B.$$('.mf-item', el).forEach((it) => {
      const kinds = it.dataset.kind.split(' ');
      const ok = (!want || kinds.includes(want)) && (!dept || it.dataset.dept === dept);
      it.hidden = !ok; if (ok) shown++;
    });
    // hide day headers with nothing under them
    B.$$('.mf-day', el).forEach((h) => {
      let n = h.nextElementSibling, any = false;
      while (n && !n.classList.contains('mf-day')) { if (!n.hidden) any = true; n = n.nextElementSibling; }
      h.hidden = !any;
    });
    const list = el.querySelector('[data-mf-list]');
    let none = list && list.querySelector('.mf-none');
    if (list && !none) { none = document.createElement('div'); none.className = 'mf-none muted'; none.textContent = 'مفيش حاجة من النوع ده في ملف المريض.'; list.appendChild(none); }
    if (none) none.hidden = shown > 0 || !el._mf || !B.$$('.mf-item', el).length;
  }

  B.medfile = { render, print: PRINTS };
})();
