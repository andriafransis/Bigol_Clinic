(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  await B.boot('dilation');
  const $ = B.$, esc = B.esc;
  let rows = [];

  const C = B.config;
  // extra minutes added by the nurse, per ticket (kept on this device for today)
  const extraKey = 'begol-dil-extra-' + B.today();
  const extra = JSON.parse(localStorage.getItem(extraKey) || '{}');
  const rang = new Set();
  let bellOn = localStorage.getItem('begol-bell') === '1';
  const targetFor = (r) => {
    const t = String(r.DilationType || '').toLowerCase();
    const key = Object.keys(C.dilationMinutes).find((k) => k !== 'default' && t.includes(k));
    return (key ? C.dilationMinutes[key] : C.dilationMinutes.default) + (extra[r.QueueID] || 0);
  };
  const fmtLeft = (sec) => `${sec < 0 ? '+' : ''}${Math.floor(Math.abs(sec) / 60)}:${String(Math.abs(sec) % 60).padStart(2, '0')}`;
  function bellLabel() { $('#btnBell').lastChild.textContent = bellOn ? 'الجرس مفعّل' : 'تفعيل جرس التنبيه'; $('#btnBell').classList.toggle('btn-amber', bellOn); }
  $('#btnBell').addEventListener('click', () => { bellOn = !bellOn; localStorage.setItem('begol-bell', bellOn ? '1' : '0'); bellLabel(); if (bellOn) bell(); });
  bellLabel();
  function bell() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [880, 1320, 880].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        const t0 = ctx.currentTime + i * 0.28;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
        o.start(t0); o.stop(t0 + 0.27);
      });
    } catch (e) { /* no audio */ }
  }

  async function load() {
    rows = await B.q(B.db.from('PatientQueue')
      .select('QueueID,QueueNumber,PatientID,Department,DoctorName,Status,DilationType,DilationEye,DilationOrderedAt,DilationStartedAt,DilationReadyAt')
      .eq('VisitDate', B.today()).in('Status', ['DilationOrdered', 'Dilating', 'DilationReady']).order('QueueNumber'));
    await B.attachPatients(rows, 'PatientID,FullName,Age,Notes');
    render();
  }

  function card(r) {
    const target = targetFor(r);
    const head = `<div class="row" style="flex-wrap:nowrap">
        <span class="lens ${(B.STATUS[r.Status] || {}).lens}">${r.QueueNumber}</span>
        <div class="grow"><div class="strong" style="line-height:1.3">${esc(r.patient.FullName)}</div>
          <div class="small muted">${r.DoctorName ? 'د. ' + esc(r.DoctorName) : esc(r.Department)}${r.patient.Age ? ' • ' + esc(r.patient.Age) + ' سنة' : ''}</div></div></div>
      <div class="row" style="gap:6px"><span class="chip chip-amber">${B.icon('droplet')}<span class="ltr">${esc(r.DilationType || '—')}</span></span>${B.eyeChip(r.DilationEye)}</div>
      ${r.patient.Notes ? `<div class="callout danger small">${B.icon('alert')} ${esc(r.patient.Notes)}</div>` : ''}`;

    if (r.Status === 'DilationOrdered') {
      const wait = B.minutesSince(r.DilationOrderedAt);
      return `<div class="drop-card">${head}
        <div class="row between"><span class="small muted">طُلب منذ <span class="num">${wait ?? '—'}</span> دقيقة</span>
        <button class="btn btn-amber btn-sm" data-act="Dilating" data-id="${r.QueueID}">${B.icon('play')}وضع القطرة</button></div></div>`;
    }
    if (r.Status === 'Dilating') {
      return `<div class="drop-card" data-card="${r.QueueID}">${head}
        <div><div class="row between small"><span data-label="${r.QueueID}">متبقي</span> <b class="num" style="font-size:18px" data-left="${r.QueueID}">—</b><span class="muted">المدة ${target} د</span></div>
        <div class="progress"><span data-bar="${r.QueueID}" style="width:0%"></span></div></div>
        <div class="row end"><button class="btn btn-sm" data-plus="${r.QueueID}">${B.icon('plus')}5 دقائق</button>
        <button class="btn btn-sm" data-act="DilationOrdered" data-id="${r.QueueID}">${B.icon('undo')}تراجع</button>
        <button class="btn btn-primary btn-sm" data-act="DilationReady" data-id="${r.QueueID}">${B.icon('check')}اكتمل التوسيع</button></div></div>`;
    }
    return `<div class="drop-card">${head}
      <div class="row between small"><span class="muted">جاهز منذ <span class="num">${B.minutesSince(r.DilationReadyAt) ?? '—'}</span> دقيقة</span>
      <button class="btn btn-ghost btn-sm" data-act="Dilating" data-id="${r.QueueID}">${B.icon('undo')}رجوع</button></div></div>`;
  }

  function render() {
    const by = (s) => rows.filter((r) => r.Status === s);
    const empty = (t) => `<div class="empty">${B.icon('droplet')}<div class="e-title">${t}</div></div>`;
    [['DilationOrdered', '#colOrdered', '#cOrdered', 'لا توجد طلبات جديدة'],
     ['Dilating', '#colDilating', '#cDilating', 'لا يوجد مرضى تحت التوسيع'],
     ['DilationReady', '#colReady', '#cReady', 'لا يوجد مرضى جاهزون']].forEach(([s, col, cnt, msg]) => {
      const list = by(s);
      $(cnt).textContent = list.length;
      $(col).innerHTML = list.length ? list.map(card).join('') : empty(msg);
    });
    tick();
  }

  // Countdown: update numbers in place every second (no re-render, so buttons stay clickable)
  function tick() {
    rows.filter((r) => r.Status === 'Dilating').forEach((r) => {
      const started = r.DilationStartedAt || r.DilationOrderedAt;
      const total = targetFor(r) * 60;
      const elapsed = started ? Math.floor((Date.now() - new Date(started)) / 1000) : 0;
      const left = total - elapsed;
      const el = $(`[data-left="${r.QueueID}"]`);
      if (!el) return;
      el.textContent = fmtLeft(left);
      $(`[data-label="${r.QueueID}"]`).textContent = left > 0 ? 'متبقي' : 'تجاوز الوقت';
      $(`[data-bar="${r.QueueID}"]`).style.width = Math.min(100, Math.round((elapsed / total) * 100)) + '%';
      $(`[data-card="${r.QueueID}"]`).classList.toggle('overdue', left <= 0);
      if (left <= 0 && !rang.has(r.QueueID)) { rang.add(r.QueueID); if (bellOn) bell(); B.toast(`${r.patient.FullName}: انتهى وقت التوسيع`, 'warn'); }
    });
  }

  document.addEventListener('click', (e) => {
    const plus = e.target.closest('[data-plus]');
    if (plus) {
      extra[plus.dataset.plus] = (extra[plus.dataset.plus] || 0) + 5;
      localStorage.setItem(extraKey, JSON.stringify(extra));
      rang.delete(+plus.dataset.plus);
      render(); tick();
      return;
    }
    const b = e.target.closest('[data-act][data-id]');
    if (!b) return;
    B.run(b, async () => {
      await B.q(B.db.from('PatientQueue').update({ Status: b.dataset.act }).eq('QueueID', +b.dataset.id));
      await load();
    }, b.dataset.act === 'DilationReady' ? 'تم إبلاغ الطبيب: المريض جاهز للكشف' : null);
  });

  await B.run(null, load);
  B.live('PatientQueue', () => load().catch(() => {}), 15000);
  setInterval(tick, 1000);
})();
