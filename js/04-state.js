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

// Everything the calc layer (js/calc/) needs from the live app state, read fresh on every call
function calcState() { return { scores: allScores, baseline: baseline, holidays: holidayCal }; }
// The OKR data the KR maths reads (log = score history, null until loaded)
function okrData() { return { objectives: okr.objectives, krs: okr.krs, updates: okr.updates, log: lastLogData }; }

function getModuleSectionCount(mod) { return Progress.sectionCount(calcState(), mod); }
function getSections(mod) { return Progress.sections(calcState(), mod); }
function isLastSection(mod, sec) { return Progress.isLastSection(calcState(), mod, sec); }
// Returns the module's workflow tasks visible for a given section (filters firstSectionOnly)
function getActiveTasks(sec, mod) { return Progress.activeTasks(calcState(), sec, mod); }

