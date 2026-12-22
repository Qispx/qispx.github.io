/* Palumbo Student Interface — Admissions Evaluator (workspace + AI pipeline + report).
   Uses ADM_CORE for deterministic scoring and predictions. Data stays in localStorage.
   Modules inside this file: Store, AI client/settings, Documents, Profile, Extract, Evaluate, Predictions, UI/Report. */
(() => {
  "use strict";
  const CORE = window.ADM_CORE;
  if (!CORE) return;
  const { Scoring, effectiveCollege, matchReference, normalizeName, predictCollege } = CORE;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => (window.escapeHtml ? window.escapeHtml(v ?? "") : String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c])));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const str = v => v === null || v === undefined ? "" : String(v).trim();
  const strArr = v => Array.isArray(v) ? v.map(x => str(x)).filter(Boolean) : (typeof v === "string" && v.trim() ? [v.trim()] : []);
  const arr = v => Array.isArray(v) ? v.filter(x => x && typeof x === "object") : [];
  const wc = t => ((t || "").trim().match(/\S+/g) || []).length;
  const fmt = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? "—" : (Number.isInteger(Number(v)) ? String(Number(v)) : Number(v).toFixed(1));
  const numScore = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Scoring.clamp(v);
  const list = (items, cls = "") => items.length ? `<ul class="${cls}">${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  const VERIFY_KEYS = ["verified", "self", "clarify"];
  const verifyLabel = v => ({ verified: "Verified in document", self: "Applicant-provided", clarify: "Needs clarification" }[v] || "Applicant-provided");

  const KEY = "studentDashboardAdmissionsV1";
  const AI_SETTINGS_KEY = "studentDashboardCollegeAIv1";
  const PROVIDERS = {
    openrouter: { label: "OpenRouter", url: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-4o-mini", keys: "https://openrouter.ai/keys" },
    openai: { label: "OpenAI", url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", keys: "https://platform.openai.com/api-keys" },
    gemini: { label: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.0-flash", keys: "https://aistudio.google.com/apikey" },
    groq: { label: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", keys: "https://console.groq.com/keys" },
    custom: { label: "Custom (OpenAI-compatible)", url: "", model: "", keys: "" }
  };
  const DOC_KINDS = [
    ["transcript", "Transcript and courses"], ["academics", "GPA and class rank"], ["testing", "SAT / ACT scores"], ["ap", "AP / IB / exam results"],
    ["activities", "Extracurricular activities"], ["awards", "Awards and honors"], ["personal_essay", "Personal statement"], ["supplemental", "Supplemental essays"],
    ["recs", "Recommendations / brag sheet"], ["context", "Personal and educational context"], ["other", "Other / additional information"]
  ];
  const docKindLabel = k => (DOC_KINDS.find(x => x[0] === k) || ["other", "Other"])[1];

  /* ================= Store ================= */
  function blankProfile() {
    return {
      applicant: { name: "", intendedMajor: "", academicInterests: "", schoolContext: "", personalContext: "", additionalInfo: "" },
      academics: { unweightedGPA: "", weightedGPA: "", gpaScale: "4.0", classRank: "", classSize: "", trend: "", rigor: "", notes: "", coursework: [], apExams: [] },
      testing: { satMath: "", satReading: "", act: "", notes: "" },
      activities: [], awards: [], essays: [], recommendations: [], missing: [], conflicts: []
    };
  }
  function defaultState() { return { version: 1, docs: [], profile: blankProfile(), evaluation: null, colleges: [], sync: null, updatedAt: 0 }; }
  function loadState() {
    let s; try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
    const st = defaultState();
    if (!s || typeof s !== "object") return st;
    st.docs = Array.isArray(s.docs) ? s.docs.filter(d => d && typeof d === "object" && typeof d.text === "string").map(d => ({ id: d.id || uid(), kind: DOC_KINDS.some(k => k[0] === d.kind) ? d.kind : "other", name: String(d.name || "Pasted text"), text: d.text, addedAt: Number(d.addedAt) || 0 })) : [];
    const bp = blankProfile(), p = s.profile && typeof s.profile === "object" ? s.profile : {};
    st.profile = { ...bp, ...p, applicant: { ...bp.applicant, ...(p.applicant || {}) }, academics: { ...bp.academics, ...(p.academics || {}) }, testing: { ...bp.testing, ...(p.testing || {}) } };
    st.profile.academics.coursework = arr(p.academics?.coursework);
    st.profile.academics.apExams = arr(p.academics?.apExams);
    ["activities", "awards", "essays", "recommendations"].forEach(k => { st.profile[k] = arr(p[k]).map(x => ({ ...x, id: x.id || uid() })); });
    st.profile.missing = strArr(p.missing);
    st.profile.conflicts = strArr(p.conflicts);
    st.evaluation = s.evaluation && typeof s.evaluation === "object" ? s.evaluation : null;
    st.colleges = Array.isArray(s.colleges) ? s.colleges.filter(c => c && typeof c === "object" && c.name).map(c => ({
      id: c.id || uid(), name: String(c.name), plan: ["ED", "EA", "RD"].includes(c.plan) ? c.plan : "RD", major: str(c.major),
      majorComp: ["auto", "high", "moderate", "low"].includes(c.majorComp) ? c.majorComp : "auto",
      admitRate: c.admitRate ?? "", sat25: c.sat25 ?? "", sat75: c.sat75 ?? "", act25: c.act25 ?? "", act75: c.act75 ?? "",
      appId: c.appId !== undefined && c.appId !== null && String(c.appId) !== "" ? String(c.appId) : "",
      planAuto: c.planAuto === undefined ? (["ED", "EA", "RD"].includes(c.plan) ? c.plan : "RD") === "RD" : c.planAuto !== false
    })) : [];
    st.sync = s.sync && typeof s.sync === "object" ? s.sync : null;
    st.updatedAt = Number(s.updatedAt) || 0;
    return st;
  }
  let A = loadState();
  let saveTimer = null;
  function save() { A.updatedAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(A)); } catch {} }
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); }

  /* ================= AI client (shares settings with the College AI Review) ================= */
  function readShared() { try { const s = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY)); return s && typeof s === "object" ? s : {}; } catch { return {}; } }
  function getAi() {
    const s = readShared();
    const provider = PROVIDERS[s.provider] ? s.provider : "openrouter";
    const p = PROVIDERS[provider];
    return { provider, model: typeof s.model === "string" && s.model ? s.model : p.model, url: typeof s.url === "string" ? s.url : "", apiKey: typeof s.apiKey === "string" ? s.apiKey : "" };
  }
  function setAi(patch) { const s = readShared(); Object.assign(s, patch); try { localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(s)); } catch {} }
  const aiEndpoint = ai => ai.provider === "custom" ? ai.url.trim() : PROVIDERS[ai.provider].url;

  async function aiCall(system, user) {
    const ai = getAi();
    if (!ai.apiKey.trim() || !ai.model.trim() || !aiEndpoint(ai)) throw new Error("Add a provider, model, and API key in AI settings first.");
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 120000);
    try {
      const res = await fetch(aiEndpoint(ai), {
        method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${ai.apiKey.trim()}` },
        body: JSON.stringify({ model: ai.model.trim(), temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: user }] })
      });
      const text = await res.text(); let body = null; try { body = JSON.parse(text); } catch {}
      if (!res.ok) throw new Error(body?.error?.message || body?.message || text.slice(0, 200) || `The provider answered ${res.status}.`);
      let content = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? "";
      if (Array.isArray(content)) content = content.map(x => x?.text || x?.content || "").join("");
      return { content: String(content || ""), model: ai.model.trim() };
    } catch (e) {
      if (e && e.name === "AbortError") throw new Error("The AI request took too long.");
      throw e;
    } finally { clearTimeout(timer); }
  }
  function parseJson(text) {
    let t = String(text || "").trim();
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) t = fence[1].trim();
    try { return JSON.parse(t); } catch {}
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
    throw new Error("The AI reply was not valid JSON.");
  }

  /* ================= Profile helpers ================= */
  function hasTesting(p) { const t = p.testing; return str(t.satMath) !== "" || str(t.satReading) !== "" || str(t.act) !== ""; }
  function hasProfileContent(p) {
    const a = p.applicant, ac = p.academics, t = p.testing;
    return !!(str(a.intendedMajor) || str(a.personalContext) || str(a.schoolContext) || str(ac.unweightedGPA) || str(ac.weightedGPA) || ac.coursework.length || hasTesting(p) || p.activities.length || p.awards.length || p.essays.length || p.recommendations.length);
  }
  function computeMissing(p) {
    const out = [], a = p.applicant, ac = p.academics;
    if (!str(ac.unweightedGPA)) out.push("Unweighted GPA");
    if (!str(ac.weightedGPA)) out.push("Weighted GPA (if your school provides one)");
    if (!ac.coursework.length) out.push("Course list with levels and grades");
    if (!str(ac.classRank)) out.push("Class rank (if available)");
    if (!ac.apExams.length) out.push("AP / IB / other exam results (if any)");
    if (!hasTesting(p)) out.push("SAT or ACT scores (if available)");
    if (!p.activities.length) out.push("Extracurricular activities");
    if (!p.awards.length) out.push("Awards and honors");
    if (!p.essays.some(e => e.kind === "personal")) out.push("Personal statement");
    if (!p.recommendations.length) out.push("Recommendation information");
    if (!str(a.intendedMajor)) out.push("Intended major");
    if (!str(a.schoolContext) && !str(a.personalContext)) out.push("School and personal context");
    return out;
  }
  const formatCoursework = c => (c || []).map(x => [x.course, x.level, x.grade].filter(v => v !== "" && v != null).join(" | ")).join("\n");
  const parseCoursework = t => String(t || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const p = l.split("|").map(x => x.trim()); return { course: p[0] || "", level: p[1] || "", grade: p[2] || "" }; }).filter(c => c.course);
  const formatAp = l => (l || []).map(x => [x.exam, x.score].filter(v => v !== "" && v != null).join(" | ")).join("\n");
  const parseAp = t => String(t || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const p = l.split("|").map(x => x.trim()); return { exam: p[0] || "", score: p[1] || "" }; }).filter(x => x.exam);

  /* ================= Live sync with the local app data =================
     The app already stores classes and SAT scores (main app data) and activities, honors, essays,
     recommendations, and colleges (College workspace). The evaluator reads that data directly, so the
     applicant does not type it again. Items from the College workspace carry an appId and stay linked:
     edits made here write back there, and edits made there show up here. Evaluator-only fields (evidence,
     verification, context, per-college admission figures) stay in the evaluator. */
  const APP_SECTION = { activity: "activities", award: "honors", essay: "essays", rec: "recs" };
  const APP_FIELD = {
    activity: { name: "org", role: "position", category: "type", timing: "timing", hoursPerWeek: "hours", weeksPerYear: "weeks", description: "desc" },
    award: { name: "name", level: "level", year: "year", description: "desc" },
    essay: { title: "title", prompt: "prompt", text: "draft" },
    rec: { name: "name", role: "role", notes: "notes" }
  };
  function appMain() {
    const d = (typeof data !== "undefined" && data) ? data : {};
    const C = (window.PSI_college && window.PSI_college.get()) || {};
    return { d, C };
  }
  const appList = v => Array.isArray(v) ? v.filter(x => x && typeof x === "object") : [];
  const itemKey = (x, i) => (x && x.id !== undefined && x.id !== null && String(x.id) !== "") ? String(x.id) : (normalizeName(x?.org || x?.name || "") || "item-" + i);
  function findAppItem(list, appId) {
    return appId ? list.find((x, i) => itemKey(x, i) === String(appId)) || null : null;
  }
  const saveCollege = () => { if (window.PSI_college && window.PSI_college.save) window.PSI_college.save(); };
  function addAppItem(sec, item) {
    const { C } = appMain();
    if (!Array.isArray(C[sec])) C[sec] = [];
    C[sec].push(item);
    saveCollege();
  }
  function removeAppItem(sec, appId) {
    if (!appId) return;
    const { C } = appMain();
    const item = findAppItem(appList(C[sec]), appId); if (!item) return;
    const i = C[sec].indexOf(item);
    if (i >= 0) { C[sec].splice(i, 1); saveCollege(); }
  }

  /* GPA exactly as the GPA calculator shows it (script.js writes these two elements on every class change). */
  function appGpa() {
    const u = byId("unweighted-gpa")?.textContent?.trim(), w = byId("weighted-gpa")?.textContent?.trim();
    return u && w && u !== "0.00" && w !== "0.00" ? { unweighted: u, weighted: w } : null;
  }
  const LEVEL_NAME = { ap: "AP", honors: "Honors", normal: "Standard" };
  function appCoursework(d) {
    return appList(d.classes).filter(c => str(c.name)).map(c => ({ course: str(c.name), level: LEVEL_NAME[str(c.classLevel).toLowerCase()] || str(c.classLevel), grade: c.grade === undefined || c.grade === null ? "" : String(c.grade) }));
  }

  /* Fingerprint of the app data. Sync only re-applies data when this changes, so corrections made in
     the evaluator survive page reloads and tab switches. */
  function appSnapshot() {
    const { d, C } = appMain();
    const pick = (list, keys) => appList(list).map((x, i) => [itemKey(x, i), ...keys.map(k => Array.isArray(x[k]) ? x[k].join(",") : str(x[k]))]);
    return {
      main: JSON.stringify({ classes: pick(d.classes, ["name", "classLevel", "grade", "creditHours", "quarter"]), sat: [str(d.sat?.math), str(d.sat?.reading)] }),
      college: JSON.stringify({
        activities: pick(C.activities, ["org", "position", "type", "timing", "hours", "weeks", "desc", "grades"]),
        honors: pick(C.honors, ["name", "level", "year", "related", "desc"]),
        essays: pick(C.essays, ["college", "title", "prompt", "draft"]),
        recs: pick(C.recs, ["name", "role", "status", "notes"]),
        colleges: pick(C.colleges, ["name", "category", "major", "plan", "deadline", "supplements", "ea", "ed", "rd"])
      })
    };
  }

  /* One merge rule for every College workspace list. Each app item is linked to a profile item by
     appId, or by name when the profile item is not linked yet (first sync or an old import). Profile
     items without an appId are evaluator-only extras (for example from AI extraction) and are kept;
     a local extra with the same key as a linked item is dropped to avoid duplicates. */
  function mergeLinked(prev, appItems, { label, key, skip, build }) {
    const used = new Set(), out = [];
    appItems.forEach((raw, i) => {
      const appId = itemKey(raw, i), name = label(raw);
      let p = prev.find(x => !used.has(x.id) && x.appId && String(x.appId) === appId);
      if (!p && name) p = prev.find(x => !used.has(x.id) && !x.appId && normalizeName(key(x)) === normalizeName(name));
      if (!p && skip(raw, name)) return;
      if (p) used.add(p.id);
      out.push(build(raw, p || null, appId));
    });
    const linked = new Set(out.map(x => normalizeName(key(x))).filter(Boolean));
    return [...out, ...prev.filter(x => !used.has(x.id) && !x.appId && !linked.has(normalizeName(key(x))))];
  }
  const keepVerify = v => VERIFY_KEYS.includes(v) ? v : "self";
  const appActivities = (prev, items) => mergeLinked(prev, items, {
    label: a => str(a.org) || str(a.position) || str(a.type),
    key: x => x.name || "",
    skip: (a, name) => !name && !str(a.desc),
    build: (a, p, appId) => {
      const base = p || { id: uid(), evidence: "", verification: "self" };
      return {
        ...base, appId, name: str(a.org) || str(a.position) || str(a.type) || str(base.name),
        role: str(a.position), category: str(a.type), timing: str(a.timing),
        hoursPerWeek: a.hours ?? "", weeksPerYear: a.weeks ?? "", description: str(a.desc),
        grades: Array.isArray(a.grades) ? a.grades.map(String) : [],
        evidence: str(base.evidence), verification: keepVerify(base.verification)
      };
    }
  });
  const appAwards = (prev, items) => mergeLinked(prev, items, {
    label: h => str(h.name), key: x => x.name || "",
    skip: (h, name) => !name,
    build: (h, p, appId) => {
      const base = p || { id: uid(), evidence: "", verification: "self", levelNote: "" };
      const desc = [str(h.desc), str(h.related) ? `Related: ${str(h.related)}` : ""].filter(Boolean).join(" — ");
      return { ...base, appId, name: str(h.name) || str(base.name), level: str(h.level), year: h.year ?? "", description: desc || str(base.description), levelNote: str(base.levelNote), evidence: str(base.evidence), verification: keepVerify(base.verification) };
    }
  });
  const essayCollege = e => str(e.college) === "Common App" ? "" : str(e.college);
  const essayKey = e => normalizeName(e.title || "") + "|" + normalizeName(essayCollege(e));
  const appEssays = (prev, items) => mergeLinked(prev, items, {
    label: e => str(e.draft) && str(e.title) ? str(e.title) + "|" + essayCollege(e) : "",
    key: essayKey,
    skip: e => !str(e.draft),
    build: (e, p, appId) => {
      const college = essayCollege(e), base = p || { id: uid() };
      const kind = college ? "supplemental" : base.kind === "supplemental" ? "supplemental" : "personal";
      return { ...base, appId, kind, college, title: str(e.title) || str(base.title), prompt: str(e.prompt), text: str(e.draft) };
    }
  });
  const appRecs = (prev, items) => mergeLinked(prev, items, {
    label: r => str(r.name), key: x => x.name || "",
    skip: (r, name) => !name,
    build: (r, p, appId) => {
      const base = p || { id: uid(), relationship: "" };
      return { ...base, appId, name: str(r.name) || str(base.name), role: str(r.role), relationship: str(base.relationship), notes: str(r.notes), appStatus: str(r.status) };
    }
  });
  /* Plan from the College workspace: the new Decision type field first, then the older separate EA / ED dates. */
  const autoPlan = c => /early decision/i.test(str(c.plan)) || c.ed ? "ED" : /early action/i.test(str(c.plan)) || c.ea ? "EA" : "RD";
  const appColleges = (prev, items) => mergeLinked(prev, items, {
    label: c => str(c.name), key: x => x.name || "",
    skip: (c, name) => !name,
    build: (c, p, appId) => {
      const base = p || { id: uid(), majorComp: "auto", admitRate: "", sat25: "", sat75: "", act25: "", act75: "" };
      const planAuto = p ? p.planAuto !== false : true;
      return {
        ...base, appId, name: str(c.name) || str(base.name), planAuto,
        plan: planAuto ? autoPlan(c) : (["ED", "EA", "RD"].includes(base.plan) ? base.plan : "RD"),
        major: str(c.major) || str(base.major)
      };
    }
  });

  function syncAppData(force = false) {
    const { d, C } = appMain();
    const snap = appSnapshot();
    const prev = A.sync && typeof A.sync === "object" ? A.sync : null;
    const first = !prev;
    const mainChanged = force || first || prev.main !== snap.main;
    const collegeChanged = force || first || prev.college !== snap.college;
    const p = A.profile;
    let changed = false;

    if (mainChanged) {
      const courses = appCoursework(d);
      if (courses.length) { if (JSON.stringify(p.academics.coursework) !== JSON.stringify(courses)) changed = true; p.academics.coursework = courses; }
      const gpa = appGpa();
      if (gpa) {
        if (str(p.academics.unweightedGPA) !== gpa.unweighted || str(p.academics.weightedGPA) !== gpa.weighted) changed = true;
        p.academics.unweightedGPA = gpa.unweighted; p.academics.weightedGPA = gpa.weighted;
      }
      const sat = d.sat || {};
      if (sat.math !== null && sat.math !== undefined && sat.math !== "") { if (str(p.testing.satMath) !== str(sat.math)) changed = true; p.testing.satMath = String(sat.math); }
      if (sat.reading !== null && sat.reading !== undefined && sat.reading !== "") { if (str(p.testing.satReading) !== str(sat.reading)) changed = true; p.testing.satReading = String(sat.reading); }
    }

    if (collegeChanged) {
      const before = JSON.stringify([p.activities, p.awards, p.essays, p.recommendations, A.colleges]);
      p.activities = appActivities(p.activities, appList(C.activities));
      p.awards = appAwards(p.awards, appList(C.honors));
      p.essays = appEssays(p.essays, appList(C.essays));
      p.recommendations = appRecs(p.recommendations, appList(C.recs));
      A.colleges = appColleges(A.colleges, appList(C.colleges));
      if (!str(p.applicant.intendedMajor)) {
        const m = appList(C.colleges).map(c => str(c.major)).find(Boolean) || "";
        if (m) { p.applicant.intendedMajor = m; changed = true; }
      }
      if (before !== JSON.stringify([p.activities, p.awards, p.essays, p.recommendations, A.colleges])) changed = true;
    }

    A.sync = snap;
    if (changed && A.evaluation) A.evaluation.stale = true;
    if (changed || mainChanged || collegeChanged) save();
    return changed;
  }

  /* Changes made in the evaluator write back to the linked College workspace item. */
  function writeApp(sec, appId, apply) {
    if (!appId) return;
    const { C } = appMain();
    const item = findAppItem(appList(C[sec]), appId); if (!item) return;
    apply(item);
    saveCollege();
  }
  function writeThrough(pf, item, k, v) {
    const sec = APP_SECTION[pf];
    if (!item || !sec) return;
    if (pf === "essay" && (k === "kind" || k === "college")) writeApp(sec, item.appId, it => { it.college = item.kind === "personal" ? "Common App" : str(item.college); });
    else { const f = (APP_FIELD[pf] || {})[k]; if (f) writeApp(sec, item.appId, it => { it[f] = v; }); }
  }
  function writeThroughCollege(col, ck, v) {
    const f = { name: "name", major: "major" }[ck];
    if (f && col) writeApp("colleges", col.appId, it => { it[f] = v; });
  }

  /* ================= Documents ================= */
  async function addFiles(fileList) {
    const files = [...fileList];
    if (!files.length) return;
    const kindEl = $("#adm-doc-kind"), kind = kindEl && DOC_KINDS.some(k => k[0] === kindEl.value) ? kindEl.value : "other";
    const skipped = [];
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (!/\.(txt|md|markdown|csv|json|text|log)$/.test(lower)) { skipped.push(f.name); continue; }
      if (f.size > 2 * 1024 * 1024) { skipped.push(f.name + " (over 2 MB)"); continue; }
      try { const text = await f.text(); if (text.trim()) A.docs.push({ id: uid(), kind, name: f.name, text, addedAt: Date.now() }); } catch { skipped.push(f.name); }
    }
    save();
    if (skipped.length) setStatus(`Added ${files.length - skipped.length} file(s). Skipped ${skipped.join(", ")}. Only text-based files are supported; paste other documents as text.`, "error", "application");
    else setStatus(`Added ${files.length} file(s).`, "ok", "application");
    renderAdmissions();
  }

  /* ================= AI prompts ================= */
  const EXTRACT_SYSTEM = "You extract and organize a college application from the applicant's materials. Use ONLY information present in the materials or the app data. Do not invent achievements, numbers, or names. Return ONLY valid JSON with this exact shape: {\"applicant\":{\"name\":\"\",\"intendedMajor\":\"\",\"academicInterests\":\"\",\"schoolContext\":\"\",\"personalContext\":\"\",\"additionalInfo\":\"\"},\"academics\":{\"unweightedGPA\":\"\",\"weightedGPA\":\"\",\"gpaScale\":\"\",\"classRank\":\"\",\"classSize\":\"\",\"trend\":\"\",\"rigor\":\"\",\"notes\":\"\",\"coursework\":[{\"course\":\"\",\"level\":\"\",\"grade\":\"\"}],\"apExams\":[{\"exam\":\"\",\"score\":\"\"}]},\"testing\":{\"satMath\":\"\",\"satReading\":\"\",\"act\":\"\",\"notes\":\"\"},\"activities\":[{\"name\":\"\",\"role\":\"\",\"category\":\"\",\"description\":\"\",\"timing\":\"\",\"hoursPerWeek\":\"\",\"weeksPerYear\":\"\",\"grades\":[],\"evidence\":\"\",\"verification\":\"verified|self|clarify\"}],\"awards\":[{\"name\":\"\",\"level\":\"School|Local|Regional|State|National|International|Other\",\"year\":\"\",\"description\":\"\",\"evidence\":\"\",\"verification\":\"verified|self|clarify\"}],\"essays\":[{\"kind\":\"personal|supplemental\",\"college\":\"\",\"title\":\"\",\"prompt\":\"\",\"text\":\"\"}],\"recommendations\":[{\"name\":\"\",\"role\":\"\",\"relationship\":\"\",\"notes\":\"\"}],\"missing\":[\"\"],\"conflicts\":[\"\"]}. Rules: keep text tidy but do not change meaning; use empty strings or empty arrays when unknown. Verification is 'verified' only when the item is stated in an uploaded document or transcript, 'self' when it comes only from the applicant or the app data, and 'clarify' when sources disagree or the item is incomplete. List every disagreement between sources in conflicts. List important absent items in missing.";

  const EC_SYSTEM = "You are the Extracurricular Reviewer on a college admissions committee. Evaluate every activity independently on six criteria, each scored 0-100: impact (measurable difference the activity made), initiative (independent creation, development, or improvement), leadership (responsibility, organization, influence over others), commitment (duration, consistency, dedication), achievement (tangible accomplishments and results), relevance (connection to the applicant's intended academic or career interests). Judge the quality of the activity and demonstrated contribution, not titles. An independently developed project with real results can outscore a prestigious club title with little contribution. Do not double count awards (they are evaluated separately). Do not use protected characteristics. Never invent facts. If evidence is missing, score lower and say what is missing. Return ONLY valid JSON: {\"activities\":[{\"id\":\"the id from the input\",\"criteria\":{\"impact\":0,\"initiative\":0,\"leadership\":0,\"commitment\":0,\"achievement\":0,\"relevance\":0},\"evidence\":\"specific facts from the input supporting the scores\",\"justification\":\"why these scores were given, including the tier-level quality of the activity\"}],\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"concerns\":[\"\"]}. Do not return totals or tiers; the system calculates them.";

  const AWARD_SYSTEM = "You are the Awards Reviewer on a college admissions committee. Evaluate every award or honor independently on five criteria, each scored 0-100: selectivity (how few applicants receive it), prestige (how well it is regarded), difficulty (competition difficulty), scope (geographic or institutional reach: international, national, state, regional, local, school), achievement level (how much the applicant accomplished to earn it). Geographic scope should inform the score but must not decide it alone; an exceptionally competitive regional award can outscore a less selective national recognition. Do not reward prestigious titles without evidence of contribution. Do not use protected characteristics. Never invent facts. Return ONLY valid JSON: {\"awards\":[{\"id\":\"the id from the input\",\"criteria\":{\"selectivity\":0,\"prestige\":0,\"difficulty\":0,\"scope\":0,\"achievement\":0},\"evidence\":\"specific facts from the input\",\"justification\":\"why these scores were given, including the selectivity assessment\"}],\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"]}. Do not return totals or tiers; the system calculates them.";

  const ACADEMIC_SYSTEM = "You are the Academic Reviewer on a college admissions committee. Evaluate four areas independently, each scored 0-100 with evidence. 1) academics: unweighted and weighted GPA together with grade trends, course rigor, AP/IB/honors coursework, class rank, academic consistency, and intended major; consider the applicant's school environment and available opportunities; never judge GPA in isolation. 2) testing: SAT/ACT/AP results compared with the applicant's context; return score null only when no testing data exists. 3) context: personal and educational circumstances and opportunities (for example school resources, family responsibilities, first-generation status). Never use protected characteristics such as race, ethnicity, gender, religion, disability, or sexual orientation as advantages or disadvantages. 4) recommendations: strength, specificity, and credibility of recommendation information. Use only provided facts. Return ONLY valid JSON with this exact shape: {\"academics\":{\"score\":0,\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"justification\":\"\"},\"testing\":{\"score\":null,\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"justification\":\"\"},\"context\":{\"score\":0,\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"justification\":\"\"},\"recommendations\":{\"score\":0,\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"justification\":\"\"},\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"missing\":[\"\"]}.";

  const ESSAY_SYSTEM = "You are the Essay Reviewer on a college admissions committee. Evaluate each essay independently on a 0-100 scale, considering writing quality, authenticity, personal depth, narrative development, reflection, specificity, creativity, communication, demonstrated intellectual curiosity, and university-specific fit. Cite specific evidence from the text (a short quote or close paraphrase) in evidence[]. Identify repetitive themes, generic writing, clichés, and missed opportunities in weaknesses[]. Give concrete suggestions in suggestions[]. Use only the provided text. Return ONLY valid JSON: {\"essays\":[{\"id\":\"the id from the input\",\"score\":0,\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"evidence\":[\"\"],\"suggestions\":[\"\"]}],\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"]}.";

  const OVERALL_SYSTEM = "You are the Overall Admissions Reviewer on a simulated college admissions committee. You receive category scores calculated by deterministic code, summaries from the other reviewers, and deterministic admission probability estimates for each college. Do not change any numbers. Synthesize an honest, evidence-based assessment. The probabilities are model estimates based on public reference data and the application plan; never imply access to confidential admissions committee information. For each college, explain why the applicant might be admitted, waitlisted, or rejected, consistent with the provided probabilities and plan (ED/EA/RD). Never invent accomplishments. Return ONLY valid JSON: {\"overall\":{\"summary\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"concerns\":[\"\"],\"distinctive\":[\"\"],\"narrative\":\"\"},\"colleges\":[{\"college\":\"college name from input\",\"academicCompetitiveness\":\"\",\"majorCompetitiveness\":\"\",\"strengths\":[\"\"],\"weaknesses\":[\"\"],\"admittedReason\":\"\",\"waitlistedReason\":\"\",\"rejectedReason\":\"\",\"explanation\":\"\"}],\"finalAssessment\":\"\"}.";

  function ecInput(p) {
    return { intendedMajor: p.applicant.intendedMajor, academicInterests: p.applicant.academicInterests, activities: p.activities.map(a => ({ id: a.id, name: a.name, role: a.role, category: a.category, description: a.description, timing: a.timing, hoursPerWeek: a.hoursPerWeek, weeksPerYear: a.weeksPerYear, grades: a.grades || [], verification: verifyLabel(a.verification) })) };
  }
  function awardInput(p) {
    return { intendedMajor: p.applicant.intendedMajor, awards: p.awards.map(a => ({ id: a.id, name: a.name, level: a.level, year: a.year, description: a.description, verification: verifyLabel(a.verification) })) };
  }
  function academicInput(p) {
    return { applicant: p.applicant, academics: p.academics, testing: p.testing, recommendations: p.recommendations.map(r => ({ name: r.name, role: r.role, relationship: r.relationship, status: r.appStatus || "", notes: r.notes })) };
  }
  function essayInput(p) {
    let budget = 24000;
    const essays = p.essays.map(e => {
      const text = str(e.text); const slice = text.slice(0, Math.min(8000, Math.max(0, budget))); budget -= slice.length;
      return { id: e.id, kind: e.kind, college: e.college, title: e.title, prompt: str(e.prompt).slice(0, 2000), text: slice, truncated: slice.length < text.length };
    });
    return { intendedMajor: p.applicant.intendedMajor, essays };
  }
  function compactProfileForPrompt(p) {
    return {
      applicant: p.applicant,
      academics: { ...p.academics, coursework: p.academics.coursework.slice(0, 60) },
      testing: p.testing,
      activities: p.activities.map(a => ({ name: a.name, role: a.role, category: a.category, description: a.description, verification: verifyLabel(a.verification) })),
      awards: p.awards.map(a => ({ name: a.name, level: a.level, description: a.description, verification: verifyLabel(a.verification) })),
      essays: p.essays.map(e => ({ kind: e.kind, college: e.college, title: e.title, words: wc(e.text) })),
      recommendations: p.recommendations,
      missing: [...new Set([...p.missing, ...computeMissing(p)])]
    };
  }
  function overallInput(sc, preds) {
    const p = A.profile;
    return {
      applicant: { intendedMajor: p.applicant.intendedMajor, academicInterests: p.applicant.academicInterests, schoolContext: p.applicant.schoolContext, personalContext: p.applicant.personalContext },
      categoryScores: sc.cats,
      overallScore: sc.overall.score, overallDistinction: sc.distinction,
      reviewerSummaries: {
        extracurricular: A.evaluation?.ec?.summary || "", awards: A.evaluation?.awards?.summary || "", academic: A.evaluation?.academic?.summary || "", essays: A.evaluation?.essays?.summary || ""
      },
      missing: [...new Set([...p.missing, ...computeMissing(p)])],
      colleges: preds.map(x => ({ college: x.college.name, plan: x.plan, admitRate: x.data.admitRate, sat25: x.data.sat25, sat75: x.data.sat75, act25: x.data.act25, act75: x.data.act75, majorCompetitiveness: x.majorCompetitiveness, prediction: { admitted: x.probs.admitted, waitlisted: x.probs.waitlisted, rejected: x.probs.rejected, predicted: x.predicted, uncertaintyPoints: x.uncertainty.points } }))
    };
  }

  /* ================= Extract normalization ================= */
  function normalizeExtraction(raw, prev) {
    const o = raw && typeof raw === "object" ? raw : {};
    const out = blankProfile();
    const a = o.applicant && typeof o.applicant === "object" ? o.applicant : {};
    Object.keys(out.applicant).forEach(k => { out.applicant[k] = str(a[k]) || str(prev.applicant[k]); });
    const ac = o.academics && typeof o.academics === "object" ? o.academics : {};
    ["unweightedGPA", "weightedGPA", "gpaScale", "classRank", "classSize", "trend", "rigor", "notes"].forEach(k => { out.academics[k] = str(ac[k]) || str(prev.academics[k]) || (k === "gpaScale" ? "4.0" : ""); });
    out.academics.coursework = arr(ac.coursework).map(c => ({ course: str(c.course), level: str(c.level), grade: str(c.grade) })).filter(c => c.course);
    if (!out.academics.coursework.length) out.academics.coursework = prev.academics.coursework;
    out.academics.apExams = arr(ac.apExams).map(x => ({ exam: str(x.exam), score: str(x.score) })).filter(x => x.exam);
    if (!out.academics.apExams.length) out.academics.apExams = prev.academics.apExams;
    const ts = o.testing && typeof o.testing === "object" ? o.testing : {};
    ["satMath", "satReading", "act", "notes"].forEach(k => { out.testing[k] = str(ts[k]) || str(prev.testing[k]); });
    const mapVerify = v => VERIFY_KEYS.includes(v) ? v : "self";
    out.activities = arr(o.activities).map(x => ({ id: uid(), name: str(x.name), role: str(x.role), category: str(x.category), description: str(x.description), timing: str(x.timing), hoursPerWeek: x.hoursPerWeek ?? "", weeksPerYear: x.weeksPerYear ?? "", grades: Array.isArray(x.grades) ? x.grades.map(String) : [], evidence: str(x.evidence), verification: mapVerify(x.verification) })).filter(x => x.name);
    if (!out.activities.length) out.activities = prev.activities;
    out.awards = arr(o.awards).map(x => ({ id: uid(), name: str(x.name), level: str(x.level), year: x.year ?? "", description: str(x.description), evidence: str(x.evidence), verification: mapVerify(x.verification) })).filter(x => x.name);
    if (!out.awards.length) out.awards = prev.awards;
    out.essays = arr(o.essays).map(x => ({ id: uid(), kind: x.kind === "personal" ? "personal" : "supplemental", college: str(x.college), title: str(x.title), prompt: str(x.prompt), text: str(x.text) })).filter(x => x.text || x.title);
    if (!out.essays.length) out.essays = prev.essays;
    out.recommendations = arr(o.recommendations).map(x => ({ id: uid(), name: str(x.name), role: str(x.role), relationship: str(x.relationship), notes: str(x.notes) })).filter(x => x.name);
    if (!out.recommendations.length) out.recommendations = prev.recommendations;
    out.missing = strArr(o.missing);
    out.conflicts = strArr(o.conflicts);
    return out;
  }

  /* ================= Evaluation normalization ================= */
  function normalizeEc(raw, activities) {
    const o = raw && typeof raw === "object" ? raw : {};
    const got = arr(o.activities);
    const items = activities.map((a, idx) => {
      const f = got.find(x => String(x.id) === String(a.id)) || got.find(x => normalizeName(x.name) === normalizeName(a.name)) || (got.length === activities.length ? got[idx] : null);
      if (!f) return { id: a.id, name: a.name, criteria: null, evidence: "", justification: "The reviewer returned no evaluation for this activity." };
      const criteria = {};
      Object.keys(Scoring.EC_WEIGHTS).forEach(k => { criteria[k] = Scoring.clamp(f.criteria?.[k] ?? f[k]); });
      return { id: a.id, name: a.name, criteria, evidence: str(f.evidence), justification: str(f.justification) };
    });
    return { items, summary: str(o.summary), strengths: strArr(o.strengths), weaknesses: strArr(o.weaknesses), concerns: strArr(o.concerns) };
  }
  function normalizeAwards(raw, awards) {
    const o = raw && typeof raw === "object" ? raw : {};
    const got = arr(o.awards);
    const items = awards.map((a, idx) => {
      const f = got.find(x => String(x.id) === String(a.id)) || got.find(x => normalizeName(x.name) === normalizeName(a.name)) || (got.length === awards.length ? got[idx] : null);
      if (!f) return { id: a.id, name: a.name, criteria: null, evidence: "", justification: "The reviewer returned no evaluation for this award." };
      const criteria = {};
      Object.keys(Scoring.AWARD_WEIGHTS).forEach(k => { criteria[k] = Scoring.clamp(f.criteria?.[k] ?? f[k]); });
      return { id: a.id, name: a.name, criteria, evidence: str(f.evidence), justification: str(f.justification) };
    });
    return { items, summary: str(o.summary), strengths: strArr(o.strengths), weaknesses: strArr(o.weaknesses) };
  }
  function normBlock(b) {
    if (!b || typeof b !== "object") return { score: null, summary: "", strengths: [], weaknesses: [], justification: "" };
    return { score: numScore(b.score), summary: str(b.summary), strengths: strArr(b.strengths), weaknesses: strArr(b.weaknesses), justification: str(b.justification) };
  }
  function normalizeAcademic(raw, profile) {
    const o = raw && typeof raw === "object" ? raw : {};
    const testing = normBlock(o.testing);
    if (!hasTesting(profile) || (!str(profile.testing.satMath) && !str(profile.testing.satReading) && !str(profile.testing.act))) { testing.score = null; testing.note = "No SAT or ACT scores were provided."; }
    return { academics: normBlock(o.academics), testing, context: normBlock(o.context), recommendations: normBlock(o.recommendations), summary: str(o.summary), strengths: strArr(o.strengths), weaknesses: strArr(o.weaknesses) };
  }
  function normalizeEssays(raw, essays) {
    const o = raw && typeof raw === "object" ? raw : {};
    const got = arr(o.essays);
    const items = essays.map((e, idx) => {
      const f = got.find(x => String(x.id) === String(e.id)) || (got.length === essays.length ? got[idx] : null);
      const title = e.title || e.college || (e.kind === "personal" ? "Personal statement" : "Supplemental essay");
      if (!f) return { id: e.id, kind: e.kind === "personal" ? "personal" : "supplemental", title, score: null, strengths: [], weaknesses: [], evidence: [], suggestions: [] };
      return { id: e.id, kind: e.kind === "personal" ? "personal" : "supplemental", title, score: Scoring.clamp(f.score), strengths: strArr(f.strengths), weaknesses: strArr(f.weaknesses), evidence: strArr(f.evidence), suggestions: strArr(f.suggestions) };
    });
    return { items, summary: str(o.summary), strengths: strArr(o.strengths), weaknesses: strArr(o.weaknesses) };
  }
  function normalizeOverall(raw, colleges) {
    const o = raw && typeof raw === "object" ? raw : {};
    const ov = o.overall && typeof o.overall === "object" ? o.overall : {};
    const plans = {}; colleges.forEach(c => { plans[normalizeName(c.name)] = c.plan || "RD"; });
    const cs = arr(o.colleges).map(x => {
      const college = str(x.college || x.name);
      return {
        college, plan: plans[normalizeName(college)] || "",
        academicCompetitiveness: str(x.academicCompetitiveness), majorCompetitiveness: str(x.majorCompetitiveness),
        strengths: strArr(x.strengths), weaknesses: strArr(x.weaknesses),
        admittedReason: str(x.admittedReason), waitlistedReason: str(x.waitlistedReason), rejectedReason: str(x.rejectedReason), explanation: str(x.explanation)
      };
    }).filter(x => x.college);
    return {
      overall: { summary: str(ov.summary), strengths: strArr(ov.strengths), weaknesses: strArr(ov.weaknesses), concerns: strArr(ov.concerns), distinctive: strArr(ov.distinctive), narrative: str(ov.narrative) },
      colleges: cs, finalAssessment: str(o.finalAssessment)
    };
  }

  /* ================= Derived scores (recalculated from stored raw data) ================= */
  function ecReportData(items) {
    return (items || []).map(it => {
      const criteria = it.criteria && Object.keys(Scoring.EC_WEIGHTS).some(k => it.criteria[k] !== null && it.criteria[k] !== undefined) ? it.criteria : null;
      const rawTotal = criteria ? Scoring.weighted(criteria, Scoring.EC_WEIGHTS) : null;
      const cap = Scoring.evidenceCap(rawTotal, it.evidence);
      const note = [rawTotal === null ? "Not scored: the reviewer returned no evaluation for this item." : "", cap.note].filter(Boolean).join(" ");
      return { ...it, criteria, total: cap.total, tier: Scoring.tier(cap.total), evidence: it.evidence || "", justification: it.justification || "", note };
    });
  }
  function awardReportData(items) {
    return (items || []).map(it => {
      const criteria = it.criteria && Object.keys(Scoring.AWARD_WEIGHTS).some(k => it.criteria[k] !== null && it.criteria[k] !== undefined) ? it.criteria : null;
      const rawTotal = criteria ? Scoring.weighted(criteria, Scoring.AWARD_WEIGHTS) : null;
      const cap = Scoring.evidenceCap(rawTotal, it.evidence);
      const note = [rawTotal === null ? "Not scored: the reviewer returned no evaluation for this item." : "", cap.note].filter(Boolean).join(" ");
      return { ...it, criteria, total: cap.total, tier: Scoring.tier(cap.total), evidence: it.evidence || "", justification: it.justification || "", note };
    });
  }
  function essayReportData(items) {
    return (items || []).map(it => ({ ...it, kind: it.kind === "personal" ? "personal" : "supplemental", score: numScore(it.score), title: it.title || "Essay" }));
  }
  function currentScores() {
    const ev = A.evaluation;
    const cats = { academics: null, extracurriculars: null, essays: null, testing: null, awards: null, context: null, recommendations: null };
    if (!ev) { const overall = Scoring.overall(cats); return { cats, overall, distinction: Scoring.distinction(null) }; }
    cats.extracurriculars = Scoring.ecAggregate(ecReportData(ev.ec?.items || []).map(x => x.total));
    cats.awards = Scoring.awardAggregate(awardReportData(ev.awards?.items || []).map(x => x.total));
    cats.essays = Scoring.essayAggregate(essayReportData(ev.essays?.items || []).map(x => ({ kind: x.kind, score: x.score })));
    cats.academics = numScore(ev.academic?.academics?.score);
    cats.testing = hasTesting(A.profile) ? numScore(ev.academic?.testing?.score) : null;
    cats.context = numScore(ev.academic?.context?.score);
    cats.recommendations = numScore(ev.academic?.recommendations?.score);
    const overall = Scoring.overall(cats);
    return { cats, overall, distinction: Scoring.distinction(overall.score) };
  }
  function applicantInfo() {
    const t = A.profile.testing;
    const m = str(t.satMath), r = str(t.satReading), act = str(t.act);
    const satTotal = m !== "" && r !== "" && Number.isFinite(Number(m)) && Number.isFinite(Number(r)) && Number(m) > 0 && Number(r) > 0 ? Number(m) + Number(r) : null;
    const actVal = act !== "" && Number.isFinite(Number(act)) && Number(act) > 0 ? Number(act) : null;
    return { satTotal, act: actVal, intendedMajor: str(A.profile.applicant.intendedMajor) };
  }
  function allPredictions() {
    const sc = currentScores(), applicant = applicantInfo();
    const narratives = A.evaluation?.overall?.colleges || [];
    return A.colleges.map(col => predictCollege(col, sc, applicant, narratives));
  }

  /* ================= Actions ================= */
  let activeTab = "application";
  let aiOpen = !getAi().apiKey;
  let busy = false;
  let admStatus = { text: "", kind: "", target: "" };
  const statusClass = k => k === "error" ? "ai-error" : k === "ok" ? "ai-ok" : k === "loading" ? "is-loading" : "";
  function statusHtml(target) { return `<div class="ai-status ${admStatus.target === target ? statusClass(admStatus.kind) : ""}" id="adm-status-${target}" role="status" aria-live="polite">${esc(admStatus.target === target ? admStatus.text : "")}</div>`; }
  function setStatus(text, kind, target) {
    admStatus = { text, kind, target };
    const el = document.getElementById("adm-status-" + target);
    if (el) { el.textContent = text; el.className = "ai-status " + statusClass(kind); }
  }
  function disableBusy(on) {
    $$("#view-admissions [data-adm-act='run'], #view-admissions [data-adm-act='extract'], #view-admissions [data-adm-act='import']").forEach(b => { b.disabled = on; });
  }

  async function runExtraction() {
    if (busy) return;
    if (!A.docs.length) { aiOpen = false; setStatus("Add at least one document or pasted text first.", "error", "application"); renderAdmissions(); return; }
    busy = true; disableBusy(true);
    try {
      setStatus("Organizing your materials with AI…", "loading", "application");
      const materials = A.docs.map(d => `--- ${docKindLabel(d.kind).toUpperCase()} (${d.name}) ---\n${d.text}`).join("\n\n").slice(0, 60000);
      const res = await aiCall(EXTRACT_SYSTEM, `APPLICATION MATERIALS:\n${materials}\n\nAPP DATA (self-reported from this app):\n${JSON.stringify(compactProfileForPrompt(A.profile), null, 2)}`);
      const parsed = parseJson(res.content);
      A.profile = normalizeExtraction(parsed, A.profile);
      syncAppData(true);
      if (A.evaluation) A.evaluation.stale = true;
      save();
      admStatus = { text: "Extraction complete. Review and correct the fields below. Check the verification labels and conflicts.", kind: "ok", target: "application" };
      activeTab = "application"; lastPanelTab = null; renderAdmissions();
    } catch (e) {
      setStatus(`Extraction failed: ${(e && e.message) || e}`, "error", "application");
    } finally { busy = false; disableBusy(false); }
  }

  async function runEvaluation() {
    if (busy) return;
    syncAppData();
    const ai = getAi();
    if (!ai.apiKey.trim() || !ai.model.trim() || !aiEndpoint(ai)) { aiOpen = true; setStatus("Add your AI provider, model, and API key in AI settings first (Application tab).", "error", "scores"); renderAdmissions(); return; }
    const p = A.profile;
    if (!hasProfileContent(p)) { admStatus = { text: "Add application materials and build your profile first.", kind: "error", target: "scores" }; activeTab = "application"; renderAdmissions(); return; }
    busy = true; disableBusy(true);
    const target = "scores";
    try {
      setStatus("Reviewing extracurricular activities…", "loading", target);
      const ecRaw = p.activities.length ? parseJson((await aiCall(EC_SYSTEM, JSON.stringify(ecInput(p)))).content) : { activities: [] };
      setStatus("Reviewing awards and honors…", "loading", target);
      const awRaw = p.awards.length ? parseJson((await aiCall(AWARD_SYSTEM, JSON.stringify(awardInput(p)))).content) : { awards: [] };
      setStatus("Reviewing academics, testing, context, and recommendations…", "loading", target);
      const acRaw = parseJson((await aiCall(ACADEMIC_SYSTEM, JSON.stringify(academicInput(p)))).content);
      setStatus("Reviewing essays…", "loading", target);
      const esRaw = p.essays.length ? parseJson((await aiCall(ESSAY_SYSTEM, JSON.stringify(essayInput(p)))).content) : { essays: [] };
      const ev = {
        ranAt: Date.now(), model: ai.model.trim(), stale: false,
        ec: normalizeEc(ecRaw, p.activities), awards: normalizeAwards(awRaw, p.awards),
        academic: normalizeAcademic(acRaw, p), essays: normalizeEssays(esRaw, p.essays),
        overall: { overall: { summary: "", strengths: [], weaknesses: [], concerns: [], distinctive: [], narrative: "" }, colleges: [], finalAssessment: "" }
      };
      A.evaluation = ev; save();
      const sc = currentScores();
      const preds = allPredictions();
      setStatus("Writing the overall review and admission explanations…", "loading", target);
      let ovRaw = {};
      try { ovRaw = parseJson((await aiCall(OVERALL_SYSTEM, JSON.stringify(overallInput(sc, preds)))).content); }
      catch (e) { ovRaw = { overall: { summary: "The overall narrative could not be generated: " + ((e && e.message) || e), strengths: [], weaknesses: [], concerns: [], distinctive: [], narrative: "" }, colleges: [], finalAssessment: "" }; }
      ev.overall = normalizeOverall(ovRaw, A.colleges); ev.stale = false; save();
      admStatus = { text: "Evaluation complete. Scores were calculated by code from the AI criterion ratings.", kind: "ok", target };
      activeTab = "scores"; lastPanelTab = null; renderAdmissions();
    } catch (e) {
      admStatus = { text: `Evaluation stopped: ${(e && e.message) || e}`, kind: "error", target };
      activeTab = "scores"; lastPanelTab = null; renderAdmissions();
    } finally { busy = false; disableBusy(false); }
  }

  /* ================= UI: shared render helpers ================= */
  function aiSettingsHtml() {
    const ai = getAi(), p = PROVIDERS[ai.provider] || PROVIDERS.openrouter;
    const keyUrl = ai.provider === "custom" ? "" : p.keys;
    return `<details class="ai-settings"${aiOpen ? " open" : ""}><summary>AI settings</summary>
      <div class="ai-grid">
        <label>Provider<select data-adm-ai="provider">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}"${k === ai.provider ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select></label>
        <label>Model<input type="text" data-adm-ai="model" value="${esc(ai.model)}" placeholder="${esc(p.model || "Model name")}" autocomplete="off" spellcheck="false"></label>
        ${ai.provider === "custom" ? `<label class="wide">API endpoint URL<input type="url" data-adm-ai="url" value="${esc(ai.url)}" placeholder="https://example.com/v1/chat/completions" autocomplete="off" spellcheck="false"></label>` : ""}
        <label class="wide">API key<input type="password" data-adm-ai="apiKey" value="${esc(ai.apiKey)}" placeholder="Paste your API key" autocomplete="off" spellcheck="false"></label>
      </div>
      <p class="ai-note">Your API key is stored only in this browser. Requests go directly from this browser to the provider.${keyUrl ? ` <a href="${keyUrl}" target="_blank" rel="noopener">Get a ${esc(p.label)} API key</a>.` : ""} The evaluator makes several AI calls per run and uses the model you choose.</p>
    </details>`;
  }
  const verificationOptions = v => VERIFY_KEYS.map(k => `<option value="${k}"${(v || "self") === k ? " selected" : ""}>${verifyLabel(k)}</option>`).join("");
  const field = (label, pf, k, value, opts = {}) => `<label class="${opts.wide ? "wide" : ""}">${esc(label)}<input type="${opts.type || "text"}" data-pf="${pf}" data-k="${k}" data-id="${esc(opts.id ?? "")}" value="${esc(value ?? "")}"${opts.type === "number" ? ' min="0" step="any"' : ""} placeholder="${esc(opts.ph || "")}"></label>`;
  function docsListHtml() {
    if (!A.docs.length) return '<div class="col-empty">No materials yet. Upload text files or paste text above.</div>';
    return `<div class="adm-doc-list">${A.docs.map((d, i) => `<div class="adm-doc" style="--i:${i}"><div><strong>${esc(d.name)}</strong><small>${esc(docKindLabel(d.kind))} · ${d.text.length.toLocaleString()} characters</small></div><button type="button" class="danger-button" data-adm-act="del-doc" data-id="${esc(d.id)}">Remove</button></div>`).join("")}</div>`;
  }
  function missingHtml() {
    const all = [...new Set([...(A.profile.missing || []), ...computeMissing(A.profile)])];
    const conflicts = A.profile.conflicts || [];
    if (!all.length && !conflicts.length) return "";
    return `<div class="adm-insights">
      ${all.length ? `<div class="adm-insight"><strong>Missing or incomplete information</strong><ul>${all.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${conflicts.length ? `<div class="adm-insight warn"><strong>Needs clarification</strong><ul>${conflicts.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    </div>`;
  }
  function activityHtml(a, i) {
    return `<div class="adm-item" data-item-id="${esc(a.id)}" style="--i:${i || 0}">
      <div class="adm-item-head"><div><strong>${esc(a.name || "New activity")}</strong>${a.appId ? '<span class="ai-badge">From College list</span>' : ""}</div><button type="button" class="danger-button" data-adm-act="del-activity" data-id="${esc(a.id)}">Remove</button></div>
      <div class="adm-grid">
        ${field("Activity name", "activity", "name", a.name, { id: a.id })}
        ${field("Position / leadership", "activity", "role", a.role, { id: a.id })}
        ${field("Category", "activity", "category", a.category, { id: a.id, ph: "Research, Athletics, Service…" })}
        ${field("Participation timing", "activity", "timing", a.timing, { id: a.id, ph: "Grades 9–12, summers…" })}
        ${field("Hours per week", "activity", "hoursPerWeek", a.hoursPerWeek, { id: a.id, type: "number" })}
        ${field("Weeks per year", "activity", "weeksPerYear", a.weeksPerYear, { id: a.id, type: "number" })}
        <label class="wide">Description (what you did and the measurable impact)<textarea data-pf="activity" data-k="description" data-id="${esc(a.id)}">${esc(a.description || "")}</textarea></label>
        <label class="wide">Supporting evidence / results<input data-pf="activity" data-k="evidence" data-id="${esc(a.id)}" value="${esc(a.evidence || "")}" placeholder="Awards, numbers, links, or where this appears in your documents"></label>
        <label>Verification<select data-pf="activity" data-k="verification" data-id="${esc(a.id)}">${verificationOptions(a.verification)}</select></label>
      </div></div>`;
  }
  function awardHtml(a, i) {
    return `<div class="adm-item" data-item-id="${esc(a.id)}" style="--i:${i || 0}">
      <div class="adm-item-head"><div><strong>${esc(a.name || "New award")}</strong>${a.appId ? '<span class="ai-badge">From College list</span>' : ""}</div><button type="button" class="danger-button" data-adm-act="del-award" data-id="${esc(a.id)}">Remove</button></div>
      <div class="adm-grid">
        ${field("Award name", "award", "name", a.name, { id: a.id })}
        <label>Recognition level<select data-pf="award" data-k="level" data-id="${esc(a.id)}">${["", "School", "Local", "Regional", "State", "National", "International", "Other"].map(x => `<option value="${x}"${(a.level || "") === x ? " selected" : ""}>${x || "Select level"}</option>`).join("")}</select></label>
        ${field("Year", "award", "year", a.year, { id: a.id })}
        ${field("Selectivity / level note", "award", "levelNote", a.levelNote, { id: a.id, ph: "For example: top 1% of 5,000 entries" })}
        <label class="wide">Description (what it is and what you did to earn it)<textarea data-pf="award" data-k="description" data-id="${esc(a.id)}">${esc(a.description || "")}</textarea></label>
        <label class="wide">Supporting evidence<input data-pf="award" data-k="evidence" data-id="${esc(a.id)}" value="${esc(a.evidence || "")}" placeholder="Certificate, results, or where this appears in your documents"></label>
        <label>Verification<select data-pf="award" data-k="verification" data-id="${esc(a.id)}">${verificationOptions(a.verification)}</select></label>
      </div></div>`;
  }
  function essayHtml(e, i) {
    return `<div class="adm-item" data-item-id="${esc(e.id)}" style="--i:${i || 0}">
      <div class="adm-item-head"><div><strong>${esc(e.title || (e.kind === "personal" ? "Personal statement" : "Supplemental essay"))}</strong>${e.appId ? '<span class="ai-badge">From College list</span>' : ""}</div><button type="button" class="danger-button" data-adm-act="del-essay" data-id="${esc(e.id)}">Remove</button></div>
      <div class="adm-grid">
        <label>Essay type<select data-pf="essay" data-k="kind" data-id="${esc(e.id)}"><option value="personal"${(e.kind || "personal") === "personal" ? " selected" : ""}>Personal statement</option><option value="supplemental"${e.kind === "supplemental" ? " selected" : ""}>Supplemental essay</option></select></label>
        ${field("College (supplemental only)", "essay", "college", e.college, { id: e.id })}
        ${field("Title", "essay", "title", e.title, { id: e.id })}
        <label class="wide">Prompt<textarea data-pf="essay" data-k="prompt" data-id="${esc(e.id)}" placeholder="Optional prompt">${esc(e.prompt || "")}</textarea></label>
        <label class="wide">Essay text<textarea class="big" data-pf="essay" data-k="text" data-id="${esc(e.id)}">${esc(e.text || "")}</textarea><span class="wc" data-essay-wc="${esc(e.id)}">${wc(e.text)} words</span></label>
      </div></div>`;
  }
  function recHtml(r, i) {
    return `<div class="adm-item" data-item-id="${esc(r.id)}" style="--i:${i || 0}">
      <div class="adm-item-head"><div><strong>${esc(r.name || "New recommender")}</strong>${r.appId ? '<span class="ai-badge">From College list</span>' : ""}</div><button type="button" class="danger-button" data-adm-act="del-rec" data-id="${esc(r.id)}">Remove</button></div>
      <div class="adm-grid">
        ${field("Teacher / counselor name", "rec", "name", r.name, { id: r.id })}
        ${field("Subject / role", "rec", "role", r.role, { id: r.id })}
        ${field("Relationship", "rec", "relationship", r.relationship, { id: r.id, ph: "For example: AP Physics teacher, 2 years" })}
        <label class="wide">Notes (known strengths or what the letter may cover)<textarea data-pf="rec" data-k="notes" data-id="${esc(r.id)}">${esc(r.notes || "")}</textarea></label>
      </div></div>`;
  }

  /* ================= UI: Application tab ================= */
  function applicationPanelHtml() {
    const p = A.profile, a = p.applicant, ac = p.academics, t = p.testing;
    return `${statusHtml("application")}
    <section class="ui-panel" id="admissions-ai">
      <div class="panel-heading"><div class="panel-heading-main"><h2>AI settings</h2></div></div>
      <p class="ai-note">The evaluator uses AI for document extraction and qualitative review. All scores are calculated by code from the AI's ratings.</p>
      ${aiSettingsHtml()}
    </section>
    <section class="ui-panel" id="admissions-docs">
      <div class="panel-heading"><div class="panel-heading-main"><h2>Application materials</h2></div></div>
      <p class="ai-note">Your GPA calculator, SAT scores, and College workspace (activities, honors, essays, recommendations, and colleges) are already in use here, and stay in sync. Add materials here only for details the app does not store, such as transcripts, AP exam scores, class rank, or context. Text-based files (.txt, .md, .csv, .json) can be uploaded. For PDFs or Word files, paste the text. Items found in uploaded materials are marked “Verified in document”.</p>
      <div class="adm-doc-add">
        <label>Material type<select id="adm-doc-kind">${DOC_KINDS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
        <label>Upload text file(s)<input type="file" id="adm-doc-file" accept=".txt,.md,.markdown,.csv,.json,.text,.log" multiple></label>
      </div>
      <label class="wide adm-paste">Or paste text<textarea id="adm-doc-text" placeholder="Paste a transcript, score report, activity list, essay, or notes here…"></textarea></label>
      <div class="adm-actions">
        <button type="button" class="secondary-button" data-adm-act="add-doc-text">Add pasted text</button>
        <button type="button" data-adm-act="extract">Extract profile with AI</button>
        <button type="button" class="secondary-button" data-adm-act="import">Refresh from app data</button>
        ${A.docs.length ? '<button type="button" class="secondary-button" data-adm-act="clear-docs">Remove all materials</button>' : ""}
      </div>
      ${docsListHtml()}
    </section>
    <section class="ui-panel" id="admissions-profile">
      <div class="panel-heading"><div class="panel-heading-main"><h2>Applicant profile</h2></div></div>
      <p class="ai-note">Items labelled “From College list” come from your College workspace. Changes you make to them here also update that workspace. GPA, courses, and SAT scores come from the GPA calculator and the SAT fields in the sidebar. Verification labels show whether an item was found in a document (verified), came from you or the app data (applicant-provided), or needs clarification.</p>
      ${missingHtml()}
      <div class="dropdown-section expanded" id="adm-sec-applicant">
        <div class="dropdown-header" data-adm-act="toggle-sec" data-target="adm-sec-applicant"><span>Applicant, major, and context</span><span class="dropdown-arrow">&#9656;</span></div>
        <div class="dropdown-body"><div class="adm-grid">
          ${field("Name (optional)", "applicant", "name", a.name)}
          ${field("Intended major", "applicant", "intendedMajor", a.intendedMajor)}
          ${field("Academic interests", "applicant", "academicInterests", a.academicInterests, { wide: true })}
          <label class="wide">School and educational context<textarea data-pf="applicant" data-k="schoolContext" placeholder="School size, available courses, resources, and opportunities">${esc(a.schoolContext || "")}</textarea></label>
          <label class="wide">Personal context<textarea data-pf="applicant" data-k="personalContext" placeholder="Family responsibilities, work, circumstances that shaped your education">${esc(a.personalContext || "")}</textarea></label>
          <label class="wide">Additional information<textarea data-pf="applicant" data-k="additionalInfo">${esc(a.additionalInfo || "")}</textarea></label>
        </div></div>
      </div>
      <div class="dropdown-section expanded" id="adm-sec-academics">
        <div class="dropdown-header" data-adm-act="toggle-sec" data-target="adm-sec-academics"><span>Academics and testing</span><span class="dropdown-arrow">&#9656;</span></div>
        <div class="dropdown-body"><p class="ai-note">GPA, courses, and SAT scores fill in from the app. When you add or change classes in the GPA calculator or SAT fields in the sidebar, these fields update.</p><div class="adm-grid">
          ${field("Unweighted GPA", "academics", "unweightedGPA", ac.unweightedGPA)}
          ${field("Weighted GPA", "academics", "weightedGPA", ac.weightedGPA)}
          ${field("GPA scale", "academics", "gpaScale", ac.gpaScale, { ph: "4.0" })}
          ${field("Class rank", "academics", "classRank", ac.classRank)}
          ${field("Class size", "academics", "classSize", ac.classSize)}
          ${field("Grade trend", "academics", "trend", ac.trend, { ph: "Improving, steady, dipped in grade 10…" })}
          <label class="wide">Course rigor notes<textarea data-pf="academics" data-k="rigor" placeholder="AP/IB/honors courses and limits on what your school offers">${esc(ac.rigor || "")}</textarea></label>
          <label class="wide">Courses (one per line: Course | Level | Grade)<textarea class="adm-mono" data-pf="academics" data-k="courseworkText" placeholder="AP Physics C | AP | 94&#10;English Literature | Honors | 88">${esc(formatCoursework(ac.coursework))}</textarea></label>
          <label class="wide">AP / IB / other exams (one per line: Exam | Score)<textarea class="adm-mono" data-pf="academics" data-k="apText" placeholder="AP Calculus BC | 5&#10;AP Physics C | 4">${esc(formatAp(ac.apExams))}</textarea></label>
          <label class="wide">Academic notes<textarea data-pf="academics" data-k="notes">${esc(ac.notes || "")}</textarea></label>
          ${field("SAT Math", "testing", "satMath", t.satMath, { type: "number" })}
          ${field("SAT Reading and Writing", "testing", "satReading", t.satReading, { type: "number" })}
          ${field("ACT composite", "testing", "act", t.act, { type: "number" })}
          ${field("Testing notes", "testing", "notes", t.notes)}
        </div></div>
      </div>
      <div class="dropdown-section expanded" id="adm-sec-activities">
        <div class="dropdown-header" data-adm-act="toggle-sec" data-target="adm-sec-activities"><span>Extracurricular activities (${p.activities.length})</span><span class="dropdown-arrow">&#9656;</span></div>
        <div class="dropdown-body"><div class="adm-item-list">${p.activities.map(activityHtml).join("") || '<div class="col-empty">No activities yet. Add one here or in your College workspace.</div>'}</div>
          <div class="adm-actions"><button type="button" class="secondary-button" data-adm-act="add-activity">Add activity</button></div></div>
      </div>
      <div class="dropdown-section expanded" id="adm-sec-awards">
        <div class="dropdown-header" data-adm-act="toggle-sec" data-target="adm-sec-awards"><span>Awards and honors (${p.awards.length})</span><span class="dropdown-arrow">&#9656;</span></div>
        <div class="dropdown-body"><div class="adm-item-list">${p.awards.map(awardHtml).join("") || '<div class="col-empty">No awards yet. Add one here or in your College workspace.</div>'}</div>
          <div class="adm-actions"><button type="button" class="secondary-button" data-adm-act="add-award">Add award</button></div></div>
      </div>
      <div class="dropdown-section expanded" id="adm-sec-essays">
        <div class="dropdown-header" data-adm-act="toggle-sec" data-target="adm-sec-essays"><span>Essays (${p.essays.length})</span><span class="dropdown-arrow">&#9656;</span></div>
        <div class="dropdown-body"><div class="adm-item-list">${p.essays.map(essayHtml).join("") || '<div class="col-empty">No essays yet. Add one with a draft here or in your College workspace.</div>'}</div>
          <div class="adm-actions"><button type="button" class="secondary-button" data-adm-act="add-essay">Add essay</button></div></div>
      </div>
      <div class="dropdown-section expanded" id="adm-sec-recs">
        <div class="dropdown-header" data-adm-act="toggle-sec" data-target="adm-sec-recs"><span>Recommendations (${p.recommendations.length})</span><span class="dropdown-arrow">&#9656;</span></div>
        <div class="dropdown-body"><div class="adm-item-list">${p.recommendations.map(recHtml).join("") || '<div class="col-empty">No recommendation information yet. Add one here or in your College workspace.</div>'}</div>
          <div class="adm-actions"><button type="button" class="secondary-button" data-adm-act="add-rec">Add recommender</button></div></div>
      </div>
    </section>`;
  }

  /* ================= UI: Scores tab ================= */
  const DECISION_CLASS = { Admitted: "ok", Waitlisted: "mid", Rejected: "low" };
  const tierBadge = t => t.tier ? `<span class="ai-badge tier-${t.tier}">Tier ${t.tier} · ${esc(t.name)}</span>` : `<span class="ai-badge">Not scored</span>`;
  const prefersReduced = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
  /* Count numbers up from zero. The markup already holds the final value, so reduced motion, print and no-JS show the real number. */
  function animateNumbers(root) {
    if (!root || prefersReduced()) return;
    root.querySelectorAll("[data-count]").forEach(el => {
      const target = Number(el.dataset.count); if (!Number.isFinite(target)) return;
      const decimals = Number(el.dataset.decimals || 0), suffix = el.dataset.suffix || "", delay = Number(el.dataset.delay || 0), dur = Number(el.dataset.dur || 900);
      const nf = new Intl.NumberFormat(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      const start = performance.now() + delay;
      const tick = now => {
        const t = Math.max(0, Math.min(1, (now - start) / dur)), k = 1 - Math.pow(1 - t, 3);
        el.textContent = nf.format(target * k) + suffix;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  function overallHeroHtml(sc) {
    const s = sc.overall.score, has = s !== null, R = 46, CIRC = 289.03;
    const off = has ? (CIRC * (1 - Math.max(0, Math.min(100, Number(s))) / 100)).toFixed(1) : CIRC;
    const missingNote = sc.overall.missing.length && has
      ? `<p class="ai-foot">No data for: ${esc(sc.overall.missing.map(k => Scoring.CATEGORY_LABELS[k]).join(", "))}. Those weights were left out and the rest were renormalized.</p>` : "";
    return `<div class="adm-hero">
      <div class="adm-overall">
        <span class="adm-overall-cap">Overall application score</span>
        <div class="adm-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <defs><linearGradient id="admRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--cyan)"/></linearGradient></defs>
            <circle class="adm-ring-track" cx="60" cy="60" r="${R}"/>
            ${has ? `<circle class="adm-ring-fill" cx="60" cy="60" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="${off}" style="--ring-c:${CIRC}"/>` : ""}
          </svg>
          <div class="adm-ring-num"><b>${has ? `<span data-count="${s}" data-decimals="${Number.isInteger(Number(s)) ? 0 : 1}" data-delay="140" data-dur="1000">${fmt(s)}</span><small>/100</small>` : "—"}</b></div>
        </div>
      </div>
      <div class="adm-overall-meta"><span class="ai-badge ${sc.overall.score >= 85 ? "ok" : sc.overall.score >= 70 ? "mid" : sc.overall.score !== null ? "warn" : ""}">${esc(sc.distinction)}</span><p>The distinction describes application strength, not admission probability. Predictions are shown separately in the Predictions tab.</p>${missingNote}</div>
    </div>`;
  }
  function categoryGridHtml(sc) {
    const ev = A.evaluation;
    const summaryFor = k => ({
      academics: ev?.academic?.academics?.summary, testing: ev?.academic?.testing?.summary, context: ev?.academic?.context?.summary, recommendations: ev?.academic?.recommendations?.summary,
      extracurriculars: ev?.ec?.summary, awards: ev?.awards?.summary, essays: ev?.essays?.summary
    }[k] || "");
    return `<div class="adm-score-grid">${Scoring.CATEGORY_ORDER.map((k, i) => {
      const v = sc.cats[k], weight = Scoring.CATEGORY_WEIGHTS[k];
      const usedWeight = sc.overall.used.find(u => u.key === k)?.weight;
      return `<div class="adm-cat" style="--i:${i}">
        <div class="adm-cat-top"><span>${esc(Scoring.CATEGORY_LABELS[k])}</span><b>${v === null ? "—" : fmt(v)}<small>/100</small></b></div>
        <div class="adm-cat-weight">Weight ${Math.round(weight * 100)}%${v === null ? " · not counted (no data)" : usedWeight && Math.abs(usedWeight - weight) > 0.001 ? ` · adjusted to ${Math.round(usedWeight * 100)}%` : ""}</div>
        <div class="ai-bar"><i class="${v !== null && v >= 85 ? "ok" : v !== null && v >= 70 ? "mid" : "warn"}" style="--p:${(v ?? 0) / 100}"></i></div>
        ${summaryFor(k) ? `<p class="adm-cat-sum">${esc(summaryFor(k))}</p>` : ""}
      </div>`;
    }).join("")}</div>`;
  }
  function criteriaRowsHtml(criteria, weights, labels) {
    return `<div class="adm-crit">${Object.keys(weights).map((k, i) => {
      const v = criteria?.[k];
      return `<div class="adm-crit-row" style="--i:${i}"><div class="adm-crit-label"><span>${esc(labels[k])}</span><small>${Math.round(weights[k] * 100)}%</small></div><div class="adm-crit-val"><b>${v === null || v === undefined ? "—" : fmt(v)}</b><div class="adm-crit-bar"><em style="width:${(v ?? 0)}%"></em></div></div></div>`;
    }).join("")}</div>`;
  }
  function ecReportHtml() {
    const ev = A.evaluation; if (!ev) return "";
    const items = ecReportData(ev.ec?.items || []);
    if (!items.length) return '<p class="ai-note">No extracurricular activities were evaluated.</p>';
    return `<div class="adm-grade-list">${items.map((it, i) => {
      const desc = (A.profile.activities.find(a => String(a.id) === String(it.id)) || {}).description || "";
      return `<article class="adm-grade" style="--i:${i}">
        <div class="adm-grade-head"><div><h4>${esc(it.name)}</h4><div class="adm-badges">${tierBadge(it.tier)}</div></div><span class="ai-score">${fmt(it.total)}<small>/100</small></span></div>
        ${desc ? `<p class="adm-desc">${esc(desc)}</p>` : ""}
        ${criteriaRowsHtml(it.criteria, Scoring.EC_WEIGHTS, Scoring.EC_LABELS)}
        ${it.justification ? `<p class="adm-just"><b>Justification:</b> ${esc(it.justification)}</p>` : ""}
        ${it.evidence ? `<p class="adm-just"><b>Evidence:</b> ${esc(it.evidence)}</p>` : ""}
        ${it.note ? `<p class="ai-foot">${esc(it.note)}</p>` : ""}
      </article>`;
    }).join("")}</div>`;
  }
  function awardReportHtml() {
    const ev = A.evaluation; if (!ev) return "";
    const items = awardReportData(ev.awards?.items || []);
    if (!items.length) return '<p class="ai-note">No awards or honors were evaluated.</p>';
    return `<div class="adm-grade-list">${items.map((it, i) => {
      const aw = A.profile.awards.find(a => String(a.id) === String(it.id)) || {};
      return `<article class="adm-grade" style="--i:${i}">
        <div class="adm-grade-head"><div><h4>${esc(it.name)}</h4><div class="adm-badges">${tierBadge(it.tier)}${aw.level ? `<span class="ai-badge">${esc(aw.level)}</span>` : ""}</div></div><span class="ai-score">${fmt(it.total)}<small>/100</small></span></div>
        ${aw.description ? `<p class="adm-desc">${esc(aw.description)}</p>` : ""}
        ${criteriaRowsHtml(it.criteria, Scoring.AWARD_WEIGHTS, Scoring.AWARD_LABELS)}
        ${it.justification ? `<p class="adm-just"><b>Selectivity and justification:</b> ${esc(it.justification)}</p>` : ""}
        ${it.evidence ? `<p class="adm-just"><b>Evidence:</b> ${esc(it.evidence)}</p>` : ""}
        ${it.note ? `<p class="ai-foot">${esc(it.note)}</p>` : ""}
      </article>`;
    }).join("")}</div>`;
  }
  function essayReportHtml() {
    const ev = A.evaluation; if (!ev) return "";
    const items = essayReportData(ev.essays?.items || []);
    if (!items.length) return '<p class="ai-note">No essays were evaluated.</p>';
    return `<div class="adm-grade-list">${items.map((it, i) => `<article class="adm-grade" style="--i:${i}">
      <div class="adm-grade-head"><div><h4>${esc(it.title)}</h4><div class="adm-badges"><span class="ai-badge">${it.kind === "personal" ? "Personal statement" : "Supplemental"}</span></div></div><span class="ai-score">${fmt(it.score)}<small>/100</small></span></div>
      ${it.strengths.length ? `<p class="adm-just"><b>Strengths:</b></p>${list(it.strengths, "adm-ul")}` : ""}
      ${it.weaknesses.length ? `<p class="adm-just"><b>Weaknesses:</b></p>${list(it.weaknesses, "adm-ul")}` : ""}
      ${it.evidence.length ? `<p class="adm-just"><b>Evidence from the essay:</b></p>${list(it.evidence, "adm-ul")}` : ""}
      ${it.suggestions.length ? `<p class="adm-just"><b>Suggestions:</b></p>${list(it.suggestions, "adm-ul")}` : ""}
      ${it.score === null ? '<p class="ai-foot">Not scored: the reviewer returned no evaluation for this essay.</p>' : ""}
    </article>`).join("")}</div>`;
  }
  function committeeHtml() {
    const ev = A.evaluation; if (!ev) return "";
    const ac = ev.academic || {}, ov = ev.overall?.overall || {};
    const card = (i, title, summary, strengths, weaknesses, extra = "") => `<article class="adm-reviewer" style="--i:${i}"><h4>${esc(title)}</h4>${summary ? `<p class="adm-desc">${esc(summary)}</p>` : ""}${strengths?.length ? `<p class="adm-just"><b>Strengths</b></p>${list(strengths, "adm-ul")}` : ""}${weaknesses?.length ? `<p class="adm-just"><b>Weaknesses</b></p>${list(weaknesses, "adm-ul")}` : ""}${extra}</article>`;
    const ecAll = { s: ac.strengths || [], w: ac.weaknesses || [] };
    return `<p class="ai-note">This is a simulated committee built from separate reviewer passes. It is not a representation of any university's admissions committee.</p>
    <div class="adm-reviewers">
      ${card(0, "Academic Reviewer", [ev.ec?.summary ? "" : "", ac.academics?.summary, ac.testing?.summary].filter(Boolean).join(" "), ac.strengths || [], ac.weaknesses || [])}
      ${card(1, "Extracurricular Reviewer", [ev.ec?.summary, ev.awards?.summary].filter(Boolean).join(" "), [...(ev.ec?.strengths || []), ...(ev.awards?.strengths || [])], [...(ev.ec?.weaknesses || []), ...(ev.ec?.concerns || []), ...(ev.awards?.weaknesses || [])])}
      ${card(2, "Essay Reviewer", ev.essays?.summary || "", ev.essays?.strengths || [], ev.essays?.weaknesses || [])}
      ${card(3, "Overall Admissions Reviewer", ov.summary || "", ov.strengths || [], ov.weaknesses || [],
        `${ov.concerns?.length ? `<p class="adm-just"><b>Potential concerns</b></p>${list(ov.concerns, "adm-ul")}` : ""}${ov.distinctive?.length ? `<p class="adm-just"><b>Distinctive accomplishments</b></p>${list(ov.distinctive, "adm-ul")}` : ""}${ov.narrative ? `<p class="adm-just"><b>Applicant narrative:</b> ${esc(ov.narrative)}</p>` : ""}`)}
    </div>`;
  }
  function scoresPanelHtml() {
    const ev = A.evaluation, sc = currentScores();
    const stale = ev?.stale ? '<p class="adm-insight warn">The profile changed after this evaluation. Run the evaluation again to update the scores.</p>' : "";
    if (!ev) return `${statusHtml("scores")}<section class="ui-panel"><div class="panel-heading"><div class="panel-heading-main"><h2>Application evaluation</h2></div><button type="button" data-adm-act="run">Evaluate application</button></div>
      <div class="col-empty">No evaluation yet. Add your materials and review your profile in the Application tab, then select Evaluate application. The evaluator makes separate AI calls for activities, awards, academics and testing, context and recommendations, essays, and the overall review. Every score is calculated by code from the AI's criterion ratings.</div></section>`;
    return `${statusHtml("scores")}${stale}
    <section class="ui-panel">
      <div class="panel-heading"><div class="panel-heading-main"><h2>Application evaluation</h2><span class="ai-foot">Evaluated ${esc(new Date(ev.ranAt).toLocaleString())}${ev.model ? " with " + esc(ev.model) : ""}</span></div><button type="button" data-adm-act="run">Run evaluation again</button></div>
      ${overallHeroHtml(sc)}
      <h3 class="adm-h3">Category breakdown</h3>
      ${categoryGridHtml(sc)}
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Extracurricular evaluation</h2></div>
      <p class="ai-note">Each activity is scored out of 100. Weights: Impact 25%, Initiative 20%, Leadership 15%, Commitment 15%, Achievement 15%, Relevance 10%. The category score uses the highest activity at 40%, second at 25%, third at 15%, and up to five more averaged at 20%.</p>
      ${ev.ec?.summary ? `<p class="adm-desc">${esc(ev.ec.summary)}</p>` : ""}
      ${ecReportHtml()}
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Awards and honors evaluation</h2></div>
      <p class="ai-note">Each award is scored out of 100. Weights: Selectivity 30%, Prestige 25%, Competition Difficulty 20%, Scope 15%, Achievement Level 10%. The category score uses the highest award at 50%, second at 25%, third at 15%, and up to five more averaged at 10%.</p>
      ${ev.awards?.summary ? `<p class="adm-desc">${esc(ev.awards.summary)}</p>` : ""}
      ${awardReportHtml()}
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Academic, testing, context, and recommendations</h2></div>
      ${["academics", "testing", "context", "recommendations"].map((k, i) => {
        const b = ev.academic?.[k]; if (!b) return "";
        return `<article class="adm-grade" style="--i:${i}"><div class="adm-grade-head"><div><h4>${esc({ academics: "Academic Reviewer", testing: "Standardized Testing", context: "Personal Context", recommendations: "Recommendations" }[k])}</h4></div><span class="ai-score">${b.score === null ? "—" : fmt(b.score)}<small>/100</small></span></div>
          ${b.summary ? `<p class="adm-desc">${esc(b.summary)}</p>` : ""}
          ${b.strengths?.length ? `<p class="adm-just"><b>Strengths</b></p>${list(b.strengths, "adm-ul")}` : ""}
          ${b.weaknesses?.length ? `<p class="adm-just"><b>Weaknesses</b></p>${list(b.weaknesses, "adm-ul")}` : ""}
          ${b.justification ? `<p class="adm-just"><b>Justification:</b> ${esc(b.justification)}</p>` : ""}
          ${b.note ? `<p class="ai-foot">${esc(b.note)}</p>` : ""}</article>`;
      }).join("")}
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Essay evaluation</h2></div>
      <p class="ai-note">The essay category score uses the personal statement at 65% and supplemental essays at 35% when both exist.</p>
      ${ev.essays?.summary ? `<p class="adm-desc">${esc(ev.essays.summary)}</p>` : ""}
      ${essayReportHtml()}
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Admissions committee simulation</h2></div>
      ${committeeHtml()}
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Final assessment</h2></div>
      ${ev.overall?.finalAssessment ? `<p class="adm-desc">${esc(ev.overall.finalAssessment)}</p>` : '<p class="ai-note">No final assessment was returned.</p>'}
    </section>`;
  }

  /* ================= UI: Predictions tab ================= */
  function predCardHtml(p, idx) {
    const col = p.college;
    const cls = DECISION_CLASS[p.predicted] || "";
    const prob = (label, key, c, pi) => `<div class="adm-prob" style="--pi:${pi}"><div class="adm-prob-top"><span>${label}</span><b data-count="${p.probs[key]}" data-suffix="%" data-decimals="0" data-delay="${220 + pi * 110}" data-dur="800">${p.probs[key]}%</b></div><div class="ai-bar"><i class="${c}" style="--p:${p.probs[key] / 100}"></i></div></div>`;
    return `<article class="adm-pred" style="--i:${idx || 0}">
      <div class="adm-pred-head"><div><h3>${esc(col.name)}</h3><div class="adm-badges"><span class="ai-badge">${esc(p.plan)}</span><span class="ai-badge ${cls}">${esc(p.predicted)}</span><span class="ai-badge">${p.narrativeSource === "ai" ? "AI explanation" : "Model explanation"}</span></div></div>
        <div class="adm-conf"><span>Uncertainty</span><b>±${p.uncertainty.points} pts</b><small>${p.uncertainty.level}</small></div></div>
      <div class="adm-probs">${prob("Admitted", "admitted", "ok", 0)}${prob("Waitlisted", "waitlisted", "mid", 1)}${prob("Rejected", "rejected", "low", 2)}</div>
      <p class="adm-pred-note">${esc(p.predicted)} is the most likely modeled outcome. The three probabilities total 100%.</p>
      <dl class="adm-detail">
        <div><dt>Academic competitiveness</dt><dd>${esc(p.academicCompetitiveness)}</dd></div>
        <div><dt>Major competitiveness</dt><dd>${esc(p.majorCompetitiveness)}</dd></div>
        <div><dt>Strengths</dt><dd>${p.strengths.length ? list(p.strengths, "adm-ul") : "—"}</dd></div>
        <div><dt>Weaknesses</dt><dd>${p.weaknesses.length ? list(p.weaknesses, "adm-ul") : "—"}</dd></div>
      </dl>
      <div class="adm-reasons">
        <p><b>Why admitted (${p.probs.admitted}%):</b> ${esc(p.reasons.admitted)}</p>
        <p><b>Why waitlisted (${p.probs.waitlisted}%):</b> ${esc(p.reasons.waitlisted)}</p>
        <p><b>Why rejected (${p.probs.rejected}%):</b> ${esc(p.reasons.rejected)}</p>
      </div>
      <p class="adm-explanation">${esc(p.explanation)}</p>
      <p class="ai-foot">${p.data.source === "reference" ? `School data: approximate reference figures. Edit the figures above to match official data.` : p.data.source === "custom" ? "School data: your values." : "School data: none on file. Add the admission rate above for a better estimate."} This is a model estimate, not information from an admissions office. Uncertainty reflects missing data and the use of reference figures.</p>
    </article>`;
  }
  function predsHtml() {
    if (!A.evaluation) return '<div class="col-empty">Run the evaluation in the Scores tab to generate college predictions. The model uses your category scores, GPA, SAT/ACT, application plan, and school data.</div>';
    const preds = allPredictions();
    if (!preds.length) return '<div class="col-empty">No colleges on your list yet. Add one above or sync from your College List.</div>';
    return `<div class="adm-pred-list">${preds.map(predCardHtml).join("")}</div>`;
  }
  function collegeCardHtml(c, i) {
    const d = effectiveCollege(c), ref = matchReference(c.name);
    const val = v => v === null || v === undefined ? "" : v;
    return `<div class="adm-item" data-col-card="${esc(c.id)}" style="--i:${i || 0}">
      <div class="adm-item-head"><div><strong>${esc(c.name || "College")}</strong> <span class="ai-badge ${d.source === "custom" ? "mid" : d.source === "reference" ? "" : "low"}">${d.source === "custom" ? "Your data" : d.source === "reference" ? "Approximate reference data" : "No school data"}</span></div><button type="button" class="danger-button" data-adm-act="del-college" data-id="${esc(c.id)}">Remove</button></div>
      <div class="adm-grid">
        <label>College name<input data-col-id="${esc(c.id)}" data-ck="name" value="${esc(c.name)}"></label>
        <label>Application plan<select data-col-id="${esc(c.id)}" data-ck="plan">${[["RD", "Regular Decision (RD)"], ["EA", "Early Action (EA)"], ["ED", "Early Decision (ED)"]].map(([k, l]) => `<option value="${k}"${(c.plan || "RD") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Intended major at this school<input data-col-id="${esc(c.id)}" data-ck="major" value="${esc(c.major || "")}" placeholder="${esc(A.profile.applicant.intendedMajor || "Uses profile intended major")}"></label>
        <label>Major competitiveness<select data-col-id="${esc(c.id)}" data-ck="majorComp">${[["auto", "Auto (from intended major)"], ["high", "High"], ["moderate", "Moderate"], ["low", "Lower"]].map(([k, l]) => `<option value="${k}"${(c.majorComp || "auto") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Admission rate (%)<input type="number" step="0.1" min="0" max="100" data-col-id="${esc(c.id)}" data-ck="admitRate" value="${esc(val(d.admitRate))}"></label>
        <label>SAT 25th percentile<input type="number" min="400" max="1600" data-col-id="${esc(c.id)}" data-ck="sat25" value="${esc(val(d.sat25))}"></label>
        <label>SAT 75th percentile<input type="number" min="400" max="1600" data-col-id="${esc(c.id)}" data-ck="sat75" value="${esc(val(d.sat75))}"></label>
        <label>ACT 25th percentile<input type="number" min="1" max="36" data-col-id="${esc(c.id)}" data-ck="act25" value="${esc(val(d.act25))}"></label>
        <label>ACT 75th percentile<input type="number" min="1" max="36" data-col-id="${esc(c.id)}" data-ck="act75" value="${esc(val(d.act75))}"></label>
      </div>
      ${ref ? "" : '<p class="ai-foot">No reference data for this school. Enter the figures from the school\'s official data. Until then the model uses a 50% placeholder admission rate and marks uncertainty high.</p>'}
    </div>`;
  }
  function predictionsPanelHtml() {
    return `${statusHtml("predictions")}
    <section class="ui-panel">
      <div class="panel-heading"><div class="panel-heading-main"><h2>College list and school data</h2></div><button type="button" class="secondary-button" data-adm-act="sync-colleges">Refresh from College List</button></div>
      <p class="ai-note">Your colleges come from the College workspace and stay in sync with it. Each school gets three probabilities (Admitted, Waitlisted, Rejected) that total 100%. The model anchors to each school's admit rate, then adjusts for application strength, academic strength, SAT/ACT fit, application plan (ED/EA/RD), and major competitiveness. Reference figures are approximate; edit them to match official data.</p>
      <form id="adm-college-form" class="adm-add-form">
        <label>College name<input id="adm-college-name" type="text" required placeholder="e.g. Temple University" autocomplete="off"></label>
        <label>Application plan<select id="adm-college-plan"><option value="RD">Regular Decision</option><option value="EA">Early Action</option><option value="ED">Early Decision</option></select></label>
        <button type="submit">Add college</button>
      </form>
      <div class="adm-item-list">${A.colleges.map(collegeCardHtml).join("") || '<div class="col-empty">No colleges yet. Add one above or add it in your College workspace.</div>'}</div>
    </section>
    <section class="ui-panel">
      <div class="panel-heading"><h2>Admission predictions</h2></div>
      <div id="adm-preds">${predsHtml()}</div>
      <p class="ai-foot">Predictions are illustrative estimates from a transparent model using public reference data and your inputs. They do not imply access to confidential admissions committee information and are not a guarantee of any decision.</p>
    </section>`;
  }

  /* ================= UI: Report tab ================= */
  function reportPanelHtml() {
    const ev = A.evaluation;
    if (!ev) return `${statusHtml("report")}<section class="ui-panel"><div class="panel-heading"><h2>Final applicant report</h2></div><div class="col-empty">No evaluation yet. Complete the Application and Scores tabs first, then return here for the full report.</div></section>`;
    const sc = currentScores(), p = A.profile, ov = ev.overall || {}, oo = ov.overall || {};
    const topActivities = ecReportData(ev.ec?.items || []).filter(x => x.total !== null).sort((a, b) => b.total - a.total).slice(0, 3);
    const topAwards = awardReportData(ev.awards?.items || []).filter(x => x.total !== null).sort((a, b) => b.total - a.total).slice(0, 2);
    const strongest = [...(oo.distinctive || []), ...topActivities.map(a => `${a.name} (${fmt(a.total)}/100)`), ...topAwards.map(a => `${a.name} (${fmt(a.total)}/100)`)];
    const uniqueStrong = [...new Set(strongest)];
    const ac = p.academics, t = p.testing;
    const acadLine = [
      ac.unweightedGPA ? `Unweighted GPA ${ac.unweightedGPA}` : "", ac.weightedGPA ? `Weighted GPA ${ac.weightedGPA}` : "",
      ac.classRank ? `Class rank ${ac.classRank}${ac.classSize ? " of " + ac.classSize : ""}` : "",
      t.satMath && t.satReading ? `SAT ${Number(t.satMath) + Number(t.satReading)}` : "", t.act ? `ACT ${t.act}` : "",
      ac.coursework.length ? `${ac.coursework.length} course(s) listed` : "", ac.apExams.length ? `${ac.apExams.length} exam result(s)` : ""
    ].filter(Boolean).join(" · ");
    return `${statusHtml("report")}
    <div class="adm-report" id="adm-report-body">
      <div class="adm-report-head"><div><h2>Final Applicant Report</h2><p class="ai-foot">Generated ${esc(new Date(ev.ranAt).toLocaleString())}${ev.model ? " with " + esc(ev.model) : ""}.${ev.stale ? " The profile changed after this evaluation." : ""}</p></div>
        <div class="adm-actions">${ev.stale ? '<button type="button" data-adm-act="run">Run evaluation again</button>' : ""}<button type="button" class="secondary-button" data-adm-act="print">Print / Save PDF</button><button type="button" class="secondary-button" data-adm-act="export">Download JSON</button></div></div>
      <section class="adm-report-sec" id="adm-report-overview">
        <h3>Applicant overview</h3>
        ${overallHeroHtml(sc)}
        <dl class="adm-detail">
          <div><dt>Intended major</dt><dd>${esc(p.applicant.intendedMajor || "Not provided")}</dd></div>
          <div><dt>Academic profile</dt><dd>${esc(acadLine || "Not provided")}</dd></div>
          <div><dt>Strongest accomplishments</dt><dd>${uniqueStrong.length ? list(uniqueStrong, "adm-ul") : "—"}</dd></div>
          <div><dt>Application distinction</dt><dd>${esc(sc.distinction)} — describes application strength, not admission probability.</dd></div>
        </dl>
      </section>
      <section class="adm-report-sec" id="adm-report-categories"><h3>Category breakdown</h3>${categoryGridHtml(sc)}</section>
      <section class="adm-report-sec" id="adm-report-ec"><h3>Extracurricular report</h3>${ecReportHtml()}</section>
      <section class="adm-report-sec" id="adm-report-awards"><h3>Awards report</h3>${awardReportHtml()}</section>
      <section class="adm-report-sec" id="adm-report-essays"><h3>Essay evaluation</h3>${ev.essays?.summary ? `<p class="adm-desc">${esc(ev.essays.summary)}</p>` : ""}${essayReportHtml()}</section>
      <section class="adm-report-sec" id="adm-report-predictions"><h3>College predictions</h3>${predsHtml()}<p class="ai-foot">Predictions are estimates from a transparent model using public reference data and applicant inputs. They are not official decisions and do not imply access to confidential admissions information.</p></section>
      <section class="adm-report-sec" id="adm-report-committee"><h3>Admissions committee simulation</h3>${committeeHtml()}</section>
      <section class="adm-report-sec" id="adm-report-final"><h3>Final assessment</h3>
        ${oo.narrative ? `<p class="adm-desc">${esc(oo.narrative)}</p>` : ""}
        ${ev.overall?.finalAssessment ? `<p class="adm-desc">${esc(ev.overall.finalAssessment)}</p>` : ""}
      </section>
      <section class="adm-report-sec" id="adm-report-notes"><h3>Missing information and verification</h3>
        ${missingHtml() || '<p class="ai-note">No missing information was flagged.</p>'}
        <p class="ai-note">Items labelled “Verified in document” came from uploaded materials. “Applicant-provided” items were reported by the applicant or imported from app data. “Needs clarification” items contain conflicts or gaps.</p>
      </section>
    </div>`;
  }

  /* ================= Main render ================= */
  const TAB_DEFS = [["application", "Application"], ["scores", "Scores"], ["predictions", "Predictions"], ["report", "Report"]];
  function panelHtml(tab) {
    if (tab === "scores") return scoresPanelHtml();
    if (tab === "predictions") return predictionsPanelHtml();
    if (tab === "report") return reportPanelHtml();
    return applicationPanelHtml();
  }
  let lastPanelTab = null;
  function renderAdmissions() {
    const root = document.getElementById("view-admissions"); if (!root) return;
    syncAppData();
    /* Play the entrance motion on the first open of the view and on tab changes, not on every edit re-render. */
    const entering = lastPanelTab !== activeTab;
    lastPanelTab = activeTab;
    root.innerHTML = `<div class="adm-top"><div><h2>Admissions Evaluator</h2><p class="adm-sub">Holistic application analysis, evidence-based scoring, and college predictions. Estimates are for planning only.</p></div></div>
      <div class="adm-tabs" role="tablist" aria-label="Admissions evaluator sections">${TAB_DEFS.map(([k, l]) => `<button type="button" role="tab" data-adm-tab="${k}" aria-selected="${k === activeTab}" class="${k === activeTab ? "active" : ""}">${l}</button>`).join("")}</div>
      <div class="adm-panel${entering ? " adm-enter" : ""}" data-adm-panel="${activeTab}">${panelHtml(activeTab)}</div>`;
    animateNumbers(root);
  }
  window.renderAdmissions = renderAdmissions;

  function updatePredsNow() { const el = document.getElementById("adm-preds"); if (el && activeTab === "predictions") el.innerHTML = predsHtml(); }
  let predTimer = null;
  function predSoon() { clearTimeout(predTimer); predTimer = setTimeout(updatePredsNow, 250); }

  /* ================= Events ================= */
  function findById(listArr, id) { return listArr.find(x => String(x.id) === String(id)); }
  function findCollege(id) { return A.colleges.find(c => String(c.id) === String(id)); }
  function markStale() { if (A.evaluation) A.evaluation.stale = true; }

  function updateProfileField(el) {
    const pf = el.dataset.pf, k = el.dataset.k, p = A.profile, v = el.value;
    if (["applicant", "academics", "testing"].includes(pf)) {
      if (pf === "academics" && k === "courseworkText") p.academics.coursework = parseCoursework(v);
      else if (pf === "academics" && k === "apText") p.academics.apExams = parseAp(v);
      else p[pf][k] = v;
      markStale();
    } else if (["activity", "award", "essay", "rec"].includes(pf)) {
      const collection = pf === "activity" ? p.activities : pf === "award" ? p.awards : pf === "essay" ? p.essays : p.recommendations;
      const item = findById(collection, el.dataset.id);
      if (item) {
        item[k] = v;
        if (pf === "essay" && k === "text") { const wcEl = $(`[data-essay-wc="${CSS.escape(String(item.id))}"]`); if (wcEl) wcEl.textContent = `${wc(v)} words`; }
        if (pf === "activity" && k === "name") { const head = el.closest(".adm-item")?.querySelector(".adm-item-head strong"); if (head) head.textContent = v || "New activity"; }
        if (pf === "award" && k === "name") { const head = el.closest(".adm-item")?.querySelector(".adm-item-head strong"); if (head) head.textContent = v || "New award"; }
        writeThrough(pf, item, k, v);
        markStale();
      }
    }
  }
  function updateCollegeField(el) {
    const col = findCollege(el.dataset.colId); if (!col) return;
    const ck = el.dataset.ck;
    col[ck] = el.value;
    if (ck === "plan") col.planAuto = false;
    writeThroughCollege(col, ck, el.value);
    saveSoon(); predSoon();
  }

  function onClick(e) {
    const tabBtn = e.target.closest("[data-adm-tab]");
    if (tabBtn) { activeTab = tabBtn.dataset.admTab; renderAdmissions(); return; }
    const btn = e.target.closest("[data-adm-act]"); if (!btn) return;
    const act = btn.dataset.admAct, id = btn.dataset.id;
    if (act === "toggle-sec") { document.getElementById(btn.dataset.target)?.classList.toggle("expanded"); return; }
    if (act === "add-doc-text") {
      const t = $("#adm-doc-text"), k = $("#adm-doc-kind");
      const text = (t?.value || "").trim(); if (!text) { setStatus("Paste some text first.", "error", "application"); return; }
      const kind = k && DOC_KINDS.some(x => x[0] === k.value) ? k.value : "other";
      A.docs.push({ id: uid(), kind, name: "Pasted " + docKindLabel(kind).toLowerCase(), text, addedAt: Date.now() });
      save(); admStatus = { text: "Pasted text added.", kind: "ok", target: "application" }; renderAdmissions(); return;
    }
    if (act === "del-doc") { A.docs = A.docs.filter(d => String(d.id) !== String(id)); save(); renderAdmissions(); return; }
    if (act === "clear-docs") { if (!confirm("Remove all uploaded and pasted materials?")) return; A.docs = []; save(); renderAdmissions(); return; }
    if (act === "import") { syncAppData(true); admStatus = { text: "Refreshed from your app data. Your College list items, classes, and SAT scores are up to date.", kind: "ok", target: "application" }; renderAdmissions(); return; }
    if (act === "extract") { runExtraction(); return; }
    if (act === "run") { runEvaluation(); return; }
    if (act === "add-activity") { const aid = uid(); addAppItem("activities", { id: aid, type: "", org: "", position: "", timing: "", hours: "", weeks: "", grades: [], desc: "" }); A.profile.activities.push({ id: uid(), appId: String(aid), name: "", role: "", category: "", timing: "", hoursPerWeek: "", weeksPerYear: "", description: "", evidence: "", grades: [], verification: "self" }); markStale(); save(); renderAdmissions(); return; }
    if (act === "del-activity") { const it = findById(A.profile.activities, id); if (it && it.appId && !confirm("Remove this activity from your College workspace too?")) return; removeAppItem("activities", it && it.appId); A.profile.activities = A.profile.activities.filter(x => String(x.id) !== String(id)); markStale(); save(); renderAdmissions(); return; }
    if (act === "add-award") { const aid = uid(); addAppItem("honors", { id: aid, name: "", level: "", grade: "", year: "", related: "", desc: "", notes: "" }); A.profile.awards.push({ id: uid(), appId: String(aid), name: "", level: "", year: "", levelNote: "", description: "", evidence: "", verification: "self" }); markStale(); save(); renderAdmissions(); return; }
    if (act === "del-award") { const it = findById(A.profile.awards, id); if (it && it.appId && !confirm("Remove this award from your College workspace too?")) return; removeAppItem("honors", it && it.appId); A.profile.awards = A.profile.awards.filter(x => String(x.id) !== String(id)); markStale(); save(); renderAdmissions(); return; }
    if (act === "add-essay") { const aid = uid(); addAppItem("essays", { id: aid, college: "Common App", title: "", status: "Idea", target: "", prompt: "", draft: "" }); A.profile.essays.push({ id: uid(), appId: String(aid), kind: "personal", college: "", title: "", prompt: "", text: "" }); markStale(); save(); renderAdmissions(); return; }
    if (act === "del-essay") { const it = findById(A.profile.essays, id); if (it && it.appId && !confirm("Remove this essay from your College workspace too?")) return; removeAppItem("essays", it && it.appId); A.profile.essays = A.profile.essays.filter(x => String(x.id) !== String(id)); markStale(); save(); renderAdmissions(); return; }
    if (act === "add-rec") { const aid = uid(); addAppItem("recs", { id: aid, name: "", role: "", requested: "", deadline: "", status: "Not Requested", notes: "" }); A.profile.recommendations.push({ id: uid(), appId: String(aid), name: "", role: "", relationship: "", notes: "" }); markStale(); save(); renderAdmissions(); return; }
    if (act === "del-rec") { const it = findById(A.profile.recommendations, id); if (it && it.appId && !confirm("Remove this recommender from your College workspace too?")) return; removeAppItem("recs", it && it.appId); A.profile.recommendations = A.profile.recommendations.filter(x => String(x.id) !== String(id)); markStale(); save(); renderAdmissions(); return; }
    if (act === "sync-colleges") { syncAppData(true); save(); admStatus = { text: "College list refreshed from your College workspace.", kind: "ok", target: "predictions" }; renderAdmissions(); return; }
    if (act === "del-college") { const col = findCollege(id); if (col && col.appId && !confirm("Remove this college from your College workspace too?")) return; if (col) removeAppItem("colleges", col.appId); A.colleges = A.colleges.filter(c => String(c.id) !== String(id)); save(); renderAdmissions(); return; }
    if (act === "reset-college") { const c = findCollege(id); if (c) { ["admitRate", "sat25", "sat75", "act25", "act75"].forEach(k => { c[k] = ""; }); save(); renderAdmissions(); } return; }
    if (act === "print") { window.print(); return; }
    if (act === "export") {
      try {
        const blob = new Blob([JSON.stringify(A, null, 2)], { type: "application/json" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "psi-admissions-evaluation.json"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } catch (err) { setStatus("Could not create the export file.", "error", "report"); }
      return;
    }
  }
  function onInput(e) {
    const el = e.target;
    if (el.matches("[data-adm-ai]") && el.tagName === "INPUT") {
      const k = el.dataset.admAi;
      if (["apiKey", "model", "url"].includes(k)) setAi({ [k]: el.value });
      return;
    }
    if (el.dataset.pf) { updateProfileField(el); saveSoon(); return; }
    if (el.dataset.colId && el.dataset.ck) { updateCollegeField(el); return; }
  }
  function onChange(e) {
    const el = e.target;
    if (el.id === "adm-doc-file") { addFiles(el.files || []); return; }
    if (el.matches("select[data-adm-ai]") && el.dataset.admAi === "provider") {
      const prev = getAi(); const provider = PROVIDERS[el.value] ? el.value : "openrouter"; const next = PROVIDERS[provider];
      const patch = { provider };
      if (!prev.model || prev.model === (PROVIDERS[prev.provider]?.model || "")) patch.model = next.model;
      setAi(patch); aiOpen = true; renderAdmissions(); return;
    }
    if (el.dataset.pf) { updateProfileField(el); save(); return; }
    if (el.dataset.colId && el.dataset.ck) {
      const col = findCollege(el.dataset.colId); if (!col) return;
      col[el.dataset.ck] = el.value; save(); updatePredsNow(); return;
    }
  }
  function onSubmit(e) {
    if (e.target.id !== "adm-college-form") return;
    e.preventDefault();
    const nameEl = $("#adm-college-name"), planEl = $("#adm-college-plan");
    const name = (nameEl?.value || "").trim();
    if (!name) return;
    if (A.colleges.some(c => normalizeName(c.name) === normalizeName(name))) { setStatus("That college is already on your list.", "error", "predictions"); return; }
    const aid = uid(), plan = ["ED", "EA", "RD"].includes(planEl?.value) ? planEl.value : "RD";
    addAppItem("colleges", { id: aid, name, category: "Not set", platform: "", deadline: "", ea: "", ed: "", rd: "", major: "", status: "Researching" });
    A.colleges.push({ id: uid(), appId: String(aid), name, plan, planAuto: false, major: "", majorComp: "auto", admitRate: "", sat25: "", sat75: "", act25: "", act75: "" });
    save();
    if (activeTab === "predictions") renderAdmissions();
  }
  function onToggle(e) {
    if (e.target instanceof HTMLDetailsElement && e.target.matches(".ai-settings")) aiOpen = e.target.open;
  }

  const view = document.getElementById("view-admissions");
  if (view) {
    view.addEventListener("click", onClick);
    view.addEventListener("input", onInput);
    view.addEventListener("change", onChange);
    view.addEventListener("submit", onSubmit);
    view.addEventListener("toggle", onToggle, true);
  }

  /* Use the stored app data from the first load. */
  syncAppData();

  /* Debug/test surface */
  window.PSI_ADMISSIONS = {
    state: () => A, load: loadState, render: renderAdmissions, scores: currentScores, predictions: allPredictions,
    importFromApp: () => syncAppData(true), syncAppData, appSnapshot, computeMissing, importNormalize: normalizeExtraction, normalizeEc, normalizeAwards, normalizeAcademic, normalizeEssays, normalizeOverall,
    ecReportData, awardReportData, essayReportData, aiCall, parseJson, runExtraction, runEvaluation, setStatus,
    enter: () => { lastPanelTab = null; },
    reset: () => { A = defaultState(); save(); activeTab = "application"; renderAdmissions(); }
  };
})();
