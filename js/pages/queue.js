(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('queue', { bare: true });
  const C = B.config;
  const $ = B.$, esc = B.esc;

  $('#tvIris').innerHTML = B.mark();
  $('#tvClinic').textContent = C.clinicName;
  $('#btnBack').href = B.homeFor(me);

  const REPEAT = Math.min(3, Math.max(1, +C.tvRepeat || 2));
  const VOICE_ON = C.tvVoice !== false;
  const deptLabel = (id) => (C.departments.find((d) => d.id === id) || {}).label || id || '';
  // Privacy on a public screen: first two names only
  const shortName = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).join(' ');
  // How Arabic voices should pronounce the ticket letters
  const LETTER = { A: 'إيه', B: 'بي', F: 'إف', S: 'إس', R: 'آر' };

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
  let ctx = null, soundOn = false, arVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices().filter((v) => /^ar/i.test(v.lang));
    arVoice = vs.find((v) => /natural|online/i.test(v.name) && /EG/i.test(v.lang))
      || vs.find((v) => /natural|online/i.test(v.name))
      || vs.find((v) => /EG/i.test(v.lang)) || vs[0] || null;
    $('#voiceWarn').hidden = !!arVoice || !VOICE_ON;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function enableSound() {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { ctx = null; }
    soundOn = true;
    // unlock speech on some browsers with an empty utterance
    try { if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) { /* ignore */ }
    $('#btnSound').lastChild.textContent = 'الصوت مفعّل';
    $('#tvGate').hidden = true;
  }
  // If the browser already allows audio (kiosk flag / engaged site), skip the gate.
  try {
    const probe = new (window.AudioContext || window.webkitAudioContext)();
    if (probe.state === 'running') { ctx = probe; enableSound(); } else probe.close();
  } catch (e) { /* ignore */ }
  if (!soundOn) $('#tvGate').hidden = false;
  $('#tvGate').addEventListener('click', () => {
    enableSound();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  });
  $('#btnGateMute').addEventListener('click', (e) => { e.stopPropagation(); $('#tvGate').hidden = true; });

  function chime() {
    if (!ctx) return 0;
    const t0 = ctx.currentTime + 0.05;
    // Three-note airport style chime
    [[784, 0], [988, 0.32], [1175, 0.64]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2;
      o.connect(g); o2.connect(g2); g.connect(ctx.destination); g2.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 1.1);
      g2.gain.setValueAtTime(0.0001, t0 + d); g2.gain.exponentialRampToValueAtTime(0.06, t0 + d + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.6);
      o.start(t0 + d); o.stop(t0 + d + 1.2); o2.start(t0 + d); o2.stop(t0 + d + 0.7);
    });
    return 1500;
  }
  function say(text) {
    return new Promise((resolve) => {
      if (!VOICE_ON || !('speechSynthesis' in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = arVoice ? arVoice.lang : 'ar-EG';
      if (arVoice) u.voice = arVoice;
      u.rate = 0.88; u.pitch = 1; u.volume = 1;
      const done = () => resolve();
      u.onend = done; u.onerror = done;
      setTimeout(done, 9000); // safety net if the engine never reports back
      speechSynthesis.speak(u);
    });
  }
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
        await wait(chime());
        for (let i = 0; i < REPEAT; i++) { await say(a.speech); if (i < REPEAT - 1) await wait(700); }
      }
      await wait(Math.max(0, 8000 - (Date.now() - started)));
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
      B.q(B.db.from('PatientQueue').select('QueueID,QueueNumber,PatientID,Department,DoctorName,Status,CalledAt')
        .eq('VisitDate', B.today()).neq('Status', 'Finished').order('QueueNumber')),
      B.q(B.db.from('ArrivalTickets').select('ArrivalID,Prefix,Number,Counter,CalledAt,Status,VisitKind')
        .eq('VisitDate', B.today()).in('Status', ['Waiting', 'Called']).order('ArrivalID')).catch(() => [])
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
      speech: `رقم ${LETTER[r.Prefix] || r.Prefix} ${r.Number}، تفضل إلى ${place}` };
  }
  function queueItem(r) {
    const place = deptLabel(r.Department);
    return { key: 'q' + r.QueueID + r.CalledAt, at: r.CalledAt, code: String(r.QueueNumber), name: shortName(r.patient.FullName), place,
      sub: r.DoctorName ? 'د. ' + r.DoctorName : '',
      speech: `رقم ${r.QueueNumber}، ${shortName(r.patient.FullName)}، تفضل إلى ${place}${r.DoctorName ? '، دكتور ' + r.DoctorName : ''}` };
  }

  function render() {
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
        <div class="tv-now-name">أهلاً بكم في ${esc(C.clinicName)}</div>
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
          <span class="grow">${esc(shortName(r.patient.FullName))}</span><span class="muted" style="font-size:16px">${esc((B.STATUS[r.Status] || {}).label || '')}</span></div>`).join('')}
      </div>`).join('') : (counterCard ? '' : `<div class="tv-card" style="font-size:22px">لا يوجد مرضى في الانتظار حالياً</div>`));
    B.decorate($('#tvNow'));
  }

  /* ---------------- controls ---------------- */
  $('#btnSound').addEventListener('click', () => {
    if (soundOn) { soundOn = false; $('#btnSound').lastChild.textContent = 'تفعيل الصوت'; return; }
    enableSound();
    enqueue({ key: 'test' + Date.now(), at: new Date().toISOString(), code: 'A-0', place: 'تجربة الصوت', sub: '', speech: 'تجربة النداء، رقم إيه صفر، تفضل إلى شباك واحد' });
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
