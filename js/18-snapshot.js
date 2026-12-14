/* ── 資料快照 (Ken only): every table plus both sheets in one JSON file, for testing changes locally on real data.
   Member emails are left out. Supabase returns at most 1000 rows per request, so tables are read page by page. */
function fetchAllRows(table, orderCols) {
  var out = [];
  function page(from) {
    var q = db.from(table).select('*');
    orderCols.forEach(function(c){ q = q.order(c); });
    return q.range(from, from + 999).then(function(res) {
      if (res.error) throw new Error(table + '：' + res.error.message);
      var rows = res.data || [];
      out = out.concat(rows);
      return rows.length === 1000 ? page(from + 1000) : out;
    });
  }
  return page(0);
}
function updateSnapshotButton() {
  var b = document.getElementById('snapshot-btn');
  if (b) b.hidden = !hasFullEditAccess(currentMember);
}
function downloadSnapshot() {
  if (!hasFullEditAccess(currentMember)) return;
  var btn = document.getElementById('snapshot-btn'), label = btn.querySelector('.sb-label');
  btn.disabled = true; label.textContent = '打包中…';
  var tables = {
    scores: ['module', 'section', 'task_id'], log: ['id'], settings_baseline: ['id'],
    okr_objectives: ['id'], okr_key_results: ['id'], okr_updates: ['id']
  };
  var names = Object.keys(tables);
  var sheetPart = function(src) {
    return Promise.all([sheetFetch(src, '&action=read'), sheetFetch(src, '&action=changes&days=60')])
      .then(function(r){ return { read: r[0], changes: r[1] }; })
      .catch(function(e){ return { error: String(e && e.message || e) }; });
  };
  Promise.all(names.map(function(t){ return fetchAllRows(t, tables[t]); }).concat([sheetPart('video'), sheetPart('material')]))
    .then(function(res) {
      var snap = { app: 'BB6', kind: 'snapshot', version: 1, exportedAt: new Date().toISOString(), exportedBy: currentMember, tables: {}, sheets: { video: res[names.length], material: res[names.length + 1] } };
      names.forEach(function(t, i){ snap.tables[t] = res[i]; });
      var blob = new Blob([JSON.stringify(snap)], { type: 'application/json' });
      var d = new Date(), pad = function(n){ return String(n).padStart(2, '0'); };
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'bb6-snapshot-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(a.href); }, 5000);
      var counts = names.map(function(t){ return t + ' ' + snap.tables[t].length; }).join('、');
      showToast('已下載資料快照（' + counts + '）');
    })
    .catch(function(e){ showToast('快照沒有下載成功：' + (e && e.message || e)); })
    .then(function(){ btn.disabled = false; label.textContent = '下載資料快照'; });
}

