/* ═══════════════════════════════════════════════════════════
   RENDER GATES
═══════════════════════════════════════════════════════════ */
// Track last rendered mod+sec to know when to rebuild
let _lastRenderKey = '';

function renderGates() {
  const container = document.getElementById('gates-grid');
  if (!container) return;
  const renderKey = currentModule + '|' + currentSection + '|' + getWorkflowKey(currentModule);
  const gates     = getGates(currentModule);
  // Only rebuild DOM when module, section or workflow actually changes
  if (_lastRenderKey === renderKey && container.querySelectorAll('.gate-col').length === gates.length) {
    refreshAll();
    return;
  }
  _lastRenderKey = renderKey;
  container.innerHTML = '';
  container.classList.toggle('gates-4', gates.length === 4);
  const mod = currentModule, sec = currentSection;

  gates.forEach(function(gate) {
    const pct   = gatePct(gate.num, mod, sec);
    const done  = isGateDone(gate.num, mod, sec);
    const col   = document.createElement('div');
    col.className = 'gate-col';
    col.innerHTML =
      '<div class="gate-header">' +
        '<div class="gate-num">Gate ' + gate.num + '</div>' +
        '<div class="gate-name">' + gate.name + '</div>' +
        '<div class="gate-goal">' + gate.goal + '</div>' +
      '</div>' +
      '<div class="gate-progress-row">' +
        '<div class="gate-progress-track"><div class="gate-progress-fill" id="gfill-'+gate.num+'" style="width:'+pct+'%"></div></div>' +
        '<div class="gate-pct-text" id="gpct-'+gate.num+'">'+pct+'%</div>' +
      '</div>' +
      '<div class="gate-unlock">' +
        '<div class="unlock-dot '+(done?'on':'')+'" id="udot-'+gate.num+'"></div>' +
        '<span id="utext-'+gate.num+'">'+(done?'已解鎖下一關':gate.unlock)+'</span>' +
      '</div>';

    const taskWrap = document.createElement('div');
    taskWrap.className = 'task-rows';

    getActiveTasks(sec, mod).filter(function(task){ return task.gate === gate.num; }).forEach(function(task) {
      const score    = getScore(task.id, mod, sec);
      const pre      = prereqState(task, mod, sec, score);
      const isOwner  = currentMember && task.owners.indexOf(currentMember) >= 0;
      const isBlocked= pre.blocked;
      const canEdit  = (isOwner || hasFullEditAccess(currentMember)) && !isBlocked;

      const prereqText = prereqHintHTML(pre);

      const chips = task.owners.map(function(o){
        return '<span class="owner-chip '+CHIP_CLASS[o]+'">'+o+'</span>';
      }).join('');

      const row = document.createElement('div');
      row.className = 'task-row' + (isBlocked?' blocked':'') + (isOwner?' mine':'');
      row.id = 'task-row-' + task.id.replace('-','_');

            const gateColor = GATE_COLORS[task.gate];
      const statusKey = score===0?'s0':score===5?'s5':'s10';
      const statusTxt = score===0?'未開始':score===5?'進行中':'完成';

      var nodeBtns = scoreBtnsHTML(task, score, canEdit);

      row.innerHTML =
        '<div class="task-row-top" style="margin-bottom:10px">' +
          '<div class="task-id-badge" style="background:color-mix(in srgb,'+gateColor+' 16%,transparent);color:'+GATE_TEXT[task.gate]+'">'+task.id+'</div>' +
          '<div class="task-row-name">'+task.name+'</div>' + chips +
        '</div>' +
        '<div class="score-row" style="align-items:stretch;gap:6px" id="nodebtn-'+task.id.replace('-','_')+'">' +
          nodeBtns +
        '</div>' +
        (currentMember && !isOwner && !hasFullEditAccess(currentMember)
          ? '<div class="score-lock">不是你的任務，由 '+task.owners.join('、')+' 填報</div>' : '') +
        prereqText;

      taskWrap.appendChild(row);
    });
    col.appendChild(taskWrap);
    container.appendChild(col);
  });
}

