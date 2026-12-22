/* Palumbo Student Interface v3 — layered on script.js (reuses its data + functions) */

(() => {

const $ = (s, r = document) => r.querySelector(s);

const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const WD = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const content = $('.content');

const footer = $('.site-footer');

/* ---------- Views (existing DOM is moved, not rebuilt) ---------- */

const VIEWS = ['dashboard', 'calendar', 'college', 'builder', 'gym', 'admissions'];

/* Temporary lock: the Admissions page is closed to users. Change to false to open it again. */
const ADMISSIONS_LOCKED = true;

const views = {};

VIEWS.forEach(k => {

  const v = document.createElement('div');

  v.className = 'view'; v.id = `view-${k}`;

  content.insertBefore(v, footer);

  views[k] = v;

});

views.dashboard.append($('.dashboard-hero'), $('#priority'), $('#schedule'));

views.calendar.append($('#calendar'));

views.builder.append($('#schedule-editor'));

views.college.innerHTML = '<div id="college-root"></div>';

views.gym.innerHTML = '<div id="gym-root"></div>';

/* GPA calculator + SAT inputs live on the College page (GPA & SAT tab) */

const satPanel = document.createElement('section');

satPanel.className = 'ui-panel sat-panel';

satPanel.innerHTML = '<div class="panel-heading"><h2>SAT Score</h2></div>';

satPanel.append($('.sidebar-sat'));

const gpaWrap = document.createElement('div');

gpaWrap.id = 'gpa-wrap'; gpaWrap.style.display = 'none';

gpaWrap.append(satPanel, $('#gpa'));

views.college.append(gpaWrap);

const ov = document.createElement('section');

ov.className = 'ui-panel overview'; ov.id = 'overview';

$('.dashboard-hero').after(ov);

$('.footer-version').textContent = 'Palumbo Student Interface v3.1.4';

/* ---------- Dock ---------- */

const ic = d => `<svg class="dock-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const ICONS = {

  dashboard: ic('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),

  calendar: ic('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>'),

  college: ic('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>'),

  builder: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),

  gym: ic('<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>'),

  admissions: ic('<path d="M9 3h6l1 3h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2z"/><path d="M9 12h6M9 16h4"/>')

};

const dock = document.createElement('nav');

dock.className = 'dock'; dock.setAttribute('aria-label', 'Main navigation');

dock.innerHTML = `

  <button type="button" data-view="dashboard">${ICONS.dashboard}<span>Dashboard</span></button>

  <button type="button" data-view="calendar">${ICONS.calendar}<span>Calendar</span></button>

  <button type="button" data-view="college">${ICONS.college}<span>College</span></button>

  <button type="button" data-view="builder">${ICONS.builder}<span>Schedule Builder</span></button>
  <button type="button" data-view="gym">${ICONS.gym}<span>Gym</span></button>
  <button type="button" data-view="admissions">${ICONS.admissions}<span>Admissions</span></button>`;

document.body.append(dock);

/* While locked, the Admissions dock button shows a lock icon and a tooltip. */
if (ADMISSIONS_LOCKED) {
  const admBtn = $('[data-view="admissions"]', dock);
  admBtn.classList.add('locked');
  admBtn.setAttribute('aria-disabled', 'true');
  admBtn.title = 'Admissions is locked for now';
  admBtn.insertAdjacentHTML('beforeend', '<svg class="dock-lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>');
}

function showView(name) {

  if (!views[name]) name = 'dashboard';

  /* Locked Admissions page: keep the current view and say why. A direct link (#/admissions) falls back to the Dashboard. */
  if (ADMISSIONS_LOCKED && name === 'admissions') {
    /* Deferred by one tick so the toast helper exists even when a direct #/admissions link is opened on load. */
    setTimeout(() => window.psiToast?.('Admissions is locked for now. Check back later.'), 0);
    if (views[current]?.classList.contains('active')) return;
    name = 'dashboard';
  }

  Object.entries(views).forEach(([k, v]) => v.classList.toggle('active', k === name));

  current = name; renderSideNav(name);

  $$('.dock > [data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));

  content.scrollTo({ top: 0 }); window.scrollTo(0, 0);

  history.replaceState(null, '', `#/${name}`);

  if (name === 'calendar') renderCalendar();

  if (name === 'college') renderCollege();

  if (name === 'dashboard') renderOverview();

  if (name === 'gym') window.renderGym?.();

  if (name === 'admissions') { window.PSI_ADMISSIONS?.enter?.(); window.renderAdmissions?.(); }

}

window.showView = showView;

document.addEventListener('click', e => {

  const b = e.target.closest('[data-view]');

  if (b) showView(b.dataset.view);

});

/* ---------- Dashboard overview ---------- */

function renderOverview() {

  const today = getTodayDateString();

  const open = homework.filter(h => !h.done && h.dueDate);

  const dueToday = open.filter(h => daysUntil(h.dueDate, today) === 0).length;

  const overdue = open.filter(h => daysUntil(h.dueDate, today) < 0).length;

  const testsTmrw = open.filter(h => h.type === 'test' && daysUntil(h.dueDate, today) === 1).length;

  const sched = getScheduleState(), next = sched.next;   // same source as the Up Next card and the tab title
  const noNext = { 'no-schedule': 'no schedule yet', 'none-today': 'no classes today' }[sched.status] || 'no more classes today';

  const dl = deadlineRows()[0];

  ov.innerHTML = `

    <div class="panel-heading"><div class="panel-heading-main"><h2>Today's Overview</h2></div></div>

    <div class="ov-stats">

      <div class="ov-stat ${overdue ? 'bad' : ''}"><b>${dueToday}</b><span>due today${overdue ? ` · ${overdue} overdue` : ''}</span></div>

      <div class="ov-stat ${testsTmrw ? 'warn' : ''}"><b>${testsTmrw}</b><span>test${testsTmrw === 1 ? '' : 's'} tomorrow</span></div>

      <div class="ov-stat"><b>${next ? escapeHtml(formatStoredTime(next.startTime)) : '—'}</b><span>${next ? `next: ${escapeHtml(next.name)}` : noNext}</span></div>

      <div class="ov-stat"><b>${tasks.filter(t => t.done).length}/${tasks.length}</b><span>daily tasks done</span></div>

      <div class="ov-stat"><b>${dl ? (dl.n < 0 ? 'Passed' : plural(dl.n, 'day')) : '—'}</b><span>${dl ? escapeHtml(`${dl.c.name || 'College'} ${dl.l}`) : 'no college deadlines'}</span></div>

    </div>`;

  renderSideWidgets();

}

window.renderOverview = renderOverview;

const _rp = window.renderPriorityDashboard;

window.renderPriorityDashboard = () => { _rp(); renderOverview(); };

const _rt = window.renderTasks;

window.renderTasks = () => { _rt(); renderOverview(); };
// Keep the overview's "next:" stat in step with the Up Next card and tab title (it otherwise only re-renders every 30s).
let overviewKey = '';
window.addEventListener('psi:schedule-tick', e => { const st = e.detail, k = `${st.status}|${st.current?.name}|${st.next?.name}`; if (k !== overviewKey) { overviewKey = k; renderOverview(); } });

/* ---------- Calendar: month/week/day + filters (same homework data) ---------- */

const CAL = { mode: 'month', cls: '', type: '', focus: new Date() };

const tb = document.createElement('div');

tb.className = 'cal-toolbar';

tb.innerHTML = `${['month', 'week', 'day'].map(m => `<button type="button" class="cal-mode${m === 'month' ? ' active' : ''}" data-cal="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}

  <select id="cal-class" aria-label="Filter by class"></select>

  <select id="cal-type" aria-label="Filter by type"><option value="">All types</option><option value="assignment">Assignments</option><option value="test">Tests / Quizzes</option><option value="event">Events</option><option value="deadline">College deadlines</option></select>`;

$('#calendar .calendar-legend').insertAdjacentHTML('beforeend', '<span><i class="calendar-dot" style="background:#9ad7ff"></i>College deadline</span>');

$('#calendar .calendar-legend').after(tb);

tb.addEventListener('click', e => {

  const b = e.target.closest('[data-cal]'); if (!b) return;

  CAL.mode = b.dataset.cal;

  $$('.cal-mode').forEach(x => x.classList.toggle('active', x === b));

  renderCalendar();

});

$('#cal-class').addEventListener('change', e => { CAL.cls = e.target.value; renderCalendar(); });

$('#cal-type').addEventListener('change', e => { CAL.type = e.target.value; renderCalendar(); });

function calItems() {

  const hw = homework.filter(i => i.dueDate && (!CAL.cls || i.className === CAL.cls) && (!CAL.type || i.type === CAL.type)).map(i => ({ ...i, kind: 'hw' }));

  const cd = (!CAL.cls && (!CAL.type || CAL.type === 'deadline')) ? collegeDates() : [];

  return hw.concat(cd);

}

window.renderCalendar = () => {

  const grid = $('#calendar-grid'), label = $('#calendar-month-label');

  if (!grid || !label) return;

  const sel = $('#cal-class'), cur = CAL.cls;

  sel.innerHTML = '<option value="">All classes</option>' + getClassNamesForHomework().map(n => `<option${n === cur ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');

  const f = CAL.focus, by = {};

  calItems().forEach(i => (by[i.dueDate] = by[i.dueDate] || []).push(i));

  let cells = [];

  if (CAL.mode === 'month') {

    const y = f.getFullYear(), m = f.getMonth(), off = new Date(y, m, 1).getDay(), dim = new Date(y, m + 1, 0).getDate();

    for (let i = -off; i < Math.ceil((off + dim) / 7) * 7 - off; i++) { const d = new Date(y, m, 1 + i); cells.push({ d, inMonth: d.getMonth() === m }); }

    label.textContent = f.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  } else if (CAL.mode === 'week') {

    const s = new Date(f); s.setDate(f.getDate() - f.getDay());

    for (let i = 0; i < 7; i++) cells.push({ d: new Date(s.getFullYear(), s.getMonth(), s.getDate() + i), inMonth: true });

    label.textContent = `Week of ${s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

  } else {

    cells.push({ d: new Date(f.getFullYear(), f.getMonth(), f.getDate()), inMonth: true });

    label.textContent = f.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  }

  $('.calendar-weekdays').style.display = CAL.mode === 'day' ? 'none' : '';

  grid.className = `calendar-grid ${CAL.mode}`;

  grid.innerHTML = '';

  const todayKey = getTodayDateString();

  cells.forEach(({ d, inMonth }) => {

    const key = dateToKey(d.getFullYear(), d.getMonth(), d.getDate());

    const el = document.createElement('div');

    el.className = 'calendar-cell' + (inMonth ? '' : ' outside') + (key === todayKey ? ' is-today' : '');

    el.innerHTML = `<div class="calendar-day-number">${CAL.mode === 'month' ? d.getDate() : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>`;

    const items = inMonth ? (by[key] || []) : [];

    if (items.length) {

      const list = document.createElement('div'); list.className = 'calendar-items';

      const sorted = [...items].sort((a, b) => Number(!!a.done) - Number(!!b.done) || priorityRank[computePriority(a.dueDate, a.density)] - priorityRank[computePriority(b.dueDate, b.density)]);

      const max = CAL.mode === 'month' ? 3 : 99;

      sorted.slice(0, max).forEach(item => {

        const chip = document.createElement('button'); chip.type = 'button';

        const p = computePriority(item.dueDate, item.density);

        chip.className = `calendar-chip ${item.kind === 'college' ? 'college' : item.done ? 'done' : p}`;

        chip.title = `${item.name} (${item.className}${item.type ? ` · ${typeLabel[item.type] || ''}` : ''})`;

        chip.textContent = CAL.mode === 'day' && item.kind === 'hw' ? `${item.name} · ${item.className} · ${priorityLabel[p]}` : item.name;

        chip.addEventListener('click', () => item.kind === 'college' ? showView('college') : jumpToHomeworkItem(item.id));

        list.appendChild(chip);

      });

      if (sorted.length > max) list.insertAdjacentHTML('beforeend', `<div class="calendar-more">+${sorted.length - max} more</div>`);

      el.appendChild(list);

    }

    grid.appendChild(el);

  });

  renderSideWidgets();

};

window.changeCalendarMonth = delta => {

  const f = CAL.focus;

  if (CAL.mode === 'month') f.setMonth(f.getMonth() + delta, 1);

  else f.setDate(f.getDate() + delta * (CAL.mode === 'week' ? 7 : 1));

  renderCalendar();

};

window.goToCurrentCalendarMonth = () => { CAL.focus = new Date(); renderCalendar(); };

const _jump = window.jumpToHomeworkItem;

window.jumpToHomeworkItem = id => { showView('dashboard'); setTimeout(() => _jump(id), 320); };

/* ---------- College workspace (own storage key; homework/schedule untouched) ---------- */

const CK = 'studentDashboardCollegeV1';

const uid = () => Date.now() + Math.random();

let C = null;

try { C = JSON.parse(localStorage.getItem(CK)); } catch {}

C = Object.assign({ colleges: [], activities: [], honors: [], essays: [], recs: [], docs: null }, C || {});

if (!C.docs) C.docs = ['Transcript', 'Recommendation letters', 'Resume', 'Activity list', 'Personal statement', 'Supplemental essays', 'Test scores', 'Financial aid documents'].map(name => ({ id: uid(), name, status: 'Not Started' }));

const saveC = () => { try { localStorage.setItem(CK, JSON.stringify(C)); } catch {} };

window.PSI_college = { get: () => C, save: saveC };

const wc = t => ((t || '').trim().match(/\S+/g) || []).length;

const F = (k, l, t = 'text', o, c) => ({ k, l, t, o, c });

const collegeNames = () => ['Common App', ...C.colleges.map(c => c.name).filter(Boolean)];

const DONE_ESSAY = ['Final', 'Submitted'];

const SUBMITTED = ['Submitted', 'Accepted', 'Committed', 'Waitlisted', 'Denied'];

const CAT_RANK = { 'Hyper-Reach': 0, Reach: 1, Target: 2, Safety: 3 };

/* One plan and one deadline per college. Older entries stored separate EA, ED and RD dates; these helpers read both shapes. */
const PLAN_SHORT = { 'Early Decision': 'ED', 'Early Action': 'EA', 'Regular Decision': 'RD', Rolling: 'Rolling' };
const collegePlan = c => PLAN_SHORT[c.plan] || (c.ed ? 'ED' : c.ea ? 'EA' : 'RD');
const collegeDeadline = c => c.deadline || c.ea || c.ed || c.rd || '';

function sortedColleges() {

  return C.colleges.map((c, i) => ({ c, i }))

    .sort((a, b) => (CAT_RANK[a.c.category] ?? 4) - (CAT_RANK[b.c.category] ?? 4) || a.i - b.i)

    .map(x => x.c);

}

const S = {

  colleges: { label: 'College List', add: 'Add College', def: { status: 'Researching', category: 'Not set', plan: 'Regular Decision', supplements: 'No' }, t: i => i.name || 'New college', s: i => i.status,

    f: [F('name', 'College name'), F('category', 'School Type', 'sel', ['Not set', 'Hyper-Reach', 'Reach', 'Target', 'Safety']), F('plan', 'Decision type', 'sel', ['Regular Decision', 'Early Action', 'Early Decision', 'Rolling']), F('deadline', 'Decision deadline', 'date'), F('supplements', 'Supplemental essays', 'sel', ['No', 'Yes']), F('platform', 'Application platform'),

      F('major', 'Intended major'), F('status', 'Application status', 'sel', ['Researching', 'Planning', 'Not Started', 'In Progress', 'Submitted', 'Accepted', 'Committed', 'Waitlisted', 'Denied']),

      F('website', 'Website'), F('aid', 'Financial aid info'), F('scholar', 'Scholarship info'), F('notes', 'Notes', 'area')] },

  activities: { label: 'Extracurricular Activities', add: 'Add Activity', def: { grades: [] }, t: i => i.org || 'New activity', s: i => i.type,

    f: [F('type', 'Activity type', 'sel', ['Academic', 'Art', 'Athletics', 'Career-oriented', 'Community Service', 'Computer/Technology', 'Family Responsibilities', 'Internship', 'Journalism/Publication', 'Music', 'Research', 'Student Government', 'Theater', 'Work', 'Other']),

      F('org', 'Organization name'), F('position', 'Position / leadership'), F('timing', 'Participation timing', 'sel', ['During school year', 'During school break', 'All year']),

      F('hours', 'Hours per week', 'num'), F('weeks', 'Weeks per year', 'num'), F('cont', 'Continue in college?', 'sel', ['Yes', 'No']),

      F('grades', 'Grades participated', 'chk', ['9', '10', '11', '12', 'Post-graduate']), F('desc', 'Description', 'area', null, { mode: 'chars', max: 150 })] },

  honors: { label: 'Honors', add: 'Add Honor', def: {}, t: i => i.name || 'New honor', s: i => i.level,

    f: [F('name', 'Award name'), F('level', 'Recognition level', 'sel', ['School', 'Local', 'State', 'National', 'International']), F('grade', 'Grade received', 'sel', ['9', '10', '11', '12']),

      F('year', 'Year', 'num'), F('related', 'Related activity / class'), F('desc', 'Description', 'area', null, { mode: 'chars', max: 100 }), F('notes', 'Notes', 'area')] },

  essays: { label: 'Essays', add: 'Add Essay', def: {}, t: i => `${i.college || 'Common App'} — ${i.title || 'Untitled'}`, s: i => i.status,

    f: [F('college', 'College / application', 'sel', collegeNames), F('title', 'Essay title'), F('status', 'Status', 'sel', ['Idea', 'Outlining', 'Drafting', 'Revising', 'Final', 'Submitted']),

      F('target', 'Target word count', 'num'), F('prompt', 'Prompt', 'area'), F('draft', 'Draft', 'area', null, { mode: 'words', big: true })] },

  recs: { label: 'Recommendations', add: 'Add Recommender', def: {}, t: i => i.name || 'New recommender', s: i => i.status,

    f: [F('name', 'Teacher / counselor name'), F('role', 'Subject / role'), F('requested', 'Requested date', 'date'), F('deadline', 'Deadline', 'date'),

      F('status', 'Status', 'sel', ['Not Requested', 'Requested', 'Confirmed', 'Received']), F('notes', 'Notes', 'area')] },

  docs: { label: 'Documents', add: 'Add Document', def: {}, t: i => i.name || 'New document', s: i => i.status,

    f: [F('name', 'Document'), F('status', 'Status', 'sel', ['Not Started', 'In Progress', 'Done'])] }

};

Object.values(S).forEach(s => s.f.forEach(f => { if (f.t === 'sel') s.def[f.k] ??= (typeof f.o === 'function' ? f.o() : f.o)[0]; }));

function countText(it, f) {

  const c = f.c, v = it[f.k] || '';

  if (c.mode === 'chars') return `${v.length} / ${c.max} characters`;

  const t = Number(it.target) || 0;

  return `${wc(v)} / ${t || '—'} words`;

}

const isOver = (it, f) => f.c.mode === 'chars' ? (it[f.k] || '').length > f.c.max : (Number(it.target) && wc(it[f.k]) > Number(it.target));

function fieldHtml(it, f) {

  const v = it[f.k];

  let h;

  if (f.t === 'area') h = `<textarea data-k="${f.k}" class="${f.c?.big ? 'big' : ''}" ${f.c?.mode === 'chars' ? `maxlength="${f.c.max}"` : ''}>${escapeHtml(v || '')}</textarea>${f.c ? `<div class="wc ${isOver(it, f) ? 'over' : ''}" data-wc="${f.k}">${countText(it, f)}</div>` : ''}`;

  else if (f.t === 'sel') { let o = typeof f.o === 'function' ? f.o() : f.o; if (v && !o.includes(v)) o = [...o, v]; h = `<select data-k="${f.k}">${o.map(x => `<option${x === v ? ' selected' : ''}>${escapeHtml(x)}</option>`).join('')}</select>`; }

  else if (f.t === 'chk') h = `<div class="chk-row">${f.o.map(x => `<label><input type="checkbox" data-k="${f.k}" value="${x}" ${(v || []).includes(x) ? 'checked' : ''}>${x}</label>`).join('')}</div>`;

  else h = `<input type="${f.t === 'num' ? 'number' : f.t}" data-k="${f.k}" value="${escapeHtml(v ?? '')}">`;

  return `<label class="${f.t === 'area' || f.t === 'chk' ? 'wide' : ''}">${f.l}${h}</label>`;

}

/* Progress comes from real data, never a typed-in percentage */

function checklist(c) {

  const es = C.essays.filter(e => e.college === c.name);

  const L = [

    ['Activities', C.activities.length > 0],

    ['Honors', C.honors.length > 0],

    ['Personal essay', C.essays.some(e => e.college === 'Common App' && DONE_ESSAY.includes(e.status))],

    ['Recommendation request', C.recs.some(r => r.status !== 'Not Requested')]

  ];

  /* Supplemental essays are only a checklist item when the college requires them. */
  if (c.supplements === 'Yes') L.push(['Supplemental essay', es.length > 0 && es.every(e => DONE_ESSAY.includes(e.status))]);

  L.push(['Submit', SUBMITTED.includes(c.status)]);

  return L;

}

function progressHtml(c) {

  const L = checklist(c), p = Math.round(L.filter(x => x[1]).length / L.length * 100);

  return `<div class="col-track"><div class="col-fill" style="--p:${p / 100}"></div></div><div class="pct">${p}% complete</div><ul class="checks">${L.map(([t, ok]) => `<li class="ck${ok ? ' done' : ''}">${t}</li>`).join('')}</ul>`;

}

function collegeDates() {

  const out = [];

  C.colleges.forEach(c => { const d = collegeDeadline(c); if (d) out.push({ id: `${c.id}-deadline`, name: `${c.name || 'College'} deadline`, className: c.name || 'College', dueDate: d, kind: 'college', l: collegePlan(c), c }); });

  return out;

}

function deadlineRows() {

  const today = getTodayDateString();

  return C.colleges.map(c => {

    const ds = collegeDates().filter(x => x.c === c).map(x => ({ ...x, n: daysUntil(x.dueDate, today) }));

    if (!ds.length) return null;

    return ds.filter(x => x.n >= 0).sort((a, b) => a.n - b.n)[0] || ds.sort((a, b) => b.n - a.n)[0];

  }).filter(Boolean).sort((a, b) => (a.n < 0) - (b.n < 0) || (a.n < 0 ? b.n - a.n : a.n - b.n));

}

function deadlinesHtml() {

  const rows = deadlineRows();

  if (!rows.length) return '<div class="col-empty">No deadlines yet. Add a college and set a date.</div>';

  return rows.map(r => {

    const dot = r.n < 0 ? 'g' : r.n <= 14 ? 'r' : r.n <= 30 ? 'o' : 'y';

    const when = r.n < 0 ? `Passed ${plural(-r.n, 'day')} ago` : r.n === 0 ? 'Due today' : plural(r.n, 'day');

    return `<div class="dl-row"><i class="dot ${dot}"></i><span>${escapeHtml(r.c.name || 'Unnamed college')} — ${r.l}</span><small>${when}${SUBMITTED.includes(r.c.status) ? ' · ' + r.c.status : ''}</small></div>`;

  }).join('');

}

let tab = 'colleges';

const open = new Set();

const TABS = [['colleges', 'Colleges'], ['results', 'Results'], ['activities', 'Activities'], ['honors', 'Honors'], ['essays', 'Essays'], ['recs', 'Recommendations'], ['docs', 'Documents'], ['ai', 'AI Review'], ['gpa', 'Academics']];

function updateDerived() {

  const d = $('#col-deadlines'); if (d) d.innerHTML = deadlinesHtml();

  $$('#college-root .col-card').forEach(card => {

    const c = C.colleges.find(i => String(i.id) === card.dataset.id), p = $('.col-progress', card);

    if (c && p) p.innerHTML = progressHtml(c);

  });

  renderOverview();

}

function cardEl(sec, it, idx, n) {

  const s = S[sec], d = document.createElement('details');

  const badge = sec === 'colleges' && it.category && it.category !== 'Not set' ? `<span class="school-badge ${it.category.toLowerCase().replace(/\s+/g, '-')}">${it.category}</span>` : '';
  const statusChip = sec === 'colleges' ? `<span class="col-sum res-status ${resultGroupOf(it)}">${escapeHtml(it.status || 'No status')}</span>` : `<span class="col-sum">${escapeHtml(s.s(it) || '')}</span>`;
  const planChip = sec === 'colleges' && (it.plan || it.ed || it.ea || it.rd) ? `<span class="res-plan">${collegePlan(it)}</span>` : '';

  const mv = sec === 'colleges' ? '' : `<button type="button" class="secondary-button mv" data-d="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button type="button" class="secondary-button mv" data-d="1" ${idx === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>`;

  d.className = 'col-card'; d.dataset.id = it.id; d.open = open.has(String(it.id));

  d.innerHTML = `<summary><span class="col-title">${escapeHtml(s.t(it))}</span>${badge}${planChip}${statusChip}

    <span class="col-actions">${mv}<button type="button" class="danger-button del">Delete</button></span></summary>

    <div class="col-body">${sec === 'colleges' ? `<div class="col-progress">${progressHtml(it)}</div>` : ''}<div class="col-fields">${s.f.map(f => fieldHtml(it, f)).join('')}</div>${sec === 'essays' ? `<div class="wc" data-edited>${it.edited ? 'Last edited ' + new Date(it.edited).toLocaleString() : 'Not edited yet'}</div>` : ''}</div>`;

  d.addEventListener('toggle', () => d.open ? open.add(String(it.id)) : open.delete(String(it.id)));

  return d;

}

/* ---------- Results tab: a summary of every college decision ---------- */

const RESULT_GROUPS = [
  ['committed', 'Committed', ['Committed']],
  ['accepted', 'Accepted', ['Accepted']],
  ['waitlisted', 'Waitlisted', ['Waitlisted']],
  ['denied', 'Denied', ['Denied']],
  ['awaiting', 'Awaiting decision', ['Submitted']],
  ['pending', 'Not submitted yet', []]
];

function resultGroupOf(c) {
  const g = RESULT_GROUPS.find(x => x[2].includes(c.status || ''));
  return g ? g[0] : 'pending';
}

function nextCollegeDeadline(c) {
  const d = collegeDeadline(c);
  return d ? { l: collegePlan(c), d, n: daysUntil(d, getTodayDateString()) } : null;
}

function resultCardHtml(c) {
  const group = resultGroupOf(c);
  const cat = c.category && c.category !== 'Not set' ? `<span class="school-badge ${c.category.toLowerCase().replace(/\s+/g, '-')}">${escapeHtml(c.category)}</span>` : '';
  const dl = nextCollegeDeadline(c);
  const when = dl ? `${dl.l} deadline ${formatDueDate(dl.d)}${dl.n < 0 ? ' (passed)' : dl.n === 0 ? ' (today)' : ` (in ${plural(dl.n, 'day')})`}` : '';
  const meta = [c.major ? `Intended major: ${c.major}` : '', when].filter(Boolean).join(' · ');
  return `<button type="button" class="res-card" data-res-open="${escapeHtml(String(c.id))}">
    <span class="res-main"><strong>${escapeHtml(c.name || 'Unnamed college')}</strong><span class="res-tags">${cat}<span class="res-status ${group}">${escapeHtml(c.status || 'No status')}</span></span>${meta ? `<small>${escapeHtml(meta)}</small>` : ''}</span>
    <span class="res-go" aria-hidden="true">&#8250;</span>
  </button>`;
}

function resultsTabHtml() {
  const tabs = `<div class="col-tabs">${TABS.map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>`;
  const all = C.colleges;
  if (!all.length) return `${tabs}<section class="ui-panel"><div class="panel-heading"><div class="panel-heading-main"><h2>Application Results</h2></div></div><div class="col-empty">No colleges yet. Add colleges in the Colleges tab to track their results here.</div></section>`;
  const groups = {};
  RESULT_GROUPS.forEach(([k]) => (groups[k] = []));
  all.forEach(c => groups[resultGroupOf(c)].push(c));
  const n = k => groups[k].length;
  const accepted = n('accepted') + n('committed'), decided = accepted + n('waitlisted') + n('denied');
  const submitted = decided + n('awaiting'), pct = Math.round(submitted / all.length * 100);
  const tiles = [
    ['Colleges', all.length], ['Submitted', submitted], ['Accepted', accepted], ['Waitlisted', n('waitlisted')], ['Denied', n('denied')], ['Awaiting decision', n('awaiting')], ['Not submitted', n('pending')]
  ].map(([l, v]) => `<div class="res-stat"><span>${l}</span><b>${v}</b></div>`).join('');
  const sections = RESULT_GROUPS.filter(([k]) => groups[k].length).map(([k, label]) => `<section class="res-group res-group-${k}">
      <h3 class="res-h">${label} <span class="res-count">${groups[k].length}</span></h3>
      <div class="res-list">${groups[k].map(resultCardHtml).join('')}</div>
    </section>`).join('');
  return `${tabs}
    <section class="ui-panel">
      <div class="panel-heading"><div class="panel-heading-main"><h2>Application Results</h2></div></div>
      <p class="ai-note">A summary of every college decision. Change a college's Application status in the Colleges tab to update this page.</p>
      <div class="res-stats">${tiles}</div>
      <div class="res-progress"><div class="res-progress-top"><span>Applications submitted</span><b>${submitted} of ${all.length}</b></div><div class="col-track"><div class="col-fill" style="--p:${pct / 100}"></div></div></div>
      <p class="ai-foot">${decided} of ${plural(submitted, 'submitted application')} ${submitted === 1 ? 'has' : 'have'} a decision.</p>
      ${sections}
    </section>`;
}

function renderCollege() {

  const root = $('#college-root'), s = S[tab];

  $('#gpa-wrap').style.display = tab === 'gpa' ? '' : 'none';

  markSide();

  if (tab === 'gpa') { root.innerHTML = `<div class="col-tabs" style="margin-top:0">${TABS.map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>`; return; }

  if (tab === 'results') { root.innerHTML = resultsTabHtml(); return; }

  if (tab === 'ai') { root.innerHTML = aiTabHtml(); paintAiResult(); return; }

  root.innerHTML = `

    <div class="ui-panel"><div class="panel-heading"><div class="panel-heading-main"><h2>College Applications</h2></div></div>

      <h3 class="sub-h">Upcoming Deadlines</h3><div id="col-deadlines">${deadlinesHtml()}</div></div>

    <div class="col-tabs">${TABS.map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>

    <section class="ui-panel" data-sec="${tab}"><div class="panel-heading"><h2>${s.label}</h2><button type="button" class="col-add">${s.add}</button></div><div class="col-list"></div></section>`;

  const list = $('.col-list', root), arr = tab === 'colleges' ? sortedColleges() : C[tab];

  if (!arr.length) list.innerHTML = '<div class="col-empty">Nothing here yet. Use the button above to add your first one.</div>';

  arr.forEach((it, i) => list.appendChild(cardEl(tab, it, i, arr.length)));

}

const root = $('#college-root');

root.addEventListener('click', e => {

  const t = e.target.closest('[data-tab]');

  if (t) { tab = t.dataset.tab; renderCollege(); return; }

  /* Results cards jump to that college in the College List and open its card. */
  const resOpen = e.target.closest('[data-res-open]');

  if (resOpen) { tab = 'colleges'; open.add(String(resOpen.dataset.resOpen)); renderCollege(); return; }

  const secEl = e.target.closest('[data-sec]'); if (!secEl) return;

  const sec = secEl.dataset.sec;

  if (e.target.closest('.col-add')) {

    const it = { id: uid(), ...structuredClone(S[sec].def) };

    C[sec].push(it); open.add(String(it.id)); saveC(); renderCollege(); return;

  }

  const card = e.target.closest('.col-card'); if (!card) return;

  const idx = C[sec].findIndex(i => String(i.id) === card.dataset.id);

  const mv = e.target.closest('.mv'), del = e.target.closest('.del');

  if (mv || del) {

    e.preventDefault(); e.stopPropagation();

    if (del) { if (!confirm('Delete this entry?')) return; C[sec].splice(idx, 1); }

    else { const j = idx + Number(mv.dataset.d); if (j < 0 || j >= C[sec].length) return; [C[sec][idx], C[sec][j]] = [C[sec][j], C[sec][idx]]; }

    saveC(); renderCollege();

  }

});

function onEdit(e) {

  const el = e.target.closest('[data-k]'), card = el?.closest('.col-card'); if (!card) return;

  const sec = el.closest('[data-sec]').dataset.sec, s = S[sec];

  const it = C[sec].find(i => String(i.id) === card.dataset.id); if (!it) return;

  const k = el.dataset.k, prev = it[k];

  if (el.type === 'checkbox') it[k] = $$(`[data-k="${k}"]:checked`, card).map(x => x.value);

  else it[k] = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;

  if (sec === 'essays') { it.edited = new Date().toISOString(); const ed = $('[data-edited]', card); if (ed) ed.textContent = 'Last edited ' + new Date(it.edited).toLocaleString(); }

  saveC();

  /* Confetti when a college becomes Accepted or Committed (not when it loads or the page is refreshed). */

  if (sec === 'colleges' && k === 'status' && it.status !== prev && (it.status === 'Accepted' || it.status === 'Committed')) {

    const r = el.getBoundingClientRect(), name = it.name || 'this college';

    window.psiCelebrate?.({ x: r.left + r.width / 2, y: r.top, big: it.status === 'Committed', message: `${it.status === 'Committed' ? 'Committed to ' : 'Accepted at '}${name}. Congratulations!` });

  }

  /* These fields change the header chips, the checklist or the sort order, so redraw the list but keep open cards open. */
  if (sec === 'colleges' && ['category', 'plan', 'supplements', 'status'].includes(k)) { open.add(String(it.id)); renderCollege(); updateDerived(); return; }

  s.f.filter(f => f.c).forEach(f => { const c = $(`[data-wc="${f.k}"]`, card); if (c) { c.textContent = countText(it, f); c.classList.toggle('over', !!isOver(it, f)); } });

  $('.col-title', card).textContent = s.t(it);
  const sum = $('.col-sum', card);
  if (sum) { sum.textContent = sec === 'colleges' ? (it.status || 'No status') : (s.s(it) || ''); if (sec === 'colleges') sum.className = `col-sum res-status ${resultGroupOf(it)}`; }

  updateDerived();

}

root.addEventListener('input', onEdit);

root.addEventListener('change', onEdit);

/* ---------- AI Review: grades activities and honors, and predicts admission chances ---------- */
const AI_KEY = 'studentDashboardCollegeAIv1';
let aiSettingsOpen = false;
const AI_PROVIDERS = {
  openrouter: { label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini', keys: 'https://openrouter.ai/keys' },
  openai: { label: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', keys: 'https://platform.openai.com/api-keys' },
  gemini: { label: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.0-flash', keys: 'https://aistudio.google.com/apikey' },
  groq: { label: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', keys: 'https://console.groq.com/keys' },
  custom: { label: 'Custom (OpenAI-compatible)', url: '', model: '', keys: '' }
};
let ai = { provider: 'openrouter', model: AI_PROVIDERS.openrouter.model, url: '', apiKey: '', result: null, ranAt: 0, ranModel: '' };
try { const s = JSON.parse(localStorage.getItem(AI_KEY)); if (s && typeof s === 'object') ai = { ...ai, ...s }; } catch {}
if (!AI_PROVIDERS[ai.provider]) ai.provider = 'openrouter';
if (typeof ai.apiKey !== 'string') ai.apiKey = '';
if (typeof ai.model !== 'string') ai.model = '';
if (typeof ai.url !== 'string') ai.url = '';
aiSettingsOpen = !ai.apiKey;
const saveAI = () => { try { localStorage.setItem(AI_KEY, JSON.stringify(ai)); } catch {} };
const aiEndpoint = () => ai.provider === 'custom' ? ai.url.trim() : AI_PROVIDERS[ai.provider].url;
const aiKeyUrl = () => ai.provider === 'custom' ? '' : AI_PROVIDERS[ai.provider].keys;
const AI_SYSTEM_PROMPT = 'You are an experienced U.S. college admissions adviser. Grade the student\'s extracurricular activities and honors critically but constructively. For each activity and each honor, give a score from 1 to 10, a short verdict, feedback, and one concrete improvement. Then use the student\'s GPA, SAT, course rigor, activities, and honors to estimate admission chances for each college on their list. Be realistic: highly selective schools reject strong students. Do not invent facts about the student. Return ONLY valid JSON with this exact shape: {"overall":{"ecStrength":0-10,"awardStrength":0-10,"summary":"..."},"ecGrades":[{"name":"...","score":0-10,"verdict":"Exceptional|Strong|Solid|Developing","feedback":"...","improvement":"..."}],"awardGrades":[{"name":"...","score":0-10,"verdict":"Exceptional|Strong|Solid|Developing","feedback":"...","improvement":"..."}],"predictions":[{"college":"...","chance":0-100,"category":"Likely|Target|Reach|Unlikely","reason":"...","advice":"..."}]}';

function aiContext() {
  const gpaU = $('#unweighted-gpa')?.textContent?.trim() || '';
  const gpaW = $('#weighted-gpa')?.textContent?.trim() || '';
  const sat = data.sat || {};
  const classes = (data.classes || []).map(c => ({ course: c.name, level: c.classLevel, grade: c.grade, credits: c.creditHours, year: c.quarter }));
  const activities = C.activities.map(a => ({ type: a.type || '', organization: a.org || '', position: a.position || '', timing: a.timing || '', hoursPerWeek: a.hours ?? '', weeksPerYear: a.weeks ?? '', grades: a.grades || [], continueInCollege: a.cont || '', description: a.desc || '' }));
  const honors = C.honors.map(h => ({ name: h.name || '', level: h.level || '', grade: h.grade || '', year: h.year ?? '', related: h.related || '', description: h.desc || '', notes: h.notes || '' }));
  const colleges = C.colleges.map(c => ({ name: c.name || 'Unnamed college', schoolType: c.category || 'Not set', intendedMajor: c.major || '', status: c.status || '' }));
  const satTotal = (sat.math == null && sat.reading == null) ? 'not provided' : (Number(sat.math) || 0) + (Number(sat.reading) || 0);
  return { gpaUnweighted: gpaU || 'not provided', gpaWeighted: gpaW || 'not provided', satMath: sat.math ?? 'not provided', satReading: sat.reading ?? 'not provided', satTotal, classes, activities, honors, colleges };
}

function parseAiJson(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  throw new Error('The AI reply was not valid JSON.');
}

const aiClamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
function normalizeAi(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const arr = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  const grade = x => ({ name: String(x.name || x.title || 'Untitled'), score: aiClamp(x.score, 0, 10), verdict: String(x.verdict || ''), feedback: String(x.feedback || ''), improvement: String(x.improvement || '') });
  return {
    overall: { ecStrength: aiClamp(o.overall?.ecStrength, 0, 10), awardStrength: aiClamp(o.overall?.awardStrength, 0, 10), summary: String(o.overall?.summary || '') },
    ecGrades: arr(o.ecGrades).map(grade),
    awardGrades: arr(o.awardGrades).map(grade),
    predictions: arr(o.predictions).map(x => ({ college: String(x.college || x.name || 'College'), chance: aiClamp(x.chance, 0, 100), category: String(x.category || ''), reason: String(x.reason || ''), advice: String(x.advice || '') }))
  };
}

const aiVerdictClass = v => /exceptional|outstanding/i.test(v) ? 'ok' : /strong/i.test(v) ? 'ok' : /solid|good|moderate/i.test(v) ? 'mid' : 'low';
const aiChanceClass = (cat, n) => /likely/i.test(cat) ? 'ok' : /target/i.test(cat) ? 'mid' : /reach/i.test(cat) ? 'warn' : /unlikely/i.test(cat) ? 'low' : n >= 70 ? 'ok' : n >= 40 ? 'mid' : n >= 15 ? 'warn' : 'low';

function aiGradeHtml(g) {
  return `<li class="ai-grade"><div class="ai-grade-head"><b>${escapeHtml(g.name)}</b><span class="ai-score">${escapeHtml(String(g.score))}<small>/10</small></span></div>${g.verdict ? `<div class="ai-chips"><span class="ai-badge ${aiVerdictClass(g.verdict)}">${escapeHtml(g.verdict)}</span></div>` : ''}${g.feedback ? `<p>${escapeHtml(g.feedback)}</p>` : ''}${g.improvement ? `<p class="ai-tip"><b>Next step:</b> ${escapeHtml(g.improvement)}</p>` : ''}</li>`;
}

function aiResultHtml() {
  const r = ai.result;
  if (!r) return '<div class="col-empty">No review yet. Add your activities, honors, and colleges, then select Analyze with AI.</div>';
  const o = r.overall || {};
  const when = ai.ranAt ? new Date(ai.ranAt).toLocaleString() : '';
  const list = (items, empty) => items.length ? `<ul class="ai-list">${items.map(aiGradeHtml).join('')}</ul>` : `<p class="ai-note">${empty}</p>`;
  const preds = r.predictions.length ? `<div class="ai-list">${r.predictions.map(p => {
    const cls = aiChanceClass(p.category, p.chance);
    return `<div class="ai-pred"><div class="ai-pred-head"><b>${escapeHtml(p.college)}</b>${p.category ? `<span class="ai-badge ${cls}">${escapeHtml(p.category)}</span>` : ''}<span class="ai-chance">${escapeHtml(String(Math.round(p.chance)))}%</span></div><div class="ai-bar"><i class="${cls}" style="--p:${aiClamp(p.chance, 0, 100) / 100}"></i></div>${p.reason ? `<p>${escapeHtml(p.reason)}</p>` : ''}${p.advice ? `<p class="ai-tip"><b>Advice:</b> ${escapeHtml(p.advice)}</p>` : ''}</div>`;
  }).join('')}</div>` : '<p class="ai-note">No predictions were returned. Add colleges to your College List and run the review again.</p>';
  return `
    <div class="ai-summary"><div class="ai-points"><div class="ai-point"><b>${escapeHtml(String(o.ecStrength ?? 0))}/10</b><span>Extracurricular strength</span></div><div class="ai-point"><b>${escapeHtml(String(o.awardStrength ?? 0))}/10</b><span>Award strength</span></div></div>${o.summary ? `<p style="margin-top:12px">${escapeHtml(o.summary)}</p>` : ''}</div>
    <h3>Extracurricular activities</h3>${list(r.ecGrades, 'No extracurricular activities were graded. Add them in the Activities tab for a complete review.')}
    <h3>Honors and awards</h3>${list(r.awardGrades, 'No honors or awards were graded. Add them in the Honors tab for a complete review.')}
    <h3>Admission predictions</h3>${preds}
    <p class="ai-foot">Generated ${escapeHtml(when)}${ai.ranModel ? ` with ${escapeHtml(ai.ranModel)}` : ''}. These estimates are for planning only. They are not a guarantee of any admission decision.</p>`;
}

function paintAiResult() { const el = $('.ai-result'); if (el) el.innerHTML = aiResultHtml(); }

function aiSettingsHtml() {
  const p = AI_PROVIDERS[ai.provider] || AI_PROVIDERS.openrouter;
  const keyUrl = aiKeyUrl();
  return `<details class="ai-settings"${aiSettingsOpen ? ' open' : ''}><summary>AI settings</summary>
    <div class="ai-grid">
      <label>Provider<select data-ai="provider">${Object.entries(AI_PROVIDERS).map(([k, v]) => `<option value="${k}"${k === ai.provider ? ' selected' : ''}>${escapeHtml(v.label)}</option>`).join('')}</select></label>
      <label>Model<input type="text" data-ai="model" value="${escapeHtml(ai.model)}" placeholder="${escapeHtml(p.model || 'Model name')}" autocomplete="off" spellcheck="false"></label>
      ${ai.provider === 'custom' ? `<label class="wide">API endpoint URL<input type="url" data-ai="url" value="${escapeHtml(ai.url)}" placeholder="https://example.com/v1/chat/completions" autocomplete="off" spellcheck="false"></label>` : ''}
      <label class="wide">API key<input type="password" data-ai="apiKey" value="${escapeHtml(ai.apiKey)}" placeholder="Paste your API key" autocomplete="off" spellcheck="false"></label>
    </div>
    <p class="ai-note">Your API key is stored only in this browser. The request goes directly from this browser to the provider.${keyUrl ? ` <a href="${keyUrl}" target="_blank" rel="noopener">Get a ${escapeHtml(p.label)} API key</a>.` : ''}</p>
    <div class="ai-actions"><button type="button" class="secondary-button" data-ai="forget">Forget key</button></div>
  </details>`;
}

const aiTabsHtml = () => `<div class="col-tabs" style="margin-top:0">${TABS.map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === 'ai' ? 'active' : ''}">${l}</button>`).join('')}</div>`;

function aiTabHtml() {
  const ctx = aiContext();
  const chips = [ctx.gpaUnweighted !== 'not provided' ? `GPA ${ctx.gpaUnweighted}` : 'GPA not set', ctx.gpaWeighted !== 'not provided' ? `Weighted ${ctx.gpaWeighted}` : null, ctx.satTotal !== 'not provided' ? `SAT ${ctx.satTotal}` : 'SAT not set', plural(ctx.activities.length, 'activity'), plural(ctx.honors.length, 'honor'), plural(ctx.colleges.length, 'college')].filter(Boolean);
  return `${aiTabsHtml()}
    <section class="ui-panel" data-sec="ai">
      <div class="panel-heading"><div class="panel-heading-main"><h2>AI Review</h2><div class="ai-context">${chips.map(c => `<span>${escapeHtml(String(c))}</span>`).join('')}</div></div><button type="button" data-ai="run" class="ai-run">Analyze with AI</button></div>
      <p class="ai-note">The AI grades your extracurricular activities and awards, then estimates your chances at each college on your list from your GPA, SAT, and activities. Estimates are for planning only.</p>
      ${aiSettingsHtml()}
      <div class="ai-status" role="status" aria-live="polite"></div>
      <div class="ai-result"></div>
    </section>`;
}

async function runAiReview(btn) {
  const status = $('.ai-status');
  const settings = $('.ai-settings');
  const show = (msg, kind) => { if (status) { status.textContent = msg; status.className = `ai-status${kind ? ' ' + kind : ''}`; } };
  if (!ai.apiKey.trim() || !aiEndpoint() || !ai.model.trim()) { if (settings) settings.open = true; aiSettingsOpen = true; show('Add your API key, model, and endpoint in AI settings first.', 'ai-error'); return; }
  if (!C.colleges.length) { show('Add at least one college to your College List first.', 'ai-error'); return; }
  show('Analyzing your activities, awards, and college list…', 'is-loading');
  if (btn) btn.disabled = true;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const res = await fetch(aiEndpoint(), {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.apiKey.trim()}` },
      body: JSON.stringify({ model: ai.model.trim(), temperature: 0.3, messages: [{ role: 'system', content: AI_SYSTEM_PROMPT }, { role: 'user', content: JSON.stringify(aiContext(), null, 2) }] })
    });
    const text = await res.text();
    let body = null; try { body = JSON.parse(text); } catch {}
    if (!res.ok) throw new Error(body?.error?.message || body?.message || text.slice(0, 200) || `The provider answered ${res.status}.`);
    let content = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? '';
    if (Array.isArray(content)) content = content.map(x => x?.text || '').join('');
    const parsed = normalizeAi(parseAiJson(content));
    ai.result = parsed; ai.ranAt = Date.now(); ai.ranModel = ai.model.trim(); saveAI();
    paintAiResult();
    const entries = parsed.ecGrades.length + parsed.awardGrades.length;
    show(`Done. Reviewed ${entries} ${entries === 1 ? 'entry' : 'entries'} and ${plural(parsed.predictions.length, 'college')}.`, 'ai-ok');
  } catch (e) {
    show(e && e.name === 'AbortError' ? 'The AI request took too long. Try again.' : `Could not get a review: ${(e && e.message) || e}`, 'ai-error');
  } finally { clearTimeout(timer); if (btn) btn.disabled = false; }
}

