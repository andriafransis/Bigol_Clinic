(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('kiosk', { bare: true });
  const C = B.config;
  const $ = B.$, esc = B.esc;

  // Shared labels (also used by reception / TV)
  const KINDS = B.ARRIVAL_KINDS;
  let busy = false, hideTimer = null;

  function clock() {
    $('#kClock').textContent = new Date().toLocaleTimeString('ar-EG-u-nu-latn', { timeZone: C.timeZone, hour: 'numeric', minute: '2-digit' });
  }
  clock(); setInterval(clock, 15000);
  $('#kStatus').textContent = `الجهاز: ${me.FullName}`;
  $('#kExit').href = '#';
  $('#kExit').addEventListener('click', async (e) => {
    e.preventDefault();
    if (await B.confirm('تسجيل خروج جهاز سحب الأرقام؟', { okText: 'خروج' })) B.signOut();
  });
  $('#kFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });

  function printTicket(t) {
    const code = `${t.Prefix}-${t.Number}`;
    B.print(`
      <div class="t-head">${C.logo ? `<img src="${C.logo.replace(/"/g, '')}" style="width:42px;height:42px;object-fit:contain"><br>` : ''}
        <div style="font-weight:800;font-size:15px">${esc(C.clinicName)}</div><div>${B.fmtDateTime(new Date())}</div></div>
      <div class="t-num"><div>رقم الدور</div><div>${esc(code)}</div></div>
      <div class="t-row"><b>نوع الزيارة</b><span>${esc((KINDS[t.VisitKind] || {}).label || '')}</span></div>
      <div class="t-row"><b>أمامك</b><span>${t.Ahead ?? 0}</span></div>
      <div class="t-foot">انتظر ظهور رقمك على الشاشة، وتوجه للشباك المكتوب.<br>${esc(C.ticketFooter || '')}${C.phone ? '<br>' + esc(C.phone) : ''}</div>`,
    { ticket: true, title: code });
  }

  $('#kButtons').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b || busy) return;
    busy = true;
    B.$$('#kButtons button').forEach((x) => (x.disabled = true));
    try {
      const t = await B.rpc('take_arrival_ticket', { p_kind: b.dataset.kind });
      $('#kNumber').textContent = `${t.Prefix}-${t.Number}`;
      $('#kKind').textContent = (KINDS[t.VisitKind] || {}).label || '';
      $('#kAhead').textContent = t.Ahead ? `أمامك ${t.Ahead} في الانتظار` : 'أنت التالي';
      $('#kDone').hidden = false;
      printTicket(t);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => ($('#kDone').hidden = true), 7000);
    } catch (err) {
      B.toast(err.message || 'تعذر سحب الرقم، اطلب المساعدة من الاستقبال', 'error');
    } finally {
      setTimeout(() => { busy = false; B.$$('#kButtons button').forEach((x) => (x.disabled = false)); }, 1500);
    }
  });
  $('#kDone').addEventListener('click', () => ($('#kDone').hidden = true));

  // keep the session alive and the screen awake
  if ('wakeLock' in navigator) { try { await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ } }
})();