// Prerequisite state for one task row. A task already marked stays editable even if a prerequisite
// was later reopened, so its owner can correct it; the hint then says what is out of order.
function prereqState(task, mod, sec, score) {
  if (!task.prereqs.length) return { blocked: false, html: '' };
  var ok = isPrereqMet(task.id, mod, sec), list = task.prereqs.join('、'), pct = prereqPct(task.id, mod, sec);
  if (ok) return { blocked: false, cls: 'ok', text: '✓ 前置任務有產出，可進行', hidden: score === 10 };
  if (score > 0) return { blocked: false, cls: 'blocked', text: '⬡ 前置 ' + list + ' 還在 ' + pct + '%，這項已先標「' + (score === 10 ? '完成' : '進行中') + '」', hidden: false };
  return { blocked: true, cls: 'blocked', text: '⬡ 等待前置：' + list + '（目前 ' + pct + '%）', hidden: false };
}
function prereqHintHTML(st) {
  return st.cls ? '<div class="prereq-hint ' + st.cls + '"' + (st.hidden ? ' hidden' : '') + '>' + st.text + '</div>' : '';
}

// One filled segment = the current state; the others stay outline-only. Gate colour lives on the pressed border.
function scoreBtnsHTML(task, sc, canEdit) {
  var vals = [0, 5, 10], labels = ['未開始', '進行中', '完成'];
  return vals.map(function(v, i) {
    return '<button type="button" class="score-btn" aria-pressed="' + (sc === v) + '" style="--gate-c:' + GATE_COLORS[task.gate] + '"' +
      (canEdit ? ' onclick="updateScore(\'' + task.id + '\',' + v + ')"' : ' disabled') + '>' + labels[i] + '</button>';
  }).join('');
}

/* ═══════════════════════════════════════════════════════════
   RENDER MEMBERS
═══════════════════════════════════════════════════════════ */
// 進度填報 for the person reporting: their open tasks across sections, or a hint when only viewing
function memberOpenTasks(member) {
  var out = [];
  bottleneckModules().forEach(function(mod) {
    getSections(mod).forEach(function(sec) {
      getActiveTasks(sec, mod).forEach(function(t) {
        if (t.owners.indexOf(member) < 0) return;
        var sc = getScore(t.id, mod, sec);
        if (sc >= 10 || (sc === 0 && !isPrereqMet(t.id, mod, sec))) return;
        out.push({ mod: mod, sec: sec, t: t, doing: sc > 0 });
      });
    });
  });
  // In progress first, then the order modules and sections appear
  return out.sort(function(a, b){ return (b.doing ? 1 : 0) - (a.doing ? 1 : 0); });
}
// From a summary chip or 我的待處理: open that 小節 and bring its reporting area into view
function goToTaskAndShow(mod, sec) {
  goToTask(mod, sec);
  var target = document.querySelector('#page-tracker .reporter-title-row');
  if (!target) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(function() {
    target.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    var grid = document.getElementById('gates-grid');
    if (grid) { grid.classList.remove('just-opened'); void grid.offsetWidth; grid.classList.add('just-opened'); }
  });
}
function goToTask(mod, sec) {
  if (mod !== currentModule) switchRModule(mod);
  if (sec !== currentSection) { currentSection = sec; document.getElementById('section-select').value = sec; switchSection(sec); }
  navReadSection(mod, sec);
}
var myOpenAll = false;
function renderTrackerAssist() {
  var el = document.getElementById('tracker-assist');
  if (!el) return;
  if (!currentMember) {
    el.innerHTML = AUTH_DOMAIN
      ? '<div class="viewonly-banner">你的帳號目前只能檢視；需要填報權限請找 Ken 設定</div>'
      : '<div class="viewonly-banner">目前只檢視，選你的名字才能填報 <button type="button" class="kr-stuck-link" onclick="showLogin()">選擇身分</button></div>';
    return;
  }
  var open = memberOpenTasks(currentMember);
  if (!open.length) { el.innerHTML = '<div class="my-open empty">' + escHtml(currentMember) + '，你目前沒有等著處理的任務。</div>'; return; }
  // One chip per module × task; it opens the first open section and says how many sections are waiting
  var groups = [], byKey = {};
  open.forEach(function(o) {
    var key = o.mod + '|' + o.t.id;
    var g = byKey[key];
    if (!g) { g = byKey[key] = { mod: o.mod, t: o.t, secs: [], doing: 0 }; groups.push(g); }
    g.secs.push(o.sec);
    if (o.doing) g.doing++;
  });
  // The current module's work first, then a handful; the rest behind 顯示全部
  groups.sort(function(a, b){ return (b.mod === currentModule) - (a.mod === currentModule); });
  var SHOW = 4, shown = myOpenAll ? groups : groups.slice(0, SHOW);
  el.innerHTML = '<div class="my-open"><div class="my-open-head">我的待處理 <b>' + open.length + '</b> 個小節' +
      (groups.length > SHOW ? '<button type="button" class="my-open-more" onclick="myOpenAll=!myOpenAll;renderTrackerAssist()">' + (myOpenAll ? '收起' : '顯示全部 ' + groups.length + ' 項') + '</button>' : '') +
    '</div><div class="my-open-list">' +
    shown.map(function(g) {
      var here = g.mod === currentModule && g.secs.indexOf(currentSection) >= 0;
      var next = here ? g.secs[(g.secs.indexOf(currentSection) + 1) % g.secs.length] : g.secs[0];
      return '<button type="button" class="my-open-item' + (here ? ' here' : '') + '"' + (here ? ' aria-current="true"' : '') +
        ' title="' + g.secs.join('、') + '" onclick="goToTaskAndShow(\'' + g.mod + '\',\'' + next + '\')"><span class="my-open-where">' + g.mod + '</span>' +
        escHtml(g.t.name) + '<span class="my-open-st">' + g.secs.length + ' 個小節' + (g.doing ? '・進行中 ' + g.doing : '') + '</span></button>';
    }).join('') +
  '</div></div>';
}
// First visit to 進度填報 with a name picked: open on that person's first open task
var trackerOpened = false;
function openTrackerOnMyWork() {
  if (trackerOpened || !currentMember) return;
  trackerOpened = true;
  var first = memberOpenTasks(currentMember)[0];
  if (first) goToTask(first.mod, first.sec);
}

