/* Admissions Evaluator — core module (pure logic, no DOM, no network).
   Responsibilities kept separate on purpose so scores can be recalculated if the framework changes:
     - Scoring: weighted criteria, tiers, aggregations, category weights, distinction bands
     - College data: approximate reference admissions data, editable by the applicant
     - Prediction model: deterministic probabilities calibrated to each school's admit rate
   Loaded before admissions.js. Exposes window.ADM_CORE. */
(() => {
  "use strict";

  /* ---------- 1. Scoring framework ---------- */
  const EC_WEIGHTS = { impact: .25, initiative: .20, leadership: .15, commitment: .15, achievement: .15, relevance: .10 };
  const EC_LABELS = { impact: "Impact", initiative: "Initiative", leadership: "Leadership", commitment: "Commitment", achievement: "Achievement", relevance: "Relevance" };
  const AWARD_WEIGHTS = { selectivity: .30, prestige: .25, difficulty: .20, scope: .15, achievement: .10 };
  const AWARD_LABELS = { selectivity: "Selectivity", prestige: "Prestige", difficulty: "Competition difficulty", scope: "Scope", achievement: "Achievement level" };
  const CATEGORY_WEIGHTS = { academics: .25, extracurriculars: .20, essays: .20, testing: .10, awards: .10, context: .10, recommendations: .05 };
  const CATEGORY_LABELS = { academics: "Academics", extracurriculars: "Extracurriculars", essays: "Essays", testing: "Standardized Testing", awards: "Awards & Honors", context: "Personal Context", recommendations: "Recommendations" };
  const CATEGORY_ORDER = ["academics", "extracurriculars", "essays", "testing", "awards", "context", "recommendations"];
  const ESSAY_MIX = { personal: .65, supplemental: .35 };

  const clamp = (n, lo = 0, hi = 100) => {
    if (n === null || n === undefined || n === "") return null;
    const x = Number(n);
    if (!Number.isFinite(x)) return null;
    return Math.max(lo, Math.min(hi, x));
  };
  const round1 = x => Math.round(x * 10) / 10;

  /* Weighted criterion total (0-100). Missing criteria are ignored and the remaining weights are renormalized. */
  function weighted(criteria, weights) {
    let sum = 0, wsum = 0;
    for (const k of Object.keys(weights)) {
      const v = clamp(criteria?.[k]);
      if (v !== null) { sum += v * weights[k]; wsum += weights[k]; }
    }
    return wsum ? round1(sum / wsum) : null;
  }

  function tier(score) {
    if (score === null || score === undefined || !Number.isFinite(Number(score))) return { tier: 0, name: "Not scored" };
    const s = Number(score);
    if (s >= 90) return { tier: 1, name: "Exceptional" };
    if (s >= 80) return { tier: 2, name: "Outstanding" };
    if (s >= 65) return { tier: 3, name: "Strong" };
    return { tier: 4, name: "General" };
  }

  /* Aggregation: top three get their fixed weights; the next up to five are averaged for the remainder weight.
     When fewer entries exist, the available components are renormalized so the result stays 0-100. */
  function aggregate(scores, weights = [.4, .25, .15, .2], restMax = 5) {
    const list = scores.filter(x => x !== null && x !== undefined && Number.isFinite(x)).map(Number).sort((a, b) => b - a);
    if (!list.length) return null;
    const comps = [];
    for (let i = 0; i < 3; i++) if (list[i] !== undefined && weights[i] !== undefined) comps.push({ w: weights[i], v: list[i] });
    const rest = list.slice(3, 3 + restMax);
    if (rest.length) comps.push({ w: weights[3], v: rest.reduce((a, b) => a + b, 0) / rest.length });
    const wsum = comps.reduce((a, c) => a + c.w, 0);
    return round1(comps.reduce((a, c) => a + c.w * c.v, 0) / wsum);
  }
  const ecAggregate = totals => aggregate(totals, [.4, .25, .15, .2], 5);
  const awardAggregate = totals => aggregate(totals, [.5, .25, .15, .1], 5);

  /* Essays: personal statement 65%, supplemental essays 35% when both exist; otherwise the present type is used alone. */
  function essayAggregate(items) {
    const by = { personal: [], supplemental: [] };
    items.forEach(x => {
      const v = clamp(x.score);
      if (v === null) return;
      (x.kind === "personal" ? by.personal : by.supplemental).push(v);
    });
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const p = avg(by.personal), s = avg(by.supplemental);
    const comps = [];
    if (p !== null) comps.push({ w: ESSAY_MIX.personal, v: p });
    if (s !== null) comps.push({ w: ESSAY_MIX.supplemental, v: s });
    if (!comps.length) return null;
    const wsum = comps.reduce((a, c) => a + c.w, 0);
    return round1(comps.reduce((a, c) => a + c.w * c.v, 0) / wsum);
  }

  /* Overall score: weighted sum of the seven categories. Categories with no data are left out and the
     remaining weights are renormalized (for example when no SAT/ACT scores exist). */
  function overall(cats) {
    const comps = [];
    CATEGORY_ORDER.forEach(k => {
      const v = cats?.[k];
      if (v !== null && v !== undefined && Number.isFinite(Number(v))) comps.push({ k, w: CATEGORY_WEIGHTS[k], raw: Number(v) });
    });
    const missing = CATEGORY_ORDER.filter(k => !comps.some(c => c.k === k));
    if (!comps.length) return { score: null, used: [], missing };
    const wsum = comps.reduce((a, c) => a + c.w, 0);
    const score = round1(comps.reduce((a, c) => a + c.w * c.raw, 0) / wsum);
    return { score, used: comps.map(c => ({ key: c.k, weight: c.w / wsum, rawWeight: c.w, score: c.raw })), missing };
  }

  function distinction(score) {
    if (score === null || score === undefined || !Number.isFinite(Number(score))) return "Not scored";
    const s = Number(score);
    if (s >= 95) return "Exceptional";
    if (s >= 90) return "Outstanding";
    if (s >= 85) return "Very Strong";
    if (s >= 80) return "Strong";
    if (s >= 70) return "Competitive";
    if (s >= 60) return "Developing";
    return "Below Average";
  }

  /* Safeguard: a high score needs written evidence. Scores of 85+ without evidence are capped at 84 (Tier 2). */
  function evidenceCap(total, evidence) {
    const e = String(evidence || "").trim();
    if (total !== null && total >= 85 && e.length < 10) return { total: 84, capped: true, note: "Capped at 84: no supporting evidence was provided for a higher score." };
    return { total, capped: false, note: "" };
  }

  const Scoring = {
    EC_WEIGHTS, EC_LABELS, AWARD_WEIGHTS, AWARD_LABELS, CATEGORY_WEIGHTS, CATEGORY_LABELS, CATEGORY_ORDER, ESSAY_MIX,
    clamp, weighted, tier, aggregate, ecAggregate, awardAggregate, essayAggregate, overall, distinction, evidenceCap
  };

  /* ---------- 2. Reference college data (approximate published figures) ----------
     These figures are rough public reference points to prefill the model. They change every year, so the applicant can
     edit every value per college. Unknown schools start empty and ask for an admission rate. */
  const COLLEGE_REFERENCE = [
    { name: "Harvard University", aliases: ["harvard"], admitRate: 3.5, sat25: 1490, sat75: 1580, act25: 34, act75: 36 },
    { name: "Massachusetts Institute of Technology", aliases: ["mit", "massachusetts institute of technology"], admitRate: 4.5, sat25: 1520, sat75: 1580, act25: 35, act75: 36 },
    { name: "Stanford University", aliases: ["stanford"], admitRate: 3.7, sat25: 1500, sat75: 1580, act25: 34, act75: 36 },
    { name: "Princeton University", aliases: ["princeton"], admitRate: 5.5, sat25: 1490, sat75: 1580, act25: 34, act75: 36 },
    { name: "Yale University", aliases: ["yale"], admitRate: 4.5, sat25: 1500, sat75: 1580, act25: 34, act75: 36 },
    { name: "Columbia University", aliases: ["columbia"], admitRate: 4.0, sat25: 1510, sat75: 1580, act25: 34, act75: 36 },
    { name: "University of Pennsylvania", aliases: ["upenn", "penn"], admitRate: 6.0, sat25: 1500, sat75: 1570, act25: 34, act75: 36 },
    { name: "Cornell University", aliases: ["cornell"], admitRate: 8.0, sat25: 1470, sat75: 1560, act25: 33, act75: 35 },
    { name: "Johns Hopkins University", aliases: ["johns hopkins", "jhu"], admitRate: 7.0, sat25: 1530, sat75: 1580, act25: 34, act75: 36 },
    { name: "Duke University", aliases: ["duke"], admitRate: 6.0, sat25: 1490, sat75: 1570, act25: 34, act75: 36 },
    { name: "Northwestern University", aliases: ["northwestern"], admitRate: 7.0, sat25: 1490, sat75: 1570, act25: 33, act75: 35 },
    { name: "Brown University", aliases: ["brown"], admitRate: 5.5, sat25: 1490, sat75: 1580, act25: 34, act75: 36 },
    { name: "Dartmouth College", aliases: ["dartmouth"], admitRate: 6.0, sat25: 1480, sat75: 1570, act25: 33, act75: 35 },
    { name: "University of Chicago", aliases: ["uchicago", "university of chicago"], admitRate: 5.0, sat25: 1510, sat75: 1580, act25: 34, act75: 36 },
    { name: "Carnegie Mellon University", aliases: ["carnegie mellon", "cmu"], admitRate: 11.0, sat25: 1500, sat75: 1570, act25: 34, act75: 36 },
    { name: "New York University", aliases: ["nyu", "new york university"], admitRate: 12.0, sat25: 1470, sat75: 1570, act25: 33, act75: 35 },
    { name: "Northeastern University", aliases: ["northeastern"], admitRate: 6.0, sat25: 1430, sat75: 1540, act25: 33, act75: 35 },
    { name: "Boston University", aliases: ["boston university"], admitRate: 11.0, sat25: 1410, sat75: 1520, act25: 32, act75: 34 },
    { name: "Tufts University", aliases: ["tufts"], admitRate: 10.0, sat25: 1450, sat75: 1560, act25: 33, act75: 35 },
    { name: "Georgetown University", aliases: ["georgetown"], admitRate: 12.0, sat25: 1430, sat75: 1550, act25: 32, act75: 35 },
    { name: "Emory University", aliases: ["emory"], admitRate: 11.0, sat25: 1430, sat75: 1550, act25: 32, act75: 35 },
    { name: "University of Michigan", aliases: ["umich", "university of michigan"], admitRate: 15.0, sat25: 1360, sat75: 1530, act25: 31, act75: 34 },
    { name: "Georgia Institute of Technology", aliases: ["georgia tech", "gatech"], admitRate: 16.0, sat25: 1370, sat75: 1530, act25: 31, act75: 34 },
    { name: "University of North Carolina at Chapel Hill", aliases: ["unc", "unc chapel hill", "chapel hill"], admitRate: 16.0, sat25: 1350, sat75: 1510, act25: 30, act75: 34 },
    { name: "University of Virginia", aliases: ["uva", "university of virginia"], admitRate: 16.0, sat25: 1410, sat75: 1540, act25: 32, act75: 35 },
    { name: "Villanova University", aliases: ["villanova"], admitRate: 20.0, sat25: 1400, sat75: 1520, act25: 32, act75: 34 },
    { name: "Lehigh University", aliases: ["lehigh"], admitRate: 29.0, sat25: 1360, sat75: 1490, act25: 31, act75: 34 },
    { name: "Lafayette College", aliases: ["lafayette"], admitRate: 27.0, sat25: 1370, sat75: 1500, act25: 31, act75: 34 },
    { name: "Swarthmore College", aliases: ["swarthmore"], admitRate: 7.0, sat25: 1470, sat75: 1560, act25: 33, act75: 35 },
    { name: "Haverford College", aliases: ["haverford"], admitRate: 14.0, sat25: 1420, sat75: 1530, act25: 32, act75: 34 },
    { name: "Bryn Mawr College", aliases: ["bryn mawr"], admitRate: 31.0, sat25: 1360, sat75: 1500, act25: 30, act75: 33 },
    { name: "Penn State University Park", aliases: ["penn state", "penn state university park", "psu"], admitRate: 54.0, sat25: 1210, sat75: 1390, act25: 26, act75: 32 },
    { name: "Temple University", aliases: ["temple"], admitRate: 80.0, sat25: 1100, sat75: 1310, act25: 24, act75: 30 },
    { name: "Drexel University", aliases: ["drexel"], admitRate: 78.0, sat25: 1240, sat75: 1420, act25: 27, act75: 32 },
    { name: "University of Pittsburgh", aliases: ["pitt", "university of pittsburgh"], admitRate: 58.0, sat25: 1280, sat75: 1440, act25: 28, act75: 33 },
    { name: "Rutgers University", aliases: ["rutgers", "rutgers university", "rutgers new brunswick"], admitRate: 66.0, sat25: 1240, sat75: 1430, act25: 27, act75: 32 },
    { name: "Howard University", aliases: ["howard"], admitRate: 35.0, sat25: 1180, sat75: 1390, act25: 24, act75: 30 }
  ];

  const normalizeName = s => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  function matchReference(name) {
    const n = normalizeName(name);
    if (!n) return null;
    return COLLEGE_REFERENCE.find(r => {
      if (normalizeName(r.name) === n) return true;
      return (r.aliases || []).some(a => {
        const an = normalizeName(a);
        return an && (n === an || (an.length >= 8 && (n.includes(an) || an.includes(n))));
      });
    }) || null;
  }

  const numOrNull = v => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  /* Effective data for a college: applicant overrides win, then reference data, then nothing. */
  function effectiveCollege(col) {
    const ref = matchReference(col?.name);
    const keys = ["admitRate", "sat25", "sat75", "act25", "act75"];
    const custom = keys.some(k => numOrNull(col?.[k]) !== null);
    const out = { source: custom ? "custom" : ref ? "reference" : "missing", refName: ref?.name || "" };
    keys.forEach(k => { out[k] = numOrNull(col?.[k]) ?? (ref ? ref[k] : null); });
    return out;
  }

  const HIGH_MAJOR = /computer|software|engineer|data science|artificial intelligence|nursing|finance|accounting|architecture|pre-?med|medicine|biomedical|chemical|mechanical|electrical|physics/i;
  const LOW_MAJOR = /undeclared|undecided|liberal arts|humanities|english|history|philosophy|sociology|anthropology|education|social work|communications|journalism|studio art|music|theater|dance/i;
  function majorCompetitiveness(col, intendedMajor) {
    const mode = col?.majorComp || "auto";
    const major = String(col?.major || intendedMajor || "").trim();
    let key = mode === "high" || mode === "moderate" || mode === "low" ? mode : "moderate";
    if (mode === "auto") {
      if (HIGH_MAJOR.test(major)) key = "high";
      else if (LOW_MAJOR.test(major)) key = "low";
      else key = "moderate";
    }
    const label = key === "high" ? "High" : key === "low" ? "Lower" : "Moderate";
    const text = key === "high" ? "Majors in this area are usually more competitive than the school average."
      : key === "low" ? "This area is usually less competitive than the school average."
      : "Competitiveness is close to the school average.";
    return { key, label, text, major };
  }

  const sigmoid = x => 1 / (1 + Math.exp(-x));

  /* Largest-remainder rounding so the three percentages always total 100. */
  function round100(parts) {
    const clean = parts.map(p => Math.max(0, Number(p) || 0));
    const total = clean.reduce((a, b) => a + b, 0) || 1;
    const norm = clean.map(p => p / total * 100);
    const floors = norm.map(Math.floor);
    let rem = 100 - floors.reduce((a, b) => a + b, 0);
    const order = norm.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < rem; k++) floors[order[k % order.length].i]++;
    return floors;
  }

  /* Deterministic prediction model (0-100 → A/W/R percentages).
     Calibration: with an unremarkable applicant (overall 50) the base probability equals the school's admit rate.
     The model then adjusts with the overall application strength, academic strength (weighted more at selective schools),
     SAT/ACT fit against the school's middle 50%, the application plan (ED/EA/RD), and major competitiveness.
     At applicant score 50, academic score 70, no test fit, RD and average major, admitted chance ≈ the school's admit rate.
     Outcomes are estimates from public data, not admissions office data. */
  function predictCollege(col, catState, applicant = {}, narratives = []) {
    const data = effectiveCollege(col);
    const overallScore = catState?.overall?.score ?? 50;
    const acad = catState?.cats?.academics ?? overallScore;
    const a = Math.max(0.01, Math.min(0.95, (data.admitRate !== null ? data.admitRate : 50) / 100));
    const plan = ["ED", "EA", "RD"].includes(col?.plan) ? col.plan : "RD";
    let logit = Math.log(a / (1 - a));
    logit += ((overallScore - 50) / 50) * 1.5;
    logit += ((acad - 70) / 30) * (0.2 + (1 - a) * 0.3);
    if (applicant.satTotal && data.sat25 !== null && data.sat75 !== null && data.sat75 > data.sat25) {
      const mid = (data.sat25 + data.sat75) / 2, half = Math.max(20, (data.sat75 - data.sat25) / 2);
      logit += Math.max(-1.5, Math.min(1.5, (applicant.satTotal - mid) / half)) * 0.30;
    } else if (applicant.act && data.act25 !== null && data.act75 !== null && data.act75 > data.act25) {
      const mid = (data.act25 + data.act75) / 2, half = Math.max(1, (data.act75 - data.act25) / 2);
      logit += Math.max(-1.5, Math.min(1.5, (applicant.act - mid) / half)) * 0.30;
    }
    if (plan === "ED") logit += 0.45;
    else if (plan === "EA") logit += 0.15;
    const major = majorCompetitiveness(col, applicant.intendedMajor);
    if (major.key === "high") logit -= 0.22;
    else if (major.key === "low") logit += 0.10;
    const pAdmit = sigmoid(logit);
    const wf = Math.max(0.06, Math.min(0.36, 0.06 + 0.35 * (1 - a)));
    const pWait = (1 - pAdmit) * wf;
    const probs = round100([pAdmit, pWait, Math.max(0, 1 - pAdmit - pWait)]);
    const labels = ["Admitted", "Waitlisted", "Rejected"];
    const top = probs.indexOf(Math.max(...probs));
    const predicted = labels[top];

    /* Uncertainty grows with missing data, reference-only school data, and no test scores. */
    const missingCats = catState?.overall?.missing?.length || 0;
    const testMissing = !applicant.satTotal && !applicant.act;
    const points = Math.max(5, Math.min(20, Math.round(5 + missingCats * 2.5 + (testMissing ? 4 : 0) + (data.source === "reference" ? 3 : data.source === "missing" ? 6 : 0))));
    const level = points <= 7 ? "Low" : points <= 12 ? "Moderate" : "High";

    /* Category strengths / weaknesses (used when no AI narrative matches). */
    const cats = Object.entries(catState?.cats || {}).filter(([, v]) => v !== null && v !== undefined && Number.isFinite(Number(v)))
      .map(([k, v]) => ({ k, label: CATEGORY_LABELS[k] || k, v: Number(v) })).sort((x, y) => y.v - x.v);
    const topCats = cats.slice(0, 2), lowCats = cats.slice(-2).reverse();
    const narrative = (narratives || []).find(n => normalizeName(n.college) === normalizeName(col?.name) && (!n.plan || n.plan === plan)) || null;

    const strengths = (narrative?.strengths?.length ? narrative.strengths : topCats.map(c => `${c.label} (${c.v}/100)`));
    const weaknesses = (narrative?.weaknesses?.length ? narrative.weaknesses : lowCats.map(c => `${c.label} (${c.v}/100)`));

    let academicText = probs[0] >= 60 ? "Strong for this school" : probs[0] >= 30 ? "Within range, but not guaranteed" : "Below the typical admitted profile";
    if (applicant.satTotal && data.sat25 !== null && data.sat75 !== null) {
      academicText += applicant.satTotal >= data.sat75 ? ` · SAT ${applicant.satTotal} is above the 75th percentile mark`
        : applicant.satTotal <= data.sat25 ? ` · SAT ${applicant.satTotal} is below the 25th percentile mark`
        : ` · SAT ${applicant.satTotal} is inside the middle 50% range`;
    }
    const admitRateText = data.admitRate !== null ? `about ${data.admitRate}%` : "an unknown admit rate (50% placeholder used)";
    const planText = plan === "ED" ? " applying Early Decision" : plan === "EA" ? " applying Early Action" : " applying Regular Decision";

    const admittedReason = narrative?.admittedReason || `If admitted, the main reasons would be the applicant's strongest areas (${topCats.map(c => c.label).join(", ") || "overall profile"}) against a school with ${admitRateText} acceptance and${planText}.`;
    const waitlistedReason = narrative?.waitlistedReason || `A waitlist outcome is possible if the profile is close to the admitted range but the committee wants to compare it with the full applicant pool (${admitRateText} acceptance).`;
    const rejectedReason = narrative?.rejectedReason || `Rejection is a real possibility if relative gaps (${lowCats.map(c => c.label).join(", ") || "missing evidence"}) matter more than strengths at a school with ${admitRateText} acceptance.`;
    const explanation = narrative?.explanation || `${predicted} is the most likely of the three modeled outcomes. The model compares the application score (${overallScore}/100) with the school's selectivity and the application plan. Treat it as a planning estimate, not a prediction from the admissions office.`;

    return {
      college: col,
      data, plan, major, probs: { admitted: probs[0], waitlisted: probs[1], rejected: probs[2] }, predicted,
      uncertainty: { points, level },
      academicCompetitiveness: narrative?.academicCompetitiveness || academicText,
      majorCompetitiveness: narrative?.majorCompetitiveness || `${major.label} — ${major.text}`,
      strengths, weaknesses,
      reasons: { admitted: admittedReason, waitlisted: waitlistedReason, rejected: rejectedReason },
      explanation,
      narrativeSource: narrative ? "ai" : "model"
    };
  }

  window.ADM_CORE = { Scoring, COLLEGE_REFERENCE, matchReference, normalizeName, effectiveCollege, majorCompetitiveness, predictCollege, round100 };
})();