root.addEventListener('click', e => {
  const b = e.target.closest('[data-ai]'); if (!b || b.tagName !== 'BUTTON') return;
  if (b.dataset.ai === 'run') runAiReview(b);
  else if (b.dataset.ai === 'forget') { ai.apiKey = ''; saveAI(); aiSettingsOpen = true; renderCollege(); }
});
root.addEventListener('input', e => {
  const el = e.target.closest('input[data-ai]'); if (!el) return;
  const k = el.dataset.ai;
  if (k === 'apiKey' || k === 'model' || k === 'url') { ai[k] = el.value; saveAI(); }
});
root.addEventListener('change', e => {
  const el = e.target.closest('select[data-ai]'); if (!el || el.dataset.ai !== 'provider') return;
  const prev = ai.provider; ai.provider = el.value;
  const next = AI_PROVIDERS[ai.provider] || AI_PROVIDERS.openrouter;
  if (!ai.model || ai.model === (AI_PROVIDERS[prev]?.model || '')) ai.model = next.model;
  aiSettingsOpen = true; saveAI(); renderCollege();
});
root.addEventListener('toggle', e => {
  if (e.target instanceof HTMLDetailsElement && e.target.matches('.ai-settings')) { aiSettingsOpen = e.target.open; saveAI(); }
}, true);