/* ── 進度填報: the chosen module at a glance — completion, and where nodes are still open per Gate ──
   A node is one task in one 小節; module-level tasks count once. */
function moduleOpenNodes(mod) {
  var gates = getGates(mod).map(function(g){ return { g: g, left: 0, doing: 0, secs: [] }; });
  var once = {};
  getSections(mod).forEach(function(sec) {
    getActiveTasks(sec, mod).forEach(function(t) {
      if (t.moduleLevel) { if (once[t.id]) return; once[t.id] = true; }
      var sc = getScore(t.id, mod, sec);
      if (sc >= 10) return;
      var row = gates.find(function(x){ return x.g.num === t.gate; });
      if (!row) return;
      row.left++;
      if (sc > 0) row.doing++;
      var e = row.secs.find(function(x){ return x.sec === sec; });
      if (!e) { e = { sec: sec, n: 0, steps: [] }; row.secs.push(e); }
      e.n++;
      e.steps.push({ name: t.name, doing: sc > 0, who: (t.owners || []).join('、') });
    });
  });
  return gates;
}
function renderModuleSummary() {
  var el = document.getElementById('tracker-summary');
  if (!el) return;
  var mod = currentModule;
  if (!moduleLoaded[mod] || !baselineReady) {
    el.innerHTML = '<div class="tsum tsum-loading" role="status"><i class="board-skel"></i><span class="sr-only">讀取 ' + mod + ' 進度中</span></div>';
    return;
  }
  var pct = modulePct(mod), gates = moduleOpenNodes(mod), secs = getSections(mod);
  var left = gates.reduce(function(a, g){ return a + g.left; }, 0);
  var doing = gates.reduce(function(a, g){ return a + g.doing; }, 0);
  var name = (baseline.moduleNames[mod] || '').trim();
  var SHOW = 8;
  el.innerHTML = '<section class="tsum" aria-label="' + mod + ' 模組進度">' +
    '<div class="tsum-head">' +
      '<div class="tsum-main">' +
        '<div class="tsum-title"><span class="tsum-mod">' + mod + '</span>' + escHtml(name || '模組進度') + '</div>' +
        '<div class="tsum-sub">' + (left
          ? '共 ' + secs.length + ' 個小節・還有 <b>' + left + '</b> 個節點待完成' + (doing ? '（進行中 ' + doing + '）' : '')
          : '共 ' + secs.length + ' 個小節・全部節點都完成了') + '</div>' +
        '<div class="tsum-bar" aria-hidden="true"><i style="width:' + Math.min(100, pct) + '%"></i></div>' +
      '</div>' +
      '<div class="tsum-pct"><div class="tsum-pct-val">' + flap(pct + '%') + '</div><div class="tsum-pct-label">模組完成度</div></div>' +
    '</div>' +
    (function(){
      var done = gates.filter(function(r){ return !r.left; });
      return done.length && done.length < gates.length
        ? '<div class="tsum-done">✓ ' + done.map(function(r){ return 'Gate ' + r.g.num + ' ' + escHtml(r.g.name); }).join('、') + ' 已全部完成</div>' : '';
    })() +
    '<div class="tsum-gates" style="--n:' + Math.max(1, gates.filter(function(r){ return r.left; }).length || gates.length) + '">' + gates.filter(function(r){ return r.left || gates.every(function(x){ return !x.left; }); }).map(function(row) {
      var g = row.g, gp = moduleGatePct(mod, g.num);
      return '<div class="tsum-gate' + (row.left ? '' : ' done') + '" style="--gc:' + GATE_COLORS[g.num] + ';--gt:' + GATE_TEXT[g.num] + '">' +
        '<div class="tsum-gname"><span>Gate ' + g.num + '</span>' + escHtml(g.name) + '</div>' +
        '<div class="tsum-gnum"><span>' + (row.left
          ? '待完成 <b>' + row.left + '</b> 個節點' + (row.doing ? '・進行中 ' + row.doing : '')
          : '這個 Gate 全部完成') + '</span><span class="tsum-gpct">' + gp + '%</span></div>' +
        '<div class="tsum-gbar" aria-hidden="true"><i style="width:' + Math.min(100, gp) + '%"></i></div>' +
        (row.secs.length ? '<div class="tsum-secs">' + row.secs.slice(0, SHOW).map(function(e) {
          var here = e.sec === currentSection;
          var tipId = 'tsum-tip-' + mod + '-' + g.num + '-' + e.sec.replace(/\W/g, '_');
          return '<span class="tsum-secwrap"><button type="button" class="tsum-sec' + (here ? ' here' : '') + '"' + (here ? ' aria-current="true"' : '') +
            ' aria-describedby="' + tipId + '" onclick="goToTaskAndShow(\'' + mod + '\',\'' + e.sec + '\')">' + e.sec + '</button>' +
            '<span class="tsum-tip" role="tooltip" id="' + tipId + '"><b>' + e.sec + ' 還缺</b>' + e.steps.map(function(st) {
              return '<span class="tsum-step"><i class="' + (st.doing ? 'doing' : '') + '"></i>' + escHtml(st.name) + '<small>' + (st.doing ? '進行中' : '未開始') + (st.who ? '・' + escHtml(st.who) : '') + '</small></span>';
            }).join('') + '</span></span>';
        }).join('') + (row.secs.length > SHOW ? '<span class="tsum-more">另有 ' + (row.secs.length - SHOW) + ' 個小節</span>' : '') + '</div>' : '') +
      '</div>';
    }).join('') + '</div>' +
  '</section>';
}

