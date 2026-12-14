/* ── 全域函數掛載（HTML inline handlers 需要） ── */
window.selectMember      = selectMember;
window.showLogin         = showLogin;
window.switchPage        = switchPage;
window.switchRModule     = switchRModule;
window.switchSection     = switchSection;
window.switchOvTab       = switchOvTab;
window.toggleOvModule    = toggleOvModule;
window.toggleOvDone      = toggleOvDone;
window.updateScore       = updateScore;
window.toggleAcc         = toggleAcc;
window.exportCSV         = exportCSV;
window.closeBaseline     = closeBaseline;
window.openBaseline      = openBaseline;
window.toggleTheme       = toggleTheme;
window.togglePalettePicker = togglePalettePicker;
window.startTour = startTour;
window.cheerNext = cheerNext; window.cheerHide = cheerHide; window.cheerShow = cheerShow;
window.markBoardSeen     = markBoardSeen;
window.goToBottleneck    = goToBottleneck;
window.openSheetAt = openSheetAt;
window.toggleSidebarMenu = toggleSidebarMenu;
window.enterViewOnly     = enterViewOnly;
window.goToTaskAndShow = goToTaskAndShow;
window.authSignIn = authSignIn; window.authSignOut = authSignOut; window.downloadSnapshot = downloadSnapshot;
window.renderReporterTabs = renderReporterTabs;
window.renderOverviewTabs = renderOverviewTabs;
window.saveBaseline      = saveBaseline;
window.resetBaseline     = resetBaseline;
window.onModuleTrendChange = onModuleTrendChange;
window.closeTrendDrilldown = closeTrendDrilldown;
window.switchTrendTab      = switchTrendTab;
window.switchOKRQuarter    = switchOKRQuarter;
window.openObjectiveForm   = openObjectiveForm;
window.openKRForm          = openKRForm;
window.closeOKRModal       = closeOKRModal;
window.saveObjective       = saveObjective;
window.deleteObjective     = deleteObjective;
window.saveKR              = saveKR;
window.deleteKR            = deleteKR;
window.submitKRUpdate      = submitKRUpdate;
window.openKRSchedule      = openKRSchedule;
window.saveKRSchedule      = saveKRSchedule;
window.addMilestoneRow     = addMilestoneRow;

/* ── INIT ── */
loadHolidayCalendar();
initSupabase().then(function() {
  if (AUTH_DOMAIN) {
    // Sign-in mode: nothing loads until a company account is signed in (the data itself requires it)
    var sw = document.querySelector('.login-switch');
    if (sw) { sw.textContent = '登出'; sw.setAttribute('onclick', 'authSignOut()'); sw.title = '登出 Google 帳號'; }
    return authStart();
  }
  var _savedMember = localStorage.getItem('bb6-member');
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
  db.from('settings_baseline').select('*').eq('id', 1).maybeSingle().then(function(res) {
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
