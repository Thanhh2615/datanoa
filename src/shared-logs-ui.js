// src/shared-logs-ui.js
// Shared Runtime Plugin Logs viewer modal & Lucide terminal icon across Studio and Docked Side Panel.
// Pure Browser/Studio ESM: zero Node built-ins, zero .ts imports, zero innerHTML.

import { formatNumber, t, tp } from './shared-i18n.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const STYLE_ELEMENT_ID = 'datanoa-logs-modal-styles'
const LOGS_MODAL_HEIGHT_STORAGE_KEY = 'datanoa.logsModalHeightPx'
const DEFAULT_FETCH_LIMIT = 400
const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

const SHARED_LOGS_CSS = `
.datanoa-logs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147482500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.58);
  backdrop-filter: blur(2px);
  font-family: var(--ui-font, var(--sans, var(--orca-font-sans, system-ui, -apple-system, sans-serif)));
  color: var(--text, var(--t1, var(--fg, var(--orca-foreground, #e6e6e6))));
}
.datanoa-logs-modal {
  width: min(820px, 96vw);
  height: min(74vh, 720px);
  min-height: min(360px, calc(100vh - 32px));
  max-height: calc(100vh - 24px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-strong, var(--border, var(--orca-border, rgba(255, 255, 255, 0.16))));
  border-radius: 8px;
  background: var(--popover, var(--orca-popover, var(--bg, var(--orca-background, #000000))));
  color: var(--text, var(--t1, var(--fg, var(--orca-foreground, #e6e6e6))));
  box-shadow: var(--menu-shadow, 0 16px 40px rgba(0, 0, 0, 0.48));
  overflow: hidden;
  outline: none;
}
.datanoa-logs-head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: var(--surface, var(--card, var(--orca-card, color-mix(in srgb, var(--text, var(--t1, var(--orca-foreground, #e6e6e6))) 3%, var(--bg, var(--orca-background, #000000))))));
  border-bottom: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
}
.datanoa-logs-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.datanoa-logs-head-icon {
  flex: 0 0 auto;
  color: var(--muted, var(--t2, #9ca3af));
}
.datanoa-logs-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--text, var(--t1, var(--fg, var(--orca-foreground, #e6e6e6))));
}
.datanoa-logs-count-meta {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--muted, var(--t2, #9ca3af));
  white-space: nowrap;
}
.datanoa-logs-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--bg, var(--orca-background, #000000));
}
.datanoa-logs-filters {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px;
  border-radius: 6px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--surface, var(--card, var(--orca-card, rgba(255, 255, 255, 0.03))));
}
.datanoa-logs-filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--muted, var(--t2, #9ca3af));
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.datanoa-logs-filter-btn:hover:not(:disabled) {
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  background: var(--hover, rgba(255, 255, 255, 0.06));
}
.datanoa-logs-filter-btn[aria-pressed='true'] {
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  background: var(--raised, var(--active, rgba(255, 255, 255, 0.1)));
  border-color: var(--border-strong, var(--orca-border, rgba(255, 255, 255, 0.18)));
  font-weight: 600;
}
.datanoa-logs-filter-btn[data-level='warn'][aria-pressed='true'] {
  color: var(--warn, #fbbf24);
}
.datanoa-logs-filter-btn[data-level='error'][aria-pressed='true'] {
  color: var(--danger, #f87171);
}
.datanoa-logs-filter-count {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}
.datanoa-logs-search {
  flex: 1 1 160px;
  min-width: 120px;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: var(--input-bg, var(--bg, var(--orca-background, #000000)));
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  font-family: inherit;
  font-size: 12px;
  box-sizing: border-box;
  transition: border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.datanoa-logs-search:focus {
  outline: none;
  border-color: var(--accent-ring, var(--primary, var(--orca-foreground, #e6e6e6)));
}
.datanoa-logs-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.datanoa-logs-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--btn-border, var(--border, var(--orca-border, rgba(255, 255, 255, 0.16))));
  background: var(--btn-bg, var(--surface, var(--orca-card, rgba(255, 255, 255, 0.05))));
  color: var(--btn-fg, var(--text, var(--t1, var(--orca-foreground, #e6e6e6))));
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.datanoa-logs-action-btn:hover:not(:disabled) {
  background: var(--btn-hover-bg, var(--hover, rgba(255, 255, 255, 0.1)));
  border-color: var(--btn-hover-border, var(--border-strong, var(--orca-border, rgba(255, 255, 255, 0.24))));
}
.datanoa-logs-action-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.datanoa-logs-action-btn.is-ghost {
  background: transparent;
  border-color: var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  color: var(--muted, var(--t2, #9ca3af));
}
.datanoa-logs-action-btn.is-ghost:hover:not(:disabled) {
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  background: var(--hover, rgba(255, 255, 255, 0.07));
}
.datanoa-logs-action-btn.is-live[aria-pressed='true'] {
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  border-color: color-mix(in srgb, var(--ok, #4ade80) 42%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.14))));
  background: color-mix(in srgb, var(--ok, #4ade80) 10%, transparent);
}
.datanoa-logs-live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted, var(--t2, #6b7280));
}
.datanoa-logs-action-btn.is-live[aria-pressed='true'] .datanoa-logs-live-dot {
  background: var(--ok, #4ade80);
}
.datanoa-logs-action-btn:focus-visible,
.datanoa-logs-filter-btn:focus-visible {
  outline: 2px solid var(--accent-ring, var(--primary, var(--orca-foreground, #e6e6e6)));
  outline-offset: 1px;
}
.datanoa-logs-error-banner {
  flex-shrink: 0;
  margin: 8px 16px 0;
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--danger, #f87171) 45%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.14))));
  background: color-mix(in srgb, var(--danger, #f87171) 10%, var(--bg, var(--orca-background, #000000)));
  color: var(--danger, #f87171);
  font-size: 12px;
  line-height: 1.4;
}
.datanoa-logs-error-banner[hidden] {
  display: none !important;
}
.datanoa-logs-list {
  flex: 1 1 0;
  min-height: 200px;
  max-height: none;
  overflow-y: auto;
  background: var(--bg, var(--orca-background, #000000));
}
.datanoa-log-row {
  display: grid;
  grid-template-columns: auto auto auto minmax(0, 1fr);
  align-items: baseline;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--text, var(--t1, var(--orca-foreground, #e6e6e6))) 6%, transparent);
  border-left: 2px solid transparent;
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11.5px;
  line-height: 1.45;
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.datanoa-log-row:hover {
  background: var(--hover, rgba(255, 255, 255, 0.04));
}
.datanoa-log-row.level-warn {
  border-left-color: color-mix(in srgb, var(--warn, #fbbf24) 70%, transparent);
  background: color-mix(in srgb, var(--warn, #fbbf24) 4%, transparent);
}
.datanoa-log-row.level-error {
  border-left-color: color-mix(in srgb, var(--danger, #f87171) 80%, transparent);
  background: color-mix(in srgb, var(--danger, #f87171) 5%, transparent);
}
.datanoa-log-time {
  color: var(--muted, var(--t2, #8a8a8a));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  user-select: text;
}
.datanoa-log-level {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  padding: 2px 4px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  color: var(--muted, var(--t2, #9ca3af));
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.04)));
}
.datanoa-log-level.level-warn {
  color: var(--warn, #fbbf24);
  border-color: color-mix(in srgb, var(--warn, #fbbf24) 36%, transparent);
  background: color-mix(in srgb, var(--warn, #fbbf24) 10%, transparent);
}
.datanoa-log-level.level-error {
  color: var(--danger, #f87171);
  border-color: color-mix(in srgb, var(--danger, #f87171) 38%, transparent);
  background: color-mix(in srgb, var(--danger, #f87171) 11%, transparent);
}
.datanoa-log-source {
  color: var(--muted, var(--t2, #a1a1aa));
  white-space: nowrap;
  user-select: text;
}
.datanoa-log-msg {
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  overflow-wrap: anywhere;
  user-select: text;
}
.datanoa-logs-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 100%;
  box-sizing: border-box;
  padding: 24px 16px;
  text-align: center;
  color: var(--muted, var(--t2, #8a8a8a));
  font-size: 12.5px;
}
.datanoa-logs-foot {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 16px;
  background: var(--surface, var(--card, var(--orca-card, color-mix(in srgb, var(--text, var(--t1, var(--orca-foreground, #e6e6e6))) 3%, var(--bg, var(--orca-background, #000000))))));
  border-top: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  font-size: 11px;
  color: var(--muted, var(--t2, #8a8a8a));
}
.datanoa-logs-foot-meta {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-variant-numeric: tabular-nums;
}
.datanoa-logs-autoscroll {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
}
.datanoa-logs-autoscroll input[type='checkbox'] {
  margin: 0;
  accent-color: var(--primary, var(--orca-foreground, #e6e6e6));
}
.datanoa-logs-resizer {
  position: relative;
  flex-shrink: 0;
  height: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: ns-resize;
  user-select: none;
  touch-action: none;
  border-top: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--surface, var(--card, var(--orca-card, color-mix(in srgb, var(--text, var(--t1, var(--orca-foreground, #e6e6e6))) 3%, var(--bg, var(--orca-background, #000000))))));
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.datanoa-logs-resizer-grip {
  width: 36px;
  height: 3px;
  border-radius: 999px;
  background: var(--border-strong, var(--border, var(--orca-border, rgba(255, 255, 255, 0.24))));
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.datanoa-logs-resizer:hover,
.datanoa-logs-resizer.is-resizing {
  background: var(--hover, rgba(255, 255, 255, 0.06));
}
.datanoa-logs-resizer:hover .datanoa-logs-resizer-grip,
.datanoa-logs-resizer.is-resizing .datanoa-logs-resizer-grip {
  background: var(--accent-ring, var(--primary, var(--orca-foreground, #e6e6e6)));
  transform: scaleX(1.25);
}
body.datanoa-logs-resizing {
  cursor: ns-resize;
  user-select: none;
}
@media (max-width: 520px) {
  .datanoa-logs-modal {
    width: 98vw;
    max-height: 92vh;
  }
  .datanoa-logs-head,
  .datanoa-logs-toolbar,
  .datanoa-logs-foot {
    padding-left: 12px;
    padding-right: 12px;
  }
  .datanoa-log-row {
    grid-template-columns: auto auto minmax(0, 1fr);
    padding: 8px 12px;
  }
  .datanoa-log-msg {
    grid-column: 1 / -1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .datanoa-logs-backdrop *,
  .datanoa-logs-modal * {
    transition: none !important;
  }
  .datanoa-logs-resizer:hover .datanoa-logs-resizer-grip,
  .datanoa-logs-resizer.is-resizing .datanoa-logs-resizer-grip {
    transform: none !important;
  }
}
html.light .datanoa-logs-backdrop,
body.light .datanoa-logs-backdrop {
  background: rgba(15, 23, 42, 0.36);
}
html.light .datanoa-logs-modal,
body.light .datanoa-logs-modal {
  border-color: var(--border-strong, var(--border, var(--orca-border, rgba(15, 23, 42, 0.16))));
  background: var(--popover, var(--orca-popover, var(--bg, var(--orca-background, #ffffff))));
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
  box-shadow: var(--menu-shadow, 0 10px 28px rgba(15, 23, 42, 0.16));
}
html.light .datanoa-logs-head,
html.light .datanoa-logs-foot,
body.light .datanoa-logs-head,
body.light .datanoa-logs-foot {
  background: var(--surface, var(--card, var(--orca-card, #f4f4f5)));
  border-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.12)));
}
html.light .datanoa-logs-title,
html.light .datanoa-log-msg,
body.light .datanoa-logs-title,
body.light .datanoa-log-msg {
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
}
html.light .datanoa-logs-count-meta,
html.light .datanoa-logs-head-icon,
html.light .datanoa-logs-filter-btn,
html.light .datanoa-log-time,
html.light .datanoa-log-source,
html.light .datanoa-logs-empty,
html.light .datanoa-logs-foot,
body.light .datanoa-logs-count-meta,
body.light .datanoa-logs-head-icon,
body.light .datanoa-logs-filter-btn,
body.light .datanoa-log-time,
body.light .datanoa-log-source,
body.light .datanoa-logs-empty,
body.light .datanoa-logs-foot {
  color: var(--muted, var(--t2, #52525b));
}
html.light .datanoa-logs-toolbar,
html.light .datanoa-logs-list,
body.light .datanoa-logs-toolbar,
body.light .datanoa-logs-list {
  background: var(--bg, var(--orca-background, #ffffff));
  border-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.12)));
}
html.light .datanoa-logs-filters,
html.light .datanoa-logs-search,
html.light .datanoa-logs-action-btn,
html.light .datanoa-log-level,
body.light .datanoa-logs-filters,
body.light .datanoa-logs-search,
body.light .datanoa-logs-action-btn,
body.light .datanoa-log-level {
  border-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.14)));
}
html.light .datanoa-logs-filters,
html.light .datanoa-log-level,
body.light .datanoa-logs-filters,
body.light .datanoa-log-level {
  background: var(--surface, var(--orca-card, #f4f4f5));
}
html.light .datanoa-logs-search,
body.light .datanoa-logs-search {
  background: var(--input-bg, var(--bg, var(--orca-background, #ffffff)));
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
}
html.light .datanoa-logs-action-btn,
body.light .datanoa-logs-action-btn {
  background: var(--btn-bg, var(--surface, var(--orca-card, #f4f4f5)));
  color: var(--btn-fg, var(--text, var(--t1, var(--orca-foreground, #09090b))));
}
html.light .datanoa-logs-action-btn:hover:not(:disabled),
html.light .datanoa-logs-filter-btn:hover:not(:disabled),
html.light .datanoa-log-row:hover,
body.light .datanoa-logs-action-btn:hover:not(:disabled),
body.light .datanoa-logs-filter-btn:hover:not(:disabled),
body.light .datanoa-log-row:hover {
  background: var(--hover, rgba(15, 23, 42, 0.05));
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
}
html.light .datanoa-logs-filter-btn[aria-pressed='true'],
body.light .datanoa-logs-filter-btn[aria-pressed='true'] {
  background: var(--raised, var(--active, rgba(15, 23, 42, 0.08)));
  border-color: var(--border-strong, var(--orca-border, rgba(15, 23, 42, 0.2)));
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
}
html.light .datanoa-logs-filter-btn[data-level='warn'][aria-pressed='true'],
html.light .datanoa-log-level.level-warn,
body.light .datanoa-logs-filter-btn[data-level='warn'][aria-pressed='true'],
body.light .datanoa-log-level.level-warn {
  color: var(--warn, #b45309);
}
html.light .datanoa-logs-filter-btn[data-level='error'][aria-pressed='true'],
html.light .datanoa-log-level.level-error,
html.light .datanoa-logs-error-banner,
body.light .datanoa-logs-filter-btn[data-level='error'][aria-pressed='true'],
body.light .datanoa-log-level.level-error,
body.light .datanoa-logs-error-banner {
  color: var(--danger, #b91c1c);
}
html.light .datanoa-logs-action-btn.is-live[aria-pressed='true'] .datanoa-logs-live-dot,
body.light .datanoa-logs-action-btn.is-live[aria-pressed='true'] .datanoa-logs-live-dot {
  background: var(--ok, #15803d);
}
html.light .datanoa-log-row,
body.light .datanoa-log-row {
  border-bottom-color: rgba(15, 23, 42, 0.08);
}
html.light .datanoa-logs-resizer,
body.light .datanoa-logs-resizer {
  background: var(--surface, var(--card, var(--orca-card, #f4f4f5)));
  border-top-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.12)));
}
html.light .datanoa-logs-resizer-grip,
body.light .datanoa-logs-resizer-grip {
  background: var(--border-strong, var(--border, var(--orca-border, rgba(15, 23, 42, 0.22))));
}
html.light .datanoa-logs-resizer:hover,
html.light .datanoa-logs-resizer.is-resizing,
body.light .datanoa-logs-resizer:hover,
body.light .datanoa-logs-resizer.is-resizing {
  background: var(--hover, rgba(15, 23, 42, 0.06));
}
html.light .datanoa-logs-resizer:hover .datanoa-logs-resizer-grip,
html.light .datanoa-logs-resizer.is-resizing .datanoa-logs-resizer-grip,
body.light .datanoa-logs-resizer:hover .datanoa-logs-resizer-grip,
body.light .datanoa-logs-resizer.is-resizing .datanoa-logs-resizer-grip {
  background: var(--accent-ring, var(--primary, var(--orca-foreground, #09090b)));
}
.datanoa-logs-conn-filter {
  height: 26px;
  max-width: 170px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: var(--surface, var(--card, var(--orca-card, rgba(255, 255, 255, 0.04))));
  color: var(--text, var(--t1, var(--orca-foreground, #f4f4f5)));
  font-size: 11px;
  outline: none;
}
.datanoa-log-entry-group {
  border-bottom: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.06)));
}
.datanoa-log-entry-group .datanoa-log-row {
  border-bottom: none;
}
.datanoa-log-row.has-detail {
  cursor: pointer;
}
.datanoa-log-msg-wrap {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.datanoa-log-msg-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
}
.datanoa-log-badge {
  display: inline-block;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  line-height: 16px;
  background: rgba(148, 163, 184, 0.18);
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #cbd5e1)));
  white-space: nowrap;
}
.datanoa-log-badge.is-stage {
  background: rgba(239, 68, 68, 0.18);
  color: #fca5a5;
  text-transform: uppercase;
}
.datanoa-log-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.datanoa-log-mini-btn {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: transparent;
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #a1a1aa)));
  font-size: 10px;
  line-height: 16px;
  cursor: pointer;
}
.datanoa-log-mini-btn:hover {
  background: var(--hover, rgba(255, 255, 255, 0.09));
  color: var(--text, var(--t1, var(--orca-foreground, #f4f4f5)));
}
.datanoa-log-detail-panel {
  margin: 0 10px 8px 14px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.1)));
  background: var(--surface, var(--card, var(--orca-card, rgba(0, 0, 0, 0.22))));
  font-family: var(--mono-font, var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace));
  font-size: 11px;
  line-height: 1.45;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.datanoa-log-detail-row {
  display: grid;
  grid-template-columns: 110px 1fr;
  gap: 8px;
  align-items: baseline;
}
.datanoa-log-detail-key {
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #94a3b8)));
  font-weight: 600;
  white-space: nowrap;
}
.datanoa-log-detail-val {
  color: var(--text, var(--t1, var(--orca-foreground, #f4f4f5)));
  word-break: break-word;
  white-space: pre-wrap;
}
.datanoa-log-detail-remedy {
  margin-top: 4px;
  padding: 6px 8px;
  border-radius: 5px;
  background: rgba(245, 158, 11, 0.14);
  color: #fde68a;
}
.datanoa-log-detail-stack {
  margin-top: 4px;
}
.datanoa-log-detail-stack summary {
  cursor: pointer;
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #94a3b8)));
  font-size: 10px;
}
.datanoa-log-detail-stack pre {
  margin: 4px 0 0;
  padding: 6px 8px;
  border-radius: 4px;
  background: var(--bg, var(--orca-background, rgba(0, 0, 0, 0.3)));
  color: var(--text, var(--t1, var(--orca-foreground, #f4f4f5)));
  overflow-x: auto;
  font-size: 10px;
  white-space: pre;
}
html.light .datanoa-logs-conn-filter,
body.light .datanoa-logs-conn-filter {
  background: var(--surface, var(--orca-card, #f4f4f5));
  border-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.16)));
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
}
html.light .datanoa-log-entry-group,
body.light .datanoa-log-entry-group {
  border-bottom-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.08)));
}
html.light .datanoa-log-badge,
body.light .datanoa-log-badge {
  background: var(--hover, rgba(15, 23, 42, 0.08));
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #334155)));
}
html.light .datanoa-log-badge.is-stage,
body.light .datanoa-log-badge.is-stage {
  background: rgba(220, 38, 38, 0.12);
  color: var(--danger, #b91c1c);
}
html.light .datanoa-log-mini-btn,
body.light .datanoa-log-mini-btn {
  border-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.16)));
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #475569)));
}
html.light .datanoa-log-mini-btn:hover,
body.light .datanoa-log-mini-btn:hover {
  background: var(--hover, rgba(15, 23, 42, 0.08));
  color: var(--text, var(--t1, var(--orca-foreground, #09090b)));
}
html.light .datanoa-log-detail-panel,
body.light .datanoa-log-detail-panel {
  border-color: var(--border, var(--orca-border, rgba(15, 23, 42, 0.12)));
  background: var(--surface, var(--orca-card, rgba(15, 23, 42, 0.03)));
}
html.light .datanoa-log-detail-key,
body.light .datanoa-log-detail-key,
html.light .datanoa-log-detail-stack summary,
body.light .datanoa-log-detail-stack summary {
  color: var(--muted, var(--t2, var(--orca-muted-foreground, #52525b)));
}
html.light .datanoa-log-detail-stack pre,
body.light .datanoa-log-detail-stack pre {
  background: var(--bg, var(--orca-background, rgba(15, 23, 42, 0.06)));
  color: var(--text, var(--t1, var(--orca-foreground, #0f172a)));
}
html.light .datanoa-log-detail-val,
body.light .datanoa-log-detail-val {
  color: var(--text, var(--t1, var(--orca-foreground, #0f172a)));
}
html.light .datanoa-log-detail-remedy,
body.light .datanoa-log-detail-remedy {
  background: rgba(217, 119, 6, 0.12);
  color: var(--warn, #92400e);
}
`