/* ---------- Contextual sidebar (title + GPA/SAT summary stay; nav follows the page) ---------- */

let current = 'dashboard';

const navLabel = $('.sidebar > p.sidebar-nav-label'), navUl = $('.sidebar > ul');

$('.task-panel').id = 'task-panel';

const NAV = {

  dashboard: [['Weekly Priorities', 'scroll:#priority'], ['Class Schedule', 'scroll:#class-schedule'], ['Daily Tasks', 'scroll:#task-panel'], ['Homework Tracker', 'scroll:#homework']],
  gym: [['Today’s Workout', 'scroll:#gym-hero'], ['Weekly Progress', 'scroll:#gym-week'], ['Workout Calendar', 'scroll:#gym-cal-panel'], ['Weight Tracking', 'scroll:#gym-weight'], ['My Workouts', 'scroll:#gym-editor']],
  admissions: [['AI settings', 'scroll:#admissions-ai'], ['Application materials', 'scroll:#admissions-docs'], ['Applicant profile', 'scroll:#admissions-profile']],
  college: [['College List', 'tab:colleges'], ['Results', 'tab:results'], ['Activities', 'tab:activities'], ['Honors', 'tab:honors'], ['Essays', 'tab:essays'], ['Recommendations', 'tab:recs'], ['Documents', 'tab:docs'], ['AI Review', 'tab:ai'], ['Academics', 'tab:gpa'],

    ['Freshman Year', 'tab:gpa:q1', 1], ['Sophomore Year', 'tab:gpa:q2', 1], ['Junior Year', 'tab:gpa:q3', 1], ['Senior Year', 'tab:gpa:q4', 1]]

};

