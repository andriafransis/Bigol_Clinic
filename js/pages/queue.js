(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('queue', { bare: true });
  const C = B.config;
  const $ = B.$, esc = B.esc;

  $('#tvIris').innerHTML = B.mark();
  $('#tvClinic').textContent = (C.clinicName || C.systemName);
  $('#btnBack').href = B.homeFor(me);

  const REPEAT = Math.min(3, Math.max(1, +C.tvRepeat || 2));
  const VOICE_ON = C.tvVoice !== false;
  const deptLabel = (id) => (C.departments.find((d) => d.id === id) || {}).label || id || '';
  // Privacy on a public screen: first two names only
  // tvShowNames = false (default) → numbers only, no patient names on the TV or in the voice call
  const SHOW_NAMES = C.tvShowNames === true;
  const shortName = (n) => (SHOW_NAMES ? String(n || '').trim().split(/\s+/).slice(0, 2).join(' ') : '');

  /* ---------------- clock & ticker ---------------- */
  function clock() {
    const now = new Date();
    $('#tvClock').textContent = now.toLocaleTimeString('ar-EG-u-nu-latn', { timeZone: C.timeZone, hour: 'numeric', minute: '2-digit' });
    $('#tvDate').textContent = now.toLocaleDateString('ar-EG-u-nu-latn', { timeZone: C.timeZone, weekday: 'long', day: 'numeric', month: 'long' });
  }
  clock(); setInterval(clock, 15000);
  const ticker = String(C.tvTicker || '').trim();
  if (ticker) {
    $('#tvTicker').hidden = false;
    $('#tvTickerText').textContent = ticker;
    $('#tvTickerText').style.animationDuration = Math.max(20, ticker.length * 0.35) + 's';
  }

  /* ---------------- sound ---------------- */
  let soundOn = false;
  function fillVoices() {
    const vs = B.tvVoices(), cur = B.tvPickVoice();
    $('#voiceWarn').hidden = !!vs.length || !VOICE_ON;
    $('#cmbVoice').hidden = vs.length < 2;
    $('#cmbVoice').innerHTML = vs.map((v) => `<option value="${esc(v.name)}" ${cur && cur.name === v.name ? 'selected' : ''}>${esc(v.name.replace(/Microsoft |Online \(Natural\) - |Google /g, ''))}</option>`).join('');
  }
  if ('speechSynthesis' in window) { fillVoices(); speechSynthesis.onvoiceschanged = fillVoices; }
  $('#cmbVoice').addEventListener('change', () => {
    localStorage.setItem('begol-tv-voice', $('#cmbVoice').value);
    if (soundOn) B.tvSay('تجربة الصوت، رقم إيه واحد، تفضل إلى شباك واحد');
  });

  function enableSound() {
    B.tvAudio();
    soundOn = true;
    try { if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) { /* ignore */ }
    $('#btnSound').lastChild.textContent = 'الصوت مفعّل';
    $('#tvGate').hidden = true;
  }
  // If the browser already allows audio (kiosk flag / engaged site), skip the gate.
  try {
    const probe = new (window.AudioContext || window.webkitAudioContext)();
    const ok = probe.state === 'running'; probe.close();
    if (ok) enableSound();
  } catch (e) { /* ignore */ }
  if (!soundOn) $('#tvGate').hidden = false;
  $('#tvGate').addEventListener('click', () => {
    enableSound();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  });
  $('#btnGateMute').addEventListener('click', (e) => { e.stopPropagation(); $('#tvGate').hidden = true; });
  const say = (text) => (VOICE_ON ? B.tvSay(text) : Promise.resolve());
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------- announcement queue ---------------- */
  const pending = [];
  let busy = false;
  function enqueue(item) {
    if (pending.some((p) => p.key === item.key)) return;
    pending.push(item);
    if (!busy) runQueue();
  }
  async function runQueue() {
    busy = true;
    while (pending.length) {
      const a = pending.shift();
      showCall(a);
      const started = Date.now();
      if (soundOn) {
        await wait(B.tvChime());
        for (let i = 0; i < REPEAT; i++) { await say(a.speech); if (i < REPEAT - 1) await wait(700); }
      }
      await wait(Math.max(0, 6000 - (Date.now() - started)));
      $('#tvCall').classList.remove('show');
      await wait(450);
    }
    busy = false;
  }
  function showCall(a) {
    $('#tvCallCode').textContent = a.code;
    $('#tvCallCode').classList.toggle('long', a.code.length > 4);
    $('#tvCallName').textContent = a.name || '';
    $('#tvCallName').hidden = !a.name;
    $('#tvCallPlace').textContent = a.place;
    $('#tvCallSub').textContent = a.sub || '';
    const el = $('#tvCall');
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    focusCounter(a.counter);
  }
  // The called window gets the spotlight for a while after the overlay closes
  let focusName = null, focusTimer = null;
  function focusCounter(name) {
    if (!name) return;
    focusName = name;
    clearTimeout(focusTimer);
    focusTimer = setTimeout(() => { focusName = null; renderCounters(); }, 25000);
    renderCounters();
  }
  function renderCounters() {
    const names = (C.counters && C.counters.length ? C.counters : ['شباك 1']).slice();
    arrivals.forEach((r) => { if (r.Counter && !names.includes(r.Counter)) names.push(r.Counter); });
    const latest = {};
    arrivals.filter((r) => r.CalledAt && r.Counter && r.Status !== 'Waiting')
      .sort((a, b) => new Date(a.CalledAt) - new Date(b.CalledAt)).forEach((r) => { latest[r.Counter] = r; });
    $('#tvCounters').style.setProperty('--n', Math.min(names.length, 6));
    $('#tvCounters').innerHTML = names.map((n) => {
      const r = latest[n];
      return `<div class="tv-win ${n === focusName ? 'focus' : ''} ${r ? '' : 'idle'}">
        <div class="tv-win-name">${esc(n)}</div>
        <div class="tv-win-num">${r ? esc(r.Prefix + '-' + r.Number) : '—'}</div>
        <div class="tv-win-sub">${r ? (r.Status === 'Called' ? 'يتفضل الآن' : 'تمت خدمته') : 'متاح'}</div>
      </div>`;
    }).join('');
  }

  /* ---------------- data ---------------- */
  const seen = new Map(); // key → CalledAt already announced
  let firstLoad = true;
  let arrivals = [], queue = [];

  function isNew(key, calledAt) {
    if (!calledAt) return false;
    const was = seen.get(key);
    seen.set(key, calledAt);
    return !firstLoad && was !== calledAt && B.minutesSince(calledAt) <= 3;
  }

  async function load() {
    const [q, a] = await Promise.all([
      B.q(B.db.from('PatientQueue').select('*')
        .eq('VisitDate', B.today()).neq('Status', 'Finished').order('QueueNumber')),
      B.q(B.db.from('ArrivalTickets').select('ArrivalID,Prefix,Number,Counter,CalledAt,Status,VisitKind')
        .eq('VisitDate', B.today()).in('Status', ['Waiting', 'Called', 'Served']).order('ArrivalID')).catch(() => [])
    ]);
    await B.attachPatients(q, 'PatientID,FullName');
    queue = q; arrivals = a;

    const fresh = [];
    arrivals.filter((r) => r.Status === 'Called').forEach((r) => {
      if (isNew('a' + r.ArrivalID, r.CalledAt)) fresh.push(arrivalItem(r));
    });
    queue.forEach((r) => { if (isNew('q' + r.QueueID, r.CalledAt)) fresh.push(queueItem(r)); });
    fresh.sort((x, y) => new Date(x.at) - new Date(y.at)).forEach(enqueue);
    firstLoad = false;
    render();
  }

  function arrivalItem(r) {
    const code = `${r.Prefix}-${r.Number}`;
    const place = r.Counter || 'الاستقبال';
    return { key: 'a' + r.ArrivalID + r.CalledAt, at: r.CalledAt, code, place, sub: (B.ARRIVAL_KINDS[r.VisitKind] || {}).label || '',
      counter: r.Counter || '', speech: B.callText('counter', { prefix: r.Prefix, number: r.Number, counter: place }) };
  }
  function queueItem(r) {
    const place = r.Room || deptLabel(r.Department);
    return { key: 'q' + r.QueueID + r.CalledAt, at: r.CalledAt, code: String(r.QueueNumber), name: shortName(r.patient.FullName), place,
      sub: r.DoctorName ? 'د. ' + r.DoctorName : '',
      speech: B.callText('clinic', { number: r.QueueNumber, name: shortName(r.patient.FullName), dept: place, doctor: r.DoctorName }) };
  }

  function render() {
    renderCounters();
    // Most recent calls of any type (counters + clinics) within 30 minutes
    const calls = [
      ...arrivals.filter((r) => r.Status === 'Called' && r.CalledAt).map(arrivalItem),
      ...queue.filter((r) => r.CalledAt && B.minutesSince(r.CalledAt) <= 30).map(queueItem)
    ].sort((x, y) => new Date(y.at) - new Date(x.at));
    const now = calls[0];
    if (now) {
      $('#tvNow').innerHTML = `
        <div class="tv-now-label">يتفضل الآن</div>
        <div class="tv-now-main">
          <span class="tv-code">${esc(now.code)}</span>
          <div class="grow">
            ${now.name ? `<div class="tv-now-name">${esc(now.name)}</div>` : ''}
            <div class="tv-now-place">${B.icon('arrow-left')}${esc(now.place)}</div>
            ${now.sub ? `<div class="muted tv-now-sub">${esc(now.sub)}</div>` : ''}
          </div>
        </div>
        ${calls.length > 1 ? `<div class="tv-prev"><div class="muted">النداءات السابقة</div>
          <div class="tv-prev-list">${calls.slice(1, 7).map((c) => `<div class="tv-prev-item"><b>${esc(c.code)}</b><span>${esc(c.place)}</span></div>`).join('')}</div></div>` : ''}`;
    } else {
      $('#tvNow').innerHTML = `<div class="tv-welcome"><span class="tv-welcome-mark">${B.mark()}</span>
        <div class="tv-now-name">أهلاً بكم في ${esc((C.clinicName || C.systemName))}</div>
        <div class="muted" style="font-size:24px">احتفظ بتذكرتك، وسيظهر رقمك هنا مع نداء صوتي.</div></div>`;
    }

    const waitingArr = arrivals.filter((r) => r.Status === 'Waiting');
    const counterCard = waitingArr.length ? `<div class="tv-card">
        <div class="tv-card-head"><span>أرقام الاستقبال المنتظرة</span><span class="muted">${waitingArr.length}</span></div>
        <div class="tv-chips">${waitingArr.slice(0, 12).map((r) => `<span class="tv-chip">${esc(r.Prefix)}-${r.Number}</span>`).join('')}</div></div>` : '';
    const groups = C.departments.map((d) => ({ d, list: queue.filter((r) => r.Department === d.id && r.Status !== 'Finished') })).filter((g) => g.list.length);
    $('#tvLists').innerHTML = counterCard + (groups.length ? groups.map(({ d, list }) => `
      <div class="tv-card">
        <div class="tv-card-head"><span>${esc(d.label)}</span><span class="muted">${list.length} في الانتظار</span></div>
        ${list.slice(0, 6).map((r) => `<div class="tv-row"><span class="lens ${(B.STATUS[r.Status] || {}).lens}">${r.QueueNumber}</span>
          <span class="grow">${esc(shortName(r.patient.FullName) || ('رقم ' + r.QueueNumber))}</span><span class="muted" style="font-size:16px">${esc((B.STATUS[r.Status] || {}).label || '')}</span></div>`).join('')}
      </div>`).join('') : (counterCard ? '' : `<div class="tv-card" style="font-size:22px">لا يوجد مرضى في الانتظار حالياً</div>`));
    B.decorate($('#tvNow'));
  }

  /* ---------------- controls ---------------- */
  $('#btnSound').addEventListener('click', () => {
    if (soundOn) { soundOn = false; $('#btnSound').lastChild.textContent = 'تفعيل الصوت'; return; }
    enableSound();
    const w = (C.counters || [])[0] || 'شباك 1';
    enqueue({ key: 'test' + Date.now(), at: new Date().toISOString(), code: 'A-0', place: w, sub: 'تجربة الصوت', counter: w,
      speech: B.callText('counter', { prefix: 'A', number: 0, counter: w }) });
  });
  $('#btnFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });

  await B.run(null, load);
  let t = null;
  const reload = () => { clearTimeout(t); t = setTimeout(() => load().catch(() => {}), 250); };
  B.live('PatientQueue', reload, 8000);
  B.live('ArrivalTickets', reload, 8000);
})();
