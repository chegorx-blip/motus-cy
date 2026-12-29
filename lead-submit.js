/*
 * Motus lead sender. Shared by index.html / coming-soon.html and order.html.
 *
 * WHY THIS FILE EXISTS (15.11.2026): the lead destination address used to be
 * copied into every page, and every page showed "sent" even when the request
 * failed. Now:
 *   - the destination address lives ONLY here (LEAD_URL). To switch CRM,
 *     change the proxy (crm-proxy.gs) and, if its address changes, this one line.
 *   - success is reported only when the request really succeeded;
 *   - bots are filtered by a hidden trap field and a too-fast-submit check.
 *
 * Result statuses of MotusLead.send():
 *   'ok'          server confirmed
 *   'unconfirmed' request left the browser but the answer was unreadable
 *                 (treated as success; to be tightened once readability is tested)
 *   'spam'        trap field filled or form sent too fast: nothing is sent,
 *                 the page should still look successful so bots learn nothing
 *   'fail'        no network, timeout or server said no: show the call/message options
 */
(function () {
  'use strict';

  // Single place with the destination address. Currently the Google Sheets CRM
  // webhook; switch to the proxy (crm-proxy.gs) address after its deployment.
  var LEAD_URL = 'https://script.google.com/macros/s/AKfycbyoEO34xYQYkxFal3Nrw5Go9gf1_vll3JXEhM2flNEMcat8Q6hQjGHAHS6pVBzQNQFnJg/exec';

  var MIN_FILL_MS = 2500;   // faster than this is a robot
  var TIMEOUT_MS = 12000;   // slower than this counts as a failure
  var PAGE_START = Date.now();

  function send(payload, form) {
    var elapsed = Date.now() - PAGE_START;
    var trap = form && form.querySelector('[name="hp_website"]');
    if ((trap && trap.value) || elapsed < MIN_FILL_MS) {
      return Promise.resolve({ status: 'spam' });
    }

    payload.elapsedMs = elapsed;
    delete payload.hp_website;

    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);

    return fetch(LEAD_URL, {
      method: 'POST',
      // text/plain avoids a CORS preflight that Apps Script cannot answer.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      // keepalive lets the request finish even while the page is being closed
      // (used for the "left without sending" message).
      keepalive: true,
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      return r.text().then(function (t) {
        var j = null;
        try { j = JSON.parse(t); } catch (e) { /* non-JSON answer is fine */ }
        if (!r.ok || (j && j.ok === false)) return { status: 'fail' };
        return { status: 'ok' };
      });
    }).catch(function (err) {
      clearTimeout(timer);
      if (navigator.onLine === false || (err && err.name === 'AbortError')) {
        return { status: 'fail' };
      }
      // Browser could not read the answer (cross-origin). The request itself
      // most likely arrived. Do not resend: that would duplicate the lead.
      return { status: 'unconfirmed' };
    });
  }

  window.MotusLead = { send: send };
})();
