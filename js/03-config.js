/* ═══════════════════════════════════════════════════════════
   CONFIG
═══════════════════════════════════════════════════════════ */
const MODULES             = ['C1','C2','C3','C4','C5','C6','C7','C8','C9','C10','C11','C12','C13','C14','C15','C16','C17','C18','C19','TA1','TA4','TA5'];
// Section ids are '<module number>.<n>' for C modules (C3 → 3.1) and '<module>.<n>' otherwise (TA1 → TA1.1)
const SECTIONS_PER_MODULE = 20;

// Each module follows one workflow (chosen in 完工預測設定). Task ids are unique
// across workflows, so scores saved under one never show up in the other.
const WORKFLOWS = {
  ai: {
    name: 'AI 協作流程',
    tasks: [
      { id:'A1-1', gate:1, name:'取得原檔',                                   owners:['Daniel'], prereqs:[],       moduleLevel:false, firstSectionOnly:false },
      { id:'A2-1', gate:2, name:'AI 影片製作（英文簡報、英文影片檔）',          owners:['Ken','Ellen'], prereqs:['A1-1'], moduleLevel:false, firstSectionOnly:false },
      { id:'A3-1', gate:3, name:'AI 生成中文簡報、剪輯後影片、中英文 VTT 字幕', owners:['AI'],     prereqs:['A2-1'], moduleLevel:false, firstSectionOnly:false },
      { id:'A4-1', gate:4, name:'WU 上架・文字 QC',                            owners:['Ken'],    prereqs:['A3-1'], moduleLevel:false, firstSectionOnly:false },
      { id:'A4-2', gate:4, name:'WU 上架・影片 QC',                            owners:['Ellen'],  prereqs:['A3-1'], moduleLevel:false, firstSectionOnly:false },
      { id:'A4-3', gate:4, name:'學習目標、成果、重點',                            owners:['Ellen'],  prereqs:['A3-1'], moduleLevel:false, firstSectionOnly:false },
      { id:'A4-4', gate:4, name:'重點整理',                                    owners:['Ellen'],  prereqs:['A3-1'], moduleLevel:false, firstSectionOnly:false },
    ],
    gates: [
      { num:1, name:'取得原檔',         goal:'交付：課程原始檔案',                     unlock:'解鎖：AI 影片製作' },
      { num:2, name:'AI 影片製作',      goal:'交付：英文簡報、英文影片檔',             unlock:'解鎖：AI 生成' },
      { num:3, name:'AI 生成',          goal:'交付：中文簡報、剪輯後影片、中英文字幕',  unlock:'解鎖：WU 上架與成品 QC' },
      { num:4, name:'WU 上架與成品 QC', goal:'輸出：課程上架完成',                     unlock:'課程上架完成' },
    ]
  },
  legacy: {
    name: '舊流程',
    tasks: [
      { id:'1-1', gate:1, name:'簡報翻譯（含審稿）',          owners:['Ken'],     prereqs:[],                        moduleLevel:false, firstSectionOnly:false },
      { id:'1-2', gate:1, name:'中文字幕製作',                 owners:['Ken'],     prereqs:['1-1'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'1-3', gate:1, name:'題目翻譯或改寫',               owners:['Daniel'],  prereqs:['1-2'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'1-4', gate:1, name:'教材封面、封底設計',            owners:['Ellen'],   prereqs:[],                        moduleLevel:false, firstSectionOnly:true  },
      { id:'2-1', gate:2, name:'簡報排版＋動畫確認',            owners:['Ellen'],   prereqs:['1-1'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'2-2', gate:2, name:'中文內容審稿',                 owners:['Daniel'],  prereqs:['1-2'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'3-1', gate:3, name:'課程影片簡報錄製',              owners:['Ken','Ellen'], prereqs:['2-1','2-2'],             moduleLevel:false, firstSectionOnly:false },
      { id:'3-2', gate:3, name:'課程影片剪輯',                 owners:['Ken'],     prereqs:['3-1'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'3-3', gate:3, name:'紙本逐字稿排版',               owners:['Ellen'],   prereqs:['2-2'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'3-4', gate:3, name:'閱讀與表格設計',               owners:['Daniel','Ellen'], prereqs:['2-2'],            moduleLevel:false, firstSectionOnly:false },
      { id:'4-1', gate:4, name:'學習目標、成果、時間碼摘要',    owners:['Ellen'],   prereqs:['2-2'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'4-2', gate:4, name:'紙本講義組合',                 owners:['Ellen'],   prereqs:['3-3','3-4'],             moduleLevel:false, firstSectionOnly:false, lastSectionOnly:true },
      { id:'4-3', gate:4, name:'英文字幕製作',                 owners:['Ken'],     prereqs:['1-3'],                   moduleLevel:false, firstSectionOnly:false },
      { id:'4-4', gate:4, name:'影片與字幕上架',               owners:['Ellen'],   prereqs:['2-2','3-2'],             moduleLevel:false, firstSectionOnly:false },
      { id:'5-1', gate:5, name:'字幕＋逐字稿 Final QC',        owners:['Ken'],     prereqs:['4-3','4-4'],             moduleLevel:false, firstSectionOnly:false },
      { id:'5-2', gate:5, name:'上架後平台適性測試',            owners:['Daniel'],  prereqs:['4-1','4-2','4-3','4-4'], moduleLevel:false, firstSectionOnly:false, lastSectionOnly:true },
    ],
    gates: [
      { num:1, name:'翻譯基礎完成',  goal:'交付：80% 中文課程內容',   unlock:'解鎖：排版與審稿' },
      { num:2, name:'文字內容凍結',  goal:'交付：95% 定稿中文內容',   unlock:'解鎖：所有中期製作' },
      { num:3, name:'課程素材產出',  goal:'交付：完整影片與教材素材',  unlock:'解鎖：上架執行' },
      { num:4, name:'上架執行',      goal:'交付：課程正式上架',       unlock:'解鎖：開課前 QC' },
      { num:5, name:'開課前 QC',     goal:'輸出：正式開課',           unlock:'正式開課' },
    ]
  }
};
// Modules already in production when the AI workflow was introduced default to the old one
const LEGACY_WORKFLOW_MODULES = ['C1','C2','C3','C4','C5','TA1','TA4'];
const TASKS = WORKFLOWS.legacy.tasks.concat(WORKFLOWS.ai.tasks);  // every task, for lookups by id

function getWorkflowKey(mod) {
  var key = baseline.moduleWorkflow[mod];
  if (WORKFLOWS[key]) return key;
  return LEGACY_WORKFLOW_MODULES.indexOf(mod) >= 0 ? 'legacy' : 'ai';
}
function getTasks(mod) { return WORKFLOWS[getWorkflowKey(mod)].tasks; }
function getGates(mod) { return WORKFLOWS[getWorkflowKey(mod)].gates; }

const MEMBERS       = ['Daniel','Ken','Ellen'];
const TASK_OWNERS   = ['Daniel','Ken','Ellen','AI'];  // who tasks are assigned to; AI tasks are reported by Ken
const OWNER_CLASS   = { Ken:'ken', Daniel:'daniel', Ellen:'ellen', AI:'ai' };
const CHIP_CLASS    = { Ken:'chip-ken', Daniel:'chip-daniel', Ellen:'chip-ellen', AI:'chip-ai' };
// Admins (AI-native developers): full rights everywhere, but no tasks of their own,
// so they stay out of task owners, member cards and the board
const ADMINS        = ['Yumin','Luka'];
const MEMBER_COLORS = { Ken:'#2563EB', Daniel:'#16A34A', Ellen:'#EA580C', Yumin:'#7C3AED', Luka:'#0E7490' };
function isAdmin(member) { return ADMINS.indexOf(member) >= 0; }
function isKnownUser(name) { return MEMBERS.indexOf(name) >= 0 || isAdmin(name); }
const GATE_COLORS   = ['','var(--gate1)','var(--gate2)','var(--gate3)','var(--gate4)','var(--gate5)'];
const GATE_TEXT     = ['','var(--gate1-text)','var(--gate2-text)','var(--gate3-text)','var(--gate4-text)','var(--gate5-text)'];  // same hues, lightened to pass 4.5:1 as text