function renderSideNav(name) {

  const items = NAV[name] || [];

  navLabel.style.display = navUl.style.display = items.length ? '' : 'none';

  navUl.innerHTML = items.map(([l, d, sub]) => `<li><a href="#" data-side="${d}"${sub ? ' class="sub-link"' : ''}>${l}</a></li>`).join('');

  $('.sidebar-gpa').style.display = name === 'college' ? '' : 'none';

  markSide();

  renderSideWidgets();

}

function markSide() {

  const links = $$('a', navUl);

  if (!links.length) return;

  if (current === 'college') { links.forEach(a => a.classList.toggle('active', a.dataset.side === `tab:${tab}`)); return; }

  const top = content.getBoundingClientRect().top + 140;

  let act = links[0];

  links.forEach(a => { const t = $(a.dataset.side.split(':')[1]); if (t && t.getBoundingClientRect().top <= top) act = a; });

  links.forEach(a => a.classList.toggle('active', a === act));

}

navUl.addEventListener('click', e => {

  const a = e.target.closest('a[data-side]'); if (!a) return;

  e.preventDefault();

  const [type, val, sub] = a.dataset.side.split(':');

  if (type === 'scroll') { $(val)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }

  tab = val; renderCollege();

  if (sub) { const q = $('#' + sub); if (q && !q.classList.contains('expanded')) toggleQuarter(sub); q?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

});

content.addEventListener('scroll', markSide, { passive: true });

addEventListener('scroll', markSide, { passive: true });

/* ---------- Sidebar sections (flat lists under the nav) ---------- */

const sw = document.createElement('div');

sw.id = 'side-widgets';

navUl.after(sw);

const stats = (title, rows, pct) => `<div class="side-section"><p class="sidebar-nav-label">${title}</p><ul class="side-stats">${rows.map(([l, v, c]) => `<li><span>${l}</span><b${c ? ` class="${c}"` : ''}>${v}</b></li>`).join('')}</ul>${pct == null ? '' : `<div class="side-bar"><i style="--p:${pct / 100}"></i></div>`}</div>`;

const actions = rows => `<div class="side-section"><p class="sidebar-nav-label">Quick Actions</p><ul>${rows.map(([l, qa]) => `<li><a href="#" data-qa="${qa}">${l}</a></li>`).join('')}</ul></div>`;

const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0112 6c6.5 0 10 6 10 6a17 17 0 01-3.2 3.9M6.6 6.6A17 17 0 002 12s3.5 6 10 6c1.7 0 3.2-.4 4.5-1"/></svg>';

function renderSideWidgets() {

  const today = getTodayDateString();

  let h = '';

  if (current === 'dashboard') {

    const { start, end } = getCurrentWeekRange(today);

    const wk = homework.filter(i => i.dueDate >= start && i.dueDate <= end);

    const done = wk.filter(i => i.done).length;

    const val = t => (!t || t === '0' || t === '0.00') ? '\u2014' : t;

    const hid = data.gpaHidden;

    const fig = (v, l, cls = '') => `<div class="fig ${cls}"><b class="fig-hide">${v}</b><span>${l}</span></div>`;

    h = `<div class="side-section"><p class="sidebar-nav-label">Academic Summary</p>

        <div class="side-figures${hid ? ' hidden' : ''}">

          ${fig(val($('#unweighted-gpa').textContent), 'Unweighted')}

          ${fig(val($('#weighted-gpa').textContent), 'Weighted')}

          ${fig(val($('#sat-composite').textContent), 'SAT score', 'wide')}

        </div>

        <button type="button" class="side-toggle" data-qa="scores">${hid ? EYE : EYE_OFF}<span>${hid ? 'Show' : 'Hide'} Academics</span></button>

        <ul class="side-stats"><li><span>Classes today</span><b>${getScheduleState().today.length}</b></li></ul></div>`

      + stats('Weekly Progress', [['Done this week', `${done} / ${wk.length}`], ['Open assignments', homework.filter(i => !i.done).length], ['Day streak', getDisplayStreak()]], wk.length ? Math.round(done / wk.length * 100) : 0)

      + actions([['Add homework', 'hw'], ['Add task', 'task']]);

  } else if (current === 'calendar') {

    const f = CAL.focus;

    const inMonth = homework.filter(i => { if (!i.dueDate || i.done) return false; const d = new Date(`${i.dueDate}T00:00:00`); return d.getMonth() === f.getMonth() && d.getFullYear() === f.getFullYear(); });

    h = stats(f.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), [

        ['<i class="dot r"></i>Tests', inMonth.filter(i => i.type === 'test').length],

        ['<i class="dot o"></i>Assignments', inMonth.filter(i => i.type === 'assignment').length]])

      + actions([['Add event', 'event']]);

  } else if (current === 'builder') {

    h = builderSide();

  } else if (current === 'gym') {

    h = window.gymSide?.() || '';

  } else if (current === 'college') {

    const L = C.colleges.map(c => { const l = checklist(c); return l.filter(x => x[1]).length / l.length; });

    const avg = L.length ? Math.round(L.reduce((a, b) => a + b, 0) / L.length * 100) : 0;

    h = stats('Application Progress', [

      ['Overall', `${avg}%`],

      ['Colleges', C.colleges.length],

      ['Essays in progress', C.essays.filter(e => ['Outlining', 'Drafting', 'Revising'].includes(e.status)).length],

      ['Upcoming deadlines', deadlineRows().filter(r => r.n >= 0 && !SUBMITTED.includes(r.c.status)).length]], avg);

  }

  sw.innerHTML = h;
}

