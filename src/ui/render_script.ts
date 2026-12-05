import type { RequestProfile } from '../types.js'
import { DEBUGBAR_STYLES } from './styles.js'

function escapeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

/**
 * Generates the self-contained Shadow DOM Debugbar snippet injected into HTML responses.
 */
export function renderDebugbarHtml(
  profile: RequestProfile,
  routePrefix: string,
  standalone = false
): string {
  const safeProfileJson = escapeJsonForScript(profile)
  const safeStyles = escapeJsonForScript(DEBUGBAR_STYLES)
  const safePrefix = escapeJsonForScript(routePrefix)
  const safeStandalone = standalone ? 'true' : 'false'

  return `
<!-- AdonisJS Debugbar -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
<adonis-debugbar id="__adonis_debugbar__"></adonis-debugbar>
<script>
(function() {
  if (window.__ADONIS_DEBUGBAR_INIT__) return;
  window.__ADONIS_DEBUGBAR_INIT__ = true;

  const INITIAL_PROFILE = ${safeProfileJson};
  const STYLES = ${safeStyles};
  const ROUTE_PREFIX = ${safePrefix};
  const STANDALONE = ${safeStandalone};

  class AdonisDebugbarElement extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      let savedTheme = 'dark';
      try { savedTheme = localStorage.getItem('adonis-debugbar-theme') || 'dark'; } catch {}
      this.state = {
        open: STANDALONE,
        collapsed: false,
        theme: savedTheme === 'light' ? 'light' : 'dark',
        activeTab: INITIAL_PROFILE.exception
          ? 'exception'
          : (INITIAL_PROFILE.validation && INITIAL_PROFILE.validation.count > 0 ? 'validation' : 'overview'),
        profile: INITIAL_PROFILE,
        history: [],
        sqlFilter: 'all',
        sqlSearch: '',
        sqlExplains: {},
        liveConnected: false,
        logLevel: 'all',
        logSearch: '',
        routeSearch: '',
        drawerHeight: STANDALONE ? Math.max(460, window.innerHeight - 86) : 460
      };
      this.setAttribute('data-theme', this.state.theme);
    }

    toggleTheme() {
      this.state.theme = this.state.theme === 'dark' ? 'light' : 'dark';
      this.setAttribute('data-theme', this.state.theme);
      try { localStorage.setItem('adonis-debugbar-theme', this.state.theme); } catch {}
      this.render();
    }

    getCsrfToken() {
      const match = document.cookie.match(/(?:^|;\\s*)XSRF-TOKEN=([^;]+)/);
      return match ? decodeURIComponent(match[1]) : '';
    }

    connectedCallback() {
      this.render();
      this.refreshHistory(false);
      this.hookFetch();
      this.hookKeyboard();
      this.connectStream();
    }

    disconnectedCallback() {
      if (this._onKeyDown) {
        window.removeEventListener('keydown', this._onKeyDown);
      }
      if (this._eventSource) {
        this._eventSource.close();
        this._eventSource = null;
      }
    }

    connectStream() {
      if (typeof EventSource === 'undefined') return;
      try {
        const es = new EventSource(ROUTE_PREFIX + '/api/stream');
        this._eventSource = es;
        es.onopen = () => {
          this.state.liveConnected = true;
          this.renderIfIdle();
        };
        es.addEventListener('request', (evt) => {
          try {
            const summary = JSON.parse(evt.data);
            if (!summary || !summary.id) return;
            this.state.history = [
              summary,
              ...this.state.history.filter((h) => h.id !== summary.id),
            ].slice(0, 100);
            this.renderIfIdle();
          } catch {}
        });
        es.onerror = () => {
          this.state.liveConnected = false;
        };
      } catch {}
    }

    renderIfIdle() {
      const activeEl = this.shadowRoot && this.shadowRoot.activeElement;
      const tag = activeEl && activeEl.tagName ? activeEl.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      this.render();
    }

    hookKeyboard() {
      this._onKeyDown = (e) => {
        const pathTarget = typeof e.composedPath === 'function' ? e.composedPath()[0] : null;
        const activeEl =
          (this.shadowRoot && this.shadowRoot.activeElement) ||
          pathTarget ||
          document.activeElement;
        const tag = activeEl && activeEl.tagName ? activeEl.tagName.toLowerCase() : '';
        const isTyping =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(activeEl && activeEl.isContentEditable);

        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          this.state.collapsed = false;
          this.state.open = !this.state.open;
          this.render();
          return;
        }

        if (e.key === 'Escape' && this.state.open) {
          e.preventDefault();
          this.state.open = false;
          this.render();
          return;
        }

        if (!this.state.open || isTyping) return;

        const tabs = this.getTabs(this.state.profile);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const idx = tabs.findIndex(t => t.id === this.state.activeTab);
          const dir = e.key === 'ArrowRight' ? 1 : -1;
          const next = tabs[(idx + dir + tabs.length) % tabs.length];
          if (next) {
            this.state.activeTab = next.id;
            this.render();
          }
          return;
        }

        if (e.key >= '1' && e.key <= '9') {
          const tab = tabs[Number(e.key) - 1];
          if (tab) {
            e.preventDefault();
            this.state.activeTab = tab.id;
            this.render();
          }
          return;
        }

        if (e.key === '/') {
          const searchInput = this.shadowRoot.querySelector('input.adb-input');
          if (searchInput) {
            e.preventDefault();
            searchInput.focus();
          }
          return;
        }

        if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          this.toggleTheme();
        }
      };
      window.addEventListener('keydown', this._onKeyDown);
    }

    async refreshHistory(loadLatest = false) {
      try {
        const res = await fetch(ROUTE_PREFIX + '/api/requests', { credentials: 'same-origin' });
        if (res.ok) {
          const data = await res.json();
          this.state.history = Array.isArray(data.requests) ? data.requests : [];
          if (loadLatest && this.state.history.length > 0) {
            await this.loadProfile(this.state.history[0].id);
            return;
          }
          this.render();
        }
      } catch {}
    }

    async loadProfile(id) {
      try {
        const res = await fetch(ROUTE_PREFIX + '/api/requests/' + encodeURIComponent(id), { credentials: 'same-origin' });
        if (res.ok) {
          this.state.profile = await res.json();
          this.render();
        }
      } catch {}
    }

    async clearHistory() {
      try {
        const headers = {};
        const csrf = this.getCsrfToken();
        if (csrf) headers['X-XSRF-TOKEN'] = csrf;
        let res = await fetch(ROUTE_PREFIX + '/api/requests', {
          method: 'DELETE',
          headers,
          credentials: 'same-origin',
        });
        if (!res.ok) {
          res = await fetch(ROUTE_PREFIX + '/api/clear', { credentials: 'same-origin' });
        }
        if (res.ok) {
          this.state.history = [];
          this.render();
        }
      } catch {}
    }

    hookFetch() {
      const origFetch = window.fetch;
      const self = this;
      window.fetch = async function(...args) {
        const res = await origFetch.apply(this, args);
        const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
        if (!url.includes(ROUTE_PREFIX) && res.headers.has('x-debugbar-id')) {
          setTimeout(() => self.refreshHistory(), 120);
        }
        return res;
      };
    }

    statusTone(code) {
      if (code >= 500) return 'red';
      if (code >= 400) return 'amber';
      if (code >= 300) return 'cyan';
      return 'green';
    }

    esc(val) {
      return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    highlightSql(sql) {
      let s = this.esc(sql);
      const kws = ['SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON', 'GROUP BY', 'ORDER BY', 'LIMIT', 'OFFSET', 'AS', 'AND', 'OR', 'IN', 'IS', 'NULL', 'NOT', 'RETURNING', 'BEGIN', 'COMMIT', 'ROLLBACK'];
      const re = new RegExp('\\\\b(' + kws.join('|') + ')\\\\b', 'gi');
      s = s.replace(re, '<span class="adb-sql-kw">$1</span>');
      s = s.replace(/('[^']*')/g, '<span class="adb-sql-str">$1</span>');
      s = s.replace(/\\b(\\d+)\\b/g, '<span class="adb-sql-num">$1</span>');
      return s;
    }

    formatBytes(bytes) {
      if (!bytes && bytes !== 0) return '-';
      const mb = bytes / (1024 * 1024);
      return mb >= 1 ? mb.toFixed(1) + ' MB' : Math.round(bytes / 1024) + ' KB';
    }

    renderKvTable(obj, emptyMsg = 'No data') {
      const entries = obj && typeof obj === 'object' ? Object.entries(obj) : [];
      if (!entries.length) return '<div class="adb-empty">' + this.esc(emptyMsg) + '</div>';
      return '<table class="adb-table"><tbody>' + entries.map(([k, v]) => {
        const display = typeof v === 'object' && v !== null
          ? '<pre class="adb-pre">' + this.esc(JSON.stringify(v, null, 2)) + '</pre>'
          : this.esc(String(v));
        return '<tr><td class="adb-kv-key">' + this.esc(k) + '</td><td class="adb-kv-val">' + display + '</td></tr>';
      }).join('') + '</tbody></table>';
    }

    renderOverview(p) {
      const tone = this.statusTone(p.statusCode);
      return \`
        <div class="adb-grid">
          <div class="adb-card">
            <div class="adb-card-label">Request</div>
            <div class="adb-card-value"><span class="adb-badge adb-badge-\${tone}">\${this.esc(p.method)} \${p.statusCode}</span></div>
          </div>
          <div class="adb-card">
            <div class="adb-card-label">Duration</div>
            <div class="adb-card-value">\${p.durationMs} ms</div>
          </div>
          <div class="adb-card">
            <div class="adb-card-label">SQL Queries</div>
            <div class="adb-card-value">\${p.sql.queries.length} <span style="font-size:11px;color:var(--adb-text-muted)">(\${p.sql.totalDurationMs} ms)</span></div>
          </div>
          <div class="adb-card">
            <div class="adb-card-label">Heap Memory</div>
            <div class="adb-card-value">\${this.formatBytes(p.memory.heapUsed)}</div>
          </div>
        </div>
        <div class="adb-section">
          <div class="adb-section-title">Route &amp; Runtime</div>
          \${this.renderKvTable({
            URL: p.url,
            Route: p.routePattern || '(unmatched)',
            'Route Name': p.routeName || '-',
            Controller: p.controller || '-',
            'Client IP': p.ip || '-',
            'Content-Type': p.contentType || '-',
            'Node.js': p.app.nodeVersion + ' (' + p.app.platform + ')',
            Environment: p.app.env
          })}
        </div>
        <div class="adb-section"><div class="adb-section-title">Query Parameters</div>\${this.renderKvTable(p.request.query, 'No query parameters')}</div>
        <div class="adb-section"><div class="adb-section-title">Route Parameters</div>\${this.renderKvTable(p.request.params, 'No route parameters')}</div>
        <div class="adb-section"><div class="adb-section-title">Request Body</div>\${p.request.body !== undefined ? '<pre class="adb-pre">' + this.esc(JSON.stringify(p.request.body, null, 2)) + '</pre>' : '<div class="adb-empty">Empty body</div>'}</div>
        <div class="adb-section"><div class="adb-section-title">Request Headers</div>\${this.renderKvTable(p.request.headers)}</div>
        <div class="adb-section"><div class="adb-section-title">Response Headers</div>\${this.renderKvTable(p.response.headers)}</div>
      \`;
    }

    interpolateSql(sql, bindings) {
      if (!Array.isArray(bindings) || !bindings.length) return sql;
      const fmt = (v) => {
        if (v === null || v === undefined) return 'NULL';
        if (typeof v === 'number') return String(v);
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (typeof v === 'object') return "'" + JSON.stringify(v).replace(/'/g, "''") + "'";
        return "'" + String(v).replace(/'/g, "''") + "'";
      };
      if (/\\$\\d+/.test(sql)) {
        return sql.replace(/\\$(\\d+)/g, (m, n) => {
          const idx = Number(n) - 1;
          return idx >= 0 && idx < bindings.length ? fmt(bindings[idx]) : m;
        });
      }
      let i = 0;
      return sql.replace(/\\?/g, () => (i < bindings.length ? fmt(bindings[i++]) : '?'));
    }

    async explainQuery(requestId, queryId) {
      this.state.sqlExplains[queryId] = { loading: true };
      this.render();
      try {
        const res = await fetch(
          ROUTE_PREFIX + '/api/explain?requestId=' + encodeURIComponent(requestId) + '&queryId=' + encodeURIComponent(queryId),
          { credentials: 'same-origin' }
        );
        const data = await res.json();
        this.state.sqlExplains[queryId] = res.ok
          ? { plan: data.plan }
          : { error: data.error || 'Explain failed' };
      } catch (err) {
        this.state.sqlExplains[queryId] = { error: String(err) };
      }
      this.render();
    }

    renderSqlResults(p) {
      const queries = p.sql.queries.filter(q => {
        if (this.state.sqlFilter === 'slow' && !q.isSlow) return false;
        if (this.state.sqlFilter === 'dup' && !q.isDuplicate) return false;
        if (this.state.sqlSearch && !q.sql.toLowerCase().includes(this.state.sqlSearch.toLowerCase())) return false;
        return true;
      });
      return queries.length ? queries.map((q, idx) => {
        const isSelect = /^\\s*select\\b/i.test(q.sql);
        const hasBindings = Array.isArray(q.bindings) && q.bindings.length > 0;
        const interpolated = hasBindings ? this.interpolateSql(q.sql, q.bindings) : q.sql;
        const explainState = this.state.sqlExplains[q.id];
        return \`
        <div class="adb-sql-card \${q.isSlow ? 'slow' : ''} \${q.isDuplicate ? 'dup' : ''}">
          <div class="adb-sql-meta">
            <div style="display:flex;align-items:center;gap:6px">
              <span class="adb-badge adb-badge-indigo">#\${idx + 1}</span>
              <span class="adb-badge adb-badge-cyan">\${this.esc(q.connection)}</span>
              \${q.model ? '<span class="adb-badge adb-badge-muted">' + this.esc(q.model) + '</span>' : ''}
              \${q.isSlow ? '<span class="adb-badge adb-badge-amber">SLOW</span>' : ''}
              \${q.isDuplicate ? '<span class="adb-badge adb-badge-red">DUP ×' + (q.duplicateCount || 2) + '</span>' : ''}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span style="color:var(--adb-text-muted)">\${q.durationMs} ms</span>
              <button class="adb-btn" data-copy-sql="\${this.esc(q.sql)}">Copy SQL</button>
              \${hasBindings ? '<button class="adb-btn" data-copy-sql="' + this.esc(interpolated) + '">Copy w/ Bindings</button>' : ''}
              \${isSelect ? '<button class="adb-btn" data-explain-id="' + this.esc(q.id) + '">Explain</button>' : ''}
            </div>
          </div>
          <div class="adb-sql-code">\${this.highlightSql(q.sql)}</div>
          \${q.caller ? '<div style="margin-top:5px;font-size:11px;color:var(--adb-text-dim)">Caller: <code>' + this.esc(q.caller) + '</code></div>' : ''}
          \${hasBindings ? '<div style="margin-top:6px;font-size:11px;color:var(--adb-text-muted)">Bindings: <code>' + this.esc(JSON.stringify(q.bindings)) + '</code></div>' : ''}
          \${explainState ? (
            explainState.loading
              ? '<div style="margin-top:8px;font-size:11px;color:var(--adb-text-muted)">Running EXPLAIN...</div>'
              : explainState.error
                ? '<div style="margin-top:8px;font-size:11px;color:var(--adb-red)">EXPLAIN Error: ' + this.esc(explainState.error) + '</div>'
                : '<div style="margin-top:8px"><div style="font-size:10.5px;color:var(--adb-indigo-light);margin-bottom:4px">EXPLAIN PLAN</div><pre class="adb-pre">' + this.esc(JSON.stringify(explainState.plan, null, 2)) + '</pre></div>'
          ) : ''}
        </div>
      \`;
      }).join('') : '<div class="adb-empty">No SQL queries captured for this request.</div>';
    }

    renderSql(p) {
      return \`
        <div class="adb-toolbar">
          <button class="adb-btn" data-sql-filter="all">All (\${p.sql.queries.length})</button>
          <button class="adb-btn" data-sql-filter="slow">Slow (\${p.sql.slowCount})</button>
          <button class="adb-btn" data-sql-filter="dup">Duplicates / N+1 (\${p.sql.duplicateCount})</button>
          <input class="adb-input" data-sql-search placeholder="Filter SQL..." value="\${this.esc(this.state.sqlSearch)}" style="min-width:220px" />
        </div>
        <div data-sql-results>\${this.renderSqlResults(p)}</div>
      \`;
    }

    renderTimeline(p) {
      const total = Math.max(p.durationMs, 1);
      if (!p.timeline.length) return '<div class="adb-empty">No timeline spans recorded. Use <code>debugbar.startMeasure()</code> or run SQL queries.</div>';
      return '<div class="adb-section"><div class="adb-section-title"><span>Request Waterfall</span><span>' + total + ' ms total</span></div>' +
        p.timeline.map(span => {
          const left = Math.min(100, (span.startOffsetMs / total) * 100);
          const width = Math.max(1, Math.min(100 - left, (span.durationMs / total) * 100));
          return \`
            <div class="adb-tl-row">
              <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="\${this.esc(span.label)}">\${this.esc(span.label)}</div>
              <div class="adb-tl-track"><div class="adb-tl-bar \${this.esc(span.category)}" style="left:\${left}%;width:\${width}%"></div></div>
              <div style="text-align:right;color:var(--adb-text-muted)">\${span.durationMs} ms</div>
            </div>
          \`;
        }).join('') + '</div>';
    }

    renderAuth(p) {
      if (!p.auth.available) {
        return '<div class="adb-empty">@adonisjs/auth is not active on this request context.</div>';
      }
      return \`
        <div class="adb-section">
          <div class="adb-section-title">Authentication</div>
          \${this.renderKvTable({
            Authenticated: p.auth.authenticated ? 'Yes' : 'No (Guest)',
            Guard: p.auth.guard || 'default'
          })}
        </div>
        <div class="adb-section">
          <div class="adb-section-title">Authenticated User</div>
          \${p.auth.user ? '<pre class="adb-pre">' + this.esc(JSON.stringify(p.auth.user, null, 2)) + '</pre>' : '<div class="adb-empty">Guest user</div>'}
        </div>
      \`;
    }

    renderSession(p) {
      return \`
        <div class="adb-section">
          <div class="adb-section-title">Session Metadata</div>
          \${this.renderKvTable({
            Available: p.session.available ? 'Yes' : 'No',
            'Session ID': p.session.id || '-',
            Driver: p.session.driver || '-'
          })}
        </div>
        <div class="adb-section"><div class="adb-section-title">Session Data</div>\${this.renderKvTable(p.session.values, 'Empty session')}</div>
        <div class="adb-section"><div class="adb-section-title">Flash Messages</div>\${this.renderKvTable(p.session.flashMessages, 'No flash messages')}</div>
        <div class="adb-section"><div class="adb-section-title">Cookies</div>\${this.renderKvTable(p.session.cookies, 'No cookies')}</div>
      \`;
    }

    renderLogResults(p) {
      const logs = p.logs.filter(l => {
        if (this.state.logLevel !== 'all' && l.level !== this.state.logLevel) return false;
        if (this.state.logSearch && !l.message.toLowerCase().includes(this.state.logSearch.toLowerCase())) return false;
        return true;
      });
      return logs.length ? '<div class="adb-section"><table class="adb-table"><thead><tr><th>Level</th><th>Message</th><th>Context</th></tr></thead><tbody>' + logs.map(l => {
        const badge = l.level === 'error' || l.level === 'fatal' ? 'red' : l.level === 'warn' ? 'amber' : l.level === 'info' ? 'cyan' : 'muted';
        return '<tr><td><span class="adb-badge adb-badge-' + badge + '">' + this.esc(l.level.toUpperCase()) + '</span></td><td>' + this.esc(l.message) + '</td><td>' + (l.context ? '<pre class="adb-pre">' + this.esc(JSON.stringify(l.context, null, 2)) + '</pre>' : '-') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="adb-empty">No logs recorded for this request.</div>';
    }

    renderLogs(p) {
      return \`
        <div class="adb-toolbar">
          <select class="adb-select" data-log-level>
            <option value="all" \${this.state.logLevel === 'all' ? 'selected' : ''}>All Levels</option>
            <option value="debug" \${this.state.logLevel === 'debug' ? 'selected' : ''}>Debug</option>
            <option value="info" \${this.state.logLevel === 'info' ? 'selected' : ''}>Info</option>
            <option value="warn" \${this.state.logLevel === 'warn' ? 'selected' : ''}>Warn</option>
            <option value="error" \${this.state.logLevel === 'error' ? 'selected' : ''}>Error</option>
          </select>
          <input class="adb-input" data-log-search placeholder="Filter logs..." value="\${this.esc(this.state.logSearch)}" style="min-width:220px" />
        </div>
        <div data-log-results>\${this.renderLogResults(p)}</div>
      \`;
    }

    renderRouteResults(p) {
      const q = this.state.routeSearch.toLowerCase();
      const routes = p.routes.filter(r => !q || r.pattern.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q) || r.handler.toLowerCase().includes(q));
      return routes.length ? '<div class="adb-section"><table class="adb-table"><thead><tr><th>Methods</th><th>Pattern</th><th>Name</th><th>Handler</th></tr></thead><tbody>' + routes.map(r => \`
        <tr class="\${r.isCurrent ? 'adb-row-highlight' : ''}">
          <td>\${r.methods.map(m => '<span class="adb-badge adb-badge-indigo" style="margin-right:3px">' + this.esc(m) + '</span>').join('')}</td>
          <td>\${this.esc(r.pattern)} \${r.isCurrent ? '<span class="adb-badge adb-badge-green">CURRENT</span>' : ''}</td>
          <td>\${this.esc(r.name || '-')}</td>
          <td style="color:var(--adb-text-muted)">\${this.esc(r.handler)}</td>
        </tr>
      \`).join('') + '</tbody></table></div>' : '<div class="adb-empty">No matching routes.</div>';
    }

    renderRoutes(p) {
      return \`
        <div class="adb-toolbar">
          <input class="adb-input" data-route-search placeholder="Search routes (pattern, name, handler)..." value="\${this.esc(this.state.routeSearch)}" style="min-width:280px" />
          <span style="color:var(--adb-text-muted)">\${p.routes.length} routes</span>
        </div>
        <div data-route-results>\${this.renderRouteResults(p)}</div>
      \`;
    }

    renderEvents(p) {
      if (!p.events.length) return '<div class="adb-empty">No events recorded for this request.</div>';
      return '<div class="adb-section"><table class="adb-table"><thead><tr><th>Offset</th><th>Event</th><th>Payload</th></tr></thead><tbody>' +
        p.events.map(e => '<tr><td>+' + e.offsetMs + ' ms</td><td><span class="adb-badge adb-badge-indigo">' + this.esc(e.name) + '</span></td><td>' + (e.payload !== undefined ? '<pre class="adb-pre">' + this.esc(JSON.stringify(e.payload, null, 2)) + '</pre>' : '-') + '</td></tr>').join('') +
        '</tbody></table></div>';
    }

    renderViews(p) {
      const all = p.views || [];
      if (!all.length) {
        return '<div class="adb-empty">No Edge or Inertia views rendered during this request.</div>';
      }
      const mainViews = all.filter(v => !v.kind || v.kind === 'view');
      const layouts = all.filter(v => v.kind === 'layout');
      const components = all.filter(v => v.kind === 'component');
      const partials = all.filter(v => v.kind === 'partial' || v.kind === 'template');

      const kindBadge = (k) => {
        if (k === 'layout') return 'cyan';
        if (k === 'component') return 'green';
        if (k === 'partial') return 'amber';
        return 'indigo';
      };

      return \`
        <div class="adb-grid">
          <div class="adb-card"><div class="adb-card-label">Views</div><div class="adb-card-value">\${mainViews.length}</div></div>
          <div class="adb-card"><div class="adb-card-label">Layouts</div><div class="adb-card-value">\${layouts.length}</div></div>
          <div class="adb-card"><div class="adb-card-label">Components</div><div class="adb-card-value">\${components.length}</div></div>
          <div class="adb-card"><div class="adb-card-label">Partials / Includes</div><div class="adb-card-value">\${partials.length}</div></div>
        </div>
        \${all.length ? \`
          <div class="adb-section">
            <div class="adb-section-title">Loaded Templates, Layouts &amp; Components</div>
            <table class="adb-table">
              <thead><tr><th>Kind</th><th>Engine</th><th>Template</th><th>Duration</th><th>Resolved Path</th></tr></thead>
              <tbody>
                \${all.map(v => \`
                  <tr>
                    <td><span class="adb-badge adb-badge-\${kindBadge(v.kind || 'view')}">\${this.esc((v.kind || 'view').toUpperCase())}</span></td>
                    <td><span class="adb-badge adb-badge-muted">\${this.esc(v.engine.toUpperCase())}</span></td>
                    <td class="adb-kv-key">\${this.esc(v.template)}</td>
                    <td>\${v.durationMs} ms</td>
                    <td style="color:var(--adb-text-dim)">\${this.esc(v.resolvedPath || '-')}</td>
                  </tr>
                \`).join('')}
              </tbody>
            </table>
          </div>
        \` : ''}
        \${mainViews.filter(v => v.data).map((v, idx) => \`
          <div class="adb-section">
            <div class="adb-section-title">
              <span>View State #\${idx + 1}: \${this.esc(v.template)}</span>
              <span style="color:var(--adb-text-muted)">\${v.durationMs} ms</span>
            </div>
            <pre class="adb-pre">\${this.esc(JSON.stringify(v.data, null, 2))}</pre>
          </div>
        \`).join('')}
      \`;
    }

    renderMails(p) {
      const mails = p.mails || [];
      if (!mails.length) {
        return '<div class="adb-empty">No emails sent during this request.</div>';
      }
      return mails.map((m, idx) => \`
        <div class="adb-section">
          <div class="adb-section-title">
            <div style="display:flex;align-items:center;gap:6px">
              <span class="adb-badge adb-badge-indigo">#\${idx + 1}</span>
              <span class="adb-badge adb-badge-\${m.status === 'sent' ? 'green' : 'amber'}">\${this.esc(m.status.toUpperCase())}</span>
              <span>\${this.esc(m.subject)}</span>
            </div>
            <span style="color:var(--adb-text-muted)">\${this.esc(m.mailer || 'default')}</span>
          </div>
          \${this.renderKvTable({
            From: m.from || '-',
            To: (m.to || []).join(', ') || '-',
            Subject: m.subject
          })}
          \${m.text ? '<pre class="adb-pre">' + this.esc(m.text) + '</pre>' : ''}
        </div>
      \`).join('');
    }

    renderCacheDrive(p) {
      const cache = p.cache || [];
      const drive = p.drive || [];
      if (!cache.length && !drive.length) {
        return '<div class="adb-empty">No Cache, Redis, or Drive operations recorded for this request.</div>';
      }
      const hits = cache.filter(c => c.operation === 'hit').length;
      const misses = cache.filter(c => c.operation === 'miss').length;
      const hitRatio = (hits + misses) > 0 ? Math.round((hits / (hits + misses)) * 100) + '%' : '-';
      const opBadge = (op) => {
        if (op === 'hit' || op === 'get') return 'green';
        if (op === 'miss') return 'amber';
        if (op === 'delete' || op === 'clear') return 'red';
        return 'cyan';
      };
      return \`
        <div class="adb-grid">
          <div class="adb-card"><div class="adb-card-label">Cache Hits</div><div class="adb-card-value">\${hits}</div></div>
          <div class="adb-card"><div class="adb-card-label">Cache Misses</div><div class="adb-card-value">\${misses}</div></div>
          <div class="adb-card"><div class="adb-card-label">Hit Ratio</div><div class="adb-card-value">\${hitRatio}</div></div>
          <div class="adb-card"><div class="adb-card-label">Drive Ops</div><div class="adb-card-value">\${drive.length}</div></div>
        </div>
        \${cache.length ? \`
          <div class="adb-section">
            <div class="adb-section-title">Cache &amp; Redis Operations (\${cache.length})</div>
            <table class="adb-table">
              <thead><tr><th>Driver</th><th>Op</th><th>Key / Command</th><th>Store</th><th>Duration</th></tr></thead>
              <tbody>
                \${cache.map(c => \`
                  <tr>
                    <td><span class="adb-badge adb-badge-indigo">\${this.esc(c.driver.toUpperCase())}</span></td>
                    <td><span class="adb-badge adb-badge-\${opBadge(c.operation)}">\${this.esc(c.operation.toUpperCase())}</span></td>
                    <td class="adb-kv-key">\${this.esc(c.key)}</td>
                    <td>\${this.esc(c.store || '-')}</td>
                    <td>\${c.durationMs !== undefined ? c.durationMs + ' ms' : '-'}</td>
                  </tr>
                \`).join('')}
              </tbody>
            </table>
          </div>
        \` : ''}
        \${drive.length ? \`
          <div class="adb-section">
            <div class="adb-section-title">Drive Operations (\${drive.length})</div>
            <table class="adb-table">
              <thead><tr><th>Disk</th><th>Op</th><th>Key</th><th>Size</th><th>Duration</th></tr></thead>
              <tbody>
                \${drive.map(d => \`
                  <tr>
                    <td><span class="adb-badge adb-badge-indigo">\${this.esc(d.disk)}</span></td>
                    <td><span class="adb-badge adb-badge-\${opBadge(d.operation)}">\${this.esc(d.operation.toUpperCase())}</span></td>
                    <td class="adb-kv-key">\${this.esc(d.key)}</td>
                    <td>\${d.sizeBytes !== undefined ? this.formatBytes(d.sizeBytes) : '-'}</td>
                    <td>\${d.durationMs !== undefined ? d.durationMs + ' ms' : '-'}</td>
                  </tr>
                \`).join('')}
              </tbody>
            </table>
          </div>
        \` : ''}
      \`;
    }

    renderValidation(p) {
      const v = p.validation || { count: 0, source: 'none', errors: [] };
      if (!v.errors.length) {
        return '<div class="adb-empty">No validation errors recorded for this request.</div>';
      }
      return \`
        <div class="adb-section">
          <div class="adb-section-title">
            <span>Validation Errors (\${v.count})</span>
            <span class="adb-badge adb-badge-amber">Source: \${this.esc(v.source)}</span>
          </div>
          <table class="adb-table">
            <thead><tr><th>Field</th><th>Rule</th><th>Message</th></tr></thead>
            <tbody>
              \${v.errors.map(err => \`
                <tr>
                  <td class="adb-kv-key">\${this.esc(err.field)}</td>
                  <td>\${err.rule ? '<span class="adb-badge adb-badge-indigo">' + this.esc(err.rule) + '</span>' : '-'}</td>
                  <td><span class="adb-badge adb-badge-red">\${this.esc(err.message)}</span></td>
                </tr>
              \`).join('')}
            </tbody>
          </table>
        </div>
      \`;
    }

    renderException(p) {
      if (!p.exception) return '<div class="adb-empty">No exceptions thrown during this request.</div>';
      return \`
        <div class="adb-section">
          <div class="adb-section-title" style="color:var(--adb-red)">\${this.esc(p.exception.name)}: \${this.esc(p.exception.message)}</div>
          \${p.exception.stack ? '<pre class="adb-pre">' + this.esc(p.exception.stack) + '</pre>' : ''}
        </div>
      \`;
    }

    renderTabBody(p) {
      switch (this.state.activeTab) {
        case 'sql': return this.renderSql(p);
        case 'timeline': return this.renderTimeline(p);
        case 'auth': return this.renderAuth(p);
        case 'session': return this.renderSession(p);
        case 'logs': return this.renderLogs(p);
        case 'routes': return this.renderRoutes(p);
        case 'events': return this.renderEvents(p);
        case 'cache': return this.renderCacheDrive(p);
        case 'views': return this.renderViews(p);
        case 'mails': return this.renderMails(p);
        case 'validation': return this.renderValidation(p);
        case 'exception': return this.renderException(p);
        default: return this.renderOverview(p);
      }
    }

    getTabs(p) {
      const valCount = (p.validation && p.validation.count) || 0;
      const viewCount = (p.views && p.views.length) || 0;
      const mailCount = (p.mails && p.mails.length) || 0;
      const cacheCount = ((p.cache && p.cache.length) || 0) + ((p.drive && p.drive.length) || 0);
      const tabs = [
        { id: 'overview', label: 'Overview' },
        { id: 'sql', label: 'SQL (' + p.sql.queries.length + ')' },
        { id: 'views', label: 'Edge (' + viewCount + ')' },
        { id: 'validation', label: 'Validation' + (valCount ? ' (' + valCount + ')' : '') },
        { id: 'timeline', label: 'Timeline' },
        { id: 'auth', label: 'Auth' },
        { id: 'session', label: 'Session' },
        { id: 'logs', label: 'Logs (' + p.logs.length + ')' },
        { id: 'routes', label: 'Routes (' + p.routes.length + ')' },
        { id: 'events', label: 'Events (' + p.events.length + ')' },
        { id: 'cache', label: 'Cache (' + cacheCount + ')' },
      ];
      if (mailCount) tabs.push({ id: 'mails', label: 'Mail (' + mailCount + ')' });
      if (p.exception) tabs.unshift({ id: 'exception', label: 'Exception!' });
      return tabs;
    }

    render() {
      const p = this.state.profile;
      const tone = this.statusTone(p.statusCode);
      const authLabel = p.auth.available ? (p.auth.authenticated ? (p.auth.user?.email || p.auth.user?.id || 'Auth') : 'Guest') : 'No Auth';
      const valCount = (p.validation && p.validation.count) || 0;
      const tabs = this.getTabs(p);

      const svg = (path) => '<span class="adb-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg></span>';
      const adonisIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="m13.333 1.333-.596 1.193-2.404 4.807L8 2.667l-8 16h4.667l-2 4H24zm0 2.982 8.51 17.018H4.823l1.334-2.666H16l-4.922-9.843z"/></svg>';
      const icons = {
        clock: svg('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>'),
        db: svg('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>'),
        user: svg('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
        logs: svg('<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>'),
        edge: svg('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>'),
        mem: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/>'),
        sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'),
        moon: svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'),
        refresh: svg('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'),
        trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>'),
        close: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
        chevron: svg('<polyline points="6 9 12 15 18 9"/>')
      };
      const themeIcon = this.state.theme === 'dark' ? icons.sun : icons.moon;

      this.shadowRoot.innerHTML = \`
        <style>\${STYLES}</style>
        \${this.state.open ? \`
          <div class="adb-drawer" style="height:\${this.state.drawerHeight}px">
            <div class="adb-resizer" data-resizer></div>
            <div class="adb-header">
              <div class="adb-tabs">
                \${tabs.map(t => \`<button class="adb-tab \${this.state.activeTab === t.id ? 'active' : ''}" data-tab="\${t.id}">\${this.esc(t.label)}</button>\`).join('')}
              </div>
              <div class="adb-actions">
                \${this.state.liveConnected ? '<span class="adb-badge adb-badge-green" title="Live SSE Stream Connected"><span class="adb-live-dot" style="margin-right:5px"></span>LIVE</span>' : ''}
                <select class="adb-select" data-history-select title="Inspect captured requests">
                  <option value="\${this.esc(p.id)}">\${this.esc(p.method)} \${this.esc(p.path)} (\${p.statusCode} · \${p.durationMs}ms)</option>
                  \${this.state.history.filter(h => h.id !== p.id).map(h => \`
                    <option value="\${this.esc(h.id)}">\${this.esc(h.method)} \${this.esc(h.path)} (\${h.statusCode} · \${h.durationMs}ms)</option>
                  \`).join('')}
                </select>
                <button class="adb-btn" data-theme-toggle title="Toggle Light/Dark Theme">\${themeIcon}</button>
                <button class="adb-btn" data-refresh title="Refresh requests">\${icons.refresh}<span>Refresh</span></button>
                <button class="adb-btn" data-clear title="Clear history">\${icons.trash}<span>Clear</span></button>
                <button class="adb-btn" data-close title="Close (Esc)">\${icons.close}</button>
              </div>
            </div>
            <div class="adb-body">
              \${p.redirectedFrom ? \`
                <div class="adb-redirect-banner">
                  <div>
                    <span class="adb-badge adb-badge-cyan" style="margin-right:6px">\${p.redirectedFrom.statusCode}</span>
                    Redirected from <strong>\${this.esc(p.redirectedFrom.method)} \${this.esc(p.redirectedFrom.path)}</strong>
                  </div>
                  <button class="adb-btn" data-load-profile="\${this.esc(p.redirectedFrom.id)}">Inspect Previous Request</button>
                </div>
              \` : ''}
              \${this.renderTabBody(p)}
            </div>
          </div>
        \` : ''}
        <div class="adb-pill-wrap \${this.state.collapsed ? 'collapsed' : ''}">
          <button class="adb-logo-btn" data-toggle-open title="Toggle AdonisJS Debugbar (Ctrl/Cmd+Shift+D)">
            \${adonisIcon}
            \${this.state.collapsed ? '' : '<span>AdonisJS</span>'}
          </button>
          \${this.state.collapsed ? '' : \`
            <button class="adb-pill-item" data-open-tab="overview">
              <span class="adb-badge adb-badge-\${tone}">\${this.esc(p.method)} \${p.statusCode}</span>
              <span>\${this.esc(p.path)}</span>
            </button>
            <div class="adb-sep"></div>
            <button class="adb-pill-item" data-open-tab="timeline">\${icons.clock}<span>\${p.durationMs}ms</span></button>
            <button class="adb-pill-item" data-open-tab="sql">
              \${icons.db}<span>\${p.sql.queries.length} SQL</span>
              \${p.sql.duplicateCount ? '<span class="adb-badge adb-badge-red">N+1</span>' : ''}
              \${p.sql.slowCount ? '<span class="adb-badge adb-badge-amber">Slow</span>' : ''}
            </button>
            <button class="adb-pill-item" data-open-tab="auth">\${icons.user}<span>\${this.esc(authLabel)}</span></button>
            <button class="adb-pill-item" data-open-tab="logs">\${icons.logs}<span>\${p.logs.length}</span></button>
            \${(p.views && p.views.length) ? '<button class="adb-pill-item" data-open-tab="views">' + icons.edge + '<span>' + p.views.length + ' Edge</span></button>' : ''}
            <button class="adb-pill-item" data-open-tab="overview">\${icons.mem}<span>\${this.formatBytes(p.memory.heapUsed)}</span></button>
            \${valCount ? '<button class="adb-pill-item" data-open-tab="validation"><span class="adb-badge adb-badge-amber">Validation (' + valCount + ')</span></button>' : ''}
            \${p.exception ? '<button class="adb-pill-item" data-open-tab="exception"><span class="adb-badge adb-badge-red">ERR</span></button>' : ''}
            <div class="adb-sep"></div>
            <button class="adb-pill-item" data-theme-toggle title="Toggle Light/Dark Theme">\${themeIcon}</button>
            <button class="adb-pill-item" data-collapse title="Minimize">\${icons.chevron}</button>
          \`}
        </div>
      \`;

      this.bindEvents();
    }

    bindEvents() {
      const root = this.shadowRoot;
      root.querySelector('[data-toggle-open]')?.addEventListener('click', () => {
        if (this.state.collapsed) {
          this.state.collapsed = false;
        } else {
          this.state.open = !this.state.open;
        }
        this.render();
      });
      root.querySelector('[data-collapse]')?.addEventListener('click', () => {
        this.state.open = false;
        this.state.collapsed = true;
        this.render();
      });
      root.querySelector('[data-close]')?.addEventListener('click', () => {
        this.state.open = false;
        this.render();
      });
      root.querySelectorAll('[data-open-tab]').forEach(el => {
        el.addEventListener('click', () => {
          this.state.activeTab = el.getAttribute('data-open-tab');
          this.state.open = true;
          this.render();
        });
      });
      root.querySelectorAll('[data-tab]').forEach(el => {
        el.addEventListener('click', () => {
          this.state.activeTab = el.getAttribute('data-tab');
          this.render();
        });
      });
      root.querySelector('[data-history-select]')?.addEventListener('change', (e) => {
        this.loadProfile(e.target.value);
      });
      root.querySelectorAll('[data-theme-toggle]').forEach(el => {
        el.addEventListener('click', () => this.toggleTheme());
      });
      root.querySelector('[data-refresh]')?.addEventListener('click', () => this.refreshHistory(true));
      root.querySelector('[data-clear]')?.addEventListener('click', () => this.clearHistory());

      root.querySelectorAll('[data-sql-filter]').forEach(el => {
        el.addEventListener('click', () => {
          this.state.sqlFilter = el.getAttribute('data-sql-filter');
          this.render();
        });
      });
      root.querySelector('[data-sql-search]')?.addEventListener('input', (e) => {
        this.state.sqlSearch = e.target.value;
        const container = root.querySelector('[data-sql-results]');
        if (container) {
          container.innerHTML = this.renderSqlResults(this.state.profile);
          this.bindSqlResultActions(container);
        }
      });
      this.bindSqlResultActions(root);
      root.querySelectorAll('[data-load-profile]').forEach(el => {
        el.addEventListener('click', () => {
          const id = el.getAttribute('data-load-profile');
          if (id) this.loadProfile(id);
        });
      });
      root.querySelector('[data-log-level]')?.addEventListener('change', (e) => {
        this.state.logLevel = e.target.value;
        this.render();
      });
      root.querySelector('[data-log-search]')?.addEventListener('input', (e) => {
        this.state.logSearch = e.target.value;
        const container = root.querySelector('[data-log-results]');
        if (container) container.innerHTML = this.renderLogResults(this.state.profile);
      });
      root.querySelector('[data-route-search]')?.addEventListener('input', (e) => {
        this.state.routeSearch = e.target.value;
        const container = root.querySelector('[data-route-results]');
        if (container) container.innerHTML = this.renderRouteResults(this.state.profile);
      });

      const resizer = root.querySelector('[data-resizer]');
      if (resizer) {
        resizer.addEventListener('mousedown', (startEvt) => {
          startEvt.preventDefault();
          const startY = startEvt.clientY;
          const startH = this.state.drawerHeight;
          const onMove = (moveEvt) => {
            const delta = startY - moveEvt.clientY;
            this.state.drawerHeight = Math.max(220, Math.min(window.innerHeight - 90, startH + delta));
            const drawer = root.querySelector('.adb-drawer');
            if (drawer) drawer.style.height = this.state.drawerHeight + 'px';
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
      }
    }

    bindSqlResultActions(scope) {
      scope.querySelectorAll('[data-copy-sql]').forEach(el => {
        el.addEventListener('click', () => {
          navigator.clipboard?.writeText(el.getAttribute('data-copy-sql') || '');
          const prev = el.textContent;
          el.textContent = 'Copied!';
          setTimeout(() => { el.textContent = prev; }, 900);
        });
      });
      scope.querySelectorAll('[data-explain-id]').forEach(el => {
        el.addEventListener('click', () => {
          const qid = el.getAttribute('data-explain-id');
          if (qid) this.explainQuery(this.state.profile.id, qid);
        });
      });
    }
  }

  if (!customElements.get('adonis-debugbar')) {
    customElements.define('adonis-debugbar', AdonisDebugbarElement);
  }
})();
</script>
`
}

/**
 * Injects the debugbar HTML snippet before `</body>` (or appends it if no `</body>` tag exists).
 */
export function injectDebugbarIntoHtml(html: string, snippet: string): string {
  const idx = html.lastIndexOf('</body>')
  if (idx !== -1) {
    return `${html.slice(0, idx)}${snippet}\n${html.slice(idx)}`
  }
  return `${html}\n${snippet}`
}
