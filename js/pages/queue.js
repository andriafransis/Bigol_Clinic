(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('queue', { bare: true });
  const C = B.config;
  const $ = B.$, esc = B.esc;
  let lastCalledId = null, soundOn = false;

  $('#tvIris').innerHTML = B.mark();
  $('#tvClinic').textContent = C.clinicName;
  $('#btnBack').href = B.homeFor(me);

  // Privacy on a public screen: first two names only
  const shortName = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).join(' ');

  function clock() {
    const now = new Date();
    $('#tvClock').textContent = now.toLocaleTimeString('ar-EG-u-nu-latn', { timeZone: C.timeZone, hour: 'numeric', minute: '2-digit' });
    $('#tvDate').textContent = now.toLocaleDateString('ar-EG-u-nu-latn', { timeZone: C.timeZone, weekday: 'long', day: 'numeric', month: 'long' });
  }
  clock(); setInterval(clock, 15000);

  async function load() {
    const rows = await B.q(B.db.from('PatientQueue')
      .select('QueueID,QueueNumber,PatientID,Department,DoctorName,Status,CalledAt')
      .eq('VisitDate', B.today()).neq('Status', 'Finished').order('QueueNumber'));
    await B.attachPatients(rows, 'PatientID,FullName');
    render(rows);
    loadCounters();
  }

  // Reception counters: numbers from the number machine called to a window
  let lastArrivalCall = null;
  async function loadCounters() {
    let rows;
    try {
      rows = await B.q(B.db.from('ArrivalTickets').select('ArrivalID,Prefix,Number,Counter,CalledAt,Status')
        .eq('VisitDate', B.today()).eq('Status', 'Called').order('CalledAt', { ascending: false }).limit(4));
    } catch (e) { return; }
    const box = $('#tvCounters');
    box.hidden = !rows.length;
    if (!rows.length) return;
    const fresh = rows[0];
    const freshKey = fresh.ArrivalID + '|' + fresh.CalledAt;
    box.innerHTML = `<div class="row between" style="margin-bottom:4px"><div style="font-size:20px;font-weight:700">الاستقبال</div><span class="muted" style="font-size:16px">توجه للشباك</span></div>` +
      rows.map((r, i) => `<div class="tv-counter ${i === 0 && freshKey !== lastArrivalCall ? 'fresh' : ''}"><span class="code">${esc(r.Prefix)}-${r.Number}</span><span class="grow">${esc(r.Counter || '')}</span></div>`).join('');
    if (lastArrivalCall !== null && freshKey !== lastArrivalCall) speak(`رقم ${fresh.Prefix} ${fresh.Number}، ${fresh.Counter || 'الاستقبال'}`);
    lastArrivalCall = freshKey;
  }

  function render(rows) {
    const called = rows.filter((r) => r.CalledAt && B.minutesSince(r.CalledAt) <= 30)
      .sort((a, b) => new Date(b.CalledAt) - new Date(a.CalledAt));
    const now = called[0];
    if (now) {
      $('#tvNow').innerHTML = `
        <div class="muted" style="font-size:22px">يتفضل الآن</div>
        <div class="row" style="gap:28px;flex-wrap:nowrap">
          <span class="lens xl" style="--size:170px;font-size:72px">${now.QueueNumber}</span>
          <div><div style="font-size:44px;font-weight:700;line-height:1.2">${esc(shortName(now.patient.FullName))}</div>
          <div style="font-size:24px;color:#5FD0D6;margin-top:8px">${esc(now.Department)}${now.DoctorName ? ' — د. ' + esc(now.DoctorName) : ''}</div></div>
        </div>
        ${called.length > 1 ? `<div class="muted" style="font-size:18px;margin-top:auto">تم النداء قبل ذلك: ${called.slice(1, 5).map((c) => `<b class="num" style="color:#fff">${c.QueueNumber}</b>`).join(' • ')}</div>` : ''}`;
      if (now.QueueID !== lastCalledId) { if (lastCalledId !== null) announce(now); lastCalledId = now.QueueID; }
    } else {
      $('#tvNow').innerHTML = `<div class="muted" style="font-size:22px">${B.iris()}</div>
        <div style="font-size:40px;font-weight:700">أهلاً بكم</div>
        <div class="muted" style="font-size:22px">سيظهر رقمك هنا عند النداء. نتمنى لكم دوام الصحة.</div>`;
      $('#tvNow .iris-mark').style.cssText = 'width:72px;height:72px;color:#5FD0D6';
    }

    const groups = C.departments.map((d) => ({ d, list: rows.filter((r) => r.Department === d.id) })).filter((g) => g.list.length);
    $('#tvLists').innerHTML = groups.length ? groups.map(({ d, list }) => `
      <div class="tv-card">
        <div class="row between" style="margin-bottom:6px"><div style="font-size:20px;font-weight:700">${esc(d.label)}</div><span class="muted" style="font-size:18px">${list.length} في الانتظار</span></div>
        ${list.slice(0, 6).map((r) => `<div class="tv-row"><span class="lens ${(B.STATUS[r.Status] || {}).lens}">${r.QueueNumber}</span>
          <span class="grow">${esc(shortName(r.patient.FullName))}</span><span class="muted" style="font-size:16px">${esc((B.STATUS[r.Status] || {}).label || '')}</span></div>`).join('')}
      </div>`).join('') : `<div class="tv-card" style="font-size:22px">لا يوجد مرضى في الانتظار حالياً</div>`;
  }

  function announce(r) { speak(`رقم ${r.QueueNumber}، ${r.Department}${r.DoctorName ? '، دكتور ' + r.DoctorName : ''}`); }
  function speak(text) {
    if (!soundOn) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [660, 880].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.35);
        g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + i * 0.35 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.35 + 0.3);
        o.start(ctx.currentTime + i * 0.35); o.stop(ctx.currentTime + i * 0.35 + 0.32);
      });
      if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ar-EG'; u.rate = 0.9;
        setTimeout(() => speechSynthesis.speak(u), 800);
      }
    } catch (e) { /* audio not available */ }
  }

  $('#btnSound').addEventListener('click', () => {
    soundOn = !soundOn;
    $('#btnSound').lastChild.textContent = soundOn ? 'الصوت مفعّل' : 'تفعيل الصوت';
    if (soundOn) B.toast('سيتم تشغيل تنبيه صوتي مع كل نداء', 'info');
  });
  $('#btnFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });

  await B.run(null, load);
  B.live('PatientQueue', () => load().catch(() => {}), 10000);
  B.live('ArrivalTickets', () => loadCounters(), 10000);
})();
