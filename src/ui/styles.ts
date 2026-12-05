/**
 * AdonisJS-themed Nuxt-style Debugbar CSS with JetBrains Mono and active ligatures.
 */
export const DEBUGBAR_STYLES = `
:host {
  --adb-bg: rgba(13, 13, 16, 0.95);
  --adb-bg-solid: #0d0d10;
  --adb-surface: #15151b;
  --adb-surface-2: #1d1d26;
  --adb-border: #282834;
  --adb-border-strong: #373748;
  --adb-text: #ffffff;
  --adb-text-muted: #9b9bb2;
  --adb-text-dim: #6f6f87;
  --adb-indigo: #5943ff;
  --adb-indigo-light: #8978ff;
  --adb-indigo-soft: rgba(89, 67, 255, 0.16);
  --adb-green: #10b981;
  --adb-green-soft: rgba(16, 185, 129, 0.14);
  --adb-amber: #f59e0b;
  --adb-amber-soft: rgba(245, 158, 11, 0.14);
  --adb-red: #ef4444;
  --adb-red-soft: rgba(239, 68, 68, 0.15);
  --adb-cyan: #06b6d4;
  --adb-cyan-soft: rgba(6, 182, 212, 0.14);
  --adb-code-bg: #0b0b11;
  --adb-code-text: #d7d7eb;
  --adb-sql-kw: #8b7fff;
  --adb-sql-str: #10b981;
  --adb-sql-num: #06b6d4;
  --adb-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
  --adb-font: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  all: initial;
  position: fixed;
  z-index: 2147483647;
  font-family: var(--adb-font);
  font-variant-ligatures: contextual common-ligatures;
  font-feature-settings: "liga" 1, "calt" 1;
  font-size: 12px;
  line-height: 1.5;
  color: var(--adb-text);
  -webkit-font-smoothing: antialiased;
}

:host([data-theme="light"]) {
  --adb-bg: rgba(255, 255, 255, 0.95);
  --adb-bg-solid: #ffffff;
  --adb-surface: #f7f7fb;
  --adb-surface-2: #ededf6;
  --adb-border: #e2e2ee;
  --adb-border-strong: #cfcfe2;
  --adb-text: #0d0d10;
  --adb-text-muted: #5a5a72;
  --adb-text-dim: #7b7b94;
  --adb-indigo: #5943ff;
  --adb-indigo-light: #4933f0;
  --adb-indigo-soft: rgba(89, 67, 255, 0.11);
  --adb-green: #059669;
  --adb-green-soft: rgba(5, 150, 105, 0.12);
  --adb-amber: #d97706;
  --adb-amber-soft: rgba(217, 119, 6, 0.12);
  --adb-red: #dc2626;
  --adb-red-soft: rgba(220, 38, 38, 0.12);
  --adb-cyan: #0891b2;
  --adb-cyan-soft: rgba(8, 145, 178, 0.12);
  --adb-code-bg: #f1f1f8;
  --adb-code-text: #222236;
  --adb-sql-kw: #5a45ff;
  --adb-sql-str: #059669;
  --adb-sql-num: #0891b2;
  --adb-shadow: 0 12px 36px rgba(24, 24, 38, 0.14);
}

:host *, :host *::before, :host *::after {
  box-sizing: border-box;
  font-family: var(--adb-font);
  font-variant-ligatures: contextual common-ligatures;
  font-feature-settings: "liga" 1, "calt" 1;
}

/* Floating Nuxt-style Bottom Pill */
.adb-pill-wrap {
  position: fixed;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  background: var(--adb-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--adb-border-strong);
  border-radius: 9999px;
  box-shadow: var(--adb-shadow), 0 0 0 1px rgba(90, 69, 255, 0.15);
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  max-width: calc(100vw - 24px);
  overflow-x: auto;
  scrollbar-width: none;
}

.adb-pill-wrap::-webkit-scrollbar {
  display: none;
}

.adb-pill-wrap:hover {
  border-color: rgba(139, 127, 255, 0.55);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.65), 0 0 22px rgba(90, 69, 255, 0.22);
}

.adb-pill-wrap.collapsed {
  padding: 4px;
}

.adb-logo-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 7px;
  border: none;
  border-radius: 9999px;
  background: linear-gradient(135deg, var(--adb-indigo), #7c3aed);
  color: #fff;
  font-weight: 700;
  font-size: 11px;
  letter-spacing: 0.02em;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 2px 10px rgba(90, 69, 255, 0.45);
}

.adb-logo-btn:hover {
  filter: brightness(1.1);
}

.adb-pill-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border: none;
  border-radius: 9999px;
  background: transparent;
  color: var(--adb-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease;
}

.adb-pill-item:hover {
  background: var(--adb-surface-2);
  color: var(--adb-text);
}

.adb-pill-item.active {
  background: var(--adb-indigo-soft);
  color: var(--adb-indigo-light);
}

.adb-sep {
  width: 1px;
  height: 16px;
  background: var(--adb-border);
  margin: 0 2px;
  flex-shrink: 0;
}

.adb-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 9999px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
}

.adb-badge-green { background: var(--adb-green-soft); color: var(--adb-green); }
.adb-badge-amber { background: var(--adb-amber-soft); color: var(--adb-amber); }
.adb-badge-red { background: var(--adb-red-soft); color: var(--adb-red); }
.adb-badge-indigo { background: var(--adb-indigo-soft); color: var(--adb-indigo-light); }
.adb-badge-cyan { background: var(--adb-cyan-soft); color: var(--adb-cyan); }
.adb-badge-muted { background: var(--adb-surface-2); color: var(--adb-text-muted); }

/* Expandable Drawer */
.adb-drawer {
  position: fixed;
  left: 12px;
  right: 12px;
  bottom: 58px;
  height: 460px;
  max-height: calc(100vh - 76px);
  min-height: 220px;
  background: var(--adb-bg);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--adb-border-strong);
  border-radius: 14px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(90, 69, 255, 0.18);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.adb-resizer {
  height: 5px;
  cursor: ns-resize;
  background: transparent;
  border-bottom: 1px solid var(--adb-border);
  flex-shrink: 0;
}

.adb-resizer:hover {
  background: var(--adb-indigo-soft);
}

.adb-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  background: var(--adb-surface);
  border-bottom: 1px solid var(--adb-border);
  flex-shrink: 0;
  flex-wrap: wrap;
}

.adb-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.adb-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--adb-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.14s ease;
}

.adb-tab:hover {
  background: var(--adb-surface-2);
  color: var(--adb-text);
}

.adb-tab.active {
  background: var(--adb-indigo-soft);
  border-color: rgba(139, 127, 255, 0.35);
  color: var(--adb-indigo-light);
  font-weight: 600;
}

.adb-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.adb-select, .adb-input {
  background: var(--adb-bg-solid);
  border: 1px solid var(--adb-border);
  border-radius: 7px;
  color: var(--adb-text);
  padding: 4px 8px;
  font-size: 11.5px;
  outline: none;
}

.adb-select:focus, .adb-input:focus {
  border-color: var(--adb-indigo-light);
}

.adb-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 7px;
  border: 1px solid var(--adb-border);
  background: var(--adb-surface-2);
  color: var(--adb-text);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.adb-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--adb-text-muted);
}

.adb-pill-item:hover .adb-icon,
.adb-btn:hover .adb-icon {
  color: var(--adb-indigo-light);
}

.adb-btn:hover {
  border-color: var(--adb-indigo-light);
  color: var(--adb-text);
}

.adb-body {
  flex: 1;
  overflow: auto;
  padding: 14px;
  background: var(--adb-bg-solid);
}

/* Grid & Cards */
.adb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}

.adb-card {
  background: var(--adb-surface);
  border: 1px solid var(--adb-border);
  border-radius: 10px;
  padding: 10px 12px;
}

.adb-card-label {
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--adb-text-dim);
  margin-bottom: 4px;
}

.adb-card-value {
  font-size: 15px;
  font-weight: 700;
  color: var(--adb-text);
}

.adb-section {
  background: var(--adb-surface);
  border: 1px solid var(--adb-border);
  border-radius: 10px;
  margin-bottom: 12px;
  overflow: hidden;
}

.adb-section-title {
  padding: 8px 12px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--adb-indigo-light);
  background: rgba(90, 69, 255, 0.06);
  border-bottom: 1px solid var(--adb-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

/* Tables & KV */
.adb-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}

.adb-table th, .adb-table td {
  padding: 7px 10px;
  text-align: left;
  border-bottom: 1px solid var(--adb-border);
  vertical-align: top;
}

.adb-table th {
  color: var(--adb-text-dim);
  font-weight: 600;
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: rgba(255, 255, 255, 0.015);
}

.adb-table tr:last-child td {
  border-bottom: none;
}

.adb-table tr.adb-row-highlight {
  background: var(--adb-indigo-soft);
}

.adb-kv-key {
  width: 220px;
  color: var(--adb-indigo-light);
  font-weight: 500;
  word-break: break-word;
}

.adb-kv-val {
  color: var(--adb-text);
  word-break: break-word;
}

.adb-pre {
  margin: 0;
  padding: 10px 12px;
  background: var(--adb-code-bg);
  color: var(--adb-code-text);
  border-radius: 8px;
  overflow-x: auto;
  font-size: 11.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

/* SQL Query Block */
.adb-sql-card {
  background: var(--adb-surface);
  border: 1px solid var(--adb-border);
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 8px;
}

.adb-sql-card.slow {
  border-color: rgba(245, 158, 11, 0.5);
}

.adb-sql-card.dup {
  border-color: rgba(239, 68, 68, 0.45);
}

.adb-sql-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}

.adb-sql-code {
  background: var(--adb-code-bg);
  border: 1px solid var(--adb-border);
  border-radius: 7px;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.55;
  overflow-x: auto;
  color: var(--adb-code-text);
}

.adb-sql-kw { color: var(--adb-sql-kw); font-weight: 600; }
.adb-sql-str { color: var(--adb-sql-str); }
.adb-sql-num { color: var(--adb-sql-num); }

/* Timeline Waterfall */
.adb-tl-row {
  display: grid;
  grid-template-columns: 220px 1fr 72px;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--adb-border);
}

.adb-tl-track {
  position: relative;
  height: 14px;
  background: var(--adb-code-bg);
  border-radius: 4px;
  overflow: hidden;
}

.adb-tl-bar {
  position: absolute;
  top: 2px;
  bottom: 2px;
  min-width: 3px;
  border-radius: 3px;
  background: var(--adb-indigo);
}

.adb-tl-bar.sql { background: var(--adb-cyan); }
.adb-tl-bar.view { background: #a855f7; }
.adb-tl-bar.custom { background: var(--adb-green); }
.adb-tl-bar.event { background: var(--adb-amber); }

.adb-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.adb-empty {
  padding: 28px;
  text-align: center;
  color: var(--adb-text-dim);
}

.adb-redirect-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  margin-bottom: 12px;
  background: var(--adb-indigo-soft);
  border: 1px solid rgba(89, 67, 255, 0.35);
  border-radius: 9px;
  font-size: 11.5px;
}

.adb-live-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: var(--adb-green);
  box-shadow: 0 0 8px var(--adb-green);
}
`
