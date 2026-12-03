// ==UserScript==
// @name         VTOP: "Can I Miss" + Biometric columns
// @namespace    vit-chennai-student-helper
// @version      0.2
// @description  Adds a "Look" (how many classes you can miss / must attend to stay >=75%) column on the Attendance page, reuses it on the Home page, and a Biometric column.
// @match        https://vtopcc.vit.ac.in/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const TARGET = 0.75;                      // 75% attendance rule
  const CACHE_KEY = 'vtopLookCache';        // {CODE: {a, t}} in sessionStorage

  // ---- pure math (node-tested) ------------------------------------------
  const canMiss    = (a, t) => Math.floor(a / TARGET - t);          // keep >=75%
  const needAttend = (a, t) => Math.ceil((TARGET * t - a) / (1 - TARGET)); // reach 75%

  function lookCell(a, t) {
    if (!t) return { text: '—', bg: '#bbb' };
    const pct = (100 * a) / t;
    if (pct >= 75) return { text: `Can miss ${canMiss(a, t)}`, bg: '#2e7d32' };      // green
    return { text: `Attend ${needAttend(a, t)}`, bg: pct > 74 ? '#ef6c00' : '#c62828' }; // orange / red
  }

  // Find [attended,total] in a row's integers by matching the shown percentage,
  // so we don't depend on exact column order. (node-tested)
  function findAT(ints, pct) {
    let best = null;
    for (const a of ints) for (const t of ints)
      if (t > 0 && a <= t && Math.abs((100 * a) / t - pct) <= 0.5)
        if (!best || t > best[1]) best = [a, t];
    return best;
  }

  const CODE_RE = /\b[A-Z]{2,4}\d{3,4}[A-Z]?\b/;   // e.g. BCSE203E, BSTS302P
  const codeOf = (txt) => (txt.match(CODE_RE) || [''])[0];
  const intsOf = (txt) => (txt.match(/\b\d+\b/g) || []).map(Number);
  const pctOf  = (txt) => { const m = txt.match(/\b\d{1,3}(?:\.\d+)?\b(?=\s*%?)/g); // last number that is a valid 0-100
    const nums = (m || []).map(Number).filter(n => n <= 100); return nums.length ? nums[nums.length - 1] : null; };

  const readCache  = () => { try { return JSON.parse(sessionStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; } };
  const writeCache = (o) => sessionStorage.setItem(CACHE_KEY, JSON.stringify(o));

  const th = (t) => { const e = document.createElement('th'); e.textContent = t; e.style.verticalAlign = 'middle'; return e; };
  function lookTd(look) {
    const e = document.createElement('td');
    e.textContent = look.text;
    e.style.cssText = `background:${look.bg};color:#fff;font-weight:600;text-align:center;white-space:nowrap;`;
    return e;
  }

  // Already injected into this table? (SPA reloads innerHTML, so mark the row.)
  const done = (row) => row.querySelector('.vtopLook');

  // ---- 1) ATTENDANCE PAGE: parse a,t per course, add Look col, cache -----
  function enhanceAttendance() {
    const cache = readCache();
    let changed = false;
    document.querySelectorAll('#b5-pagewrapper table, #page-wrapper table').forEach((table) => {
      const rows = [...table.rows];
      if (rows.length < 2) return;
      // Heuristic: it's the attendance table if a data row has a code AND a parseable %.
      const sample = rows.find(r => codeOf(r.textContent) && pctOf(r.textContent) !== null && intsOf(r.textContent).length >= 2);
      if (!sample) return;

      rows.forEach((row, i) => {
        if (done(row)) return;
        if (i === 0 || row.querySelector('th')) { const h = th('Look'); h.className = 'vtopLook'; row.appendChild(h); return; }
        const code = codeOf(row.textContent);
        const pct = pctOf(row.textContent);
        const at = code && pct !== null ? findAT(intsOf(row.textContent), pct) : null;
        const cell = at ? lookTd(lookCell(at[0], at[1])) : lookTd({ text: '—', bg: '#bbb' });
        cell.classList.add('vtopLook');
        row.appendChild(cell);
        if (at) { cache[code] = { a: at[0], t: at[1] }; changed = true; }
      });
    });
    if (changed) writeCache(cache);
  }

  // ---- 2) HOME PAGE: inject Look col into the course table from cache ----
  function enhanceHome() {
    const cache = readCache();
    document.querySelectorAll('.courseData table').forEach((table) => {
      [...table.rows].forEach((row, i) => {
        if (done(row)) return;
        if (i === 0 || row.querySelector('th')) { const h = th('Look'); h.className = 'vtopLook'; row.appendChild(h); return; }
        const rec = cache[codeOf(row.textContent)];
        const cell = lookTd(rec ? lookCell(rec.a, rec.t) : { text: 'open Attendance', bg: '#777' });
        cell.classList.add('vtopLook');
        row.appendChild(cell);
      });
    });
  }

  // ---- 3) BIOMETRIC: placeholder until the per-date response is wired -----
  // The Biometric page (academics/common/BiometricInfo) loads its result by a
  // separate POST once you pick a date; that response HTML isn't known yet.
  // TODO: paste a day's biometric result HTML to wire parseBiometric + a column.

  // VTOP is a single-page app: it rewrites #b5-pagewrapper innerHTML on every
  // navigation. Re-run our enhancers whenever the DOM changes.
  const run = () => { try { enhanceAttendance(); enhanceHome(); } catch (e) { console.error('[vtop-helper]', e); } };
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
  run();

  // in-browser self-check (DevTools console only)
  console.assert(canMiss(38, 40) === 10 && needAttend(20, 40) === 40, '[vtop-helper] math');
})();
