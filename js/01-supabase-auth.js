/* ═══════════════════════════════════════════════════════════
   SUPABASE INIT
   Credentials are never hardcoded here — /api/config.js reads them
   from environment variables (.env locally, Vercel dashboard in prod).
═══════════════════════════════════════════════════════════ */
let db;
var AUTH_DOMAIN = '';   // company domain from Vercel; empty = no sign-in (old name picker)
function initSupabase() {
  return fetch('/api/config')
    .then(function(res) { return res.json(); })
    .then(function(cfg) {
      AUTH_DOMAIN = cfg.authDomain || '';
      db = window.supabase.createClient(cfg.url, cfg.anonKey);
    });
}

/* ═══════════════════════════════════════════════════════════
   GOOGLE SIGN-IN (only when AUTH_DOMAIN is set)
   Any Google account on the company domain can view; the email decides which member it is
   (table bb6_members), and only members can change anything. Supabase's row rules enforce the same.
═══════════════════════════════════════════════════════════ */
var authToken = null, authEmail = null, authResolve = null;
var GOOGLE_G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.9-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
function authStart() {
  document.querySelector('#login-overlay .login-box').innerHTML =
    '<div class="login-logo-row"><img class="login-logo-mark" src="logo-mark.png" alt="BizCivilization"><div class="login-logo-text">BB6 課程製作</div></div>' +
    '<div class="login-box-sub" role="status">確認登入狀態中…</div>';
  return new Promise(function(resolve) {
    authResolve = resolve;
    db.auth.onAuthStateChange(function(event, session) {
      authToken = session ? session.access_token : null;
      // Signed out from another tab, or the session ended: start over at the sign-in screen
      if (event === 'SIGNED_OUT' && authEmail) location.reload();
    });
    db.auth.getSession().then(function(r) { authUse(r.data && r.data.session); });
  });
}
function authUse(session) {
  if (!session) { showSignIn(); return; }
  var user = session.user || {};
  var email = String(user.email || '').toLowerCase();
  var provider = user.app_metadata && user.app_metadata.provider;
  if (provider !== 'google' || email.slice(-(AUTH_DOMAIN.length + 1)) !== '@' + AUTH_DOMAIN) {
    db.auth.signOut();
    showSignIn('「' + email + '」不是 @' + AUTH_DOMAIN + ' 的帳號，請改用公司帳號登入。');
    return;
  }
  authToken = session.access_token;
  authEmail = email;
  db.from('bb6_members').select('name').eq('email', email).maybeSingle().then(function(res) {
    var name = res && res.data && res.data.name;
    document.getElementById('login-overlay').style.display = 'none';
    if (name && isKnownUser(name)) selectMember(name, MEMBER_COLORS[name]);
    else enterViewOnly();
    if (authResolve) { authResolve(); authResolve = null; }
  });
}
function showSignIn(message) {
  var box = document.querySelector('#login-overlay .login-box');
  box.innerHTML =
    '<div class="login-logo-row"><img class="login-logo-mark" src="logo-mark.png" alt="BizCivilization"><div class="login-logo-text">BB6 課程製作</div></div>' +
    '<h1 class="login-box-title">登入 BB6</h1>' +
    '<div class="login-box-sub">請用 <b>@' + escHtml(AUTH_DOMAIN) + '</b> 的公司 Google 帳號登入。登入後會依信箱自動對應你的身分。</div>' +
    (message ? '<div class="login-error" role="alert">' + escHtml(message) + '</div>' : '') +
    '<button type="button" class="login-google" onclick="authSignIn()">' + GOOGLE_G + '<span>使用 Google 帳號登入</span></button>';
  document.getElementById('login-overlay').style.display = 'flex';
  var b = box.querySelector('.login-google');
  if (b) b.focus();
}
function authSignIn() {
  var b = document.querySelector('.login-google');
  if (b) { b.disabled = true; b.querySelector('span').textContent = '前往 Google…'; }
  db.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname, queryParams: { hd: AUTH_DOMAIN, prompt: 'select_account' } }
  }).then(function(res) {
    if (res && res.error) showSignIn('沒辦法開始登入：' + res.error.message);
  });
}
function authSignOut() {
  authEmail = null;
  db.auth.signOut().then(function(){ location.reload(); });
}

