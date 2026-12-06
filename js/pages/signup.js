/* Begol — self sign-up request. The account is created only when an admin approves it. */
(function () {
  'use strict';
  if (!window.B || !B.db) return;
  const $ = B.$;
  B.fillBrand && B.fillBrand();
  const specs = (window.BEGOL_SPECIALTY_LIST || []);
  $('#sSpec').innerHTML = '<option value="">—</option>' + specs.map(([k, l]) => `<option value="${k}">${B.esc(l)}</option>`).join('');
  // a client link that is for one specialty picks it already
  const one = [...new Set((B.config.departments || []).filter((d) => !d.hidden).map((d) => d.specialty))];
  if (one.length === 1) $('#sSpec').value = one[0];
  // ?t=5 → joining an existing clinic (its staff); no t → a doctor asking for his own clinic
  const tenant = (() => { const t = new URLSearchParams(location.search).get('t'); return t && /^\d+$/.test(t) ? +t : null; })();
  if (tenant) {
    $('#sClinicBox').hidden = true;
    B.rpc('public_tenant_name', { p_tenant: tenant }).then((n) => {
      if (!n) return;
      $('#sHead').textContent = 'طلب انضمام لـ ' + n;
      $('#sLead').textContent = 'اكتب بياناتك، ومدير العيادة هيراجعها ويفعّل حسابك. بعد الموافقة تدخل بنفس اسم الدخول وكلمة المرور.';
    }).catch(() => {});
  }
  const isDoctor = () => ['Consultant', 'Specialist', 'Resident'].includes($('#sRole').value);
  $('#sRole').addEventListener('change', () => { $('#sSpecBox').hidden = !isDoctor(); $('#sClinicBox').hidden = !!tenant || !isDoctor(); });

  const alertBox = $('#alertBox');
  $('#signupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const btn = $('#btnSend');
    btn.classList.add('is-busy'); btn.disabled = true;
    try {
      const p = { fullName: $('#sFull').value.trim(), username: $('#sUser').value.trim(), password: $('#sPass').value,
        phone: $('#sPhone').value.trim(), role: $('#sRole').value, specialty: isDoctor() ? $('#sSpec').value : null,
        title: $('#sTitle').value.trim(), message: $('#sMsg').value.trim(), clinicName: tenant ? null : $('#sClinic').value.trim(), tenant };
      try { await B.rpc('submit_signup', { p }); }
      catch (err) {
        if (!/submit_signup|schema cache|function/i.test(err.message || '') || /submit_signup_request/.test(err.message || '')) throw err;
        await B.rpc('submit_signup_request', { p_full_name: p.fullName, p_username: p.username, p_password: p.password, p_phone: p.phone,
          p_role: p.role, p_specialty: p.specialty, p_title: [p.clinicName, p.title].filter(Boolean).join(' — '), p_message: p.message });
      }
      $('#signupForm').hidden = true;
      $('#doneBox').hidden = false;
      $('#doneBox').innerHTML = `<b>تم إرسال طلبك.</b><br>الإدارة هتراجعه وتفعّل حسابك. بعد الموافقة ادخل من <a href="index.html">صفحة الدخول</a> باسم الدخول <b class="ltr">${B.esc($('#sUser').value.trim().toLowerCase())}</b>.`;
    } catch (err) {
      const missing = /submit_signup_request|schema cache|function/i.test(err.message || '');
      alertBox.textContent = missing ? 'التسجيل لسه مش متفعّل في البرنامج (محتاج تحديث 008). كلم الإدارة.' : (err.message || B.errMsg(err));
      alertBox.hidden = false;
    } finally { btn.classList.remove('is-busy'); btn.disabled = false; }
  });
})();
