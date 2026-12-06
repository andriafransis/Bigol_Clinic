/* ==========================================================================
   Begol — structured exam chart ("ملف الكشف"), one chart per specialty.
   The sections come from js/specialties.js. The chart writes plain-text
   versions into the classic Complaint / Findings / Diagnosis fields (history,
   prints and templates keep working) and keeps the full structure in
   ProcedureData.exam.
   ========================================================================== */
(function () {
  'use strict';
  const root = document.getElementById('chart');
  if (!root || !window.B) return;
  const B = window.B, esc = B.esc;
  const PROFILES = window.BEGOL_SPECIALTIES || {};
  const UNITS = ['يوم', 'أسبوع', 'شهر', 'سنة'];
  const VITALS = {
    bp: { label: 'الضغط', unit: 'mmHg', ph: '120/80', type: 'text' }, pulse: { label: 'النبض', unit: '/min', ph: '80' },
    temp: { label: 'الحرارة', unit: '°C', ph: '37' }, rr: { label: 'التنفس', unit: '/min', ph: '16' }, spo2: { label: 'الأكسجين', unit: '%', ph: '98' },
    weight: { label: 'الوزن', unit: 'kg', ph: '70' }, height: { label: 'الطول', unit: 'cm', ph: '170' }, bmi: { label: 'مؤشر الكتلة BMI', unit: '', readonly: true },
    rbs: { label: 'سكر عشوائي', unit: 'mg/dL', ph: '110' }
  };

  let P = null, key = null, SECS = [], chart = null, current = 'cc';
  let DX_CAT = {}; // specialty → [{ n, code, ar }] from the database catalog
  const dxCatalog = () => [...(DX_CAT[key] || []), ...(DX_CAT.all || [])];
  const dxCode = (name) => { const r = dxCatalog().find((x) => x.n.toLowerCase() === String(name).toLowerCase()); return r ? r.code || '' : ''; };
  const secsOf = (t) => SECS.filter((s) => s.type === t);
  const sides = () => P.sides || null;
  const sideCodes = () => (sides() ? sides().codes : []);

  /* ---------------- state ---------------- */
  const blankSide = () => ({ normal: false, items: [], note: '' });
  function blank() {
    const c = { profile: key, complaints: [], hx: { allergy: '', note: '' }, vitals: {}, fields: {}, sec: {}, dx: [], dxNote: '', notes: '',
      fu: { n: '', unit: 'أسبوع', note: '' }, plan: '' };
    secsOf('hx').forEach((s) => (s.blocks || []).forEach((b) => { c.hx[b.key] = []; }));
    secsOf('fields').forEach((s) => { c.fields[s.id] = {}; });
    secsOf('sided').forEach((s) => { c.sec[s.id] = { od: blankSide(), os: blankSide() }; });
    secsOf('single').forEach((s) => { c.sec[s.id] = { one: blankSide() }; });
    return c;
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function normalize(d) {
    const c = blank();
    if (!d || typeof d !== 'object') return c;
    d = clone(d);
    // charts saved before profiles: eye sections at the top level
    if (!d.sec) { d.sec = {}; ['ant', 'post', 'lids', 'pupil'].forEach((k) => { if (d[k]) d.sec[k] = d[k]; }); }
    ['complaints', 'dx'].forEach((k) => { if (Array.isArray(d[k])) c[k] = d[k]; });
    ['dxNote', 'notes', 'plan'].forEach((k) => { if (typeof d[k] === 'string') c[k] = d[k]; });
    if (d.fu) Object.assign(c.fu, d.fu);
    if (d.vitals) Object.assign(c.vitals, d.vitals);
    if (d.hx) Object.keys(d.hx).forEach((k) => { c.hx[k] = Array.isArray(d.hx[k]) ? d.hx[k] : (d.hx[k] || (Array.isArray(c.hx[k]) ? [] : '')); });
    if (d.fields) Object.keys(d.fields).forEach((k) => { c.fields[k] = Object.assign(c.fields[k] || {}, d.fields[k]); });
    Object.keys(d.sec || {}).forEach((k) => {
      const t = c.sec[k] || {};
      Object.keys(d.sec[k]).forEach((s) => { t[s] = Object.assign(blankSide(), d.sec[k][s]); });
      c.sec[k] = t;
    });
    return c;
  }

  /* ---------------- building ---------------- */
  const hold = document.createElement('div'); hold.hidden = true; root.after(hold);
  function park() { ['refPanel', 'rxPanel'].forEach((id) => { const el = document.getElementById(id); if (el) hold.appendChild(el); }); }
  const head = (title, sub, extra) => `<div class="chart-head"><div><h3>${title}</h3>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>${extra || ''}</div>`;
  const datalist = (id, items) => `<datalist id="${id}">${(items || []).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const sidePick = () => (sides() ? `<div class="seg sm" data-eye-pick>${sideCodes().map((v, i) => `<button type="button" data-eye="${v}" class="${i === 2 ? 'active' : ''}">${v}<small>${
    ({ OD: 'يمين', OS: 'شمال', OU: 'الاتنين', R: 'يمين', L: 'شمال', B: 'الاتنين' })[v] || ''}</small></button>`).join('')}</div>` : '');

  function paneHtml(s) {
    switch (s.type) {
      case 'cc': return head('الشكوى', sides() ? `اختار من الشكاوى الشائعة أو اكتب شكوى، وحدد ${sides().word} والمدة.` : 'اختار من الشكاوى الشائعة أو اكتب شكوى، وحدد المدة.') + `
        <form class="chart-add" data-add="cc" autocomplete="off">
          <input class="input" name="name" list="dlCC" placeholder="اكتب الشكوى" required>${sidePick()}
          <input class="input dur" name="dur" inputmode="numeric" placeholder="المدة">
          <select class="select unit" name="unit">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select>
          <button class="btn btn-primary" type="submit">${B.icon('plus')}إضافة</button>
        </form>${datalist('dlCC', P.complaints)}
        <div class="chip-picks">${(P.complaints || []).slice(0, 16).map((v) => `<button type="button" class="pick" data-pick="cc" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>
        <div class="chart-list" data-list="cc"></div>`;
      case 'hx': return head('التاريخ المرضي', 'دوس على اللي ينطبق على المريض.') + (s.blocks || []).map((b) => `<div class="chart-block"><div class="chart-block-title">${b.title}</div>
          <div class="chip-picks" data-hx-box="${b.key}">${b.list.map((v) => `<button type="button" class="pick toggle" data-hx="${b.key}" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>
          <input class="input" data-hx-free="${b.key}" placeholder="حاجة تانية؟ اكتبها واضغط Enter"></div>`).join('') + `
        <div class="grid g-2"><div class="field"><label>حساسية من أدوية</label><input class="input" data-bind="hx.allergy" placeholder="مثال: Penicillin"></div>
        <div class="field"><label>ملاحظات</label><input class="input" data-bind="hx.note"></div></div>`;
      case 'va': return head('الإبصار والنظارة', 'حدة الإبصار، المقاسات، وضغط العين لكل عين.') + '<div data-slot="ref"></div>';
      case 'vitals': return head('العلامات الحيوية', 'مؤشر الكتلة بيتحسب لوحده من الوزن والطول.') + `<div class="vitals-grid">${(s.keys || []).map((k) => {
          const v = VITALS[k]; if (!v) return '';
          return `<div class="field vital"><label for="vt_${k}">${v.label}</label><div class="vital-in"><input class="input ltr" id="vt_${k}" data-vital="${k}" ${v.readonly ? 'readonly tabindex="-1"' : ''}
            inputmode="${v.type === 'text' ? 'text' : 'decimal'}" placeholder="${v.ph || ''}">${v.unit ? `<span>${v.unit}</span>` : ''}</div></div>`;
        }).join('')}</div><div class="small" data-bmi-note></div>`;
      case 'fields': return head(s.label, '') + `<div class="vitals-grid">${s.fields.map((f) => `<div class="field vital ${f.wide ? 'wide' : ''}"><label for="fd_${s.id}_${f.key}">${f.label}</label>
          <div class="vital-in"><input class="input ${f.type === 'text' || f.type === 'date' ? '' : 'ltr'}" id="fd_${s.id}_${f.key}" type="${f.type === 'date' ? 'date' : 'text'}"
            data-field="${s.id}" data-key="${f.key}" ${f.readonly ? 'readonly tabindex="-1"' : ''} inputmode="${f.type ? 'text' : 'decimal'}" placeholder="${esc(f.ph || '')}">${f.unit ? `<span>${f.unit}</span>` : ''}</div></div>`).join('')}</div>`;
      case 'sided': {
        const col = (side) => colHtml(s, side, side === 'od' ? sides().od : sides().os);
        return head(s.label, s.title, `<div class="row" style="gap:6px"><button type="button" class="btn btn-sm btn-ghost" data-copy="${s.id}">نسخ اليمين ← الشمال</button>
            <button type="button" class="btn btn-sm btn-ghost" data-both-normal="${s.id}">${B.icon('check')}الاتنين طبيعي</button></div>`)
          + `<div class="eye-cols">${col('od')}${col('os')}</div>${datalist('dl_' + s.id, s.list)}`;
      }
      case 'single': return head(s.label, s.title) + `<div class="eye-cols one">${colHtml(s, 'one', s.label)}</div>${datalist('dl_' + s.id, s.list)}`;
      case 'notes': return head('ملاحظات الفحص', 'أي حاجة مش موجودة في الأقسام.') + '<textarea class="textarea" data-bind="notes" rows="6" placeholder="ملاحظات عامة على الفحص"></textarea>';
      case 'dx': {
        const cat = dxCatalog();
        const names = cat.length ? cat.map((x) => x.n) : (s.list || []);
        const dl = cat.length ? `<datalist id="dlDX">${cat.map((x) => `<option value="${esc(x.n)}">${esc([x.code, x.ar].filter(Boolean).join(' — '))}</option>`).join('')}</datalist>` : datalist('dlDX', s.list);
        return head('التشخيص', cat.length ? 'ابحث بالاسم أو الكود، والكود بيتسجل مع التشخيص.' : 'ممكن أكتر من تشخيص، ولكل واحد درجة التأكد.') + `
        <form class="chart-add" data-add="dx" autocomplete="off">
          <input class="input" name="name" list="dlDX" placeholder="اكتب التشخيص" required>${sidePick()}
          <div class="seg sm" data-status-pick><button type="button" data-status="final" class="active">نهائي</button><button type="button" data-status="provisional">مبدئي</button></div>
          <button class="btn btn-primary" type="submit">${B.icon('plus')}إضافة</button>
        </form>${dl}
        <div class="chip-picks">${names.slice(0, 16).map((v) => `<button type="button" class="pick" data-pick="dx" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>
        <div class="chart-list" data-list="dx"></div>
        <div class="field" style="margin-top:12px"><label>تعليق على التشخيص</label><input class="input" data-bind="dxNote"></div>`;
      }
      case 'rx': return head('الروشتة', 'الأدوية والعلاج.') + '<div data-slot="rx"></div>';
      case 'plan': return head('الخطة والمتابعة', 'ميعاد المتابعة والتعليمات. طلب الفحوصات والتحويل من الأزرار اللي فوق.') + `
        <div class="grid g-3" style="align-items:end">
          <div class="field"><label>المتابعة بعد</label><input class="input" data-bind="fu.n" inputmode="numeric" placeholder="2"></div>
          <div class="field"><label>&nbsp;</label><select class="select" data-bind="fu.unit">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select></div>
          <div class="field"><label>سبب المتابعة</label><input class="input" data-bind="fu.note" placeholder="مثال: نتيجة التحاليل"></div>
        </div>
        <div class="chip-picks" style="margin-top:10px">${['أسبوع', 'أسبوعين', 'شهر', '3 شهور', '6 شهور', 'سنة'].map((v) => `<button type="button" class="pick" data-fu="${v}">${v}</button>`).join('')}</div>
        <div class="field" style="margin-top:12px"><label>خطة العلاج / تعليمات للمريض</label><textarea class="textarea" data-bind="plan" rows="4"></textarea></div>`;
      default: return '';
    }
  }
  function colHtml(s, side, title) {
    const cls = side === 'one' ? 'one' : side;
    return `<div class="eye-col ${cls}">
      <div class="eye-col-head">${side === 'one' ? '' : `<span class="chip chip-${side}">${side === 'od' ? sideCodes()[0] : sideCodes()[1]}</span>`}${esc(title)}
        ${s.normal ? `<label class="switch-mini"><input type="checkbox" data-normal="${s.id}" data-eye="${side}"><span>طبيعي</span></label>` : ''}</div>
      <form class="chart-add mini" data-add-eye="${s.id}" data-eye="${side}" autocomplete="off">
        <input class="input" name="name" list="dl_${s.id}" placeholder="ابحث أو اكتب"><button class="btn btn-sm" type="submit">${B.icon('plus')}</button></form>
      <div class="chip-picks">${(s.list || []).slice(0, side === 'one' ? 16 : 10).map((v) => `<button type="button" class="pick" data-eyepick="${s.id}" data-eye="${side}" data-val="${esc(v)}">${esc(v)}</button>`).join('')}</div>
      <div class="chart-tags" data-tags="${s.id}" data-eye="${side}"></div>
      <input class="input" data-eyenote="${s.id}" data-eye="${side}" placeholder="ملاحظة">
    </div>`;
  }

  function build(k) {
    park();
    key = PROFILES[k] ? k : 'eye';
    P = PROFILES[key];
    SECS = P.groups.flatMap((g) => g.items);
    root.dataset.profile = key;
    root.innerHTML = `
      <nav class="chart-nav" id="chartNav" aria-label="أقسام الكشف">${P.groups.map((g) => `
        <div class="chart-nav-group"><div class="chart-nav-label">${g.group}</div>
          ${g.items.map((s) => `<button type="button" data-sec="${s.id}">${B.icon(s.icon)}<span>${s.label}</span><i class="chart-dot"></i></button>`).join('')}
        </div>`).join('')}
      </nav>
      <div class="chart-main" id="chartMain">${SECS.map((s) => `<section class="chart-sec" data-pane-sec="${s.id}" hidden>${paneHtml(s)}</section>`).join('')}</div>
      <aside class="chart-sum" id="chartSum" aria-live="polite"></aside>`;
    const mount = (slot, id) => { const el = document.getElementById(id); const sl = root.querySelector(`[data-slot="${slot}"]`); if (el && sl) sl.appendChild(el); };
    mount('ref', 'refPanel');
    mount('rx', 'rxPanel');
    chart = blank();
    show('cc');
    sync(true);
  }

  /* ---------------- rendering ---------------- */
  const get = (path) => path.split('.').reduce((o, k2) => (o ? o[k2] : undefined), chart);
  const setPath = (path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k2) => o[k2], chart)[last] = v; };
  function show(id) {
    if (!SECS.some((s) => s.id === id)) id = SECS[0].id;
    current = id;
    root.querySelectorAll('[data-pane-sec]').forEach((p) => (p.hidden = p.dataset.paneSec !== id));
    root.querySelectorAll('#chartNav [data-sec]').forEach((b) => b.classList.toggle('active', b.dataset.sec === id));
  }
  const sideChip = (e) => {
    if (!e) return '';
    const k = String(e).toLowerCase();
    const cls = ['ou', 'b'].includes(k) ? 'ou' : ['od', 'r'].includes(k) ? 'od' : ['os', 'l'].includes(k) ? 'os' : '';
    return `<span class="chip ${cls ? 'chip-' + cls : ''}">${esc(e)}</span>`;
  };

  function renderLists() {
    const cc = root.querySelector('[data-list="cc"]');
    if (cc) cc.innerHTML = chart.complaints.map((c, i) => `<div class="chart-row">${sideChip(c.eye)}<b class="ltr">${esc(c.name)}</b>
      <span class="muted">${c.dur ? esc(c.dur + ' ' + c.unit) : ''}</span><button type="button" class="btn-icon" data-del="cc" data-i="${i}" aria-label="حذف">${B.icon('x')}</button></div>`).join('')
      || '<div class="muted small">لسه مفيش شكوى.</div>';
    const dx = root.querySelector('[data-list="dx"]');
    if (dx) dx.innerHTML = chart.dx.map((d, i) => `<div class="chart-row">${sideChip(d.eye)}<b class="ltr">${esc(d.name)}</b>${d.code ? `<span class="chip ltr">${esc(d.code)}</span>` : ''}
      <span class="chip ${d.status === 'final' ? 'chip-green' : 'chip-amber'}">${d.status === 'final' ? 'نهائي' : 'مبدئي'}</span>
      <button type="button" class="btn-icon" data-del="dx" data-i="${i}" aria-label="حذف">${B.icon('x')}</button></div>`).join('')
      || '<div class="muted small">لسه مفيش تشخيص.</div>';
    secsOf('hx').forEach((s) => (s.blocks || []).forEach((b) => {
      const box = root.querySelector(`[data-hx-box="${b.key}"]`); if (!box) return;
      const vals = chart.hx[b.key] || [];
      box.querySelectorAll('.pick.extra').forEach((x) => x.remove());
      box.querySelectorAll('[data-hx]').forEach((x) => x.classList.toggle('on', vals.includes(x.dataset.val)));
      vals.filter((v) => !b.list.includes(v)).forEach((v) => box.insertAdjacentHTML('beforeend', `<button type="button" class="pick toggle on extra" data-hx="${b.key}" data-val="${esc(v)}">${esc(v)}</button>`));
    }));
    [...secsOf('sided'), ...secsOf('single')].forEach((s) => Object.keys(chart.sec[s.id] || {}).forEach((side) => {
      const d = chart.sec[s.id][side];
      const nb = root.querySelector(`[data-normal="${s.id}"][data-eye="${side}"]`); if (nb) nb.checked = d.normal;
      const tags = root.querySelector(`[data-tags="${s.id}"][data-eye="${side}"]`);
      if (tags) tags.innerHTML = d.items.map((v, i) => `<span class="tag">${esc(v)}<button type="button" data-untag="${s.id}" data-eye="${side}" data-i="${i}" aria-label="حذف">${B.icon('x')}</button></span>`).join('')
        || (d.normal ? `<span class="tag ok">${esc(s.normal)}</span>` : '');
      root.querySelectorAll(`[data-eyepick="${s.id}"][data-eye="${side}"]`).forEach((b) => b.classList.toggle('on', d.items.includes(b.dataset.val)));
      const note = root.querySelector(`[data-eyenote="${s.id}"][data-eye="${side}"]`);
      if (note && document.activeElement !== note) note.value = d.note;
    }));
    root.querySelectorAll('[data-vital]').forEach((el) => { if (document.activeElement !== el) el.value = chart.vitals[el.dataset.vital] || ''; });
    root.querySelectorAll('[data-field]').forEach((el) => { if (document.activeElement !== el) el.value = (chart.fields[el.dataset.field] || {})[el.dataset.key] || ''; });
    root.querySelectorAll('[data-bind]').forEach((el) => { if (document.activeElement !== el) el.value = get(el.dataset.bind) ?? ''; });
  }

  /* ---------------- calculations ---------------- */
  function calc() {
    const v = chart.vitals;
    const w = parseFloat(v.weight), h = parseFloat(v.height);
    v.bmi = w > 0 && h > 0 ? (w / Math.pow(h / 100, 2)).toFixed(1) : '';
    const el = root.querySelector('#vt_bmi'); if (el) el.value = v.bmi;
    const note = root.querySelector('[data-bmi-note]');
    if (note) {
      const b = parseFloat(v.bmi);
      note.textContent = b ? (b < 18.5 ? 'نقص وزن' : b < 25 ? 'وزن طبيعي' : b < 30 ? 'زيادة وزن' : 'سمنة') : '';
    }
    secsOf('fields').filter((s) => s.calc === 'obstetric').forEach((s) => {
      const f = chart.fields[s.id] || {};
      if (f.lmp) {
        const lmp = new Date(f.lmp + 'T12:00:00');
        const days = Math.floor((Date.now() - lmp) / 864e5);
        if (days >= 0 && days < 320) {
          f.ga = `${Math.floor(days / 7)} أسبوع و ${days % 7} يوم`;
          const edd = new Date(lmp.getTime() + 280 * 864e5);
          f.edd = edd.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
        }
      } else { f.ga = ''; f.edd = ''; }
      ['ga', 'edd'].forEach((k2) => { const i = root.querySelector(`#fd_${s.id}_${k2}`); if (i) i.value = f[k2] || ''; });
    });
  }

  function filled(s) {
    switch (s.type) {
      case 'cc': return chart.complaints.length > 0;
      case 'hx': return Object.values(chart.hx).some((x) => (Array.isArray(x) ? x.length : !!x));
      case 'va': return !!refText();
      case 'vitals': return Object.entries(chart.vitals).some(([k, x]) => k !== 'bmi' && x);
      case 'fields': return Object.values(chart.fields[s.id] || {}).some(Boolean);
      case 'notes': return !!chart.notes.trim();
      case 'dx': return chart.dx.length > 0;
      case 'rx': return /^[1-9]/.test(((document.getElementById('medsCount') || {}).textContent || '').trim());
      case 'plan': return !!(chart.fu.n || chart.plan.trim());
      default: return Object.values(chart.sec[s.id] || {}).some((d) => d.normal || d.items.length || d.note);
    }
  }

  /* ---------------- text versions ---------------- */
  function refText() {
    if (key !== 'eye') return null;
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
  const fmtSide = (d) => (d.items.length ? d.items.join(', ') : (d.normal ? 'normal' : '')) + (d.note ? (d.items.length || d.normal ? ' — ' : '') + d.note : '');
  function secLine(s) {
    const d = chart.sec[s.id] || {};
    if (s.type === 'single') { const t = fmtSide(d.one || blankSide()); return t ? `${s.title}: ${t}` : ''; }
    const od = fmtSide(d.od || blankSide()), os = fmtSide(d.os || blankSide());
    if (!od && !os) return '';
    const [a, b, both] = sideCodes();
    if (od && od === os) return `${s.title} — ${both}: ${od}`;
    return `${s.title} — ${od ? a + ': ' + od : ''}${od && os ? ' | ' : ''}${os ? b + ': ' + os : ''}`;
  }
  function vitalsLine() {
    const ks = (secsOf('vitals')[0] || {}).keys || [];
    const parts = ks.filter((k) => chart.vitals[k]).map((k) => `${({ bp: 'BP', pulse: 'Pulse', temp: 'Temp', rr: 'RR', spo2: 'SpO2', weight: 'Wt', height: 'Ht', bmi: 'BMI', rbs: 'RBS' })[k]} ${chart.vitals[k]}${VITALS[k].unit && k !== 'bmi' ? ' ' + VITALS[k].unit : ''}`);
    return parts.length ? 'Vitals: ' + parts.join(', ') : '';
  }
  function fieldsLines() {
    return secsOf('fields').map((s) => {
      const f = chart.fields[s.id] || {};
      const parts = s.fields.filter((x) => f[x.key]).map((x) => `${x.label}: ${f[x.key]}${x.unit ? ' ' + x.unit : ''}`);
      return parts.length ? `${s.label} — ${parts.join('، ')}` : '';
    }).filter(Boolean);
  }
  function compile() {
    const cc = chart.complaints.map((c) => `${c.name}${c.eye ? ' (' + c.eye + ')' : ''}${c.dur ? ' — ' + c.dur + ' ' + c.unit : ''}`).join('; ');
    const hx = [];
    secsOf('hx').forEach((s) => (s.blocks || []).forEach((b) => { if ((chart.hx[b.key] || []).length) hx.push(`${b.title}: ${chart.hx[b.key].join(', ')}`); }));
    if (chart.hx.allergy) hx.push('Allergy: ' + chart.hx.allergy);
    if (chart.hx.note) hx.push(chart.hx.note);
    const complaint = [cc, hx.join(' | ')].filter(Boolean).join('\n');
    const findings = [vitalsLine(), ...fieldsLines(), ...[...SECS].filter((s) => s.type === 'sided' || s.type === 'single').map(secLine), chart.notes.trim()].filter(Boolean).join('\n');
    const dx = chart.dx.map((d) => `${d.name}${d.code ? ' [' + d.code + ']' : ''}${d.eye ? ' — ' + d.eye : ''}${d.status === 'provisional' ? ' (provisional)' : ''}`).join('; ')
      + (chart.dxNote ? (chart.dx.length ? '\n' : '') + chart.dxNote : '');
    return { complaint, findings, dx };
  }

  /* ---------------- summary ---------------- */
  function renderSummary() {
    const r = refText();
    const block = (title, body, sec) => body ? `<div class="sum-block"><button type="button" class="sum-title" data-goto="${sec}">${title}</button><div class="sum-body">${body}</div></div>` : '';
    const firstOf = (t) => (secsOf(t)[0] || {}).id;
    const cc = chart.complaints.map((c) => `<div>${sideChip(c.eye)} <span class="ltr">${esc(c.name)}</span>${c.dur ? ` <span class="muted">${esc(c.dur + ' ' + c.unit)}</span>` : ''}</div>`).join('');
    const hxAll = []; secsOf('hx').forEach((s) => (s.blocks || []).forEach((b) => hxAll.push(...(chart.hx[b.key] || []))));
    const vit = vitalsLine().replace(/^Vitals: /, '');
    const flds = fieldsLines();
    const exam = SECS.filter((s) => s.type === 'sided' || s.type === 'single').map((s) => {
      const d = chart.sec[s.id] || {};
      const f = (e) => (e.items.length ? e.items.join('، ') : (e.normal ? 'طبيعي' : '—')) + (e.note ? ` (${e.note})` : '');
      if (!Object.values(d).some((e) => e.normal || e.items.length || e.note)) return '';
      if (s.type === 'single') return `<div><span class="muted small">${s.label}:</span> <span class="ltr">${esc(f(d.one))}</span></div>`;
      return `<div class="sum-eye"><div class="muted small">${s.label}</div><div class="sum-od ltr">${esc(f(d.od))}</div><div class="sum-os ltr">${esc(f(d.os))}</div></div>`;
    }).join('');
    const meds = (document.getElementById('medsCount') || {}).textContent || '';
    const html = [
      block('الشكوى', cc, 'cc'),
      block('التاريخ المرضي', hxAll.length || chart.hx.allergy ? esc(hxAll.join('، ')) + (chart.hx.allergy ? `<div class="chip chip-red" style="margin-top:4px">حساسية: ${esc(chart.hx.allergy)}</div>` : '') : '', 'hx'),
      block('العلامات الحيوية', vit ? `<span class="ltr">${esc(vit)}</span>` : '', firstOf('vitals')),
      block('الإبصار', r ? `<div class="sum-eye"><div class="sum-od ltr">${esc(r.od || '—')}</div><div class="sum-os ltr">${esc(r.os || '—')}</div></div>` : '', 'va'),
      block('القياسات', flds.map((l) => `<div class="small">${esc(l)}</div>`).join(''), firstOf('fields')),
      block('الفحص', exam + (chart.notes ? `<div class="small">${esc(chart.notes)}</div>` : ''), (SECS.find((s) => s.type === 'sided' || s.type === 'single') || {}).id),
      block('التشخيص', chart.dx.map((d) => `<div>${sideChip(d.eye)} <b class="ltr">${esc(d.name)}</b>${d.status === 'provisional' ? ' <span class="muted small">مبدئي</span>' : ''}</div>`).join(''), 'dx'),
      block('الروشتة', /^[1-9]/.test(meds) ? esc(meds) : '', 'rx'),
      block('المتابعة', chart.fu.n ? `بعد ${esc(chart.fu.n)} ${esc(chart.fu.unit)}${chart.fu.note ? ' — ' + esc(chart.fu.note) : ''}` : '', 'plan')
    ].join('');
    root.querySelector('#chartSum').innerHTML = `<div class="sum-head">${B.icon('file')}ملخص الكشف<span class="sum-spec">${esc(P.label)}</span></div>${html || '<div class="muted small" style="padding:14px">الملخص بيتكتب لوحده وإنت بتملى الأقسام.</div>'}
      ${sides() ? `<div class="sum-legend"><span class="sum-od">${sideCodes()[0]} ${sides().od.replace(/^(العين|الجهة) /, '')}</span><span class="sum-os">${sideCodes()[1]} ${sides().os.replace(/^(العين|الجهة) /, '')}</span></div>` : ''}`;
    root.querySelectorAll('#chartNav [data-sec]').forEach((b) => { const s = SECS.find((x) => x.id === b.dataset.sec); b.classList.toggle('done', !!s && filled(s)); });
  }
  root.addEventListener('click', (e) => { const b = e.target.closest('#chartSum [data-goto]'); if (b) show(b.dataset.goto); });

  /* ---------------- sync to classic fields ---------------- */
  let syncing = false;
  function writeFields() {
    const t = compile();
    const put = (id, v) => { const el = document.getElementById(id); if (el && el.value !== v) el.value = v; };
    put('txtComplaint', t.complaint); put('txtFindings', t.findings); put('txtDiagnosis', t.dx);
    put('chartJson', JSON.stringify(chart));
  }
  function sync(silent) {
    calc();
    renderLists();
    renderSummary();
    syncing = true; writeFields(); syncing = false;
    if (!silent) document.getElementById('examForms').dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------------- interactions ---------------- */
  const pickedSide = (form) => { const b = form && form.querySelector('[data-eye-pick] .active'); return b ? b.dataset.eye : ''; };
  const pickedStatus = (form) => ((form && form.querySelector('[data-status-pick] .active')) || {}).dataset?.status || 'final';
  root.addEventListener('click', (e) => {
    const t = e.target;
    const nav = t.closest('#chartNav [data-sec]'); if (nav) return show(nav.dataset.sec);
    const seg = t.closest('[data-eye-pick] button, [data-status-pick] button');
    if (seg) { seg.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === seg)); return; }
    const pk = t.closest('[data-pick]');
    if (pk) {
      const form = root.querySelector(`[data-add="${pk.dataset.pick}"]`);
      if (pk.dataset.pick === 'cc') chart.complaints.push({ name: pk.dataset.val, eye: pickedSide(form), dur: form.dur.value.trim(), unit: form.unit.value });
      else chart.dx.push({ name: pk.dataset.val, code: dxCode(pk.dataset.val), eye: pickedSide(form), status: pickedStatus(form) });
      return sync();
    }
    const hx = t.closest('[data-hx]');
    if (hx) { const a = chart.hx[hx.dataset.hx] = chart.hx[hx.dataset.hx] || []; const i = a.indexOf(hx.dataset.val); if (i >= 0) a.splice(i, 1); else a.push(hx.dataset.val); return sync(); }
    const ep = t.closest('[data-eyepick]');
    if (ep) {
      const d = chart.sec[ep.dataset.eyepick][ep.dataset.eye], v = ep.dataset.val, i = d.items.indexOf(v);
      if (i >= 0) d.items.splice(i, 1); else { d.items.push(v); d.normal = false; }
      return sync();
    }
    const ut = t.closest('[data-untag]'); if (ut) { chart.sec[ut.dataset.untag][ut.dataset.eye].items.splice(+ut.dataset.i, 1); return sync(); }
    const del = t.closest('[data-del]'); if (del) { (del.dataset.del === 'cc' ? chart.complaints : chart.dx).splice(+del.dataset.i, 1); return sync(); }
    const cp = t.closest('[data-copy]');
    if (cp) { const s = chart.sec[cp.dataset.copy]; s.os = clone(s.od); B.toast('اتنسخ فحص الجهة اليمنى للشمال', 'success'); return sync(); }
    const bn = t.closest('[data-both-normal]');
    if (bn) { const s = chart.sec[bn.dataset.bothNormal]; Object.keys(s).forEach((k2) => { s[k2].normal = true; s[k2].items = []; }); return sync(); }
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
    if (f.dataset.add === 'cc') chart.complaints.push({ name, eye: pickedSide(f), dur: f.dur.value.trim(), unit: f.unit.value });
    else if (f.dataset.add === 'dx') chart.dx.push({ name, code: dxCode(name), eye: pickedSide(f), status: pickedStatus(f) });
    else if (f.dataset.addEye) { const d = chart.sec[f.dataset.addEye][f.dataset.eye]; if (!d.items.includes(name)) d.items.push(name); d.normal = false; }
    f.name.value = ''; if (f.dur) f.dur.value = '';
    sync();
    f.name.focus();
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.normal) { const d = chart.sec[t.dataset.normal][t.dataset.eye]; d.normal = t.checked; if (t.checked) d.items = []; return sync(); }
    if (t.dataset.bind) { setPath(t.dataset.bind, t.value); return sync(); }
    if (t.dataset.field) { (chart.fields[t.dataset.field] = chart.fields[t.dataset.field] || {})[t.dataset.key] = t.value; return sync(); }
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (syncing) return;
    if (t.dataset.bind) setPath(t.dataset.bind, t.value);
    else if (t.dataset.eyenote) chart.sec[t.dataset.eyenote][t.dataset.eye].note = t.value;
    else if (t.dataset.vital) chart.vitals[t.dataset.vital] = t.value.trim();
    else if (t.dataset.field) (chart.fields[t.dataset.field] = chart.fields[t.dataset.field] || {})[t.dataset.key] = t.value.trim();
    else if (!t.closest('#refPanel')) return;
    calc(); renderSummary(); writeFields();
  });
  root.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Enter' && t.dataset.hxFree) {
      e.preventDefault();
      const v = t.value.trim(); if (!v) return;
      const a = chart.hx[t.dataset.hxFree] = chart.hx[t.dataset.hxFree] || [];
      if (!a.includes(v)) a.push(v);
      t.value = ''; sync();
    }
  });
  const meds = document.getElementById('medsCount');
  if (meds) new MutationObserver(() => renderSummary()).observe(meds, { childList: true, characterData: true, subtree: true });

  /* ---------------- public API ---------------- */
  window.BegolChart = {
    get() { return clone(chart); },
    isEmpty() { return JSON.stringify(chart) === JSON.stringify(blank()); },
    profile() { return key; },
    /** Switch specialty (rebuilds the sections; data of the other profile is cleared) */
    setProfile(k) { if ((PROFILES[k] ? k : 'eye') !== key) build(k); },
    set(d) { if (d && d.profile && d.profile !== key) build(d.profile); chart = normalize(d); chart.profile = key; sync(true); },
    clear() { chart = blank(); sync(true); show(SECS[0].id); },
    /** Old visits saved as plain text: show the text so nothing is lost */
    fromText(v) {
      chart = blank();
      if (v.Complaint) chart.complaints.push({ name: v.Complaint, eye: '', dur: '', unit: 'أسبوع' });
      if (v.Findings) chart.notes = v.Findings;
      if (v.Diagnosis) chart.dx.push({ name: v.Diagnosis, eye: '', status: 'final' });
      sync(true);
    },
    loadFromHidden() {
      const el = document.getElementById('chartJson');
      try { const d = JSON.parse(el && el.value || 'null'); if (d) this.set(d); } catch (e) { /* ignore */ }
    },
    /** Template support: merge a stored chart into the current one */
    merge(d) {
      const n = normalize(d);
      chart.complaints.push(...n.complaints); chart.dx.push(...n.dx);
      Object.keys(n.hx).forEach((k2) => {
        if (Array.isArray(n.hx[k2])) { chart.hx[k2] = chart.hx[k2] || []; n.hx[k2].forEach((v) => { if (!chart.hx[k2].includes(v)) chart.hx[k2].push(v); }); }
        else if (n.hx[k2]) chart.hx[k2] = n.hx[k2];
      });
      Object.keys(n.sec).forEach((s) => Object.keys(n.sec[s]).forEach((side) => {
        const a = chart.sec[s] && chart.sec[s][side], b = n.sec[s][side]; if (!a) return;
        b.items.forEach((v) => { if (!a.items.includes(v)) a.items.push(v); });
        a.normal = a.normal || (b.normal && !a.items.length); if (b.note) a.note = a.note ? a.note + ' ' + b.note : b.note;
      }));
      Object.keys(n.fields).forEach((s) => Object.assign(chart.fields[s] = chart.fields[s] || {}, Object.fromEntries(Object.entries(n.fields[s]).filter(([, v]) => v))));
      Object.assign(chart.vitals, Object.fromEntries(Object.entries(n.vitals).filter(([, v]) => v)));
      ['notes', 'plan', 'dxNote'].forEach((k2) => { if (n[k2]) chart[k2] = chart[k2] ? chart[k2] + '\n' + n[k2] : n[k2]; });
      if (n.fu.n) chart.fu = n.fu;
      sync();
    },
    /** Diagnosis catalog from the database: { specialty: [{ n, code, ar }] } */
    setCatalog(map) {
      DX_CAT = map || {};
      const s = SECS.find((x) => x.type === 'dx');
      const pane = s && root.querySelector(`[data-pane-sec="${s.id}"]`);
      if (pane) { pane.innerHTML = paneHtml(s); renderLists(); }
    },
    show,
    refresh: () => renderSummary()
  };

  build('eye');
})();
