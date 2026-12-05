(function () {
  'use strict';
  if (!window.B || !B.db) return;

  B.loadSettings();
  const form = B.$('#loginForm');
  const alertBox = B.$('#alertBox');
  const btn = B.$('#btnSubmit');

  function showError(msg) {
    alertBox.textContent = msg;
    alertBox.hidden = false;
  }

  const flash = sessionStorage.getItem('begol-flash');
  if (flash) {
    sessionStorage.removeItem('begol-flash');
    try { showError(JSON.parse(flash).msg); } catch (e) { /* ignore */ }
  }

  async function goHome() {
    const me = await B.rpc('app_me');
    if (!me) {
      await B.db.auth.signOut();
      showError('حسابك غير مفعّل أو غير مرتبط بالنظام. تواصل مع مدير النظام.');
      return;
    }
    const next = new URLSearchParams(location.search).get('next');
    B.user = me;
    const target = next && /^[a-z]+\.html$/.test(next) && B.can(next.replace('.html', '')) ? next : B.homeFor(me);
    location.replace(target);
  }

  // Already logged in? go straight in.
  B.db.auth.getSession().then(({ data }) => { if (data.session) goHome().catch(() => {}); });

  B.$('#togglePw').addEventListener('click', () => {
    const pw = B.$('#password');
    pw.type = pw.type === 'password' ? 'text' : 'password';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const username = B.$('#username').value.trim();
    const password = B.$('#password').value;
    if (!username || !password) { showError('اكتب اسم المستخدم وكلمة المرور.'); return; }

    btn.classList.add('is-busy');
    btn.textContent = 'جاري التحقق';
    try {
      const email = await B.rpc('login_email', { p_username: username });
      if (!email) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة.');
      const { error } = await B.db.auth.signInWithPassword({ email, password });
      if (error) throw new Error(B.errMsg(error));
      btn.textContent = 'تم الدخول';
      await goHome();
    } catch (err) {
      showError(err.message || B.errMsg(err));
    } finally {
      btn.classList.remove('is-busy');
      if (btn.textContent !== 'تم الدخول') btn.textContent = 'دخول';
    }
  });
})();
