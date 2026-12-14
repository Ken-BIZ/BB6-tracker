/* ═══════════════════════════════════════════════════════════
   CALC · VIEW MODELS
   What 專案概況 (卡關, 出發看板) and 整體專案進度 show, as plain data. Each render function in
   13-kr-view.js / 09-render-overview.js asks for its model here and only turns it into HTML.
   Pure: `st` / `od` as in progress.js and kr.js.
═══════════════════════════════════════════════════════════ */
var Views = (function() {
  // 卡關: per workflow, every task's sections by state; the busiest gate and owner; the top 3 tasks
  function bottleneck(st, mods) {
    var workflows = [];
    var pending = [];   // every task with sections waiting on someone, across workflows
    Object.keys(WORKFLOWS).forEach(function(key) {
      var wfMods = mods.filter(function(m){ return Progress.workflowKey(st, m) === key; });
      if (!wfMods.length) return;
      var wf = WORKFLOWS[key];
      var byOwner = {};
      var rows = wf.tasks.map(function(t) {
        var c = { done: 0, doing: 0, ready: 0, waiting: 0, total: 0 };
        var perMod = {};
        wfMods.forEach(function(mod) {
          Progress.sections(st, mod).forEach(function(sec) {
            if (Progress.activeTasks(st, sec, mod).indexOf(t) < 0) return;
            var sc = Progress.score(st, t.id, mod, sec);
            c.total++;
            if (sc >= 10) c.done++;
            else if (sc > 0) { c.doing++; perMod[mod] = (perMod[mod] || 0) + 1; }
            else if (Progress.isPrereqMet(st, t.id, mod, sec)) { c.ready++; perMod[mod] = (perMod[mod] || 0) + 1; }
            else c.waiting++;
          });
        });
        if (c.ready + c.doing > 0) {
          var gate = wf.gates.filter(function(g){ return g.num === t.gate; })[0];
          pending.push({ t: t, c: c, wf: wf, gate: gate, perMod: perMod });
        }
        t.owners.forEach(function(o) {
          byOwner[o] = byOwner[o] || { ready: 0, doing: 0 };
          byOwner[o].ready += c.ready; byOwner[o].doing += c.doing;
        });
        return { t: t, c: c };
      });
      var owners = TASK_OWNERS.filter(function(o){ return byOwner[o]; });
      var top = owners.slice().sort(function(a,b){ return (byOwner[b].ready + byOwner[b].doing) - (byOwner[a].ready + byOwner[a].doing); })[0];
      workflows.push({ wf: wf, mods: wfMods, rows: rows, byOwner: byOwner, owners: owners, top: top });
    });
    // The gate holding the most pending sections (ready + in progress), and who it waits on, for the verdict card
    var gateLoad = {};
    pending.forEach(function(p) {
      var key = p.wf.name + '|' + p.t.gate;
      var g = gateLoad[key] = gateLoad[key] || { wf: p.wf, num: p.t.gate, name: p.gate ? p.gate.name : '', ready: 0, doing: 0, owners: {} };
      g.ready += p.c.ready; g.doing += p.c.doing;
      p.t.owners.forEach(function(o){ g.owners[o] = (g.owners[o] || 0) + p.c.ready + p.c.doing; });
    });
    var topGate = Object.keys(gateLoad).map(function(k){ return gateLoad[k]; }).sort(function(a, b){ return (b.ready + b.doing) - (a.ready + a.doing); })[0];
    var topOwner = topGate ? Object.keys(topGate.owners).sort(function(a, b){ return topGate.owners[b] - topGate.owners[a]; })[0] : null;
    // Most pending sections first; ties go to the task with more not yet started
    pending.sort(function(a, b){ return (b.c.ready + b.c.doing) - (a.c.ready + a.c.doing) || b.c.ready - a.c.ready; });
    var top = pending.slice(0, 3).map(function(p) {
      return { t: p.t, c: p.c, wf: p.wf, gate: p.gate, perMod: p.perMod,
        load: p.c.ready + p.c.doing,
        where: Object.keys(p.perMod).map(function(m){ return m + ' ' + p.perMod[m]; }).join('、'),
        go: Progress.firstPendingSection(st, mods, p.t.id) };
    });
    return { workflows: workflows, topGate: topGate || null, topOwner: topOwner || null, top: top };
  }

  // 出發看板: every module's forecast and state against the KR `k` (may be null), sorted by forecast date
  function board(st, k, today) {
    var N = MODULES.length;
    var share = 100 / N;
    var rows = Forecast.modulesByForecast(st).map(function(mod) {
      var f = Forecast.moduleForecast(st, mod);
      var state = f.currentPct >= 100 ? 'done' : !f.completionDate ? 'unknown' : (k && f.completionDate >= k.endEx) ? 'late' : f.completionDate < today ? 'overdue' : 'ontime';
      return { mod: mod, f: f, state: state, remain: (100 - f.currentPct) / N };
    });
    // Not started and no forecast yet: folded into one line instead of a row each
    var idle = rows.filter(function(r){ return r.state === 'unknown' && r.f.currentPct === 0; });
    var open = rows.filter(function(r){ return r.state !== 'done' && idle.indexOf(r) < 0; });
    var done = rows.filter(function(r){ return r.state === 'done'; });
    // Past-due modules have already missed their own forecast, so only their current progress counts
    var reachable = rows.reduce(function(s, r){ return s + (r.state === 'done' || r.state === 'ontime' ? 100 : r.f.currentPct); }, 0) / N;
    var shownIdle = idle.slice(0, 2);
    var shown = open.concat(shownIdle.map(function(r){ return { mod: r.mod, f: r.f, state: 'idle', remain: r.remain }; }))
      .map(function(r) {
        r.gates = Progress.gates(st, r.mod);
        r.cur   = Progress.moduleCurrentGate(st, r.mod);
        r.owner = r.state === 'idle' ? null : Progress.moduleTopOwner(st, r.mod);
        r.name  = (st.baseline.moduleNames[r.mod] || '').trim();
        return r;
      });
    var whos = shown.map(function(r){ return r.owner ? r.owner.who : null; }).filter(Boolean);
    return {
      share: share, rows: rows, idle: idle, open: open, done: done, shown: shown, moreIdle: idle.slice(2),
      reachable: reachable,
      ontime:  rows.filter(function(r){ return r.state === 'ontime'; }),
      overdue: rows.filter(function(r){ return r.state === 'overdue'; }),
      noForecast: rows.filter(function(r){ return r.state === 'unknown'; }),
      // When every listed module waits on the same person the column is dropped
      oneWho: whos.length > 1 && whos.every(function(w){ return w === whos[0]; }) ? whos[0] : null
    };
  }

  // 整體專案進度 header: completion counts, plus the KR `k` (may be null) judged at `now`
  function overviewProject(st, od, k, now) {
    var pcts = MODULES.map(function(m){ return Progress.modulePct(st, m); });
    var totalSecs = 0, doneSecsAll = 0;
    MODULES.forEach(function(mod) {
      Progress.sections(st, mod).forEach(function(sec) {
        totalSecs++;
        if (Progress.sectionPct(st, mod, sec) >= 100) doneSecsAll++;
      });
    });
    return {
      projPct: Progress.projectPct(st),
      exact: Progress.projectPctExact(st),
      doneMods: pcts.filter(function(p){ return p >= 100; }).length,
      totalSecs: totalSecs, doneSecsAll: doneSecsAll,
      pace: k ? KRCalc.paceAt(st, od, k.kr, now) : null,   // same rule as the OKR page
      status: k ? KRCalc.status(st, od, k.kr, now) : null
    };
  }
  // 整體專案進度 row for one module: gates, sections, and where it stands
  function overviewModule(st, mod) {
    var sections = Progress.sections(st, mod);
    var secCount = sections.length;
    var gates    = Progress.gates(st, mod);
    var gatePct  = function(n, sec){ return Progress.gatePct(st, n, mod, sec); };
    var gatePcts = gates.map(function(g){ return Math.round(sections.reduce(function(s,sec){ return s+gatePct(g.num,sec); },0) / (secCount || 1)); });
    return {
      sections: sections, secCount: secCount, gates: gates, gatePcts: gatePcts,
      pct: Progress.modulePct(st, mod),
      doneSecs: sections.filter(function(sec){ return Progress.sectionPct(st,mod,sec) >= 100; }).length,
      workflowName: WORKFLOWS[Progress.workflowKey(st, mod)].name,
      gateRows: gates.map(function(g) {
        return { g: g,
          gp: Math.round(sections.reduce(function(s,sec){ return s+gatePct(g.num,sec); },0) / secCount),
          doneSec: sections.filter(function(sec){ return gatePct(g.num,sec) >= 100; }).length };
      }),
      sectionRows: sections.map(function(sec) {
        return { sec: sec, gPcts: gates.map(function(g){ return gatePct(g.num,sec); }), total: Progress.sectionPct(st, mod, sec) };
      }),
      curG: gatePcts.findIndex(function(p){ return p < 100; })
    };
  }

  return { bottleneck: bottleneck, board: board, overviewProject: overviewProject, overviewModule: overviewModule };
})();