// gym.js calls this after workout data changes so the contextual sidebar stays current.
window.renderSideWidgets = () => { renderSideWidgets(); if (current === 'gym') markSide(); };

/* Events don't need a class: relax the Class field and offer a "No class" choice */

const hwType = $('#homework-type'), hwClass = $('#homework-class');

function syncHwClass() {

  const ev = hwType.value === 'event';

  hwClass.required = !ev;

  let o = $('option[value="General"]', hwClass);

  if (ev && !o) { o = new Option('No class (general event)', 'General'); hwClass.add(o, 1); }

  if (!ev && o) { if (hwClass.value === 'General') hwClass.value = ''; o.remove(); }

  if (ev && !hwClass.value) hwClass.value = 'General';

}

const _pop = window.populateHomeworkClasses;

window.populateHomeworkClasses = () => { const cur = hwClass.value; _pop(); syncHwClass(); if (cur === 'General' && hwType.value === 'event') hwClass.value = 'General'; };

hwType.addEventListener('change', syncHwClass);

syncHwClass();

/* Quick actions jump to the existing forms instead of duplicating them */

function focusForm(sectionSel, inputSel, setup) {

  showView('dashboard');

  setTimeout(() => {

    $(sectionSel)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    if (setup) setup();

    $(inputSel)?.focus({ preventScroll: true });

  }, 320);

}

