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
  const isDoctor = () => ['Consultant', 'Specialist', 'Resident'].includes($('#sRole').value);
  $('#sRole').addEventListener('change', () => { $('#sSpecBox').hidden = !isDoctor(); });

  const alertBox = $('#alertBox');
  $('#signupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const btn = $('#btnSend');
    btn.classList.add('is-busy'); btn.disabled = true;
    try {
      await B.rpc('submit_signup_request', {
        p_full_name: $('#sFull').value.trim(), p_username: $('#sUser').value.trim(), p_password: $('#sPass').value,
        p_phone: $('#sPhone').value.trim(), p_role: $('#sRole').value, p_specialty: isDoctor() ? $('#sSpec').value : null,
        p_title: $('#sTitle').value.trim(), p_message: $('#sMsg').value.trim()
      });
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
