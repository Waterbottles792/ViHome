// VTOP "Can I Miss" + Biometric — content script (same logic as the userscript).
(function () {
  'use strict';

  const TARGET = 0.75;                      // 75% attendance rule
  const CACHE_KEY = 'vtopLookCache';        // {CODE: {a, t}} in sessionStorage

  // ---- pure math --------------------------------------------------------
  const canMiss    = (a, t) => Math.floor(a / TARGET - t);          // keep >=75%
  const needAttend = (a, t) => Math.ceil((TARGET * t - a) / (1 - TARGET)); // reach 75%

  function lookCell(a, t) {
    if (!t) return { text: '—', bg: '#bbb' };
    const pct = (100 * a) / t;
    if (pct >= 75) return { text: `Can miss ${canMiss(a, t)}`, bg: '#2e7d32' };      // green
    return { text: `Attend ${needAttend(a, t)}`, bg: pct > 74 ? '#ef6c00' : '#c62828' }; // orange / red
  }

  // Find [attended,total] in a row's integers by matching the shown percentage,
  // so we don't depend on exact column order.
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
  const pctOf  = (txt) => { const m = txt.match(/\b\d{1,3}(?:\.\d+)?\b(?=\s*%?)/g);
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

  const done = (row) => row.querySelector('.vtopLook');

  // ---- 1) ATTENDANCE PAGE: parse a,t per course, add Look col, cache -----
  function enhanceAttendance() {
    const cache = readCache();
    let changed = false;
    document.querySelectorAll('#b5-pagewrapper table, #page-wrapper table').forEach((table) => {
      const rows = [...table.rows];
      if (rows.length < 2) return;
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
  // TODO: paste a day's biometric result HTML to wire parseBiometric + a column.

  const run = () => { try { enhanceAttendance(); enhanceHome(); } catch (e) { console.error('[vtop-helper]', e); } };
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
  run();
})();
