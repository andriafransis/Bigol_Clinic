/* ==========================================================================
   Begol — structured eye exam chart ("ملف الكشف")
   Sections on the side, per-eye findings with quick picks, and a live visit
   summary. Writes plain-text versions into the classic Complaint / Findings /
   Diagnosis fields so history, prints and templates keep working, and keeps
   the full structure in ProcedureData.exam.
   ========================================================================== */
(function () {
  'use strict';
  const root = document.getElementById('chart');
  if (!root || !window.B) return;
  const B = window.B, esc = B.esc;

  /* ---------------- clinical pick lists ---------------- */
  const L = {
    complaints: ['Blurred vision (distance)', 'Blurred vision (near)', 'Redness', 'Itching', 'Tearing', 'Eye pain', 'Foreign body sensation',
      'Photophobia', 'Discharge', 'Floaters', 'Flashes', 'Double vision', 'Headache', 'Dry eye sensation', 'Eyelid swelling', 'Squint',
      'Sudden loss of vision', 'Glasses check', 'Routine follow-up', 'Post-operative follow-up'],
    medical: ['Diabetes', 'Hypertension', 'Cardiac disease', 'Asthma', 'Thyroid disease', 'Renal disease', 'Pregnancy',
      'On anticoagulants', 'On steroids', 'Drug allergy'],
    ocular: ['Wears glasses', 'Contact lenses', 'Previous cataract surgery', 'LASIK / PRK', 'Glaucoma on treatment', 'Previous retinal laser',
      'Intravitreal injections', 'Amblyopia', 'Eye trauma', 'Previous squint surgery'],
    family: ['Glaucoma', 'Keratoconus', 'Retinal dystrophy', 'Squint', 'Diabetes', 'High myopia'],
    ant: ['Clear cornea', 'Deep & quiet AC', 'Cataract NS +1', 'Cataract NS +2', 'Cataract NS +3', 'Cortical cataract', 'PSC', 'Pseudophakia (PCIOL)',
      'Aphakia', 'PCO', 'Corneal opacity', 'Keratoconus', 'Pterygium', 'Pinguecula', 'Conjunctival injection', 'Papillae', 'Follicles',
      'SPK', 'Corneal ulcer', 'Shallow AC', 'AC cells / flare', 'KPs', 'Low TBUT', 'Arcus senilis'],
    post: ['Normal fundus', 'C/D 0.3', 'C/D 0.5', 'C/D 0.7', 'C/D 0.9', 'Glaucomatous cupping', 'Mild NPDR', 'Moderate NPDR', 'Severe NPDR', 'PDR',
      'DME', 'Dry AMD', 'Wet AMD', 'Drusen', 'Retinal detachment', 'Retinal tear', 'BRVO', 'CRVO', 'Vitreous hemorrhage', 'PVD',
      'Myopic fundus', 'Disc edema', 'Laser scars', 'Hypertensive retinopathy'],
    lids: ['Normal lids', 'Blepharitis', 'MGD', 'Chalazion', 'Stye', 'Ptosis', 'Entropion', 'Ectropion', 'Trichiasis', 'Dermatochalasis',
      'NLD obstruction', 'Lid mass'],
    pupil: ['RRR (normal pupil)', 'RAPD', 'Anisocoria', 'Sluggish reaction', 'Full EOM', 'Orthophoria', 'Esotropia', 'Exotropia', 'Hypertropia',
      'Nystagmus', 'Limited abduction', 'Limited adduction'],
    dx: ['Myopia', 'Hyperopia', 'Astigmatism', 'Presbyopia', 'Cataract', 'POAG', 'Angle-closure glaucoma', 'Glaucoma suspect',
      'Diabetic retinopathy', 'DME', 'AMD', 'Dry eye disease', 'Allergic conjunctivitis', 'Bacterial conjunctivitis', 'Viral conjunctivitis',
      'Keratoconus', 'Pterygium', 'Blepharitis', 'Chalazion', 'Uveitis', 'Retinal detachment', 'Retinal vein occlusion', 'Strabismus',
      'Amblyopia', 'PCO', 'Normal eye examination']
  };
  const EYES = [['OD', 'يمين'], ['OS', 'شمال'], ['OU', 'الاتنين']];
  const UNITS = ['يوم', 'أسبوع', 'شهر', 'سنة'];

  /* ---------------- sections ---------------- */
  const SECTIONS = [
    { group: 'التاريخ المرضي', items: [
      { id: 'cc', label: 'الشكوى', icon: 'user' },
      { id: 'hx', label: 'التاريخ المرضي', icon: 'clock' }
    ] },
    { group: 'الفحص', items: [
      { id: 'va', label: 'الإبصار والنظارة', icon: 'glasses' },
      { id: 'ant', label: 'القطاع الأمامي', icon: 'eye', eyes: true, list: 'ant', normal: 'Anterior segment normal', title: 'Anterior segment' },
      { id: 'post', label: 'قاع العين', icon: 'scan', eyes: true, list: 'post', normal: 'Fundus normal', title: 'Fundus' },
      { id: 'lids', label: 'الجفون والقنوات', icon: 'eye', eyes: true, list: 'lids', normal: 'Lids normal', title: 'Lids / adnexa' },
      { id: 'pupil', label: 'الحدقة والعضلات', icon: 'activity', eyes: true, list: 'pupil', normal: 'Pupil & motility normal', title: 'Pupil / motility' },
      { id: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
    ] },
    { group: 'الخطة', items: [
      { id: 'dx', label: 'التشخيص', icon: 'stethoscope' },
      { id: 'rx', label: 'الروشتة', icon: 'pill' },
      { id: 'plan', label: 'الخطة والمتابعة', icon: 'calendar' }
    ] }
  ];
  const EYE_SECTIONS = SECTIONS.flatMap((g) => g.items).filter((s) => s.eyes);

  /* ---------------- state ---------------- */
  const blankEye = () => ({ normal: false, items: [], note: '' });
  function blank() {
    const c = { complaints: [], hx: { medical: [], ocular: [], family: [], allergy: '', note: '' }, dx: [], dxNote: '', notes: '',
      fu: { n: '', unit: 'أسبوع', note: '' }, plan: '' };
    EYE_SECTIONS.forEach((s) => { c[s.id] = { od: blankEye(), os: blankEye() }; });
    return c;
  }
  let chart = blank();
  let current = 'cc';

  /* ---------------- layout ---------------- */
  root.innerHTML = `
    <nav class="chart-nav" id="chartNav" aria-label="أقسام الكشف">${SECTIONS.map((g) => `
      <div class="chart-nav-group"><div class="chart-nav-label">${g.group}</div>
        ${g.items.map((s) => `<button type="button" data-sec="${s.id}">${B.icon(s.icon)}<span>${s.label}</span><i class="chart-dot"></i></button>`).join('')}
      </div>`).join('')}
    </nav>
    <div class="chart-main" id="chartMain">${SECTIONS.flatMap((g) => g.items).map((s) => `<section class="chart-sec" data-pane-sec="${s.id}" hidden></section>`).join('')}</div>
    <aside class="chart-sum" id="chartSum" aria-live="polite"></aside>`;

  const pane = (id) => root.querySelector(`[data-pane-sec="${id}"]`);
  const head = (title, sub, extra) => `<div class="chart-head"><div><h3>${title}</h3>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>${extra || ''}</div>`;
  const datalist = (id, items) => `<datalist id="${id}">${items.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const quick = (list, key, max) => `<div class="chip-picks">${L[list].slice(0, max || 12).map((v) => `<button type="button" class="pick" data-pick="${key}" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>`;

  // Complaint
  pane('cc').innerHTML = head('الشكوى', 'اختار من الشكاوى الشائعة أو اكتب شكوى، وحدد العين والمدة.') + `
    <form class="chart-add" data-add="cc" autocomplete="off">
      <input class="input" name="name" list="dlCC" placeholder="مثال: Blurred vision" required>
      <div class="seg sm" data-eye-pick>${EYES.map(([v, l], i) => `<button type="button" data-eye="${v}" class="${i === 2 ? 'active' : ''}">${v}<small>${l}</small></button>`).join('')}</div>
      <input class="input dur" name="dur" inputmode="numeric" placeholder="المدة">
      <select class="select unit" name="unit">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select>
      <button class="btn btn-primary" type="submit">${B.icon('plus')}إضافة</button>
    </form>${datalist('dlCC', L.complaints)}
    ${quick('complaints', 'cc', 14)}
    <div class="chart-list" data-list="cc"></div>`;

  // History
  const hxBlock = (key, title) => `<div class="chart-block"><div class="chart-block-title">${title}</div>
    <div class="chip-picks">${L[key].map((v) => `<button type="button" class="pick toggle" data-hx="${key}" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>
    <input class="input" data-hx-free="${key}" placeholder="حاجة تانية؟ اكتبها واضغط Enter"></div>`;
  pane('hx').innerHTML = head('التاريخ المرضي', 'دوس على اللي ينطبق على المريض.')
    + hxBlock('medical', 'أمراض عامة') + hxBlock('ocular', 'تاريخ العين') + hxBlock('family', 'تاريخ عائلي') + `
    <div class="grid g-2"><div class="field"><label>حساسية من أدوية</label><input class="input" data-bind="hx.allergy" placeholder="مثال: Sulfa"></div>
    <div class="field"><label>ملاحظات</label><input class="input" data-bind="hx.note"></div></div>`;

  // Vision / refraction: the existing refraction panel moves in here
  pane('va').innerHTML = head('الإبصار والنظارة', 'حدة الإبصار، المقاسات، وضغط العين لكل عين.') + '<div data-slot="ref"></div>';

  // Per-eye sections
  EYE_SECTIONS.forEach((s) => {
    const col = (eye) => `<div class="eye-col ${eye}">
      <div class="eye-col-head"><span class="chip chip-${eye}">${eye.toUpperCase()}</span>${eye === 'od' ? 'العين اليمنى' : 'العين اليسرى'}
        <label class="switch-mini"><input type="checkbox" data-normal="${s.id}" data-eye="${eye}"><span>طبيعي</span></label></div>
      <form class="chart-add mini" data-add-eye="${s.id}" data-eye="${eye}" autocomplete="off">
        <input class="input" name="name" list="dl_${s.id}" placeholder="ابحث أو اكتب علامة"><button class="btn btn-sm" type="submit">${B.icon('plus')}</button></form>
      <div class="chip-picks">${L[s.list].slice(0, 10).map((v) => `<button type="button" class="pick" data-eyepick="${s.id}" data-eye="${eye}" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>
      <div class="chart-tags" data-tags="${s.id}" data-eye="${eye}"></div>
      <input class="input" data-eyenote="${s.id}" data-eye="${eye}" placeholder="ملاحظة على العين ${eye === 'od' ? 'اليمنى' : 'اليسرى'}">
    </div>`;
    pane(s.id).innerHTML = head(s.label, s.title,
      `<div class="row" style="gap:6px"><button type="button" class="btn btn-sm btn-ghost" data-copy="${s.id}" data-from="od">نسخ اليمين ← الشمال</button>
       <button type="button" class="btn btn-sm btn-ghost" data-both-normal="${s.id}">${B.icon('check')}الاتنين طبيعي</button></div>`)
      + `<div class="eye-cols">${col('od')}${col('os')}</div>${datalist('dl_' + s.id, L[s.list])}`;
  });

  pane('notes').innerHTML = head('ملاحظات الفحص', 'أي حاجة مش موجودة في الأقسام.') + '<textarea class="textarea" data-bind="notes" rows="6" placeholder="ملاحظات عامة على الفحص"></textarea>';

  // Diagnosis
  pane('dx').innerHTML = head('التشخيص', 'ممكن أكتر من تشخيص، لكل واحد العين ودرجة التأكد.') + `
    <form class="chart-add" data-add="dx" autocomplete="off">
      <input class="input" name="name" list="dlDX" placeholder="مثال: Cataract" required>
      <div class="seg sm" data-eye-pick>${EYES.map(([v, l], i) => `<button type="button" data-eye="${v}" class="${i === 2 ? 'active' : ''}">${v}<small>${l}</small></button>`).join('')}</div>
      <div class="seg sm" data-status-pick><button type="button" data-status="final" class="active">نهائي</button><button type="button" data-status="provisional">مبدئي</button></div>
      <button class="btn btn-primary" type="submit">${B.icon('plus')}إضافة</button>
    </form>${datalist('dlDX', L.dx)}
    ${quick('dx', 'dx', 14)}
    <div class="chart-list" data-list="dx"></div>
    <div class="field" style="margin-top:12px"><label>تعليق على التشخيص</label><input class="input" data-bind="dxNote"></div>`;

  pane('rx').innerHTML = head('الروشتة', 'الأدوية والقطرات.') + '<div data-slot="rx"></div>';

  pane('plan').innerHTML = head('الخطة والمتابعة', 'ميعاد المتابعة والتعليمات. طلب الفحوصات والتحويل من الأزرار اللي فوق.') + `
    <div class="grid g-3" style="align-items:end">
      <div class="field"><label>المتابعة بعد</label><input class="input" data-bind="fu.n" inputmode="numeric" placeholder="2"></div>
      <div class="field"><label>&nbsp;</label><select class="select" data-bind="fu.unit">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select></div>
      <div class="field"><label>سبب المتابعة</label><input class="input" data-bind="fu.note" placeholder="مثال: قياس الضغط"></div>
    </div>
    <div class="chip-picks" style="margin-top:10px">${['أسبوع', 'أسبوعين', 'شهر', '3 شهور', '6 شهور', 'سنة'].map((v) => `<button type="button" class="pick" data-fu="${v}">${v}</button>`).join('')}</div>
    <div class="field" style="margin-top:12px"><label>خطة العلاج / تعليمات للمريض</label><textarea class="textarea" data-bind="plan" rows="4"></textarea></div>`;

  /* ---------------- move the existing panels into their sections ---------------- */
  const mount = (slot, id) => { const el = document.getElementById(id); const s = root.querySelector(`[data-slot="${slot}"]`); if (el && s) s.appendChild(el); };
  mount('ref', 'refPanel');
  mount('rx', 'rxPanel');

  /* ---------------- rendering ---------------- */
  const get = (path) => path.split('.').reduce((o, k) => (o ? o[k] : undefined), chart);
  const set = (path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], chart)[last] = v; };

  function show(id) {
    current = id;
    root.querySelectorAll('[data-pane-sec]').forEach((p) => (p.hidden = p.dataset.paneSec !== id));
    root.querySelectorAll('#chartNav [data-sec]').forEach((b) => b.classList.toggle('active', b.dataset.sec === id));
  }
  root.querySelector('#chartNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]'); if (b) show(b.dataset.sec);
  });

  const eyeChip = (e) => `<span class="chip chip-${String(e).toLowerCase() === 'ou' ? 'ou' : String(e).toLowerCase()}">${esc(e)}</span>`;
  function renderLists() {
    root.querySelector('[data-list="cc"]').innerHTML = chart.complaints.map((c, i) => `<div class="chart-row">${eyeChip(c.eye)}<b class="ltr">${esc(c.name)}</b>
      <span class="muted">${c.dur ? esc(c.dur + ' ' + c.unit) : ''}</span><button type="button" class="btn-icon" data-del="cc" data-i="${i}" aria-label="حذف">${B.icon('x')}</button></div>`).join('')
      || '<div class="muted small">لسه مفيش شكوى.</div>';
    root.querySelector('[data-list="dx"]').innerHTML = chart.dx.map((d, i) => `<div class="chart-row">${eyeChip(d.eye)}<b class="ltr">${esc(d.name)}</b>
      <span class="chip ${d.status === 'final' ? 'chip-green' : 'chip-amber'}">${d.status === 'final' ? 'نهائي' : 'مبدئي'}</span>
      <button type="button" class="btn-icon" data-del="dx" data-i="${i}" aria-label="حذف">${B.icon('x')}</button></div>`).join('')
      || '<div class="muted small">لسه مفيش تشخيص.</div>';
    ['medical', 'ocular', 'family'].forEach((k) => {
      root.querySelectorAll(`[data-hx="${k}"]`).forEach((b) => b.classList.toggle('on', chart.hx[k].includes(b.dataset.val)));
      // free entries not in the list
      const box = root.querySelector(`[data-hx-free="${k}"]`).previousElementSibling;
      box.querySelectorAll('.pick.extra').forEach((x) => x.remove());
      chart.hx[k].filter((v) => !L[k].includes(v)).forEach((v) => box.insertAdjacentHTML('beforeend', `<button type="button" class="pick toggle on extra" data-hx="${k}" data-val="${esc(v)}">${esc(v)}</button>`));
    });
    EYE_SECTIONS.forEach((s) => ['od', 'os'].forEach((eye) => {
      const d = chart[s.id][eye];
      root.querySelector(`[data-normal="${s.id}"][data-eye="${eye}"]`).checked = d.normal;
      root.querySelector(`[data-tags="${s.id}"][data-eye="${eye}"]`).innerHTML = d.items.map((v, i) =>
        `<span class="tag">${esc(v)}<button type="button" data-untag="${s.id}" data-eye="${eye}" data-i="${i}" aria-label="حذف">${B.icon('x')}</button></span>`).join('')
        || (d.normal ? `<span class="tag ok">${esc(s.normal)}</span>` : '');
      root.querySelectorAll(`[data-eyepick="${s.id}"][data-eye="${eye}"]`).forEach((b) => b.classList.toggle('on', d.items.includes(b.dataset.val)));
      const note = root.querySelector(`[data-eyenote="${s.id}"][data-eye="${eye}"]`);
      if (document.activeElement !== note) note.value = d.note;
    }));
    root.querySelectorAll('[data-bind]').forEach((el) => { if (document.activeElement !== el) el.value = get(el.dataset.bind) ?? ''; });
  }

  function filled(id) {
    if (id === 'cc') return chart.complaints.length > 0;
    if (id === 'hx') return ['medical', 'ocular', 'family'].some((k) => chart.hx[k].length) || !!(chart.hx.allergy || chart.hx.note);
    if (id === 'va') return !!refText();
    if (id === 'notes') return !!chart.notes.trim();
    if (id === 'dx') return chart.dx.length > 0;
    if (id === 'rx') return /^[1-9]/.test(((document.getElementById('medsCount') || {}).textContent || '').trim());
    if (id === 'plan') return !!(chart.fu.n || chart.plan.trim());
    const s = chart[id]; return !!s && ['od', 'os'].some((e) => s[e].normal || s[e].items.length || s[e].note);
  }

  /* ---------------- text versions ---------------- */
  function refText() {
    const v = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const eye = (e) => {
      const parts = [];
      if (v(e + '_VA')) parts.push('VA ' + v(e + '_VA'));
      if (v(e + '_SPH') || v(e + '_CYL')) parts.push(`${v(e + '_SPH') || '0.00'} / ${v(e + '_CYL') || '0.00'} × ${v(e + '_AXIS') || '0'}`);
      if (v(e + '_IOP')) parts.push('IOP ' + v(e + '_IOP'));
      return parts.join(' • ');
    };
    const od = eye('od'), os = eye('os');
    return od || os ? { od, os } : null;
  }
  const eyeLine = (s) => {
    const fmt = (d) => (d.items.length ? d.items.join(', ') : (d.normal ? 'normal' : '')) + (d.note ? (d.items.length || d.normal ? ' — ' : '') + d.note : '');
    const od = fmt(chart[s.id].od), os = fmt(chart[s.id].os);
    if (!od && !os) return '';
    if (od && od === os) return `${s.title} — OU: ${od}`;
    return `${s.title} — ${od ? 'OD: ' + od : ''}${od && os ? ' | ' : ''}${os ? 'OS: ' + os : ''}`;
  };
  function compile() {
    const cc = chart.complaints.map((c) => `${c.name} (${c.eye})${c.dur ? ' — ' + c.dur + ' ' + c.unit : ''}`).join('; ');
    const hx = [];
    if (chart.hx.medical.length) hx.push('PMH: ' + chart.hx.medical.join(', '));
    if (chart.hx.ocular.length) hx.push('Ocular Hx: ' + chart.hx.ocular.join(', '));
    if (chart.hx.family.length) hx.push('FHx: ' + chart.hx.family.join(', '));
    if (chart.hx.allergy) hx.push('Allergy: ' + chart.hx.allergy);
    if (chart.hx.note) hx.push(chart.hx.note);
    const complaint = [cc, hx.join(' | ')].filter(Boolean).join('\n');
    const findings = [...EYE_SECTIONS.map(eyeLine), chart.notes.trim()].filter(Boolean).join('\n');
    const dx = chart.dx.map((d) => `${d.name} — ${d.eye}${d.status === 'provisional' ? ' (provisional)' : ''}`).join('; ')
      + (chart.dxNote ? (chart.dx.length ? '\n' : '') + chart.dxNote : '');
    return { complaint, findings, dx };
  }

  /* ---------------- summary ---------------- */
  function renderSummary() {
    const t = compile(), r = refText();
    const block = (title, body, sec) => body ? `<div class="sum-block"><button type="button" class="sum-title" data-goto="${sec}">${title}</button><div class="sum-body">${body}</div></div>` : '';
    const cc = chart.complaints.map((c) => `<div>${eyeChip(c.eye)} <span class="ltr">${esc(c.name)}</span>${c.dur ? ` <span class="muted">${esc(c.dur + ' ' + c.unit)}</span>` : ''}</div>`).join('');
    const hxAll = [...chart.hx.medical, ...chart.hx.ocular.map((x) => x), ...chart.hx.family.map((x) => 'FHx: ' + x)];
    const exam = EYE_SECTIONS.map((s) => {
      const d = chart[s.id];
      const f = (e) => (e.items.length ? e.items.join('، ') : (e.normal ? 'طبيعي' : '—')) + (e.note ? ` (${e.note})` : '');
      if (!['od', 'os'].some((e) => d[e].normal || d[e].items.length || d[e].note)) return '';
      return `<div class="sum-eye"><div class="muted small">${s.label}</div><div class="sum-od ltr">${esc(f(d.od))}</div><div class="sum-os ltr">${esc(f(d.os))}</div></div>`;
    }).join('');
    const meds = (document.getElementById('medsCount') || {}).textContent || '';
    const html = [
      block('الشكوى', cc, 'cc'),
      block('التاريخ المرضي', hxAll.length || chart.hx.allergy ? esc(hxAll.join('، ')) + (chart.hx.allergy ? `<div class="chip chip-red" style="margin-top:4px">حساسية: ${esc(chart.hx.allergy)}</div>` : '') : '', 'hx'),
      block('الإبصار', r ? `<div class="sum-eye"><div class="sum-od ltr">${esc(r.od || '—')}</div><div class="sum-os ltr">${esc(r.os || '—')}</div></div>` : '', 'va'),
      block('الفحص', exam + (chart.notes ? `<div class="small">${esc(chart.notes)}</div>` : ''), 'ant'),
      block('التشخيص', chart.dx.map((d) => `<div>${eyeChip(d.eye)} <b class="ltr">${esc(d.name)}</b>${d.status === 'provisional' ? ' <span class="muted small">مبدئي</span>' : ''}</div>`).join(''), 'dx'),
      block('الروشتة', /^[1-9]/.test(meds) ? esc(meds) : '', 'rx'),
      block('المتابعة', chart.fu.n ? `بعد ${esc(chart.fu.n)} ${esc(chart.fu.unit)}${chart.fu.note ? ' — ' + esc(chart.fu.note) : ''}` : '', 'plan')
    ].join('');
    root.querySelector('#chartSum').innerHTML = `<div class="sum-head">${B.icon('file')}ملخص الكشف</div>${html || '<div class="muted small" style="padding:14px">الملخص بيتكتب لوحده وإنت بتملى الأقسام.</div>'}
      <div class="sum-legend"><span class="sum-od">OD يمين</span><span class="sum-os">OS شمال</span></div>`;
    root.querySelectorAll('#chartNav [data-sec]').forEach((b) => b.classList.toggle('done', filled(b.dataset.sec)));
    return t;
  }
  root.querySelector('#chartSum').addEventListener('click', (e) => { const b = e.target.closest('[data-goto]'); if (b) show(b.dataset.goto); });

  /* ---------------- sync to classic fields ---------------- */
  let syncing = false;
  function sync(silent) {
    renderLists();
    const t = renderSummary();
    syncing = true;
    const put = (id, v) => { const el = document.getElementById(id); if (el && el.value !== v) el.value = v; };
    put('txtComplaint', t.complaint); put('txtFindings', t.findings); put('txtDiagnosis', t.dx);
    put('chartJson', JSON.stringify(chart));
    syncing = false;
    if (!silent) document.getElementById('examForms').dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------------- interactions ---------------- */
  function pickedEye(form) { const b = form.querySelector('[data-eye-pick] .active'); return b ? b.dataset.eye : 'OU'; }
  root.addEventListener('click', (e) => {
    const t = e.target;
    const seg = t.closest('[data-eye-pick] button, [data-status-pick] button');
    if (seg) { seg.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === seg)); return; }
    const pk = t.closest('[data-pick]');
    if (pk) {
      const form = root.querySelector(`[data-add="${pk.dataset.pick}"]`);
      if (pk.dataset.pick === 'cc') chart.complaints.push({ name: pk.dataset.val, eye: pickedEye(form), dur: form.dur.value.trim(), unit: form.unit.value });
      else chart.dx.push({ name: pk.dataset.val, eye: pickedEye(form), status: (form.querySelector('[data-status-pick] .active') || {}).dataset.status || 'final' });
      return sync();
    }
    const hx = t.closest('[data-hx]');
    if (hx) { const a = chart.hx[hx.dataset.hx], v = hx.dataset.val; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); return sync(); }
    const ep = t.closest('[data-eyepick]');
    if (ep) {
      const d = chart[ep.dataset.eyepick][ep.dataset.eye], v = ep.dataset.val, i = d.items.indexOf(v);
      if (i >= 0) d.items.splice(i, 1); else { d.items.push(v); d.normal = false; }
      return sync();
    }
    const ut = t.closest('[data-untag]');
    if (ut) { chart[ut.dataset.untag][ut.dataset.eye].items.splice(+ut.dataset.i, 1); return sync(); }
    const del = t.closest('[data-del]');
    if (del) { (del.dataset.del === 'cc' ? chart.complaints : chart.dx).splice(+del.dataset.i, 1); return sync(); }
    const cp = t.closest('[data-copy]');
    if (cp) { const s = chart[cp.dataset.copy]; s.os = JSON.parse(JSON.stringify(s.od)); B.toast('اتنسخ فحص العين اليمنى للشمال', 'success'); return sync(); }
    const bn = t.closest('[data-both-normal]');
    if (bn) { const s = chart[bn.dataset.bothNormal]; ['od', 'os'].forEach((e2) => { s[e2].normal = true; s[e2].items = []; }); return sync(); }
    const fu = t.closest('[data-fu]');
    if (fu) {
      const m = { 'أسبوع': [1, 'أسبوع'], 'أسبوعين': [2, 'أسبوع'], 'شهر': [1, 'شهر'], '3 شهور': [3, 'شهر'], '6 شهور': [6, 'شهر'], 'سنة': [1, 'سنة'] }[fu.dataset.fu];
      chart.fu.n = String(m[0]); chart.fu.unit = m[1]; return sync();
    }
  });
  root.addEventListener('submit', (e) => {
    const f = e.target; e.preventDefault();
    const name = (f.name && f.name.value || '').trim();
    if (!name) return;
    if (f.dataset.add === 'cc') chart.complaints.push({ name, eye: pickedEye(f), dur: f.dur.value.trim(), unit: f.unit.value });
    else if (f.dataset.add === 'dx') chart.dx.push({ name, eye: pickedEye(f), status: (f.querySelector('[data-status-pick] .active') || {}).dataset.status || 'final' });
    else if (f.dataset.addEye) { const d = chart[f.dataset.addEye][f.dataset.eye]; if (!d.items.includes(name)) d.items.push(name); d.normal = false; }
    f.name.value = ''; if (f.dur) f.dur.value = '';
    sync();
    f.name.focus();
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.normal) { const d = chart[t.dataset.normal][t.dataset.eye]; d.normal = t.checked; if (t.checked) d.items = []; return sync(); }
    if (t.dataset.bind) { set(t.dataset.bind, t.value); return sync(); }
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (syncing) return;
    if (t.dataset.bind) { set(t.dataset.bind, t.value); renderSummary(); syncFields(); }
    else if (t.dataset.eyenote) { chart[t.dataset.eyenote][t.dataset.eye].note = t.value; renderSummary(); syncFields(); }
    else if (t.closest('#refPanel')) renderSummary();
  });
  root.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Enter' && t.dataset.hxFree) {
      e.preventDefault();
      const v = t.value.trim(); if (!v) return;
      if (!chart.hx[t.dataset.hxFree].includes(v)) chart.hx[t.dataset.hxFree].push(v);
      t.value = ''; sync();
    }
  });
  function syncFields() {
    const t = compile();
    const put = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    put('txtComplaint', t.complaint); put('txtFindings', t.findings); put('txtDiagnosis', t.dx);
    put('chartJson', JSON.stringify(chart));
  }
  // medicines are rendered by doctor.js — keep the summary in step
  const meds = document.getElementById('medsCount');
  if (meds) new MutationObserver(() => renderSummary()).observe(meds, { childList: true, characterData: true, subtree: true });

  /* ---------------- public API ---------------- */
  function normalize(d) {
    const c = blank();
    if (!d || typeof d !== 'object') return c;
    Object.keys(c).forEach((k) => {
      if (d[k] === undefined) return;
      if (c[k] && typeof c[k] === 'object' && !Array.isArray(c[k])) c[k] = Object.assign(c[k], JSON.parse(JSON.stringify(d[k])));
      else c[k] = JSON.parse(JSON.stringify(d[k]));
    });
    EYE_SECTIONS.forEach((s) => ['od', 'os'].forEach((e) => { c[s.id][e] = Object.assign(blankEye(), c[s.id][e] || {}); }));
    return c;
  }
  window.BegolChart = {
    get() { return JSON.parse(JSON.stringify(chart)); },
    isEmpty() { return JSON.stringify(chart) === JSON.stringify(blank()); },
    set(d) { chart = normalize(d); sync(true); },
    clear() { chart = blank(); sync(true); show('cc'); },
    /** Old visits saved as plain text: show the text in the notes so nothing is lost */
    fromText(v) {
      chart = blank();
      if (v.Complaint) chart.complaints.push({ name: v.Complaint, eye: 'OU', dur: '', unit: 'أسبوع' });
      if (v.Findings) chart.notes = v.Findings;
      if (v.Diagnosis) chart.dx.push({ name: v.Diagnosis, eye: 'OU', status: 'final' });
      sync(true);
    },
    loadFromHidden() {
      const el = document.getElementById('chartJson');
      try { const d = JSON.parse(el && el.value || 'null'); if (d) { chart = normalize(d); sync(true); } } catch (e) { /* ignore */ }
    },
    /** Template support: merge a stored chart into the current one */
    merge(d) {
      const n = normalize(d);
      chart.complaints.push(...n.complaints); chart.dx.push(...n.dx);
      ['medical', 'ocular', 'family'].forEach((k) => n.hx[k].forEach((v) => { if (!chart.hx[k].includes(v)) chart.hx[k].push(v); }));
      EYE_SECTIONS.forEach((s) => ['od', 'os'].forEach((e) => {
        const a = chart[s.id][e], b = n[s.id][e];
        b.items.forEach((v) => { if (!a.items.includes(v)) a.items.push(v); });
        a.normal = a.normal || (b.normal && !a.items.length); if (b.note) a.note = a.note ? a.note + ' ' + b.note : b.note;
      }));
      ['notes', 'plan', 'dxNote'].forEach((k) => { if (n[k]) chart[k] = chart[k] ? chart[k] + '\n' + n[k] : n[k]; });
      if (n.fu.n) chart.fu = n.fu;
      sync();
    },
    show,
    refresh: () => renderSummary()
  };

  show('cc');
  sync(true);
})();
