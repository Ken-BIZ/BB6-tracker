/* ═══════════════════════════════════════════════════════════
   CALC · PROGRESS
   Completion maths for tasks, gates, sections, modules and the whole project. Pure: everything that
   changes at run time comes in as `st` (see calcState() in 04-state.js):
     st.scores   { mod: { sec | '__module__': { taskId: 0 | 5 | 10 } } }
     st.baseline the 完工預測設定 row (moduleWorkflow, videoSections, moduleStart, taskHours, …)
     st.holidays { 'YYYYMMDD': true when a day off }  (forecasts only)
   Config constants (MODULES, WORKFLOWS, TASKS, SECTIONS_PER_MODULE) are read directly.
   The global functions with the old names (getScore, modulePct, …) are thin wrappers over these.
═══════════════════════════════════════════════════════════ */
var Progress = (function() {
  function workflowKey(st, mod) {
    var key = st.baseline.moduleWorkflow[mod];
    if (WORKFLOWS[key]) return key;
    return LEGACY_WORKFLOW_MODULES.indexOf(mod) >= 0 ? 'legacy' : 'ai';
  }
  function tasks(st, mod) { return WORKFLOWS[workflowKey(st, mod)].tasks; }
  function gates(st, mod) { return WORKFLOWS[workflowKey(st, mod)].gates; }

  function sectionCount(st, mod) {
    var total = parseInt(st.baseline.videoSections[mod]) || 0;
    return total > 0 ? total : SECTIONS_PER_MODULE; // default 20
  }
  function sections(st, mod) {
    var prefix = mod.replace('C','');
    var count  = sectionCount(st, mod);
    var result = [];
    for (var i = 1; i <= count; i++) result.push(prefix + '.' + i);
    return result;
  }
  function isLastSection(st, mod, sec) {
    var total = sectionCount(st, mod);
    var num   = parseInt(sec.split('.')[1]);
    return num === total;
  }
  // The module's workflow tasks visible for a given section (filters firstSectionOnly / lastSectionOnly)
  function activeTasks(st, sec, mod) {
    var isFirst  = sec && sec.endsWith('.1');
    var isLast   = isLastSection(st, mod, sec);
    return tasks(st, mod).filter(function(t) {
      if (t.firstSectionOnly  && !isFirst) return false;
      if (t.lastSectionOnly   && !isLast)  return false;
      return true;
    });
  }

  function score(st, taskId, mod, sec) {
    var allScores = st.scores;
    const task = TASKS.find(function(t){ return t.id === taskId; });
    if (task && task.moduleLevel) return (allScores[mod] && allScores[mod]['__module__'] && allScores[mod]['__module__'][taskId]) || 0;
    return (allScores[mod] && allScores[mod][sec] && allScores[mod][sec][taskId]) || 0;
  }
  function isPrereqMet(st, taskId, mod, sec) {
    var allScores = st.scores;
    var task = TASKS.find(function(t){ return t.id === taskId; });
    // lastSectionOnly tasks require ALL sections' prereqs to be complete
    var checkAllSections = task.lastSectionOnly || false;
    return task.prereqs.every(function(p) {
      var pt = TASKS.find(function(t){ return t.id === p; });
      if (pt && pt.moduleLevel) {
        return ((allScores[mod] && allScores[mod]['__module__'] && allScores[mod]['__module__'][p]) || 0) >= 10;
      }
      if (checkAllSections) {
        // All sections must have this prereq completed
        return sections(st, mod).every(function(s) {
          // Skip sections where this prereq task doesn't apply
          var active     = activeTasks(st, s, mod);
          var taskExists = active.some(function(t){ return t.id === p; });
          if (!taskExists) return true; // not applicable — skip
          return score(st, p, mod, s) >= 10;
        });
      }
      return score(st, p, mod, sec) >= 10;
    });
  }
  function prereqPct(st, taskId, mod, sec) {
    const task = TASKS.find(function(t){ return t.id === taskId; });
    if (!task.prereqs.length) return 100;
    return Math.round(task.prereqs.reduce(function(s,p){ return s+score(st,p,mod,sec); },0) / task.prereqs.length * 10);
  }
  function gatePct(st, n, mod, sec) {
    var ts = activeTasks(st, sec, mod).filter(function(t){ return t.gate === n; });
    if (!ts.length) return 0;
    return Math.round(ts.reduce(function(s,t){ return s+score(st,t.id,mod,sec); },0) / (ts.length*10) * 100);
  }
  function sectionPct(st, mod, sec) {
    var active = activeTasks(st, sec, mod);
    if (!active.length) return 0;
    return Math.round(active.reduce(function(s,t){ return s+score(st,t.id,mod,sec); },0) / (active.length*10) * 100);
  }
  function modulePct(st, mod) {
    const secs = sections(st, mod);
    return Math.round(secs.reduce(function(s,sec){ return s+sectionPct(st,mod,sec); },0) / secs.length);
  }
  // Whole project: plain average of every module's completion
  function projectPct(st) {
    return Math.round(MODULES.map(function(m){ return modulePct(st, m); }).reduce(function(a,b){ return a+b; },0) / MODULES.length);
  }
  // 整體專案完成度 with one decimal (projectPct rounds to an integer)
  function projectPctExact(st) { return avg1(MODULES.map(function(m){ return modulePct(st, m); })); }
  function moduleGatePct(st, mod, gateNum) {
    const secs = sections(st, mod);
    if (!secs.length) return 0;
    return Math.round(secs.reduce(function(s,sec){ return s+gatePct(st,gateNum,mod,sec); },0) / secs.length);
  }
  function isGateDone(st, n, mod, sec) {
    var ts = activeTasks(st, sec, mod).filter(function(t){ return t.gate === n; });
    return ts.length > 0 && ts.every(function(t){ return score(st,t.id,mod,sec) >= 10; });
  }

  // Module completion from a { sec: { taskId: score } } map — same rounding as modulePct
  function modulePctFrom(st, mod, secScores) {
    var secs = sections(st, mod);
    if (!secs.length) return 0;
    var sum = 0;
    secs.forEach(function(sec) {
      var active = activeTasks(st, sec, mod);
      if (!active.length) return;
      var s = secScores[sec] || {};
      sum += Math.round(active.reduce(function(a,t){ return a + (s[t.id] || 0); }, 0) / (active.length * 10) * 100);
    });
    return Math.round(sum / secs.length);
  }

  // The log sorted by time; cached per log array, since the same list is replayed many times
  var sortedLogCache = { src: null, list: [] };
  function sortedLog(logData) {
    if (sortedLogCache.src !== logData) {
      sortedLogCache.src  = logData;
      sortedLogCache.list = (logData || []).map(function(e){ return { mod: e.mod, sec: e.sec, taskId: e.taskId, score: parseInt(e.score) || 0, t: new Date(e.ts) }; })
        .sort(function(a,b){ return a.t - b.t; });
    }
    return sortedLogCache.list;
  }
  // Replays the log and returns, for each time (ascending), every module's completion and the project average
  function replayProject(st, logData, times) {
    var entries = sortedLog(logData);
    var state = {};
    MODULES.forEach(function(mod){ state[mod] = {}; });
    var idx = 0;
    return times.map(function(time) {
      while (idx < entries.length && entries[idx].t <= time) {
        var e = entries[idx++];
        if (!state[e.mod]) continue;
        if (!state[e.mod][e.sec]) state[e.mod][e.sec] = {};
        state[e.mod][e.sec][e.taskId] = e.score;
      }
      var mods = {};
      MODULES.forEach(function(mod){ mods[mod] = modulePctFrom(st, mod, state[mod]); });
      return { t: time, mods: mods, project: avg1(MODULES.map(function(m){ return mods[m]; })) };
    });
  }

  // Modules in production: started, or past their start date (todayKey = calKey(today))
  function bottleneckModules(st, todayKey) {
    return MODULES.filter(function(mod) {
      var pct = modulePct(st, mod);
      if (pct >= 100) return false;
      var start = st.baseline.moduleStart[mod];
      return pct > 0 || (start && start.replace(/-/g,'') <= todayKey);
    });
  }
  // A node someone can act on now: in progress, or not started with its prerequisites met
  function isOpenNode(st, t, mod, sec) {
    var sc = score(st, t.id, mod, sec);
    return !(sc >= 10 || (sc === 0 && !isPrereqMet(st, t.id, mod, sec)));
  }
  // 進度填報 我的待處理: the member's open nodes in `mods`, in progress first
  function memberOpenTasks(st, mods, member) {
    var out = [];
    mods.forEach(function(mod) {
      sections(st, mod).forEach(function(sec) {
        activeTasks(st, sec, mod).forEach(function(t) {
          if (t.owners.indexOf(member) < 0) return;
          if (!isOpenNode(st, t, mod, sec)) return;
          out.push({ mod: mod, sec: sec, t: t, doing: score(st, t.id, mod, sec) > 0 });
        });
      });
    });
    // In progress first, then the order modules and sections appear
    return out.sort(function(a, b){ return (b.doing ? 1 : 0) - (a.doing ? 1 : 0); });
  }
  // The member's open nodes counted, and the task they have most of
  function memberPending(st, mods, member) {
    var total = 0, byTask = {};
    mods.forEach(function(mod) {
      sections(st, mod).forEach(function(sec) {
        activeTasks(st, sec, mod).forEach(function(t) {
          if (t.owners.indexOf(member) < 0) return;
          if (!isOpenNode(st, t, mod, sec)) return;
          total++;
          byTask[t.name] = (byTask[t.name] || 0) + 1;
        });
      });
    });
    var top = Object.keys(byTask).sort(function(a, b){ return byTask[b] - byTask[a]; })[0] || null;
    return { total: total, top: top, topCount: top ? byTask[top] : 0 };
  }
  // Where a task's work is: the first 小節 in progress, else the first one ready to start
  function firstPendingSection(st, mods, taskId) {
    var ready = null;
    for (var i = 0; i < mods.length; i++) {
      var secs = sections(st, mods[i]);
      for (var j = 0; j < secs.length; j++) {
        if (!activeTasks(st, secs[j], mods[i]).some(function(t){ return t.id === taskId; })) continue;
        var sc = score(st, taskId, mods[i], secs[j]);
        if (sc >= 10) continue;
        if (sc > 0) return { mod: mods[i], sec: secs[j] };
        if (!ready && isPrereqMet(st, taskId, mods[i], secs[j])) ready = { mod: mods[i], sec: secs[j] };
      }
    }
    return ready;
  }
  // Per gate: nodes still open in one module (module-level tasks count once), with the 小節 they sit in
  function moduleOpenNodes(st, mod) {
    var gs = gates(st, mod).map(function(g){ return { g: g, left: 0, doing: 0, secs: [] }; });
    var once = {};
    sections(st, mod).forEach(function(sec) {
      activeTasks(st, sec, mod).forEach(function(t) {
        if (t.moduleLevel) { if (once[t.id]) return; once[t.id] = true; }
        var sc = score(st, t.id, mod, sec);
        if (sc >= 10) return;
        var row = gs.find(function(x){ return x.g.num === t.gate; });
        if (!row) return;
        row.left++;
        if (sc > 0) row.doing++;
        var e = row.secs.find(function(x){ return x.sec === sec; });
        if (!e) { e = { sec: sec, n: 0, steps: [] }; row.secs.push(e); }
        e.n++;
        e.steps.push({ name: t.name, doing: sc > 0, who: (t.owners || []).join('、') });
      });
    });
    return gs;
  }
  // Index of the gate the module is working in (first gate under 100%), or the gate count when all are done
  function moduleCurrentGate(st, mod) {
    var gs = gates(st, mod);
    for (var i = 0; i < gs.length; i++) if (moduleGatePct(st, mod, gs[i].num) < 100) return i;
    return gs.length;
  }
  // Owner with the most sections ready or in progress inside one module
  function moduleTopOwner(st, mod) {
    var load = {};
    sections(st, mod).forEach(function(sec) {
      activeTasks(st, sec, mod).forEach(function(t) {
        if (!isOpenNode(st, t, mod, sec)) return;
        t.owners.forEach(function(o){ load[o] = (load[o] || 0) + 1; });
      });
    });
    var top = Object.keys(load).sort(function(a, b){ return load[b] - load[a]; })[0];
    return top ? { who: top, n: load[top] } : null;
  }

  return {
    workflowKey: workflowKey, tasks: tasks, gates: gates, sectionCount: sectionCount, sections: sections,
    isLastSection: isLastSection, activeTasks: activeTasks,
    score: score, isPrereqMet: isPrereqMet, prereqPct: prereqPct, gatePct: gatePct, sectionPct: sectionPct,
    modulePct: modulePct, projectPct: projectPct, projectPctExact: projectPctExact, moduleGatePct: moduleGatePct,
    isGateDone: isGateDone, modulePctFrom: modulePctFrom, sortedLog: sortedLog, replayProject: replayProject,
    bottleneckModules: bottleneckModules, memberOpenTasks: memberOpenTasks, memberPending: memberPending,
    firstPendingSection: firstPendingSection, moduleOpenNodes: moduleOpenNodes,
    moduleCurrentGate: moduleCurrentGate, moduleTopOwner: moduleTopOwner
  };
})();
