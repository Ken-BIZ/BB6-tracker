/* ═══════════════════════════════════════════════════════════
   PERMISSIONS
   The one place the front end decides who may do what. Every check takes the member explicitly
   (null = view only) and reads only config, so it is the same answer everywhere it is asked.
   This only shapes the UI: Supabase's row rules are what actually allow or refuse a write
   (company accounts read; members in bb6_members write).
═══════════════════════════════════════════════════════════ */
function isAdmin(member) { return ADMINS.indexOf(member) >= 0; }
// A name the app knows (the name picker's list, or an admin)
function isKnownUser(name) { return MEMBERS.indexOf(name) >= 0 || isAdmin(name); }

// Ken and admins can report any task (helping someone else), download the data snapshot
function hasFullEditAccess(member) { return member === 'Ken' || isAdmin(member); }
// 完工預測設定
function canEditBaseline(member) { return ['Ken','Daniel'].indexOf(member) >= 0 || isAdmin(member); }

// 進度填報: the task is the member's own (AI tasks belong to nobody here; Ken reports them with full access)
function isTaskOwner(member, task) { return !!member && task.owners.indexOf(member) >= 0; }
// May press the task's buttons at all (a task waiting on its prerequisites is still locked by the caller)
function canEditTask(member, task) { return isTaskOwner(member, task) || hasFullEditAccess(member); }
// Who a report counts for: the person filling it in when the task is theirs; when Ken or an admin
// fills in someone else's task to help, the task's owner (AI tasks belong to Ken, who reports them)
function scoreCreditTo(task, member) {
  var owners = task.owners.map(function(o){ return o === 'AI' ? 'Ken' : o; });
  return owners.indexOf(member) >= 0 || !owners.length ? member : owners[0];
}

// OKR: objectives and KRs (Daniel, admins); a manual KR's progress (its updaters, admins);
// a KR's due date and milestones (Daniel, Ken, admins)
function canEditOKR(member) { return member === 'Daniel' || isAdmin(member); }
function canUpdateKR(member, kr) { return (kr.updaters || []).indexOf(member) >= 0 || isAdmin(member); }
function canEditKRSchedule(member) { return ['Daniel','Ken'].indexOf(member) >= 0 || isAdmin(member); }
