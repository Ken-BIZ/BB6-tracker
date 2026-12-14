/* ═══════════════════════════════════════════════════════════
   DATA · GOOGLE SHEETS
   sheetFetch: 影片清單／教材總表 through /api/sheets (signed-in requests carry the Supabase token).
   backupToSheet: the silent copy of every report into the backup sheet (Apps Script web app).
═══════════════════════════════════════════════════════════ */
function sheetFetch(src, params, opts) {
  opts = Object.assign({ cache: 'no-store' }, opts || {});
  if (authToken) opts.headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + authToken });
  return fetch('/api/sheets?src=' + src + (params || ''), opts)
    .then(function(r){ return r.json(); });
}

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw3GBc6M8nYf7A2uNPT9kweMD7gAphvqo1wI0gahLmgQTBikIz06_dYy35HBZVTJa0A/exec';

function backupToSheet(mod, sec, taskId, score, memberName) {
  try {
    const taskObj      = TASKS.find(t => t.id === taskId);
    const sectionTasks = getTasks(mod).filter(t => !t.moduleLevel);
    const moduleTasks  = getTasks(mod).filter(t =>  t.moduleLevel);
    let row, col;
    if (taskObj && taskObj.moduleLevel) {
      row = 22;
      col = moduleTasks.findIndex(t => t.id === taskId) + 2;
    } else {
      const sections = getSections(mod);
      row = sections.indexOf(sec) + 2;
      col = sectionTasks.findIndex(t => t.id === taskId) + 2;
    }
    const d = new Date();
    const pad = n => String(n).padStart(2,'0');
    const ts = d.getFullYear()+'/'+pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
    fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ module: mod, batch: [{ row, col, score }], member: memberName, updated: ts })
    });
  } catch(e) { /* silent */ }
}

