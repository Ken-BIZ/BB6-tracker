/* ═══════════════════════════════════════════════════════════
   DATA · SUPABASE
   The only file that talks to Supabase. Everything else calls `Data.*` (or writeScore / fetchAllLog /
   fetchAllRows below), which return Supabase's own promises: `{ data, error }` as before.
   Credentials are never hardcoded here — /api/config.js reads them
   from environment variables (.env locally, Vercel dashboard in prod).
   Who may read and write is enforced by Supabase's row rules; js/permissions.js mirrors them for the UI.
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

var Data = {
  // initSupabase() has finished and the client exists
  ready: function() { return !!db; },

  // ── Google sign-in (Supabase Auth)
  auth: {
    onChange:  function(cb) { return db.auth.onAuthStateChange(cb); },
    session:   function() { return db.auth.getSession(); },
    signOut:   function() { return db.auth.signOut(); },
    signInWithGoogle: function(domain, redirectTo) {
      return db.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectTo, queryParams: { hd: domain, prompt: 'select_account' } }
      });
    }
  },
  // ── bb6_members: which member a company email is
  memberByEmail: function(email) { return db.from('bb6_members').select('name').eq('email', email).maybeSingle(); },

  // ── scores: one row per module × 小節 × task, plus the live channel for a module
  moduleScores: function(mod) { return db.from('scores').select('section, task_id, score').eq('module', mod); },
  watchModuleScores: function(mod, onRow, onStatus) {
    return db.channel('scores-' + mod)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scores', filter: 'module=eq.' + mod }, onRow)
      .subscribe(onStatus);
  },
  saveScore: function(mod, sec, taskId, score) {
    return db.from('scores')
      .upsert({ module: mod, section: sec, task_id: taskId, score: score, updated_at: new Date().toISOString() }, { onConflict: 'module,section,task_id' });
  },
  // ── log: every report, the history behind trends and the KR
  appendLog: function(row) { return db.from('log').insert(row); },
  logPage: function(from, size) {
    return db.from('log').select('module, section, task_id, score, member, ts')
      .order('created_at').order('id').range(from, from + size - 1);
  },

  // ── settings_baseline: the single 完工預測設定 row (id 1)
  loadBaseline:   function() { return db.from('settings_baseline').select('*').eq('id', 1).maybeSingle(); },
  saveBaseline:   function(row) { return db.from('settings_baseline').upsert(row); },
  deleteBaseline: function() { return db.from('settings_baseline').delete().eq('id', 1); },

  // ── OKR
  okrObjectives: function() { return db.from('okr_objectives').select('*').order('start_date', { ascending: false }).order('id'); },
  okrKeyResults: function() { return db.from('okr_key_results').select('*').order('sort').order('id'); },
  okrUpdates:    function(limit) { return db.from('okr_updates').select('*').order('created_at', { ascending: false }).limit(limit); },
  saveObjective: function(id, row) { return id ? db.from('okr_objectives').update(row).eq('id', id) : db.from('okr_objectives').insert(row); },
  deleteObjective: function(id) { return db.from('okr_objectives').delete().eq('id', id); },
  saveKR:        function(id, row) { return id ? db.from('okr_key_results').update(row).eq('id', id) : db.from('okr_key_results').insert(row); },
  updateKR:      function(id, fields) { return db.from('okr_key_results').update(fields).eq('id', id); },
  deleteKR:      function(id) { return db.from('okr_key_results').delete().eq('id', id); },
  addKRUpdate:   function(row) { return db.from('okr_updates').insert(row); },

  // ── Any table, one page (資料快照)
  tablePage: function(table, orderCols, from, size) {
    var q = db.from(table).select('*');
    orderCols.forEach(function(c){ q = q.order(c); });
    return q.range(from, from + size - 1);
  }
};

// One report: the score, then its log row, then the silent sheet backup. Rejects when either write fails.
function writeScore(mod, sec, taskId, score, memberName) {
  const d = new Date();
  const pad = function(n){ return String(n).padStart(2,'0'); };
  const ts  = d.getFullYear()+'/'+pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
  return Data.saveScore(mod, sec, taskId, score)
    .then(function(res) {
      if (res.error) throw res.error;
      return Data.appendLog({ module: mod, section: sec, task_id: taskId, score: score, member: memberName, ts: ts });
    })
    .then(function(res) {
      if (res.error) throw res.error;
      backupToSheet(mod, sec, taskId, score, memberName);
    });
}

// Supabase returns at most 1000 rows per request, so page through the whole log
var LOG_PAGE_SIZE = 1000;
function fetchAllLog(from, acc) {
  from = from || 0; acc = acc || [];
  return Data.logPage(from, LOG_PAGE_SIZE)
    .then(function(res) {
      var rows = res.data || [];
      acc = acc.concat(rows);
      if (rows.length === LOG_PAGE_SIZE) return fetchAllLog(from + LOG_PAGE_SIZE, acc);
      return acc;
    });
}
// Every row of a table, page by page (資料快照)
function fetchAllRows(table, orderCols) {
  var out = [];
  function page(from) {
    return Data.tablePage(table, orderCols, from, 1000).then(function(res) {
      if (res.error) throw new Error(table + '：' + res.error.message);
      var rows = res.data || [];
      out = out.concat(rows);
      return rows.length === 1000 ? page(from + 1000) : out;
    });
  }
  return page(0);
}