sw.addEventListener('click', e => {

  const a = e.target.closest('[data-qa]'); if (!a) return;

  e.preventDefault();

  const qa = a.dataset.qa;

  if (qa === 'hw') focusForm('#homework', '#homework-name', () => { $('#homework-type').value = 'assignment'; syncHwClass(); });

  else if (qa === 'event') focusForm('#homework', '#homework-name', () => { $('#homework-type').value = 'event'; syncHwClass(); });

  else if (qa === 'task') focusForm('#task-panel', '#task-input');

  else if (qa === 'scores') toggleGpaVisibility();

  else if (qa.startsWith('add:')) { const n = $('#schedule-class-name'); n.value = qa.slice(4); n.scrollIntoView({ behavior: 'smooth', block: 'center' }); n.focus({ preventScroll: true }); }

});

/* ---------- Day Off: a third bell mode that acts as its own separate day ---------- */

/* A class only appears on a Day Off if it's explicitly marked for one, with its own

   start/end time — mirrors how the existing "Affected by Bell Page" option works. */

const msw = $('.mode-switcher');

if (msw && !$('[data-mode="dayoff"]', msw)) msw.insertAdjacentHTML('beforeend', '<button type="button" class="mode-button" data-mode="dayoff" onclick="setBellMode(\'dayoff\')">Day Off</button>');