let logsModalSeq = 0

function ensureStylesInjected() {
  if (typeof document === 'undefined' || !document.head) return
  if (typeof document.getElementById === 'function' && document.getElementById(STYLE_ELEMENT_ID)) {
    return
  }
  const style = document.createElement('style')
  style.id = STYLE_ELEMENT_ID
  style.textContent = SHARED_LOGS_CSS
  document.head.appendChild(style)
}

/**
 * Creates a crisp Lucide-style terminal (`>_`) SVG icon.
 */
export function createLogsIconSvg(size = 12) {
  const dim = String(Number.isFinite(size) && size > 0 ? size : 12)
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', dim)
  svg.setAttribute('height', dim)
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', 'datanoa-logs-icon')

  const rect = document.createElementNS(SVG_NS, 'rect')
  rect.setAttribute('x', '2')
  rect.setAttribute('y', '3')
  rect.setAttribute('width', '20')
  rect.setAttribute('height', '18')
  rect.setAttribute('rx', '3')

  const prompt = document.createElementNS(SVG_NS, 'polyline')
  prompt.setAttribute('points', '7 9 11 13 7 17')

  const cursor = document.createElementNS(SVG_NS, 'line')
  cursor.setAttribute('x1', '13')
  cursor.setAttribute('y1', '17')
  cursor.setAttribute('x2', '17')
  cursor.setAttribute('y2', '17')

  svg.append(rect, prompt, cursor)
  return svg
}

