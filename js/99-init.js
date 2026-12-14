/* ── INIT ── */
loadHolidayCalendar();
initSupabase().then(function() {
  if (AUTH_DOMAIN) {
    // Sign-in mode: nothing loads until a company account is signed in (the data itself requires it)
    var sw = document.querySelector('.login-switch');
    if (sw) { sw.textContent = '登出'; sw.setAttribute('data-action', 'authSignOut'); sw.title = '登出 Google 帳號'; }
    return authStart();
  }
  var _savedMember = Prefs.get(Prefs.KEYS.member);
  if (_savedMember && isKnownUser(_savedMember)) {
    selectMember(_savedMember, MEMBER_COLORS[_savedMember]);
  } else if (_savedMember === VIEW_ONLY_KEY) {
    enterViewOnly();
  } else {
    showLogin();
  }
}).then(function() {
  switchPage('weekly');   // 專案概況 is the landing page
  // Load baseline first so section counts are correct for all users
  Data.loadBaseline().then(function(res) {
    applyBaselineRow(res.data);
    renderReporterTabs();
    renderOverviewTabs();
    populateSectionSelect();
    updateReporterHeader();
    // The landing page may already have subscribed every module; only show 連線中 while this one is still pending
    if (!moduleListeners[currentModule]) setSyncStatus('syncing', '連線中...');
    subscribeModule(currentModule);
    renderGates();
    renderMembers();
  });
}).catch(function(err) {
  setSyncStatus('error', '無法載入設定：' + err.message);
});
