/* ==========================================================================
   Begol — read results from eye devices into the doctor's refraction form.
   • Cable (RS-232 / USB-serial): Web Serial in Chrome / Edge on the PC the
     device is plugged into.
   • Network devices: the device saves a result file (TXT / XML / CSV) in a
     shared folder; the doctor picks the file.
   • Fallback: paste the text the device printed.
   The text is parsed with tolerant rules (Nidek / Topcon / Huvitz / Tomey
   style outputs), shown for review, and only then copied into the form.
   ========================================================================== */
(function () {
  'use strict';
  const B = window.B;
  if (!B) return;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = B.esc;

  /* ---------------- parsing ---------------- */
  const num = (s) => (s == null ? '' : String(s).trim());
  const fmtD = (v) => { const n = parseFloat(v); if (isNaN(n)) return ''; return (n > 0 ? '+' : n < 0 ? '' : '') + n.toFixed(2); };

  function splitEyes(text) {
    const t = String(text).replace(/\r/g, '');
    // XML first
    const xr = t.match(/<(R|Right|RightEye|OD)\b[^>]*>([\s\S]*?)<\/\1>/i);
    const xl = t.match(/<(L|Left|LeftEye|OS)\b[^>]*>([\s\S]*?)<\/\1>/i);
    if (xr || xl) return { od: xr ? xr[2] : '', os: xl ? xl[2] : '', xml: true };
    // Text: find the markers of each eye
    const lines = t.split('\n');
    let cur = null; const out = { od: [], os: [] };
    lines.forEach((ln) => {
      const s = ln.trim();
      if (/^(<\s*R\s*>|\[?\s*R\s*\]?\s*$|R\s*[:：]|RIGHT|OD\b|\(R\))/i.test(s)) cur = 'od';
      else if (/^(<\s*L\s*>|\[?\s*L\s*\]?\s*$|L\s*[:：]|LEFT|OS\b|\(L\))/i.test(s)) cur = 'os';
      if (cur) out[cur].push(s);
    });
    return { od: out.od.join('\n'), os: out.os.join('\n'), xml: false };
  }

  function parseEye(block, xml) {
    const r = {};
    if (!block) return r;
    if (xml) {
      const tag = (re) => { const m = block.match(re); return m ? m[1] : ''; };
      r.SPH = fmtD(tag(/<(?:Sphere|Sph|S)\b[^>]*>\s*([-+]?\d+(?:\.\d+)?)/i));
      r.CYL = fmtD(tag(/<(?:Cylinder|Cyl|C)\b[^>]*>\s*([-+]?\d+(?:\.\d+)?)/i));
      r.AXIS = num(tag(/<(?:Axis|Ax|A)\b[^>]*>\s*(\d{1,3})/i));
      r.IOP = num(tag(/<(?:IOP|Pressure|Average)\b[^>]*>\s*(\d{1,2}(?:\.\d)?)/i));
      r.ADD = fmtD(tag(/<(?:Add|Addition)\b[^>]*>\s*([-+]?\d+(?:\.\d+)?)/i));
    } else {
      const lines = block.split('\n');
      // Prefer the averaged / representative line, else the last full measurement
      const tri = /([-+]\s?\d{1,2}\.\d{2})\s+([-+]\s?\d{1,2}\.\d{2})\s+(\d{1,3})\b/;
      const pick = lines.find((l) => /AVE|AVG|REP|<\s*\*?\s*>/i.test(l) && tri.test(l)) || [...lines].reverse().find((l) => tri.test(l));
      if (pick) { const m = pick.match(tri); r.SPH = fmtD(m[1].replace(/\s/g, '')); r.CYL = fmtD(m[2].replace(/\s/g, '')); r.AXIS = m[3]; }
      const iop = block.match(/IOP[^\d]{0,8}(\d{1,2}(?:\.\d)?)/i) || block.match(/(\d{1,2}(?:\.\d)?)\s*mm\s*Hg/i)
        || block.match(/(?:AVG|AVE)\s*[:=]?\s*(\d{1,2}(?:\.\d)?)\s*$/im);
      if (iop) r.IOP = iop[1];
      const add = block.match(/ADD[^\d+-]{0,5}([-+]?\d\.\d{2})/i);
      if (add) r.ADD = fmtD(add[1]);
    }
    Object.keys(r).forEach((k) => { if (!r[k]) delete r[k]; });
    return r;
  }

  function parse(text) {
    const e = splitEyes(text);
    const res = { od: parseEye(e.od, e.xml), os: parseEye(e.os, e.xml) };
    const pd = String(text).match(/\bPD\b[^\d]{0,6}(\d{2}(?:\.\d)?)/i);
    if (pd) res.ipd = pd[1];
    return res;
  }

  /* ---------------- reading ---------------- */
  async function readSerial(dev) {
    if (!('serial' in navigator)) throw new Error('المتصفح ده مايدعمش القراءة من الكابل. استخدم Chrome أو Edge على الكمبيوتر.');
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: +dev.BaudRate || 9600, dataBits: +dev.DataBits || 8, parity: dev.Parity || 'none', stopBits: +dev.StopBits || 1 });
    const decoder = new TextDecoder();
    let text = '', lastData = Date.now(), started = Date.now();
    const reader = port.readable.getReader();
    status('في انتظار البيانات… اضغط زرار الطباعة / الإرسال على الجهاز');
    try {
      // stop 1.5s after the last byte, or after 60s with nothing
      for (;;) {
        const timeout = new Promise((res) => setTimeout(() => res({ timeout: true }), 500));
        const r = await Promise.race([reader.read(), timeout]);
        if (r && r.value) { text += decoder.decode(r.value, { stream: true }); lastData = Date.now(); status(`تم استلام ${text.length} حرف…`); }
        if (r && r.done) break;
        if (text && Date.now() - lastData > 1500) break;
        if (!text && Date.now() - started > 60000) throw new Error('ماوصلش حاجة من الجهاز خلال دقيقة. اتأكد من الكابل وسرعة الاتصال (Baud).');
      }
    } finally {
      try { await reader.cancel(); } catch (e) { /* ignore */ }
      reader.releaseLock();
      try { await port.close(); } catch (e) { /* ignore */ }
    }
    return text;
  }
  const readFile = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || '')); fr.onerror = rej; fr.readAsText(file); });

  /* ---------------- dialog ---------------- */
  let dlg = null;
  function status(msg) { const s = dlg && dlg.querySelector('[data-status]'); if (s) s.textContent = msg; }

  async function open() {
    let devices = [];
    try { devices = await B.q(B.db.from('MedicalDevices').select('*').eq('IsActive', true).order('Name')); } catch (e) { devices = []; }
    const room = localStorage.getItem('begol-room') || '';
    devices.sort((a, b) => (b.Room === room) - (a.Room === room));
    dlg = document.createElement('dialog');
    dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="modal-head"><div class="modal-title">${B.icon('activity')}استيراد المقاسات من جهاز</div><button class="btn-icon" data-x aria-label="إغلاق">${B.icon('x')}</button></div>
      <div class="modal-body stack">
        ${devices.length ? `<div class="stack" style="gap:8px">${devices.map((d) => `<div class="dev-row">
            <div class="grow"><b>${esc(d.Name)}</b><div class="small muted">${esc(d.Model || '')}${d.Room ? ' • ' + esc(d.Room) : ''}</div></div>
            ${d.Connection === 'serial'
              ? `<button type="button" class="btn btn-primary btn-sm" data-serial="${d.DeviceID}">${B.icon('activity')}قراءة من الكابل</button>`
              : `<label class="btn btn-sm">${B.icon('file')}اختيار ملف النتيجة<input type="file" accept=".txt,.xml,.csv,.dat,.json,text/*" data-file hidden></label>`}
          </div>`).join('')}</div>`
          : '<div class="callout info">لا توجد أجهزة متسجلة. الأدمن يضيفها من الإدارة ← العيادات والأجهزة. لحد كده تقدر تختار ملف أو تلصق النص.</div>'}
        <div class="row" style="gap:8px">
          <label class="btn btn-sm">${B.icon('file')}ملف من الجهاز<input type="file" accept=".txt,.xml,.csv,.dat,.json,text/*" data-file hidden></label>
          <span class="small muted">أو الصق النص اللي الجهاز طلّعه:</span>
        </div>
        <textarea class="textarea ltr" rows="5" data-raw placeholder="R  -1.25  -0.50  180&#10;L  -1.00  -0.75  175"></textarea>
        <div class="small muted" data-status></div>
        <div data-preview></div>
      </div>
      <div class="modal-foot"><button class="btn" data-x>إلغاء</button><button class="btn btn-primary" data-apply disabled>${B.icon('check')}تعبئة المقاسات</button></div>`;
    document.body.appendChild(dlg);
    const close = () => { dlg.close(); dlg.remove(); dlg = null; };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    let parsed = null;
    const show = (text) => {
      dlg.querySelector('[data-raw]').value = text;
      parsed = parse(text);
      const cells = (e) => ['SPH', 'CYL', 'AXIS', 'ADD', 'IOP'].map((k) => `<td><input class="input ltr" data-v="${e}_${k}" value="${esc(parsed[e][k] || '')}"></td>`).join('');
      const any = Object.keys(parsed.od).length || Object.keys(parsed.os).length;
      dlg.querySelector('[data-preview]').innerHTML = any ? `<div class="table-wrap"><table class="table dev-table"><thead><tr><th></th><th>SPH</th><th>CYL</th><th>AXIS</th><th>ADD</th><th>IOP</th></tr></thead>
        <tbody><tr><td><span class="chip chip-od">OD</span></td>${cells('od')}</tr><tr><td><span class="chip chip-os">OS</span></td>${cells('os')}</tr></tbody></table></div>
        <div class="small muted">راجع الأرقام وعدّل لو محتاج قبل التعبئة.</div>`
        : '<div class="callout warn">ماقدرتش أقرا مقاسات من النص ده. اتأكد إنه من الجهاز، أو ابعت نسخة منه للدعم عشان نضيف شكل الجهاز ده.</div>';
      dlg.querySelector('[data-apply]').disabled = !any;
      status('');
    };
    dlg.addEventListener('click', async (e) => {
      if (e.target.closest('[data-x]')) return close();
      const sb = e.target.closest('[data-serial]');
      if (sb) {
        const d = devices.find((x) => String(x.DeviceID) === sb.dataset.serial);
        try { sb.disabled = true; show(await readSerial(d)); }
        catch (err) { if (err && err.name !== 'NotFoundError') B.toast(err.message || String(err), 'error'); status(''); }
        finally { sb.disabled = false; }
      }
      if (e.target.closest('[data-apply]') && parsed) {
        ['od', 'os'].forEach((eye) => ['SPH', 'CYL', 'AXIS', 'ADD', 'IOP'].forEach((k) => {
          const v = dlg.querySelector(`[data-v="${eye}_${k}"]`).value.trim();
          const el = document.getElementById(`${eye}_${k}`);
          if (el && v) el.value = v;
        }));
        if (parsed.ipd && document.getElementById('ipd') && !document.getElementById('ipd').value) document.getElementById('ipd').value = parsed.ipd;
        document.getElementById('refPanel').dispatchEvent(new Event('input', { bubbles: true }));
        B.toast('تم تعبئة المقاسات من الجهاز', 'success');
        close();
      }
    });
    dlg.addEventListener('change', async (e) => {
      const f = e.target.closest('[data-file]');
      if (f && f.files[0]) show(await readFile(f.files[0]));
    });
    let t = null;
    dlg.querySelector('[data-raw]').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => show(e.target.value), 400); });
    dlg.showModal();
  }

  window.BegolDevices = { open, parse, readSerial };

  // Button in the refraction panel
  const head = document.querySelector('#refPanel .panel-head');
  if (head) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-sm'; b.innerHTML = `${B.icon('activity')}استيراد من جهاز`;
    b.addEventListener('click', open);
    const copy = head.querySelector('#btnCopyRef');
    const wrap = document.createElement('div'); wrap.className = 'row'; wrap.style.gap = '6px';
    if (copy) { copy.replaceWith(wrap); wrap.append(b, copy); } else head.appendChild(b);
  }
})();
