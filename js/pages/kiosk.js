(async function () {
  'use strict';
  if (!window.B || !B.db) return;
  const me = await B.boot('kiosk', { bare: true });
  const C = B.config;
  const $ = B.$, esc = B.esc;

  // Shared labels (also used by reception / TV)
  const KINDS = B.ARRIVAL_KINDS;
  let busy = false, hideTimer = null;
  // Buttons follow the clinic's specialty (or the owner's own list from هوية المركز)
  function renderButtons() {
    const list = B.kioskButtons();
    $('#kButtons').dataset.n = list.length;
    $('#kButtons').innerHTML = list.map((k) => `<button class="kiosk-btn" data-kind="${esc(k.kind)}" data-prefix="${esc(k.prefix || 'A')}">
      <span class="k-ico">${B.icon(k.icon || 'ticket')}</span><span class="k-title">${esc(k.label)}</span>${k.sub ? `<span class="k-sub">${esc(k.sub)}</span>` : ''}</button>`).join('');
  }
  renderButtons();
  document.addEventListener('begol:settings', renderButtons);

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
    B.print(`${B.ticketHead()}
      <div class="t-num"><div>رقم الدور</div><div>${esc(code)}</div></div>
      <div class="t-row"><b>نوع الزيارة</b><span>${esc((KINDS[t.VisitKind] || {}).label || '')}</span></div>
      <div class="t-row"><b>أمامك</b><span>${t.Ahead ?? 0}</span></div>
      ${B.ticketFoot(C.ticketNote)}`,
    { ticket: true, title: code });
  }

  $('#kButtons').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b || busy) return;
    busy = true;
    B.$$('#kButtons button').forEach((x) => (x.disabled = true));
    try {
      let t;
      try { t = await B.rpc('take_arrival_ticket', { p_kind: b.dataset.kind, p_prefix: b.dataset.prefix }); }
      catch (err) {
        if (!/function|schema cache|p_prefix/i.test(err.message || '')) throw err;
        t = await B.rpc('take_arrival_ticket', { p_kind: b.dataset.kind }); // before 008
      }
      $('#kNumber').textContent = `${t.Prefix}-${t.Number}`;
      $('#kKind').textContent = (KINDS[t.VisitKind] || {}).label || '';
      $('#kAhead').textContent = t.Ahead ? `أمامك ${t.Ahead} في الانتظار` : 'أنت التالي';
      $('#kDone').hidden = false;
      printTicket(t);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => ($('#kDone').hidden = true), 7000);
    } catch (err) {
      const missing = /take_arrival_ticket|schema cache|ArrivalTickets/i.test(err.message || '');
      B.toast(missing ? 'ماكينة الأرقام لسه مش متفعّلة: لازم تشغيل ملف 002_branding_kiosk.sql في Supabase' : (err.message || 'تعذر سحب الرقم، اطلب المساعدة من الاستقبال'), 'error');
    } finally {
      setTimeout(() => { busy = false; B.$$('#kButtons button').forEach((x) => (x.disabled = false)); }, 1500);
    }
  });
  $('#kDone').addEventListener('click', () => ($('#kDone').hidden = true));

  // keep the session alive and the screen awake
  if ('wakeLock' in navigator) { try { await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ } }
})();