/**
 * Shared unread error/warning indicator controller for Studio & Side Panel trigger buttons.
 */
export function createLogsBadgeController(getDotEl) {
  let seenSeq = 0
  let latestSeq = 0
  let lastErrorCount = 0
  let lastWarnCount = 0
  let unreadError = false
  let unreadWarn = false
  let modalOpen = false

  const syncDot = () => {
    const dot = typeof getDotEl === 'function' ? getDotEl() : getDotEl
    if (!dot) return
    const hasUnread = !modalOpen && latestSeq > seenSeq && (unreadError || unreadWarn)
    dot.hidden = !hasUnread
    dot.classList.toggle('tone-error', hasUnread && unreadError)
    dot.classList.toggle('tone-warn', hasUnread && !unreadError && unreadWarn)
  }

  return {
    onUpdated(summary) {
      if (!summary || typeof summary !== 'object') return
      const prevErrorCount = lastErrorCount
      const prevWarnCount = lastWarnCount
      if (typeof summary.latestSeq === 'number') latestSeq = summary.latestSeq
      if (typeof summary.errorCount === 'number') lastErrorCount = summary.errorCount
      if (typeof summary.warnCount === 'number') lastWarnCount = summary.warnCount
      if (summary.totalCount === 0) {
        lastErrorCount = 0
        lastWarnCount = 0
        unreadError = false
        unreadWarn = false
        seenSeq = Math.max(seenSeq, latestSeq)
      } else if (modalOpen) {
        unreadError = false
        unreadWarn = false
        seenSeq = Math.max(seenSeq, latestSeq)
      } else {
        if (lastErrorCount === 0) unreadError = false
        else if (lastErrorCount > prevErrorCount) unreadError = true
        if (lastWarnCount === 0) unreadWarn = false
        else if (lastWarnCount > prevWarnCount) unreadWarn = true
      }
      syncDot()
    },
    markViewed(summary) {
      if (summary && typeof summary === 'object') {
        if (typeof summary.latestSeq === 'number') latestSeq = Math.max(latestSeq, summary.latestSeq)
        if (typeof summary.errorCount === 'number') lastErrorCount = summary.errorCount
        if (typeof summary.warnCount === 'number') lastWarnCount = summary.warnCount
      }
      unreadError = false
      unreadWarn = false
      seenSeq = Math.max(seenSeq, latestSeq)
      syncDot()
    },
    setOpen(open) {
      modalOpen = Boolean(open)
      if (modalOpen) {
        unreadError = false
        unreadWarn = false
        seenSeq = Math.max(seenSeq, latestSeq)
      }
      syncDot()
    },
  }
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function pad3(n) {
  return String(n).padStart(3, '0')
}

export function formatPluginLogTimestamp(ts) {
  const d = new Date(typeof ts === 'number' && Number.isFinite(ts) ? ts : 0)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad3(d.getMilliseconds())}`
}

export function formatPluginLogEntryPlainText(entry) {
  if (!entry || typeof entry !== 'object') return ''
  const time = formatPluginLogTimestamp(entry.ts)
  const lvl = String(entry.level || 'info').toUpperCase()
  const src = String(entry.source || 'Worker')
  const headline = `${time} [${lvl}] [${src}] ${String(entry.message || '')}`
  const d = entry.errorDetail
  if (!d || typeof d !== 'object') return headline

  const lines = [headline]
  const metaParts = []
  if (d.stage) metaParts.push(`stage=${d.stage}`)
  if (d.operation) metaParts.push(`op=${d.operation}`)
  if (d.driver) metaParts.push(`driver=${d.driver}`)
  if (typeof d.durationMs === 'number') metaParts.push(`duration=${d.durationMs}ms`)
  if (metaParts.length > 0) lines.push(`  meta: ${metaParts.join(', ')}`)
  if (d.connectionName || d.connectionId) {
    lines.push(`  connection: ${d.connectionName || d.connectionId}`)
  }
  if (d.target) lines.push(`  target: ${d.target}`)
  const codeParts = []
  if (d.code) codeParts.push(`code=${d.code}`)
  if (d.sqlState) codeParts.push(`sqlState=${d.sqlState}`)
  if (d.errno !== undefined) codeParts.push(`errno=${d.errno}`)
  if (d.httpStatus !== undefined) codeParts.push(`http=${d.httpStatus}`)
  if (d.syscall) codeParts.push(`syscall=${d.syscall}`)
  if (d.address) codeParts.push(`endpoint=${d.address}${d.port ? `:${d.port}` : ''}`)
  if (codeParts.length > 0) lines.push(`  codes: ${codeParts.join(', ')}`)
  if (d.rawMessage) lines.push(`  error: ${d.rawMessage}`)
  if (d.detail) lines.push(`  detail: ${d.detail}`)
  if (d.hint) lines.push(`  hint: ${d.hint}`)
  if (d.where) lines.push(`  where: ${d.where}`)
  if (d.sshStage || d.sshHop) {
    lines.push(`  ssh: ${[d.sshStage, d.sshHop].filter(Boolean).join(' @ ')}`)
  }
  if (d.tls && typeof d.tls === 'object') {
    const tlsBits = [d.tls.kind, d.tls.code, d.tls.summary, d.tls.certificateSubject, d.tls.fingerprintSha256].filter(Boolean)
    if (tlsBits.length > 0) lines.push(`  tls: ${tlsBits.join(' | ')}`)
  }
  if (Array.isArray(d.causes) && d.causes.length > 0) {
    for (const c of d.causes) {
      if (!c || typeof c !== 'object') continue
      const cBits = [c.name, c.code, c.syscall, c.address ? `${c.address}${c.port ? `:${c.port}` : ''}` : '', c.message].filter(Boolean)
      lines.push(`  cause: ${cBits.join(' | ')}`)
    }
  }
  if (d.remedy) lines.push(`  remedy: ${d.remedy}`)
  if (d.stack) {
    lines.push('  stack:')
    for (const sl of String(d.stack).split('\n')) {
      lines.push(`    ${sl}`)
    }
  }
  return lines.join('\n')
}

export function formatPluginLogsPlainText(entries) {
  return (Array.isArray(entries) ? entries : [])
    .map((entry) => formatPluginLogEntryPlainText(entry))
    .filter(Boolean)
    .join('\n')
}

function fallbackCopyToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => false
    )
  }
  return Promise.resolve(false)
}

function isVisibleFocusable(el, boundaryEl) {
  if (!el || el.hidden || el.disabled) return false
  let node = el
  while (node && node !== boundaryEl) {
    if (node.hidden) return false
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const st = window.getComputedStyle(node)
      if (st.display === 'none' || st.visibility === 'hidden') return false
    } else if (node.style?.display === 'none' || node.style?.visibility === 'hidden') {
      return false
    }
    node = node.parentElement
  }
  return typeof el.focus === 'function'
}

function getLogsModalHeightBounds() {
  const rawHeight = typeof window !== 'undefined' ? window.innerHeight : 0
  const viewportHeight = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 900
  const maxH = Math.max(240, viewportHeight - 24)
  const minH = Math.min(360, maxH)
  return { minH, maxH, viewportHeight }
}

function clampLogsModalHeight(heightPx, bounds = getLogsModalHeightBounds()) {
  return Math.round(Math.min(bounds.maxH, Math.max(bounds.minH, heightPx)))
}

function getDefaultLogsModalHeight() {
  const bounds = getLogsModalHeightBounds()
  return clampLogsModalHeight(Math.min(720, Math.round(bounds.viewportHeight * 0.74)), bounds)
}

function getLogsStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    return null
  }
  return null
}

function readSavedLogsModalHeight() {
  try {
    const storage = getLogsStorage()
    if (!storage || typeof storage.getItem !== 'function') return null
    const raw = storage.getItem(LOGS_MODAL_HEIGHT_STORAGE_KEY)
    if (raw === null || raw === '') return null
    const parsed = Number(raw)
    if (!Number.isFinite(parsed) || parsed <= 0) return null
    return clampLogsModalHeight(parsed)
  } catch {
    return null
  }
}

function writeSavedLogsModalHeight(heightPx) {
  try {
    const storage = getLogsStorage()
    if (!storage || typeof storage.setItem !== 'function') return
    storage.setItem(LOGS_MODAL_HEIGHT_STORAGE_KEY, String(clampLogsModalHeight(heightPx)))
  } catch {
    // Ignore storage quota or security errors
  }
}

function clearSavedLogsModalHeight() {
  try {
    const storage = getLogsStorage()
    if (!storage || typeof storage.removeItem !== 'function') return
    storage.removeItem(LOGS_MODAL_HEIGHT_STORAGE_KEY)
  } catch {
    // Ignore storage security errors
  }
}

export async function openSharedPluginLogsModal(options) {
  if (typeof document === 'undefined' || !document.body) return
  ensureStylesInjected()

  const { rpc, onSubscribeUpdated, onViewed, copyText, mountModal, closeModal } = options || {}
  const modalAbort = new AbortController()
  const modalUid = `datanoa-logs-modal-${++logsModalSeq}`
  const previousActiveElement = document.activeElement || null

  let entries = []
  let latestSeq = 0
  let droppedCount = 0
  let maxEntries = DEFAULT_FETCH_LIMIT
  let activeLevel = 'all'
  let activeConnectionId = ''
  let searchQuery = ''
  const expandedSeqs = new Set()
  let liveEnabled = true
  let autoScroll = true
  let loading = true
  let errorMessage = ''
  let disposed = false
  let standaloneBackdrop = null
  let windowKeyHandler = null
  let activeResizeDrag = null
  let unsubscribeLive = null
  let copyTimer = null

  const card = document.createElement('div')
  card.className = 'datanoa-logs-modal'
  card.setAttribute('role', 'dialog')
  card.setAttribute('aria-modal', 'true')
  card.tabIndex = -1

  const savedHeight = readSavedLogsModalHeight()
  if (savedHeight !== null) {
    card.style.height = `${savedHeight}px`
  }

  // Header
  const head = document.createElement('div')
  head.className = 'datanoa-logs-head'

  const titleWrap = document.createElement('div')
  titleWrap.className = 'datanoa-logs-title-wrap'
  const headIcon = createLogsIconSvg(14)
  headIcon.classList.add('datanoa-logs-head-icon')
  const titleEl = document.createElement('h3')
  titleEl.id = `${modalUid}-title`
  titleEl.className = 'datanoa-logs-title'
  titleEl.textContent = t('shared.logs.title')
  card.setAttribute('aria-labelledby', titleEl.id)

  const countMetaEl = document.createElement('span')
  countMetaEl.className = 'datanoa-logs-count-meta'
  titleWrap.append(headIcon, titleEl, countMetaEl)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'datanoa-logs-action-btn is-ghost'
  closeBtn.setAttribute('data-logs-modal-close', '1')
  closeBtn.textContent = t('common.close')
  head.append(titleWrap, closeBtn)

  // Toolbar
  const toolbar = document.createElement('div')
  toolbar.className = 'datanoa-logs-toolbar'

  const filtersWrap = document.createElement('div')
  filtersWrap.className = 'datanoa-logs-filters'
  filtersWrap.setAttribute('role', 'group')
  filtersWrap.setAttribute('aria-label', t('shared.logs.filtersAria'))

  const filterDefs = [
    { level: 'all', labelKey: 'shared.logs.filterAll' },
    { level: 'info', labelKey: 'shared.logs.filterInfo' },
    { level: 'warn', labelKey: 'shared.logs.filterWarn' },
    { level: 'error', labelKey: 'common.error' },
  ]
  const filterBtns = new Map()
  for (const def of filterDefs) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'datanoa-logs-filter-btn'
    btn.dataset.level = def.level
    btn.setAttribute('aria-pressed', def.level === activeLevel ? 'true' : 'false')
    const labelSpan = document.createElement('span')
    labelSpan.textContent = t(def.labelKey)
    const countSpan = document.createElement('span')
    countSpan.className = 'datanoa-logs-filter-count'
    btn.append(labelSpan, countSpan)
    filtersWrap.appendChild(btn)
    filterBtns.set(def.level, { btn, countSpan })
  }

  const connSelect = document.createElement('select')
  connSelect.className = 'datanoa-logs-conn-filter'
  connSelect.setAttribute('aria-label', t('shared.logs.connectionFilterAria'))
  connSelect.hidden = true

  const searchInput = document.createElement('input')
  searchInput.type = 'search'
  searchInput.className = 'datanoa-logs-search'
  searchInput.placeholder = t('shared.logs.searchPlaceholder')
  searchInput.setAttribute('aria-label', t('shared.logs.searchAria'))
  searchInput.autocomplete = 'off'

  const actionsWrap = document.createElement('div')
  actionsWrap.className = 'datanoa-logs-actions'

  const liveBtn = document.createElement('button')
  liveBtn.type = 'button'
  liveBtn.className = 'datanoa-logs-action-btn is-live'
  liveBtn.setAttribute('data-logs-action', 'live')
  liveBtn.setAttribute('aria-pressed', 'true')
  liveBtn.title = t('shared.logs.liveTitle')
  const liveDot = document.createElement('span')
  liveDot.className = 'datanoa-logs-live-dot'
  liveDot.setAttribute('aria-hidden', 'true')
  const liveLabel = document.createElement('span')
  liveLabel.textContent = t('shared.logs.liveBtn')
  liveBtn.append(liveDot, liveLabel)

  const refreshBtn = document.createElement('button')
  refreshBtn.type = 'button'
  refreshBtn.className = 'datanoa-logs-action-btn is-ghost'
  refreshBtn.setAttribute('data-logs-action', 'refresh')
  refreshBtn.title = t('shared.logs.refreshTitle')
  refreshBtn.textContent = t('common.refresh')

  const copyBtn = document.createElement('button')
  copyBtn.type = 'button'
  copyBtn.className = 'datanoa-logs-action-btn'
  copyBtn.setAttribute('data-logs-action', 'copy')
  copyBtn.title = t('shared.logs.copyTitle')
  copyBtn.textContent = t('common.copy')

  const clearBtn = document.createElement('button')
  clearBtn.type = 'button'
  clearBtn.className = 'datanoa-logs-action-btn is-ghost'
  clearBtn.setAttribute('data-logs-action', 'clear')
  clearBtn.title = t('shared.logs.clearTitle')
  clearBtn.textContent = t('common.clear')

  actionsWrap.append(liveBtn, refreshBtn, copyBtn, clearBtn)
  toolbar.append(filtersWrap, connSelect, searchInput, actionsWrap)

  // Error banner
  const errorBanner = document.createElement('div')
  errorBanner.className = 'datanoa-logs-error-banner'
  errorBanner.setAttribute('role', 'alert')
  errorBanner.hidden = true

  // Log list viewport
  const listEl = document.createElement('div')
  listEl.className = 'datanoa-logs-list'
  listEl.setAttribute('role', 'log')
  listEl.setAttribute('aria-live', 'polite')

  // Footer
  const foot = document.createElement('div')
  foot.className = 'datanoa-logs-foot'
  const footMetaEl = document.createElement('span')
  footMetaEl.className = 'datanoa-logs-foot-meta'

  const autoScrollLabel = document.createElement('label')
  autoScrollLabel.className = 'datanoa-logs-autoscroll'
  const autoScrollCheck = document.createElement('input')
  autoScrollCheck.type = 'checkbox'
  autoScrollCheck.checked = autoScroll
  const autoScrollText = document.createElement('span')
  autoScrollText.textContent = t('shared.logs.autoScroll')
  autoScrollLabel.append(autoScrollCheck, autoScrollText)
  foot.append(footMetaEl, autoScrollLabel)

  // Bottom vertical drag resizer (must remain non-tabbable so Shift+Tab targets autoScrollCheck)
  const resizer = document.createElement('div')
  resizer.className = 'datanoa-logs-resizer'
  resizer.setAttribute('role', 'separator')
  resizer.setAttribute('aria-orientation', 'horizontal')
  resizer.setAttribute('aria-label', t('shared.logs.resizeAria'))
  resizer.title = t('shared.logs.resizeTitle')
  const initialBounds = getLogsModalHeightBounds()
  resizer.setAttribute('aria-valuemin', String(initialBounds.minH))
  resizer.setAttribute('aria-valuemax', String(initialBounds.maxH))
  if (savedHeight !== null) {
    resizer.setAttribute('aria-valuenow', String(savedHeight))
  }

  const resizerGrip = document.createElement('span')
  resizerGrip.className = 'datanoa-logs-resizer-grip'
  resizerGrip.setAttribute('aria-hidden', 'true')
  resizer.appendChild(resizerGrip)

  card.append(head, toolbar, errorBanner, listEl, foot, resizer)

  const syncConnectionFilterOptions = () => {
    const connMap = new Map()
    for (const entry of entries) {
      const cid = entry.connectionId || entry.errorDetail?.connectionId || ''
      if (!cid) continue
      const cname = entry.connectionName || entry.errorDetail?.connectionName || cid
      if (!connMap.has(cid)) connMap.set(cid, cname)
    }
    if (connMap.size === 0) {
      activeConnectionId = ''
      connSelect.hidden = true
      return
    }
    connSelect.hidden = false
    if (activeConnectionId && !connMap.has(activeConnectionId)) {
      activeConnectionId = ''
    }
    connSelect.replaceChildren()
    const allOpt = document.createElement('option')
    allOpt.value = ''
    allOpt.textContent = t('shared.logs.allConnections')
    connSelect.appendChild(allOpt)
    for (const [cid, cname] of connMap.entries()) {
      const opt = document.createElement('option')
      opt.value = cid
      opt.textContent = cname
      connSelect.appendChild(opt)
    }
    connSelect.value = activeConnectionId
  }

  const getFilteredEntries = () => {
    const q = searchQuery.trim().toLowerCase()
    return entries.filter((entry) => {
      if (activeLevel !== 'all' && entry.level !== activeLevel) return false
      if (activeConnectionId) {
        const entryConn = entry.connectionId || entry.errorDetail?.connectionId || ''
        if (entryConn !== activeConnectionId) return false
      }
      if (!q) return true
      const d = entry.errorDetail
      return (
        String(entry.source || '').toLowerCase().includes(q) ||
        String(entry.message || '').toLowerCase().includes(q) ||
        String(entry.level || '').toLowerCase().includes(q) ||
        String(entry.connectionName || '').toLowerCase().includes(q) ||
        String(entry.driver || '').toLowerCase().includes(q) ||
        String(entry.stage || '').toLowerCase().includes(q) ||
        String(d?.code || '').toLowerCase().includes(q) ||
        String(d?.sqlState || '').toLowerCase().includes(q) ||
        String(d?.target || '').toLowerCase().includes(q) ||
        String(d?.rawMessage || '').toLowerCase().includes(q) ||
        String(d?.remedy || '').toLowerCase().includes(q)
      )
    })
  }

  const buildErrorDetailPanel = (entry) => {
    const d = entry.errorDetail
    if (!d || typeof d !== 'object') return null
    const panel = document.createElement('div')
    panel.className = 'datanoa-log-detail-panel'

    const addRow = (label, value) => {
      if (value === undefined || value === null || value === '') return
      const row = document.createElement('div')
      row.className = 'datanoa-log-detail-row'
      const k = document.createElement('span')
      k.className = 'datanoa-log-detail-key'
      k.textContent = label
      const v = document.createElement('span')
      v.className = 'datanoa-log-detail-val'
      v.textContent = String(value)
      row.append(k, v)
      panel.appendChild(row)
    }

    const stageParts = [
      d.stage ? String(d.stage).toUpperCase() : '',
      d.operation || '',
      typeof d.durationMs === 'number' ? `${d.durationMs} ms` : '',
    ].filter(Boolean)
    addRow(t('shared.logs.detailStage'), stageParts.join(' · '))
    if (d.connectionName || d.driver) {
      addRow(
        t('shared.logs.detailConnection'),
        [d.connectionName || d.connectionId, d.driver ? `(${d.driver})` : ''].filter(Boolean).join(' ')
      )
    }
    addRow(t('shared.logs.detailTarget'), d.target)

    const codes = []
    if (d.code) codes.push(`code=${d.code}`)
    if (d.sqlState) codes.push(`sqlState=${d.sqlState}`)
    if (d.errno !== undefined) codes.push(`errno=${d.errno}`)
    if (d.severity) codes.push(`severity=${d.severity}`)
    if (d.position) codes.push(`pos=${d.position}`)
    if (d.httpStatus !== undefined) codes.push(`HTTP ${d.httpStatus}`)
    if (d.syscall) codes.push(`syscall=${d.syscall}`)
    if (d.address) codes.push(`endpoint=${d.address}${d.port ? `:${d.port}` : ''}`)
    addRow(t('shared.logs.detailCodes'), codes.join('  '))
    addRow(t('shared.logs.detailError'), d.rawMessage)
    addRow(t('shared.logs.detailInfo'), d.detail)
    addRow(t('shared.logs.detailHint'), d.hint)
    addRow(t('shared.logs.detailWhere'), d.where)

    if (d.sshStage || d.sshHop) {
      addRow('SSH', [d.sshStage, d.sshHop].filter(Boolean).join(' @ '))
    }
    if (d.tls && typeof d.tls === 'object') {
      const tlsLines = [
        d.tls.summary,
        d.tls.kind ? `kind=${d.tls.kind}${d.tls.code ? ` (${d.tls.code})` : ''}` : '',
        d.tls.certificateSubject ? `subject=${d.tls.certificateSubject}` : '',
        d.tls.certificateIssuer ? `issuer=${d.tls.certificateIssuer}` : '',
        d.tls.fingerprintSha256 ? `sha256=${d.tls.fingerprintSha256}` : '',
        d.tls.detail || '',
      ].filter(Boolean)
      addRow('TLS', tlsLines.join('\n'))
    }
    if (Array.isArray(d.causes) && d.causes.length > 0) {
      const causeText = d.causes
        .map((c, idx) => {
          const bits = [
            c.name,
            c.code ? `code=${c.code}` : '',
            c.errno !== undefined ? `errno=${c.errno}` : '',
            c.syscall ? `syscall=${c.syscall}` : '',
            c.address ? `${c.address}${c.port ? `:${c.port}` : ''}` : '',
            c.message,
          ].filter(Boolean)
          return `#${idx + 1} ${bits.join(' | ')}`
        })
        .join('\n')
      addRow(t('shared.logs.detailCauses'), causeText)
    }

    if (d.remedy) {
      const remedyEl = document.createElement('div')
      remedyEl.className = 'datanoa-log-detail-remedy'
      remedyEl.textContent = `${t('shared.logs.detailRemedy')}: ${d.remedy}`
      panel.appendChild(remedyEl)
    }

    if (d.stack) {
      const stackDetails = document.createElement('details')
      stackDetails.className = 'datanoa-log-detail-stack'
      const summary = document.createElement('summary')
      summary.textContent = t('shared.logs.detailStack')
      const pre = document.createElement('pre')
      pre.textContent = String(d.stack)
      stackDetails.append(summary, pre)
      panel.appendChild(stackDetails)
    }

    return panel
  }

  const notifyViewed = () => {
    if (typeof onViewed !== 'function') return
    let errorCount = 0
    let warnCount = 0
    for (const item of entries) {
      if (item.level === 'error') errorCount += 1
      else if (item.level === 'warn') warnCount += 1
    }
    onViewed({ latestSeq, errorCount, warnCount })
  }

  const render = () => {
    syncConnectionFilterOptions()
    const counts = { all: entries.length, info: 0, warn: 0, error: 0 }
    for (const item of entries) {
      if (item.level === 'error') counts.error += 1
      else if (item.level === 'warn') counts.warn += 1
      else counts.info += 1
    }

    countMetaEl.textContent = tp('shared.logs.countMeta', entries.length, {
      count: formatNumber(entries.length),
    })

    for (const [lvl, refs] of filterBtns.entries()) {
      refs.btn.setAttribute('aria-pressed', lvl === activeLevel ? 'true' : 'false')
      const count = counts[lvl] || 0
      refs.countSpan.textContent = count > 0 || lvl === 'all' ? formatNumber(count) : ''
    }

    if (errorMessage) {
      errorBanner.textContent = errorMessage
      errorBanner.hidden = false
    } else {
      errorBanner.textContent = ''
      errorBanner.hidden = true
    }

    const visible = getFilteredEntries()
    copyBtn.disabled = visible.length === 0
    clearBtn.disabled = clearing || entries.length === 0

    listEl.replaceChildren()
    if (loading && entries.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-logs-empty'
      empty.append(createLogsIconSvg(20))
      const msg = document.createElement('span')
      msg.textContent = t('shared.logs.loading')
      empty.appendChild(msg)
      listEl.appendChild(empty)
    } else if (visible.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-logs-empty'
      empty.append(createLogsIconSvg(20))
      const msg = document.createElement('span')
      msg.textContent = entries.length === 0 ? t('shared.logs.empty') : t('shared.logs.emptyFiltered')
      empty.appendChild(msg)
      listEl.appendChild(empty)
    } else {
      const frag = document.createDocumentFragment()
      for (const entry of visible) {
        const hasDetail = Boolean(entry.errorDetail && typeof entry.errorDetail === 'object')
        const isExpanded = hasDetail && expandedSeqs.has(entry.seq)
        const group = document.createElement('div')
        group.className = 'datanoa-log-entry-group'

        const row = document.createElement('div')
        row.className = `datanoa-log-row level-${entry.level || 'info'}${hasDetail ? ' has-detail' : ''}`

        const timeEl = document.createElement('span')
        timeEl.className = 'datanoa-log-time'
        timeEl.textContent = formatPluginLogTimestamp(entry.ts)

        const lvlEl = document.createElement('span')
        lvlEl.className = `datanoa-log-level level-${entry.level || 'info'}`
        // i18n-ignore: Log severity tag
        lvlEl.textContent = String(entry.level || 'info').toUpperCase()

        const srcEl = document.createElement('span')
        srcEl.className = 'datanoa-log-source'
        srcEl.textContent = `[${String(entry.source || 'Worker')}]`

        const msgWrap = document.createElement('div')
        msgWrap.className = 'datanoa-log-msg-wrap'

        const msgMain = document.createElement('div')
        msgMain.className = 'datanoa-log-msg-main'

        const stageTag = entry.stage || entry.errorDetail?.stage
        if (stageTag && stageTag !== 'unknown') {
          const stageBadge = document.createElement('span')
          stageBadge.className = 'datanoa-log-badge is-stage'
          stageBadge.textContent = String(stageTag).toUpperCase()
          msgMain.appendChild(stageBadge)
        }
        const connLabel = entry.connectionName || entry.errorDetail?.connectionName
        if (connLabel) {
          const connBadge = document.createElement('span')
          connBadge.className = 'datanoa-log-badge'
          connBadge.textContent = String(connLabel)
          msgMain.appendChild(connBadge)
        }

        const msgEl = document.createElement('span')
        msgEl.className = 'datanoa-log-msg'
        msgEl.textContent = String(entry.message || '')
        msgMain.appendChild(msgEl)

        const rowActions = document.createElement('span')
        rowActions.className = 'datanoa-log-row-actions'

        if (hasDetail) {
          const toggleBtn = document.createElement('button')
          toggleBtn.type = 'button'
          toggleBtn.className = 'datanoa-log-mini-btn'
          toggleBtn.setAttribute('data-logs-row-toggle', String(entry.seq))
          toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false')
          toggleBtn.textContent = isExpanded ? t('shared.logs.hideDetails') : t('shared.logs.showDetails')
          const toggleExpand = () => {
            if (expandedSeqs.has(entry.seq)) expandedSeqs.delete(entry.seq)
            else expandedSeqs.add(entry.seq)
            render()
          }
          toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation()
            toggleExpand()
          })
          row.addEventListener('click', toggleExpand)
          rowActions.appendChild(toggleBtn)
        }

        const copyRowBtn = document.createElement('button')
        copyRowBtn.type = 'button'
        copyRowBtn.className = 'datanoa-log-mini-btn'
        copyRowBtn.setAttribute('data-logs-row-copy', String(entry.seq))
        copyRowBtn.title = t('shared.logs.copyEntryTitle')
        copyRowBtn.textContent = t('common.copy')
        copyRowBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          const text = formatPluginLogEntryPlainText(entry)
          if (!text) return
          const copyFn = typeof copyText === 'function' ? copyText : fallbackCopyToClipboard
          void Promise.resolve(copyFn(text))
            .then((ok) => {
              if (disposed || ok === false) return
              copyRowBtn.textContent = t('common.copied')
              setTimeout(() => {
                if (!disposed && copyRowBtn.isConnected) {
                  copyRowBtn.textContent = t('common.copy')
                }
              }, 1200)
            })
            .catch(() => {})
        })
        rowActions.appendChild(copyRowBtn)

        msgWrap.append(msgMain, rowActions)
        row.append(timeEl, lvlEl, srcEl, msgWrap)
        group.appendChild(row)

        if (isExpanded) {
          const detailPanel = buildErrorDetailPanel(entry)
          if (detailPanel) group.appendChild(detailPanel)
        }

        frag.appendChild(group)
      }
      listEl.appendChild(frag)
      if (autoScroll) {
        listEl.scrollTop = listEl.scrollHeight
      }
    }

    const parts = [
      t('shared.logs.filteredMeta', {
        visible: formatNumber(visible.length),
        total: formatNumber(entries.length),
      }),
      t('shared.logs.bufferCap', { max: formatNumber(maxEntries) }),
    ]
    if (droppedCount > 0) {
      parts.push(
        t('shared.logs.droppedNote', {
          dropped: formatNumber(droppedCount),
          max: formatNumber(maxEntries),
        })
      )
    }
    footMetaEl.textContent = parts.join(' · ')
  }

  let fetchSeq = 0
  let fullRefreshInFlight = false
  let pendingLiveLatestSeq = 0
  const loadLogs = async (incremental = false) => {
    const seqId = ++fetchSeq
    if (!incremental) {
      fullRefreshInFlight = true
      loading = entries.length === 0
      render()
    }
    try {
      const input = incremental && latestSeq > 0 ? { sinceSeq: latestSeq, limit: maxEntries } : { limit: maxEntries }
      const snap = await rpc('logs.list', input, { signal: modalAbort.signal, timeoutMs: 4000 })
      if (disposed || seqId !== fetchSeq) return
      const incoming = Array.isArray(snap?.entries) ? snap.entries : []
      const prevDroppedCount = droppedCount
      if (typeof snap?.maxEntries === 'number' && snap.maxEntries > 0) maxEntries = snap.maxEntries
      if (typeof snap?.droppedCount === 'number') droppedCount = snap.droppedCount
      if (typeof snap?.latestSeq === 'number') latestSeq = snap.latestSeq
      let needsFullReload = false
      if (incremental && input.sinceSeq) {
        const seen = new Set(entries.map((e) => e.seq))
        let newUniqueCount = 0
        for (const item of incoming) {
          if (!seen.has(item.seq)) newUniqueCount += 1
        }
        const expectedMinTotal = Math.min(maxEntries, entries.length + newUniqueCount)
        const bufferCleared =
          (typeof snap?.totalCount === 'number' &&
            (snap.totalCount === 0 || snap.totalCount < expectedMinTotal)) ||
          (typeof snap?.droppedCount === 'number' && snap.droppedCount < prevDroppedCount)
        if (bufferCleared) {
          entries = incoming
          if (typeof snap?.totalCount === 'number' && incoming.length < snap.totalCount) {
            needsFullReload = true
          }
        } else if (incoming.length > 0) {
          for (const item of incoming) {
            if (!seen.has(item.seq)) {
              entries.push(item)
              seen.add(item.seq)
            }
          }
          if (entries.length > maxEntries) {
            entries = entries.slice(entries.length - maxEntries)
          }
        }
      } else {
        entries = incoming
      }
      errorMessage = ''
      loading = false
      render()
      notifyViewed()
      if (needsFullReload) {
        void loadLogs(false)
      }
    } catch (err) {
      if (disposed || seqId !== fetchSeq) return
      loading = false
      errorMessage = t('shared.logs.loadFailed', {
        message: err instanceof Error ? err.message : String(err || ''),
      })
      render()
    } finally {
      if (!incremental && seqId === fetchSeq) {
        fullRefreshInFlight = false
        if (!disposed && liveEnabled && pendingLiveLatestSeq > latestSeq) {
          pendingLiveLatestSeq = 0
          void loadLogs(true)
        }
      }
    }
  }

  let focusRestored = false
  const restorePreviousFocus = () => {
    if (focusRestored) return
    focusRestored = true
    if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
      try {
        if (previousActiveElement.isConnected !== false) {
          previousActiveElement.focus({ preventScroll: true })
        }
      } catch {
        try {
          previousActiveElement.focus()
        } catch {
          // Ignore focus restore errors
        }
      }
    }
  }

  const stopActiveResizeDrag = (shouldPersist) => {
    if (!activeResizeDrag) {
      if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.remove('datanoa-logs-resizing')
      }
      return
    }
    const drag = activeResizeDrag
    activeResizeDrag = null
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      if (drag.kind === 'pointer') {
        window.removeEventListener('pointermove', drag.onMove)
        window.removeEventListener('pointerup', drag.onEnd)
        window.removeEventListener('pointercancel', drag.onCancel)
      } else {
        window.removeEventListener('mousemove', drag.onMove)
        window.removeEventListener('mouseup', drag.onEnd)
      }
      window.removeEventListener('blur', drag.onEnd)
    }
    resizer.classList.remove('is-resizing')
    if (typeof document !== 'undefined' && document.body?.classList) {
      document.body.classList.remove('datanoa-logs-resizing')
    }
    if (shouldPersist && drag.didMove) {
      writeSavedLogsModalHeight(drag.currentHeight)
    }
  }

  const cleanupListeners = () => {
    if (disposed) return
    disposed = true
    stopActiveResizeDrag(false)
    modalAbort.abort()
    if (copyTimer !== null) {
      clearTimeout(copyTimer)
      copyTimer = null
    }
    if (typeof unsubscribeLive === 'function') {
      try {
        unsubscribeLive()
      } catch {
        // Ignore unsubscribe error
      }
      unsubscribeLive = null
    }
    if (windowKeyHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', windowKeyHandler, true)
      windowKeyHandler = null
    }
  }

  const onHostDismiss = () => {
    cleanupListeners()
    restorePreviousFocus()
  }

  const close = () => {
    cleanupListeners()
    if (standaloneBackdrop) {
      if (standaloneBackdrop.parentNode) {
        standaloneBackdrop.parentNode.removeChild(standaloneBackdrop)
      }
      standaloneBackdrop = null
      restorePreviousFocus()
      return
    }
    if (typeof closeModal === 'function') {
      closeModal()
    }
    restorePreviousFocus()
  }

  for (const [lvl, refs] of filterBtns.entries()) {
    refs.btn.addEventListener('click', () => {
      activeLevel = lvl
      render()
    })
  }

  connSelect.addEventListener('change', () => {
    activeConnectionId = connSelect.value
    render()
  })

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value
    render()
  })

  liveBtn.addEventListener('click', () => {
    liveEnabled = !liveEnabled
    liveBtn.setAttribute('aria-pressed', liveEnabled ? 'true' : 'false')
    if (liveEnabled) {
      void loadLogs(true)
    }
  })

  refreshBtn.addEventListener('click', () => {
    void loadLogs(false)
  })

  copyBtn.addEventListener('click', () => {
    const text = formatPluginLogsPlainText(getFilteredEntries())
    if (!text) return
    const copyFn = typeof copyText === 'function' ? copyText : fallbackCopyToClipboard
    void (async () => {
      try {
        const ok = await copyFn(text)
        if (disposed || ok === false) return
        copyBtn.textContent = t('common.copied')
        if (copyTimer !== null) clearTimeout(copyTimer)
        copyTimer = setTimeout(() => {
          copyTimer = null
          if (!disposed) copyBtn.textContent = t('common.copy')
        }, 1500)
      } catch {
        // Ignore clipboard denial errors
      }
    })()
  })

  let clearing = false
  clearBtn.addEventListener('click', () => {
    if (clearing || disposed) return
    clearing = true
    clearBtn.disabled = true
    fetchSeq += 1
    fullRefreshInFlight = false
    pendingLiveLatestSeq = 0
    void (async () => {
      try {
        const res = await rpc('logs.clear', undefined, { signal: modalAbort.signal, timeoutMs: 4000 })
        if (disposed) return
        fetchSeq += 1
        entries = []
        droppedCount = 0
        if (typeof res?.latestSeq === 'number') latestSeq = res.latestSeq
        errorMessage = ''
        render()
        notifyViewed()
      } catch (err) {
        if (disposed) return
        errorMessage = t('shared.logs.clearFailed', {
          message: err instanceof Error ? err.message : String(err || ''),
        })
        render()
      } finally {
        clearing = false
        if (!disposed) clearBtn.disabled = clearing || entries.length === 0
      }
    })()
  })

  autoScrollCheck.addEventListener('change', () => {
    autoScroll = autoScrollCheck.checked
    if (autoScroll) {
      listEl.scrollTop = listEl.scrollHeight
    }
  })

  closeBtn.addEventListener('click', close)

  const getCurrentCardHeight = () => {
    const styleH = Number.parseFloat(card.style?.height || '')
    if (Number.isFinite(styleH) && styleH > 0) {
      return clampLogsModalHeight(styleH)
    }
    const rectH = card.getBoundingClientRect?.().height
    if (Number.isFinite(rectH) && rectH >= 100) {
      return clampLogsModalHeight(rectH)
    }
    return getDefaultLogsModalHeight()
  }

  const startResizeDrag = (ev) => {
    if (disposed || activeResizeDrag) return
    if (typeof ev.button === 'number' && ev.button !== 0) return
    if (ev.isPrimary === false) return
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    ev.preventDefault?.()

    const kind = ev.type === 'pointerdown' ? 'pointer' : 'mouse'
    const bounds = getLogsModalHeightBounds()
    const startY = Number(ev.clientY) || 0
    const startHeight = getCurrentCardHeight()
    const drag = {
      kind,
      currentHeight: startHeight,
      didMove: false,
      onMove: null,
      onEnd: null,
      onCancel: null,
    }

    resizer.setAttribute('aria-valuemin', String(bounds.minH))
    resizer.setAttribute('aria-valuemax', String(bounds.maxH))
    resizer.classList.add('is-resizing')
    if (typeof document !== 'undefined' && document.body?.classList) {
      document.body.classList.add('datanoa-logs-resizing')
    }

    drag.onMove = (moveEv) => {
      if (disposed) {
        stopActiveResizeDrag(false)
        return
      }
      if (
        moveEv.isTrusted &&
        typeof moveEv.buttons === 'number' &&
        moveEv.buttons === 0 &&
        (kind === 'mouse' || moveEv.pointerType === 'mouse')
      ) {
        stopActiveResizeDrag(true)
        return
      }
      const clientY = Number(moveEv.clientY)
      if (!Number.isFinite(clientY)) return
      const next = clampLogsModalHeight(startHeight + (clientY - startY) * 2, bounds)
      if (clientY !== startY) {
        drag.didMove = true
      }
      drag.currentHeight = next
      card.style.height = `${next}px`
      resizer.setAttribute('aria-valuenow', String(next))
    }
    drag.onEnd = () => stopActiveResizeDrag(true)
    drag.onCancel = () => stopActiveResizeDrag(false)

    activeResizeDrag = drag
    if (kind === 'pointer') {
      window.addEventListener('pointermove', drag.onMove)
      window.addEventListener('pointerup', drag.onEnd)
      window.addEventListener('pointercancel', drag.onCancel)
    } else {
      window.addEventListener('mousemove', drag.onMove)
      window.addEventListener('mouseup', drag.onEnd)
    }
    window.addEventListener('blur', drag.onEnd)
  }

  resizer.addEventListener('pointerdown', startResizeDrag)
  resizer.addEventListener('mousedown', startResizeDrag)
  resizer.addEventListener('dblclick', (ev) => {
    ev.preventDefault?.()
    stopActiveResizeDrag(false)
    card.style.height = ''
    resizer.removeAttribute('aria-valuenow')
    clearSavedLogsModalHeight()
  })

  if (typeof onSubscribeUpdated === 'function') {
    const sub = onSubscribeUpdated((ev) => {
      if (disposed || !liveEnabled || clearing) return
      if (ev && typeof ev.totalCount === 'number' && ev.totalCount === 0 && entries.length > 0) {
        fetchSeq += 1
        fullRefreshInFlight = false
        entries = []
        droppedCount = 0
        latestSeq = typeof ev.latestSeq === 'number' ? ev.latestSeq : latestSeq
        render()
        notifyViewed()
        return
      }
      if (!ev || typeof ev.latestSeq !== 'number' || ev.latestSeq > latestSeq) {
        if (fullRefreshInFlight) {
          if (ev && typeof ev.latestSeq === 'number') {
            pendingLiveLatestSeq = Math.max(pendingLiveLatestSeq, ev.latestSeq)
          }
          return
        }
        void loadLogs(true)
      }
    })
    if (typeof sub === 'function') {
      unsubscribeLive = sub
    } else if (sub && typeof sub.dispose === 'function') {
      unsubscribeLive = () => sub.dispose()
    }
  }

  const hasHigherOverlayAboveLogs = () => {
    if (typeof document === 'undefined') return false
    if (card.isConnected === false) return true
    const sshOverlay = document.querySelector('.datanoa-ssh-trust-overlay')
    if (sshOverlay && !sshOverlay.hidden) return true
    const panelApproval = document.getElementById('mcpApprovalModal')
    if (panelApproval && !panelApproval.hidden) return true
    const sharedApproval = document.querySelector('.datanoa-mcp-approval-modal')
    if (sharedApproval && !sharedApproval.hidden && !card.contains(sharedApproval)) return true
    return false
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    windowKeyHandler = (ev) => {
      if (disposed || hasHigherOverlayAboveLogs()) return
      if (ev.key === 'Escape') {
        ev.preventDefault()
        ev.stopPropagation()
        ev.stopImmediatePropagation?.()
        close()
        return
      }
      if (ev.key === 'Tab') {
        const focusables = Array.from(card.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) =>
          isVisibleFocusable(el, card)
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        const active = document.activeElement
        const inside = active && active !== card && typeof card.contains === 'function' && card.contains(active)
        if (ev.shiftKey) {
          if (active === first || !inside) {
            ev.preventDefault()
            ev.stopPropagation()
            ev.stopImmediatePropagation?.()
            last.focus()
          }
        } else if (active === last || !inside) {
          ev.preventDefault()
          ev.stopPropagation()
          ev.stopImmediatePropagation?.()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', windowKeyHandler, true)
  }

  render()

  if (typeof mountModal === 'function') {
    mountModal(card, () => true, onHostDismiss)
    if (disposed) return
    card.focus?.()
  } else {
    for (const stale of Array.from(document.querySelectorAll('.datanoa-logs-backdrop'))) {
      if (typeof stale._closeLogsModal === 'function') {
        stale._closeLogsModal()
      } else if (stale.parentNode) {
        stale.parentNode.removeChild(stale)
      }
    }
    standaloneBackdrop = document.createElement('div')
    standaloneBackdrop.className = 'modal-backdrop datanoa-logs-backdrop'
    standaloneBackdrop._closeLogsModal = close
    let pointerDownTarget = null
    standaloneBackdrop.addEventListener('pointerdown', (e) => {
      pointerDownTarget = e.target
    })
    standaloneBackdrop.addEventListener('mousedown', (e) => {
      pointerDownTarget = e.target
    })
    standaloneBackdrop.addEventListener('click', (e) => {
      const startedOnBackdrop = !pointerDownTarget || pointerDownTarget === standaloneBackdrop
      pointerDownTarget = null
      if (e.target === standaloneBackdrop && startedOnBackdrop) close()
    })
    standaloneBackdrop.appendChild(card)
    document.body.appendChild(standaloneBackdrop)
    card.focus?.()
  }

  await loadLogs(false)
}