syncModeButtons();   // the Day Off tab was just added; mark which tab is previewed / active

/* The schedule tabs preview a schedule (script.js owns setBellMode / getEffectiveSchedule; one implementation, not two).
   When the preview or the imported data changes, refresh the builder pieces that show it. */
window.onBellModeChange = () => { if (current === 'builder') { renderSchedPreview(); renderSideWidgets(); } };

/* ---------- Schedule Builder: preview, smart sidebar, conflicts, undo, templates ---------- */

const SB = { view: 'week', day: PSI_BELL.schoolParts().weekday };

const dayList = d => getEffectiveSchedule(d).sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

const rng = c => `${formatStoredTime(c.startTime)}\u2013${formatStoredTime(c.endTime)}`;

const dur = m => formatDuration(m);

const isLunch = c => /lunch/i.test(c.name);

const mins = c => timeToMinutes(c.endTime) - timeToMinutes(c.startTime);

function conflicts() {

  const out = [];

  DAYS.forEach(d => {

    const L = dayList(d);

    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++)

      if (timeToMinutes(L[j].startTime) < timeToMinutes(L[i].endTime) && timeToMinutes(L[i].startTime) < timeToMinutes(L[j].endTime)) out.push([d, L[i], L[j]]);

  });

  return out;

}

/* Undo history: every change to the schedule (add, delete, reset, template) is snapshotted */

