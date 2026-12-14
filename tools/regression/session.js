// Init script variant for sign-in mode: run freeze.js, then this with EMAIL replaced, before navigation.
// Seeds a fake Supabase session (the mock never checks it) so authUse() sees a Google sign-in.
(function (email) {
  if (!email) return;
  var session = { access_token: 'fake.' + btoa(email) + '.token', refresh_token: 'fake-refresh', token_type: 'bearer',
    expires_in: 3600, expires_at: 1924992000,   // 2031: never refreshed during a run
    user: { id: 'u-' + email, aud: 'authenticated', role: 'authenticated', email: email,
      app_metadata: { provider: 'google' }, user_metadata: {} } };
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify(session));
})('EMAIL');
