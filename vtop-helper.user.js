// ==UserScript==
// @name         VTOP Home: "Can I Miss" column
// @namespace    vit-chennai-student-helper
// @version      0.4
// @description  Auto-fills a color-coded "Look" (miss/attend to stay >=75%) column on the VTOP home page.
// @match        https://vtopcc.vit.ac.in/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

// VTOP Home: auto-fill a color-coded "Look" (miss/attend to stay >=75%) column.
// Fetches attendance in the background, so no need to open the Attendance page.
(function () {
  'use strict';

  const TARGET = 0.75;

  // ---- attendance math ----
  const canMiss    = (a, t) => Math.floor(a / TARGET - t);
  const needAttend = (a, t) => Math.ceil((TARGET * t - a) / (1 - TARGET));
  function lookCell(a, t) {
    if (a == null || t == null || !t) return { text: '—', bg: '#999' };
    const pct = (100 * a) / t;
    if (pct >= 75) return { text: `Can miss ${canMiss(a, t)}`, bg: '#2e7d32' };
    return { text: `Attend ${needAttend(a, t)}`, bg: pct > 74 ? '#ef6c00' : '#c62828' };
  }

  // ---- parsers (node-tested) ----
  const codeOf   = (s) => (s.match(/\b[A-Z]{2,4}\d{3,4}[A-Z]?\b/) || [''])[0];
  const typeOf   = (s) => (s.match(/'([A-Z]+)'\s*\)/) || ['', ''])[1];
  const num      = (s) => { s = (s || '').trim(); return s === '-' || s === '' ? null : parseInt(s, 10); };
  const cellType = (row) => { for (const td of row.querySelectorAll('td')) { const t = td.textContent.trim(); if (/^(ELA|ETH|TH|LO|SS)$/.test(t)) return t; } return ''; };

  // ---- request helper (rides your logged-in session) ----
  const csrf   = () => (document.querySelector('input[name="_csrf"]') || {}).value || '';
  const authId = () => (document.querySelector('#authorizedIDX') || {}).value || '';
  async function post(path, extra) {
    const body = new URLSearchParams({ ...extra, _csrf: csrf(), authorizedID: authId(), x: new Date().toUTCString() });
    const res = await fetch('/vtop/' + path, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
      body,
    });
    return new DOMParser().parseFromString(await res.text(), 'text/html');
  }

  // ---- data loads ----
  async function getSemester() {
    const doc = await post('academics/common/StudentAttendance', { verifyMenu: true, nocache: Date.now() });
    const opt = [...doc.querySelectorAll('select option')].find(o => /^[A-Z]{2}\d{6,}$/.test(o.value));
    return opt ? opt.value : null;
  }

  async function getAttendance(sem) {
    const doc = await post('processViewStudentAttendance', { semesterSubId: sem });
    const map = {};
    doc.querySelectorAll('#AttendanceDetailDataTable tbody tr').forEach((tr) => {
      const td = tr.querySelectorAll('td');
      if (td.length < 8) return;
      const code = codeOf(td[2].textContent);
      const type = typeOf((tr.querySelector('a[onclick]') || {}).getAttribute?.('onclick') || '');
      if (!code || !type) return;
      map[code + '|' + type] = { a: num(td[5].textContent), t: num(td[6].textContent) };
    });
    return map;
  }

  let dataPromise = null;
  function ensureData() {
    if (!dataPromise) dataPromise = (async () => {
      const sem = await getSemester();
      return sem ? getAttendance(sem) : {};
    })().catch((e) => { console.error('[vtop-helper]', e); return {}; });
    return dataPromise;
  }

  // ---- render into the home course table ----
  const thEl = (t) => { const e = document.createElement('th'); e.textContent = t; e.className = 'vtopX'; e.style.verticalAlign = 'middle'; return e; };
  function lookTd(look) { const e = document.createElement('td'); e.className = 'vtopX'; e.textContent = look.text; e.style.cssText = `background:${look.bg};color:#fff;font-weight:600;text-align:center;white-space:nowrap;`; return e; }

  function render(att) {
    document.querySelectorAll('.courseData table').forEach((table) => {
      [...table.rows].forEach((row) => {
        if (row.querySelector('.vtopX')) return;
        if (!row.querySelector('td')) { row.appendChild(thEl('Look')); return; } // header = no <td>
        const rec = att[codeOf(row.textContent) + '|' + cellType(row)] || {};
        row.appendChild(lookTd(lookCell(rec.a, rec.t)));
      });
    });
  }

  function tryRun() {
    const table = document.querySelector('.courseData table');
    if (!table || !table.querySelector('td')) return;   // wait for the course list to load; also limits us to the home page
    ensureData().then(render);
  }

  new MutationObserver(tryRun).observe(document.body, { childList: true, subtree: true });
  tryRun();
})();
