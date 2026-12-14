// Waits until every data source the pages read has arrived (scores per module, baseline, log, OKR).
async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  for (let i = 0; i < 100; i++) {
    if (typeof boardDataReady === 'function' && boardDataReady() && window.lastLogData !== undefined && lastLogData && okr && okr.loaded) break;
    await new Promise(r => setTimeout(r, 100));
  }
  await new Promise(r => setTimeout(r, 800));
  return { ready: boardDataReady() && !!lastLogData && okr.loaded, member: currentMember };
}
