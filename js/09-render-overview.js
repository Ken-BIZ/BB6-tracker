/* ═══════════════════════════════════════════════════════════
   RENDER OVERVIEW
═══════════════════════════════════════════════════════════ */
// The five-gate strip, one encoding everywhere (出發看板 and 整體專案進度): each segment fills to that
// gate's completion across the module's sections; a finished gate is solid, an unfinished one shows its share.
function gateSegs(gates, pcts, cls) {
  return '<span class="' + cls + '" role="img" style="--n:' + gates.length + '" aria-label="' +
    gates.map(function(g, i){ return 'Gate ' + g.num + ' ' + pcts[i] + '%'; }).join('、') + '">' +
    gates.map(function(g, i) {
      var p = pcts[i];
      return '<i class="' + (p >= 100 ? 'd' : p > 0 ? 'c' : '') + '" title="Gate ' + g.num + '・' + g.name + ' ' + p + '%"><b style="width:' + p + '%"></b></i>';
    }).join('') + '</span>';
}
function renderOverview() {
  // Whole project: plain average of every module's completion
  var projectEl = document.getElementById('ov-project');
  if (projectEl) {
    var k = activeProjectKR();
    var pm = Views.overviewProject(calcState(), okrData(), k, new Date());
    var projPct   = pm.projPct;
    var doneMods  = pm.doneMods;
    var totalSecs = pm.totalSecs, doneSecsAll = pm.doneSecsAll;
    var krHtml;
    if (k) {
      var pace    = pm.pace;   // same rule as the OKR page
      var exact   = pm.exact;
      var st      = pm.status;
      krHtml =
        '<div class="ov-project-top">' +
          '<div class="ov-project-label">'+k.label+' '+escHtml(k.kr.title)+'・目標 '+fmtNum(k.target)+'% <span class="okr-status '+st[0]+'">'+st[1]+'</span></div>' +
          '<div class="ov-project-pct">'+fmtNum(exact)+'%</div>' +
        '</div>' +
        '<div class="okr-track"><div class="okr-fill '+st[0]+'" style="width:'+Math.min(exact,100)+'%"></div>' +
          '<div class="okr-mark target" style="left:'+Math.min(k.target,100)+'%"></div>' +
          (pace === null ? '' : '<div class="okr-mark pace" style="left:'+Math.min(pace,100)+'%"></div>')+'</div>' +
        '<div class="ov-project-sub">'+escHtml(k.o.quarter)+'・截止 '+formatDay(k.dueStr)+'・依時程今天應達 '+(pace === null ? '計算中' : fmtNum(pace)+'%')+'・目前還差 '+fmtNum(Math.max(0, k.target - exact))+' 個百分點</div>';
    } else {
      krHtml =
        '<div class="ov-project-top"><div class="ov-project-label">本季 KR</div><div class="ov-project-pct">—</div></div>' +
        '<div class="ov-project-sub">'+(okr.loaded ? '本季 OKR 尚未設定以整體專案完成度計算的 KR（由 Daniel 在 OKR 頁設定）' : '載入中…')+'</div>';
    }

    // The KR is measured by 整體專案完成度, so both read the same figure: show it once
    if (k) {
      projectEl.innerHTML = '<div class="ov-project-card ov-project-one">' +
        krHtml.replace('<div class="ov-project-label">', '<div class="ov-project-label">整體專案完成度＝') +
        '<div class="ov-project-sub">已完成 '+doneMods+' / '+MODULES.length+' 個模組・'+doneSecsAll+' / '+totalSecs+' 小節</div></div>';
    } else projectEl.innerHTML =
      '<div class="ov-project-card">' +
        '<div class="ov-project-top">' +
          '<div class="ov-project-label">整體專案完成度</div>' +
          '<div class="ov-project-pct">'+fmtNum(pm.exact)+'%</div>' +
        '</div>' +
        '<div class="ov-project-track"><div class="ov-project-fill" style="width:'+projPct+'%"></div></div>' +
        '<div class="ov-project-sub">已完成 '+doneMods+' / '+MODULES.length+' 個模組・'+doneSecsAll+' / '+totalSecs+' 小節</div>' +
      '</div>' +
      '<div class="ov-project-card">' + krHtml + '</div>';
  }

  const cardsEl = document.getElementById('ov-module-cards');
  if (!cardsEl) return;
  const single  = currentOvTab !== 'all';
  const mods    = single ? [currentOvTab] : MODULES;
  // In 全部模組, finished modules are folded into one line unless the user reveals them
  const shown   = mods.filter(function(mod){ return single || ovShowDone || modulePct(mod) < 100; });
  const hidden  = mods.filter(function(mod){ return shown.indexOf(mod) < 0; });

  const cst = calcState();
  cardsEl.innerHTML = shown.map(function(mod) {
    const mm       = Views.overviewModule(cst, mod);
    const secCount = mm.secCount;
    const pct      = mm.pct;
    const doneSecs = mm.doneSecs;
    const isOpen   = single || !!ovOpen[mod];
    const gates    = mm.gates;
    const gateRows = mm.gateRows.map(function(gr) {
      const g       = gr.g;
      const gp      = gr.gp;
      const doneSec = gr.doneSec;
      const color   = GATE_COLORS[g.num];
      return '<div class="ov-gate-row">' +
        '<div class="ov-gate-label"><span class="ov-gate-num">Gate '+g.num+'</span>'+g.name+'</div>' +
        '<div class="ov-gate-track"><div class="ov-gate-fill" style="width:'+gp+'%;background:'+color+'"></div></div>' +
        '<div class="ov-gate-pct" style="color:'+GATE_TEXT[g.num]+'">'+gp+'%</div>' +
        '<div class="ov-gate-sections">'+doneSec+'/'+secCount+' 節</div>' +
      '</div>';
    }).join('');
    const sectionRows = mm.sectionRows.map(function(sr) {
      var sec    = sr.sec;
      var gPcts  = sr.gPcts;
      var total  = sr.total;
      var status = total>=100?'done':total>0?'active':'blocked';
      var label  = total>=100?'完成':total>0?'進行中':'未開始';
      var gatePills = gPcts.map(function(p,i){
        var cls = p>=100?'done':p>0?'active':'';
        return '<span class="ov-section-gate '+cls+'" style="'+(p>0?'color:'+GATE_TEXT[i+1]+';background:rgba(var(--fg-rgb),0.06)':'')+'">G'+(i+1)+' '+p+'%</span>';
      }).join('');
      return '<div class="ov-section-row">' +
        '<span class="ov-section-id">'+sec+'</span>' +
        '<div class="ov-section-gates">'+gatePills+'</div>' +
        '<span class="ov-section-pct">'+total+'%</span>' +
        '<span class="ov-section-pill '+status+'">'+label+'</span>' +
      '</div>';
    }).join('');
    // A board row, like 出發看板: where the module stands is read from its five gate segments, not a bare bar
    const gatePcts = mm.gatePcts;
    let curG = mm.curG;
    const where = pct === 0 ? '尚未開始' : curG < 0 ? '全部 Gate 完成' : '目前 Gate ' + gates[curG].num + '・' + gates[curG].name;
    return '<div class="ov-module-card'+(isOpen?' open':'')+(pct===0?' idle':'')+'" id="ov-card-'+mod+'">' +
      '<button type="button" class="ov-module-head" aria-expanded="'+isOpen+'"'+(single ? ' disabled' : act('toggleOvModule', mod))+'>' +
        '<span class="ov-module-name">'+flap(mod)+'</span>' +
        '<span class="ov-module-id"><span class="ov-module-title"></span><small>'+where+'</small></span>' +
        gateSegs(gates, gatePcts, 'ov-gsegs') +
        '<span class="ov-module-pct">'+pct+'%</span>' +
        '<span class="ov-module-sub" title="百分比算的是每個 Gate 的進度；這裡只數五個 Gate 都走完的小節">'+doneSecs+' / '+secCount+' 小節全部完成</span>' +
        '<span class="ov-module-chevron"><svg class=\"chev\" width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.25\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m6 9 6 6 6-6\"/></svg></span>' +
      '</button>' +
      '<div class="ov-module-body">' +
        '<div class="ov-sections-label" style="margin-top:0">'+mm.workflowName+'</div>' +
        '<div class="ov-gates">'+gateRows+'</div>' +
        '<div class="ov-sections-label">小節細項</div>' +
        '<div class="ov-sections">'+sectionRows+'</div>' +
      '</div>' +
    '</div>';
  }).join('') +
  (hidden.length || (!single && ovShowDone && MODULES.some(function(m){ return modulePct(m) >= 100; }))
    ? '<button class="ov-done-toggle"' + act('toggleOvDone') + '>' +
        (ovShowDone ? '收合已完成模組' : '已完成 '+hidden.length+' 個模組（'+hidden.join('、')+'）・點此展開') +
      '</button>'
    : '');

  // Module names go in via textContent (free text typed in 完工預測設定)
  shown.forEach(function(mod) {
    var el = document.querySelector('#ov-card-'+mod+' .ov-module-title');
    var name = (baseline.moduleNames[mod] || '').trim();
    if (el) { el.textContent = name && name !== mod ? name : '（未命名）'; el.classList.toggle('unnamed', !name || name === mod); }
  });
}

