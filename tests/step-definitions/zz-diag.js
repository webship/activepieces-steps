'use strict';

// THROWAWAY DIAGNOSTICS (branch diag-rename-dialog-race, never merged). A timeline of the page around the connection
// rename: rename buttons (one per data row) mounted and removed, dialogs added, opened, closed and removed, skeleton
// rows, URL changes, API calls (method, path, status), pointer and click events, focus, visibility. Printed for the
// rename step of each run, passed or failed. No value of a field, no header and no token is read.

const { Before, BeforeStep, AfterStep } = require('@cucumber/cucumber');

function pageProbe() {
  if (window.__diagProbe) return;
  window.__diagProbe = true;
  const log = (...parts) => console.log('[diag]', performance.now().toFixed(0), ...parts);
  const short = (u) => {
    try {
      const url = new URL(u, location.href);
      const q = [...url.searchParams.keys()].join(',');
      return `${url.pathname}${q ? `?{${q}}` : ''}`;
    } catch (e) { return '?'; }
  };
  const name = (el) => {
    if (!el || el.nodeType !== 1) return String(el && el.nodeName);
    if (el.matches('[role="dialog"]')) {
      const title = el.querySelector('h1, h2, h3');
      return `dialog(${title ? title.textContent.trim() : '?'})[state=${el.getAttribute('data-state')}]`;
    }
    const button = el.closest('button, [role="button"], a, [role="menuitem"], input');
    const target = button || el;
    const row = target.closest('tr');
    const rowName = row ? (row.querySelector('td:nth-child(2)') || row).textContent.trim().slice(0, 30) : '';
    const id = target.getAttribute('data-testid') || target.getAttribute('aria-label') || (target.textContent || '').trim().slice(0, 30);
    return `${target.tagName.toLowerCase()}(${id})${rowName ? ` row(${rowName})` : ''}`;
  };
  const WATCH = '[role="dialog"], [data-testid="connection-rename"], #table-loading, [data-testid="data-table-empty-state"]';
  const report = (what, node) => {
    if (!node || node.nodeType !== 1) return;
    const hits = node.matches(WATCH) ? [node] : [];
    hits.push(...node.querySelectorAll(WATCH));
    const counts = new Map();
    for (const h of hits) {
      const label = h.matches('#table-loading') ? 'skeleton-row' : h.matches('[data-testid="data-table-empty-state"]') ? 'empty-state' : name(h);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    for (const [label, n] of counts) log(what, n > 1 ? `${label} x${n}` : label);
  };
  const observe = () => {
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'childList') {
          for (const n of r.addedNodes) report('ADD', n);
          for (const n of r.removedNodes) report('REMOVE', n);
        } else if (r.type === 'attributes' && r.target.nodeType === 1 && r.target.matches('[role="dialog"], [data-testid="connection-rename"]')) {
          log('ATTR', r.attributeName, `${r.oldValue} -> ${r.target.getAttribute(r.attributeName)}`, name(r.target));
        }
      }
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-state', 'disabled', 'aria-hidden'] });
  };
  observe();
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
    document.addEventListener(type, (e) => log('EVENT', type, name(e.target), e.isTrusted ? '' : 'untrusted'), true);
  }
  document.addEventListener('keydown', (e) => log('EVENT keydown', e.key), true);
  document.addEventListener('focusin', (e) => log('FOCUS', name(e.target)), true);
  document.addEventListener('visibilitychange', () => log('VISIBILITY', document.visibilityState));
  window.addEventListener('focus', () => log('WINDOW focus'));
  window.addEventListener('blur', () => log('WINDOW blur'));
  window.addEventListener('popstate', () => log('POPSTATE', short(location.href)));
  for (const k of ['pushState', 'replaceState']) {
    const original = history[k];
    history[k] = function (...args) {
      log(k, short(String(args[2] || '')));
      return original.apply(this, args);
    };
  }
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const label = `${method} ${short(url)}`;
    this.addEventListener('loadstart', () => log('XHR start', label));
    this.addEventListener('loadend', () => log('XHR end', label, this.status));
    return open.call(this, method, url, ...rest);
  };
  const fetchOriginal = window.fetch;
  if (fetchOriginal) {
    window.fetch = function (input, init) {
      const label = `${(init && init.method) || 'GET'} ${short(typeof input === 'string' ? input : (input && input.url) || '')}`;
      log('FETCH start', label);
      return fetchOriginal.apply(this, arguments).then((res) => { log('FETCH end', label, res.status); return res; }, (e) => { log('FETCH error', label); throw e; });
    };
  }
  log('PROBE', short(location.href));
}

Before(async function () {
  this.diagLines = [];
  await this.context.addInitScript(pageProbe);
  this.page.on('console', (msg) => {
    const text = msg.text();
    if (text.startsWith('[diag]')) this.diagLines.push(text.slice(7));
  });
});

BeforeStep(async function (scope) {
  if (!this.page || !this.diagLines) return;
  const text = scope.pickleStep.text;
  await this.page.evaluate((t) => console.log('[diag]', performance.now().toFixed(0), 'STEP START', t), text).catch(() => {});
  this.diagStepFrom = this.diagLines.length;
});

AfterStep(async function (scope) {
  if (!this.page || !this.diagLines) return;
  const text = scope.pickleStep.text;
  await this.page.evaluate((t) => console.log('[diag]', performance.now().toFixed(0), 'STEP END', t), text).catch(() => {});
  if (!/^I rename the connection /.test(text)) return;
  const status = scope.result && scope.result.status;
  const lines = this.diagLines.slice(this.diagStepFrom || 0);
  process.stdout.write(`\n[diag] ===== rename step ${status} (${lines.length} lines) =====\n${lines.map((l) => `[diag] ${l}`).join('\n')}\n[diag] ===== end =====\n`);
});
