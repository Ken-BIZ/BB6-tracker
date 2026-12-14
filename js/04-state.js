/* ═══════════════════════════════════════════════════════════
   STATE
═══════════════════════════════════════════════════════════ */
let currentMember  = null;
let currentModule  = 'C1';
let currentSection = '1.1';
let currentOvTab   = 'all';
let allScores      = {};
let moduleListeners = {};
let moduleLoaded = {};       // module -> its scores have arrived at least once
let baselineReady = false;   // settings_baseline row applied
let trendModule    = '__project__';   // '__project__' = 整體專案 (KR)
let trendTab       = 'single';

function initScores() {
  MODULES.forEach(mod => {
    allScores[mod] = { '__module__': {} };
    TASKS.filter(t =>  t.moduleLevel).forEach(t => allScores[mod]['__module__'][t.id] = 0);
    const prefix = mod.replace('C','');
    for (let i = 1; i <= SECTIONS_PER_MODULE; i++) {
      const sec = prefix + '.' + i;
      allScores[mod][sec] = {};
      TASKS.filter(t => !t.moduleLevel).forEach(t => allScores[mod][sec][t.id] = 0);
    }
  });
}
initScores();

function hasFullEditAccess(member) { return member === 'Ken' || isAdmin(member); }
function canEditBaseline(member) { return ['Ken','Daniel'].indexOf(member) >= 0 || isAdmin(member); }

function getModuleSectionCount(mod) {
  var total = parseInt(baseline.videoSections[mod]) || 0;
  return total > 0 ? total : SECTIONS_PER_MODULE; // default 20
}

function getSections(mod) {
  var prefix = mod.replace('C','');
  var count  = getModuleSectionCount(mod);
  var result = [];
  for (var i = 1; i <= count; i++) result.push(prefix + '.' + i);
  return result;
}

function isLastSection(mod, sec) {
  var total = getModuleSectionCount(mod);
  var num   = parseInt(sec.split('.')[1]);
  return num === total;
}
// Returns the module's workflow tasks visible for a given section (filters firstSectionOnly)
function getActiveTasks(sec, mod) {
  var isFirst  = sec && sec.endsWith('.1');
  var isLast   = isLastSection(mod, sec);
  return getTasks(mod).filter(function(t) {
    if (t.firstSectionOnly  && !isFirst) return false;
    if (t.lastSectionOnly   && !isLast)  return false;
    return true;
  });
}