/* ═══════════════════════════════════════════════════════════
   CSV EXPORT
═══════════════════════════════════════════════════════════ */
function exportCSV() {
  const now     = new Date();
  const dateStr = now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
  // One CSV with modules separated — matches 整體專案進度 小節細項 format
  var allCsv = '';
  MODULES.forEach(function(mod, modIdx) {
    if (modIdx > 0) allCsv += '\n\n';
    const gates = getGates(mod);
    allCsv += '=== ' + mod + '（' + WORKFLOWS[getWorkflowKey(mod)].name + '）===\n';
    allCsv += '模組,小節,' + gates.map(function(g){ return 'Gate '+g.num+' '+g.name; }).join(',') + ',完成度,狀態\n';
    getSections(mod).forEach(function(sec) {
      const gPcts = gates.map(function(g){ return gatePct(g.num,mod,sec)+'%'; });
      const total = sectionPct(mod, sec);
      const status = total>=100 ? '完成' : total>0 ? '進行中' : '未開始';
      allCsv += mod+','+sec+','+gPcts.join(',')+','+total+'%,'+status+'\n';
    });
  });
  const blob = new Blob(['\ufeff'+allCsv], { type:'text/csv;charset=utf-8;' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = 'BB6_進度備份_' + dateStr + '.csv';
  a.click();
  showToast('CSV 已匯出 ✓');
}