const TK = 'studentDashboardTemplatesV1';

let T = []; try { T = JSON.parse(localStorage.getItem(TK)) || []; } catch {}

const saveT = () => { try { localStorage.setItem(TK, JSON.stringify(T)); } catch {} };

let hist = [], snap = JSON.stringify(customSchedule), restoring = false;

const _rs = window.renderSavedSchedule;

window.renderSavedSchedule = () => {

  _rs();

  $$('#saved-schedule-list .saved-class').forEach((row, i) => {

    const c = customSchedule[i], small = $('small', row);

    if (c?.dayOffAffected && small && !small.textContent.includes('Day off')) small.append(' · Day off');

  });

  const now = JSON.stringify(customSchedule);

  if (now !== snap && !restoring) { hist.push(snap); if (hist.length > 30) hist.shift(); }

  snap = now;

  renderSchedPreview();

  if (current === 'builder') renderSideWidgets();

};

function setSchedule(arr) {

  restoring = true;

  customSchedule = arr; data.schedule = arr; saveData();

  renderSavedSchedule(); populateHomeworkClasses(); updateTimeRemaining();

  restoring = false;

}

/* Preview panel at the top of the builder page (Week / Day / List) */

const pv = document.createElement('section');

pv.className = 'ui-panel'; pv.id = 'sched-preview';

views.builder.prepend(pv);

function renderSchedPreview() {

  let body;

  if (!customSchedule.length) body = '<div class="schedule-empty">No classes yet. Add one with the form below.</div>';

  else if (SB.view === 'week') body = `<div class="pv-week">${DAYS.map(d => `<div class="pv-col${d === SB.day ? ' sel' : ''}"><h3>${d.slice(0, 3)}</h3>${dayList(d).map(c => `<div class="pv-item"><span>${formatStoredTime(c.startTime)}</span>${escapeHtml(c.name)}</div>`).join('') || '<div class="pv-none">Free</div>'}</div>`).join('')}</div>`;

  else if (SB.view === 'day') body = `<div class="schedule-list">${dayList(SB.day).map(c => `<div class="pv-row"><b>${escapeHtml(c.name)}</b><span>${rng(c)}</span><span>${dur(mins(c))}</span></div>`).join('') || `<div class="schedule-empty">No classes on ${SB.day}.</div>`}</div>`;

  else body = `<div class="schedule-list">${[...customSchedule].sort((a, b) => a.name.localeCompare(b.name)).map(c => `<div class="pv-row"><b>${escapeHtml(c.name)}</b><span>${c.days.map(d => d.slice(0, 3)).join(' ')}</span><span>${formatStoredTime(c.start)}\u2013${formatStoredTime(c.end)}</span></div>`).join('')}</div>`;

  pv.innerHTML = `<div class="panel-heading"><div class="panel-heading-main"><h2>Schedule Preview</h2></div><div class="panel-heading-side"><span class="day-pill">${SB.view === 'day' ? SB.day : SB.view[0].toUpperCase() + SB.view.slice(1)}</span></div></div>${body}`;

}

function builderSide() {

  const L = dayList(SB.day), isToday = SB.day === PSI_BELL.schoolParts().weekday, cur = isToday ? getScheduleState().current : null;

  const cls = L.filter(c => !isLunch(c)), lunch = L.filter(isLunch);

  const total = cls.reduce((a, c) => a + mins(c), 0), lunchM = lunch.reduce((a, c) => a + mins(c), 0);

  const sec = (t, inner) => `<div class="side-section"><p class="sidebar-nav-label">${t}</p>${inner}</div>`;

  const seg = (kind, opts, cur) => `<div class="side-seg">${opts.map(([v, l]) => `<button type="button" class="${v === cur ? 'on' : ''}" data-sb="${kind}|${v}">${l}</button>`).join('')}</div>`;

  const conf = conflicts();

  const list = L.length

    ? `<ul class="sched-list">${L.map(c => `<li class="sched-row${cur && cur.name === c.name && cur.startTime === c.startTime ? ' now' : ''}"><span>${formatStoredTime(c.startTime)}</span><b title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</b></li>`).join('')}</ul>`

    : `<p class="side-note">No classes on ${SB.day}.</p>`;

  const rows = [['Classes', cls.length], ['Average class', cls.length ? dur(Math.round(total / cls.length)) : '\u2014'], ['Scheduled', dur(total)]];

  if (lunch.length) rows.push(['Lunch', dur(lunchM)]);

  if (L.length) rows.push(['School ends', formatStoredTime(L.map(c => c.endTime).sort().pop())]);

  const tpl = T.length ? `<ul class="tpl-list">${T.map(t => `<li class="tpl"><a href="#" data-sb="tpl-load|${t.id}">${escapeHtml(t.name)}</a><button type="button" class="tpl-del" data-sb="tpl-del|${t.id}" aria-label="Delete template ${escapeHtml(t.name)}">\u00d7</button></li>`).join('')}</ul>` : '';

  return sec('Current Schedule', `<p class="side-note strong">${SB.day}${isToday ? ', ' + new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : ''}</p>${list}`)

    + (L.length ? stats('Schedule Stats', rows) : '')

    + sec('Controls', `<p class="side-note">View</p>${seg('view', [['week', 'Week'], ['day', 'Day'], ['list', 'List']], SB.view)}<p class="side-note">Bell schedule</p>${seg('bell', [['normal', 'Regular'], ['hour', '1-hour'], ['dayoff', 'Day off']], viewSchedule())}<p class="side-note">Day</p><div class="side-days">${DAYS.map(d => `<button type="button" class="${d === SB.day ? 'on' : ''}" data-sb="day|${d}" aria-label="${d}" title="${d}">${d[0]}</button>`).join('')}</div>`)

    + actions([['Class', 'add:'], ['Event', 'add:Event: '], ['Study session', 'add:Study session: '], ['Activity', 'add:Activity: ']])

    + sec('Conflicts', conf.length

        ? `<ul class="conf-list">${conf.slice(0, 4).map(([d, a, b]) => `<li><b>${d}</b><span>${escapeHtml(a.name)} ${rng(a)}</span><span>overlaps ${escapeHtml(b.name)} ${rng(b)}</span></li>`).join('')}</ul>${conf.length > 4 ? `<p class="side-note">+${conf.length - 4} more</p>` : ''}`

        : '<p class="side-note ok">No conflicts detected.</p>')

    + sec('Manage', `<p class="side-note">Changes save automatically.</p><button type="button" class="side-btn" data-sb="undo" ${hist.length ? '' : 'disabled'}>Undo last change</button><button type="button" class="side-btn" data-sb="reset" ${customSchedule.length ? '' : 'disabled'}>Reset schedule</button><p class="side-note">Templates</p>${tpl}<button type="button" class="side-btn" data-sb="tpl-save" ${customSchedule.length ? '' : 'disabled'}>Save as template</button>`);

}

sw.addEventListener('click', e => {

  const b = e.target.closest('[data-sb]'); if (!b) return;

  e.preventDefault();

  const [k, v] = b.dataset.sb.split('|');

  if (k === 'view') { SB.view = v; renderSchedPreview(); renderSideWidgets(); }

  else if (k === 'day') { SB.day = v; renderSchedPreview(); renderSideWidgets(); }

  else if (k === 'bell') setBellMode(v);

  else if (k === 'undo') { const prev = hist.pop(); if (prev) setSchedule(JSON.parse(prev)); }

  else if (k === 'reset') { if (confirm('Remove every class from your schedule? You can undo this.')) { hist.push(snap); setSchedule([]); } }

  else if (k === 'tpl-save') { const n = (prompt('Template name') || '').trim(); if (n) { T.push({ id: uid(), name: n, classes: JSON.parse(snap) }); saveT(); renderSideWidgets(); } }

  else if (k === 'tpl-load') { const t = T.find(x => String(x.id) === v); if (t && confirm(`Replace your schedule with "${t.name}"? You can undo this.`)) { hist.push(snap); setSchedule(t.classes.map(c => ({ ...c, id: uid() }))); } }

  else if (k === 'tpl-del') { T = T.filter(x => String(x.id) !== v); saveT(); renderSideWidgets(); }

});

renderSchedPreview();

const VIEW_TITLES = { calendar: 'Assignment Calendar', college: 'College', builder: 'Schedule Builder', gym: 'Gym' };
Object.entries(VIEW_TITLES).forEach(([k, t]) => views[k].insertAdjacentHTML('afterbegin', `<h1 class="sr-only">${t}</h1>`));

/* ---------- Boot ---------- */

setInterval(renderOverview, 30000);

const start = location.hash.replace('#/', '');

showView(views[start] ? start : 'dashboard');

})();