function renderMembers() {
  renderModuleSummary();
  renderTrackerAssist();
  const container = document.getElementById('members-grid');
  if (!container) return;
  container.innerHTML = '';
  const mod = currentModule, sec = currentSection;

  TASK_OWNERS.forEach(function(member) {
    const myTasks = getActiveTasks(sec, mod).filter(function(t){ return t.owners.indexOf(member) >= 0; });
    if (!myTasks.length) return;  // no part in this module's workflow
    const myPct   =Math.round(myTasks.reduce(function(s,t){ return s+getScore(t.id,mod,sec); },0) / (myTasks.length*10) * 100);
    const done    = myTasks.filter(function(t){ return getScore(t.id,mod,sec) >= 10; }).length;
    const blocked = myTasks.filter(function(t){ return !isPrereqMet(t.id,mod,sec) && getScore(t.id,mod,sec) < 10; });
    const ready   = myTasks.filter(function(t){ return  isPrereqMet(t.id,mod,sec) && getScore(t.id,mod,sec) < 10; });

    const capText = ready.length===0 && done===myTasks.length ? '本小節全部完成'
      : ready.length===0 ? '等待前置（'+blocked.map(function(t){return t.id;}).join('、')+'）'
      : '可進行 '+ready.length+' 項：'+ready.map(function(t){return t.id;}).join('、');

    const bClass = (ready.length>0||done===myTasks.length) ? 'clear' : 'waiting';
    const bText  = ready.length>0 ? '✓ '+ready.length+' 項可開始'
      : done===myTasks.length ? '✓ 全部完成'
      : '⏸ 等待上游：'+(blocked[0] ? blocked[0].prereqs.join('、') : '-');

    const taskRows = myTasks.map(function(t) {
      const sc = getScore(t.id,mod,sec);
      const iB = !isPrereqMet(t.id,mod,sec) && sc < 10;
      return '<div class="member-task-row">' +
        '<span class="mtask-id">'+t.id+'</span>' +
        '<span class="mtask-name" style="opacity:'+(iB?'.4':'1')+'">'+t.name+'</span>' +
        '<div class="mtask-bar-wrap"><div class="mtask-bar" style="width:'+(sc*10)+'%"></div></div>' +
        '<span class="mtask-score" style="opacity:'+(iB?'.35':'1')+'">'+sc+'</span>' +
      '</div>';
    }).join('');

    const card = document.createElement('div');
    card.className = 'member-card ' + OWNER_CLASS[member];
    card.innerHTML =
      '<div class="member-head">' +
        '<div class="member-name">'+member+'</div>' +
        '<div class="member-meta">'+myTasks.length+' 項 · '+done+' 完成</div>' +
      '</div>' +
      '<div class="member-body">' +
        '<div class="member-stat-row">' +
          '<div class="member-stat"><div class="member-stat-label">完成度</div><div class="member-stat-val stat-yellow">'+myPct+'%</div></div>' +
          '<div class="member-stat"><div class="member-stat-label">可開始</div><div class="member-stat-val '+(ready.length>0?'stat-green':'stat-muted')+'">'+ready.length+'</div></div>' +
          '<div class="member-stat"><div class="member-stat-label">待解鎖</div><div class="member-stat-val" style="color:rgba(var(--fg-rgb),0.6)">'+blocked.length+'</div></div>' +
        '</div>' +
        '<div class="bottleneck-box '+bClass+'">'+bText+'</div>' +
        (done===myTasks.length ? '' :   // the 全部完成 box above already says it
        '<div class="capacity-box">' +
          '<div class="capacity-label">本週排程建議</div>' +
          '<div class="capacity-text">'+capText+'</div>' +
        '</div>') +
        '<div class="member-tasks-label">任務詳情</div>' +
        taskRows +
      '</div>';
    container.appendChild(card);
  });
}

