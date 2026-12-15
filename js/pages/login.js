(function () {
  'use strict';
  if (!window.B || !B.db) return;

  B.loadSettings().then(() => { B.$$('.signup-link').forEach((x) => { x.hidden = !B.feature('signup'); }); });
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

  async function goHome(fresh) {
    const me = await B.rpc('app_me');
    if (!me) {
      await B.db.auth.signOut();
      showError('حسابك غير مفعّل أو غير مرتبط بالنظام. تواصل مع مدير النظام.');
      return;
    }
    const next = new URLSearchParams(location.search).get('next');
    B.user = me;
    if (fresh) await offerBio(me);
    else B.bio.markUnlocked();
    const target = next && /^[a-z]+\.html$/.test(next) && B.can(next.replace('.html', '')) ? next : B.homeFor(me);
    location.replace(target);
  }

  // ---- fingerprint ----
  const lock = B.$('#bioScreen'), fpBtn = B.$('#btnBio'), lockErr = B.$('#lockErr');
  function showPassword() { lock.hidden = true; document.body.classList.remove('locked'); }
  function lockMsg(m) { lockErr.textContent = m; lockErr.hidden = !m; }
  function tick() {
    const d = new Date();
    B.$('#lockTime').textContent = d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[صم]$/, '');
    B.$('#lockDate').textContent = d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function showLock(st) {
    document.body.classList.add('locked');
    lock.hidden = false;
    const h = new Date().getHours();
    const hi = h < 12 ? 'صباح الخير' : 'مساء الخير';
    B.$('#lockHello').textContent = st && st.name ? `${hi}، ${st.name}` : hi;
    tick(); setInterval(tick, 15000);
  }
  async function unlock() {
    lockMsg('');
    fpBtn.classList.add('scanning');
    try {
      if (await B.bio.verify()) {
        fpBtn.classList.remove('scanning'); fpBtn.classList.add('ok');
        B.$('#fpHint').textContent = 'أهلاً بيك';
        await new Promise((r) => setTimeout(r, 380));
        await goHome(false); return;
      }
      lockMsg('البصمة ما اتأكدتش. جرّب تاني.');
    } catch (err) {
      if (err && err.name === 'NotAllowedError') lockMsg('اتلغت البصمة — المس العلامة وجرّب تاني');
      else if (err && (err.name === 'InvalidStateError' || err.name === 'NotFoundError')) {
        B.bio.off(); showPassword(); showError('البصمة اتشالت من الموبايل. ادخل بكلمة المرور وفعّلها تاني.');
      } else lockMsg('البصمة مش شغالة على الجهاز ده دلوقتي — ادخل بكلمة المرور');
    } finally { fpBtn.classList.remove('scanning'); }
  }
  /** After a password login: offer the fingerprint once on phones that have one. */
  async function offerBio(me) {
    if (me.RoleName === 'Kiosk') return;
    if (!(await B.bio.supported())) return;
    const st = B.bio.get();
    if (st && st.user === me.Username) { B.bio.markUnlocked(); return; }
    if (B.bio.declined(me.Username)) return;
    const yes = await B.confirm('المرة الجاية البرنامج هيفتح ببصمتك (أو وشّك أو قفل الموبايل) من غير ما تكتب كلمة المرور.',
      { title: 'تفعيل الدخول بالبصمة؟', okText: 'فعّل البصمة', cancelText: 'مش دلوقتي' });
    if (!yes) { B.bio.decline(me.Username); return; }
    try { await B.bio.enable(me); B.toast('اتفعّل الدخول بالبصمة', 'success'); }
    catch (e) { B.toast('ما اتفعّلتش البصمة — تقدر تجرب تاني المرة الجاية', 'warn'); }
  }
  B.$('#btnBio').addEventListener('click', unlock);
  B.$('#btnPwInstead').addEventListener('click', async () => {
    B.bio.off();
    try { await B.db.auth.signOut(); } catch (e) { /* ignore */ }
    showPassword();
    B.$('#username').focus();
  });

  // Already logged in? fingerprint first (when on), otherwise straight in.
  B.db.auth.getSession().then(({ data }) => {
    if (!data.session) { if (B.bio.on()) B.bio.off(); return; }
    if (B.bio.on() && !B.bio.unlocked()) {
      showLock(B.bio.get());
      unlock();
      return;
    }
    goHome(false).catch(() => {});
  });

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
      await goHome(true);
    } catch (err) {
      showError(err.message || B.errMsg(err));
    } finally {
      btn.classList.remove('is-busy');
      if (btn.textContent !== 'تم الدخول') btn.textContent = 'دخول';
    }
  });
})();