/* ═══════════════════════════════════════════════════════════
   REFRESH ALL
═══════════════════════════════════════════════════════════ */
function refreshAll() {
  const mod = currentModule, sec = currentSection;
  getGates(mod).forEach(function(gate) {
    const pct  = gatePct(gate.num, mod, sec);
    const done = isGateDone(gate.num, mod, sec);
    var fill = document.getElementById('gfill-'+gate.num);
    var pEl  = document.getElementById('gpct-'+gate.num);
    var dot  = document.getElementById('udot-'+gate.num);
    var utxt = document.getElementById('utext-'+gate.num);
    if (fill) fill.style.width  = pct+'%';
    if (pEl)  pEl.textContent   = pct+'%';
    if (dot)  dot.classList.toggle('on', done);
    if (utxt) utxt.textContent  = done ? '已解鎖下一關' : gate.unlock;
  });
  TASKS.forEach(function(task) {
    var row = document.getElementById('task-row-'+task.id.replace('-','_'));
    if (!row) return;
    const sc       = getScore(task.id, mod, sec);
    const pre      = prereqState(task, mod, sec, sc);
    const isOwner  = currentMember && task.owners.indexOf(currentMember) >= 0;
    row.classList.toggle('blocked', pre.blocked);
    var hint = row.querySelector('.prereq-hint');
    if (hint) { hint.className = 'prereq-hint ' + pre.cls; hint.textContent = pre.text; hint.hidden = pre.hidden; }
    const canEdit   = (isOwner || hasFullEditAccess(currentMember)) && !pre.blocked;
    const gateColor = GATE_COLORS[task.gate];
    // Rebuild node buttons in place (fast — just 3 buttons)
    var btnRow = document.getElementById('nodebtn-'+task.id.replace('-','_'));
    if (btnRow) {
      btnRow.innerHTML = scoreBtnsHTML(task, sc, canEdit);
    }
  });
  renderMembers();
}

