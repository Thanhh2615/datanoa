// src/editor/theme-grid.ts
// Fullscreen Studio Data Grid, Selection, Pinned Columns, Filter Bar, Query Banner & Value Inspector CSS

export const EDITOR_GRID_STYLE = `
  /* Sub-header Bar for Data Grid (Fixed Header Row + Responsive Horizontal Action Bar) */
  .datanoa-grid-subbar {
    container-type: inline-size;
    container-name: datanoa-subbar;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
    font-size: 12px;
    color: var(--muted);
    flex-shrink: 0;
  }

  .datanoa-grid-subbar-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: nowrap;
    gap: 4px 8px;
    min-height: 32px;
    padding: 4px 10px;
  }

  .datanoa-grid-subbar-row::-webkit-scrollbar,
  .datanoa-grid-actionbar::-webkit-scrollbar {
    display: none;
  }

  .datanoa-grid-subbar-left {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: nowrap;
    min-width: 0;
    flex: 1 1 auto;
  }

  .datanoa-grid-subbar-left .datanoa-btn-group {
    flex-wrap: nowrap;
    flex-shrink: 0;
  }

  .datanoa-grid-subbar-right {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: nowrap;
    margin-left: auto;
    min-width: 0;
    flex-shrink: 0;
  }

  .datanoa-grid-actionbar {
    display: flex;
    align-items: center;
    padding: 4px 10px;
    border-top: 1px solid var(--border);
    background: var(--surface);
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .datanoa-grid-actionbar[hidden] {
    display: none;
  }

  .datanoa-grid-actionbar-group {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 4px;
    width: 100%;
    min-width: max-content;
  }

  .datanoa-grid-actionbar .datanoa-btn-sm {
    padding: 0 8px;
    gap: 4px;
    flex-shrink: 0;
  }

  .datanoa-grid-actionbar .datanoa-grid-rail-icon {
    display: none;
  }

  /* Equal left/right edges: align Schema/Export utilities flush right under pager controls */
  .datanoa-grid-actionbar-group > .datanoa-grid-subbar-sep-split {
    margin-left: auto;
    margin-right: 0;
    width: 0;
    background: transparent;
  }

  .datanoa-grid-actionbar .datanoa-select-sm.datanoa-export-select {
    width: 92px;
    min-width: 86px;
    max-width: 98px;
    padding: 0 6px;
    flex-shrink: 0;
  }

  @container datanoa-subbar (max-width: 940px) {
    .datanoa-grid-subbar-row {
      padding: 4px 8px;
      gap: 4px;
    }

    .datanoa-grid-actionbar {
      padding: 4px 8px;
    }

    .datanoa-grid-actionbar-group {
      gap: 3px;
    }

    .datanoa-grid-actionbar .datanoa-btn-sm {
      padding: 0 7px;
    }

    .datanoa-grid-actionbar .datanoa-grid-subbar-sep {
      margin: 0 1px;
    }

    .datanoa-grid-actionbar-group > .datanoa-grid-subbar-sep-split {
      margin-left: auto;
      margin-right: 0;
      width: 0;
      background: transparent;
    }
  }

  /* Compact tile actions (+, -, </>, revert, columns, import) to SVG icons before Export can orphan-wrap */
  @container datanoa-subbar (max-width: 840px) {
    .datanoa-grid-actionbar .datanoa-grid-rail-action-tile {
      width: 26px;
      min-width: 26px;
      padding: 0;
    }

    .datanoa-grid-actionbar .datanoa-grid-rail-action-tile .datanoa-grid-action-icon {
      display: block;
      width: 13px;
      height: 13px;
    }

    .datanoa-grid-actionbar .datanoa-grid-rail-action-tile .datanoa-grid-action-label {
      display: none;
    }
  }

  /* Compact remaining icon-equipped actions (Transpose, Edit Cell, Edit Table, Clone) on narrow split panes */
  @container datanoa-subbar (max-width: 620px) {
    .datanoa-grid-actionbar button:not(.datanoa-btn-primary) {
      width: 26px;
      min-width: 26px;
      padding: 0;
    }

    .datanoa-grid-actionbar button:not(.datanoa-btn-primary) .datanoa-grid-rail-icon,
    .datanoa-grid-actionbar button:not(.datanoa-btn-primary) .datanoa-grid-action-icon {
      display: block;
      width: 13px;
      height: 13px;
    }

    .datanoa-grid-actionbar button:not(.datanoa-btn-primary) .datanoa-grid-rail-label,
    .datanoa-grid-actionbar button:not(.datanoa-btn-primary) .datanoa-grid-action-label {
      display: none;
    }

    .datanoa-grid-actionbar .datanoa-select-sm.datanoa-export-select {
      width: 84px;
      min-width: 80px;
    }
  }

  @container datanoa-subbar (max-width: 560px) {
    .datanoa-grid-subbar-row {
      overflow-x: auto;
      scrollbar-width: none;
    }

    .datanoa-grid-subbar-left {
      flex: 0 0 auto;
    }

    .datanoa-grid-subbar-title {
      max-width: 120px;
    }
  }

  @container datanoa-subbar (max-width: 450px) {
    .datanoa-grid-actionbar-group > .datanoa-grid-subbar-sep-split {
      margin-left: 1px;
      margin-right: 1px;
      width: 1px;
      background: var(--border);
    }
  }

  .datanoa-grid-subbar-title {
    font-weight: 600;
    color: var(--text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    margin-right: 4px;
  }

  .datanoa-page-info {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    padding: 0 2px;
  }

  /* Studio Grid Filter Toolbar */
  .datanoa-grid-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px 10px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
    flex-shrink: 0;
  }

  .datanoa-filter-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: 1 1 160px;
    min-width: 110px;
  }

  .datanoa-filter-label {
    font-size: 12px;
    font-weight: 600;
    font-family: var(--mono-font);
    color: var(--muted);
    white-space: nowrap;
  }

  .datanoa-filter-input {
    flex: 1 1 110px;
    min-width: 80px;
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font-family: var(--mono-font);
    font-size: 12px;
  }

  .datanoa-filter-input::placeholder {
    color: var(--muted-dim);
    font-family: var(--ui-font);
  }

  .datanoa-filter-input:focus {
    border-color: var(--accent-ring);
  }

  .datanoa-filter-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    background: var(--surface);
  }

  .datanoa-client-search {
    width: 150px;
    flex: 0 1 180px;
    min-width: 110px;
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font-size: 12px;
  }

  .datanoa-client-search:focus {
    border-color: var(--accent-ring);
  }

  /* DML Preview Inline Drawer */
  .datanoa-dml-preview {
    max-height: 160px;
    overflow: auto;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
    flex-shrink: 0;
  }

  .datanoa-dml-pre {
    margin: 0;
    padding: 8px 12px;
    font-family: var(--mono-font);
    font-size: 12px;
    line-height: 1.5;
    color: var(--text);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .datanoa-grid-area {
    flex: 1 1 66%;
    overflow: hidden;
    position: relative;
    background: var(--bg);
    min-height: 0;
    contain: layout style paint;
  }

  /* Virtualized Data Grid */
  .datanoa-grid-container {
    width: 100%;
    height: 100%;
    overflow: auto;
    position: relative;
    contain: strict;
  }

  .datanoa-grid-container:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: -2px;
  }

  .datanoa-grid-table {
    border-collapse: separate;
    border-spacing: 0;
    width: max-content;
    font-size: 12px;
    table-layout: fixed;
    font-variant-numeric: tabular-nums;
    box-sizing: border-box;
  }

  .datanoa-grid-table.datanoa-grid-empty-table {
    min-width: 100%;
  }

  .datanoa-grid-table.datanoa-grid-empty-no-cols {
    width: 100%;
  }

  .datanoa-grid-table.datanoa-grid-empty-no-cols .datanoa-grid-empty-cell {
    border-right: 0;
    border-bottom: 0;
    padding: 44px 24px;
  }

  .datanoa-grid-table.transposed {
    width: auto;
    min-width: 0;
    table-layout: fixed;
  }

  .datanoa-grid-table.transposed.datanoa-grid-empty-table {
    width: 100%;
    min-width: 100%;
    table-layout: auto;
  }

  .datanoa-grid-header {
    position: sticky;
    top: 0;
    z-index: 10;
    background: var(--card);
    border-bottom: 1px solid var(--border);
  }

  .datanoa-th {
    position: relative;
    height: 26px;
    padding: 0 8px;
    text-align: left;
    font-weight: 600;
    font-size: 12px;
    color: var(--muted);
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    background: var(--card);
    white-space: nowrap;
    overflow: visible;
    user-select: none;
    cursor: pointer;
    box-sizing: border-box;
  }

  .datanoa-th.datanoa-th-rownum {
    position: sticky;
    left: 0;
    z-index: 16;
    text-align: right;
    color: var(--muted-dim);
    border-right: 1px solid var(--border-strong);
    cursor: pointer;
  }

  .datanoa-th.datanoa-th-rownum:hover {
    color: var(--text);
    background: var(--raised);
  }

  .datanoa-th:hover:not(.datanoa-th-rownum),
  .datanoa-th.sorted {
    color: var(--text);
    background: var(--raised);
  }

  .datanoa-th.datanoa-th-selected {
    color: var(--text);
    background: color-mix(in srgb, var(--accent-ring) 14%, var(--card));
  }

  html.light .datanoa-th.datanoa-th-selected,
  body.light .datanoa-th.datanoa-th-selected {
    color: var(--text);
    background: color-mix(in srgb, var(--accent-ring) 12%, var(--card));
  }

  .datanoa-th-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  .datanoa-th-rownum .datanoa-th-inner {
    justify-content: flex-end;
  }

  .datanoa-th-title-group {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    overflow: hidden;
  }

  .datanoa-th-label {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-th-type {
    margin-left: auto;
    flex: 0 2 auto;
    min-width: 0;
    max-width: 68px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    font-family: var(--mono-font);
    font-size: 10px;
    font-weight: 400;
    line-height: 1;
    letter-spacing: 0.01em;
    color: var(--muted-dim);
  }

  .datanoa-th-type[data-type-tone='string'] {
    color: var(--info);
  }

  .datanoa-th-type[data-type-tone='number'] {
    color: var(--ok);
  }

  .datanoa-th-type[data-type-tone='date'] {
    color: var(--warn);
  }

  .datanoa-th-type[data-type-tone='bool'] {
    color: color-mix(in srgb, var(--accent-ring) 65%, var(--muted));
  }

  .datanoa-th-type[data-type-tone='json'] {
    color: var(--muted);
  }

  .datanoa-th-type[data-type-tone='binary'] {
    color: var(--muted-dim);
  }

  html.light .datanoa-th-type:not([data-type-tone]),
  body.light .datanoa-th-type:not([data-type-tone]),
  html.light .datanoa-th-type[data-type-tone='binary'],
  body.light .datanoa-th-type[data-type-tone='binary'],
  html.light .datanoa-transpose-type,
  body.light .datanoa-transpose-type {
    color: var(--muted);
  }

  .datanoa-th-pin-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-right: 4px;
    color: var(--accent-ring);
    font-size: 10px;
    opacity: 0.9;
  }

  .datanoa-col-filter-btn,
  .datanoa-col-select-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 0;
    height: 16px;
    padding: 0;
    margin-left: 0;
    border: 0 solid transparent;
    border-radius: 3px;
    background: transparent;
    color: var(--muted-dim);
    cursor: pointer;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
  }

  .datanoa-th:hover .datanoa-col-filter-btn,
  .datanoa-col-filter-btn.active,
  .datanoa-col-filter-btn:focus-visible,
  .datanoa-th:hover .datanoa-col-select-btn,
  .datanoa-th.datanoa-th-selected .datanoa-col-select-btn,
  .datanoa-col-select-btn:focus-visible {
    width: 16px;
    margin-left: 4px;
    border-width: 1px;
    opacity: 1;
    pointer-events: auto;
  }

  .datanoa-col-filter-btn:hover,
  .datanoa-col-select-btn:hover {
    background: var(--hover);
    border-color: var(--border-strong);
    color: var(--text);
  }

  .datanoa-col-filter-btn.active {
    color: var(--text);
    background: color-mix(in srgb, var(--accent-ring) 16%, transparent);
    border-color: color-mix(in srgb, var(--accent-ring) 55%, transparent);
  }

  .datanoa-col-filter-popover {
    position: fixed;
    z-index: 10050;
    width: 230px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    background: var(--popover);
    color: var(--text);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--menu-shadow);
    font-size: 12px;
  }

  .datanoa-col-filter-title {
    font-weight: 600;
    font-size: 11.5px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-col-filter-select,
  .datanoa-col-filter-input {
    width: 100%;
    box-sizing: border-box;
  }

  .datanoa-col-filter-actions {
    display: flex;
    align-items: center;
    gap: 5px;
    justify-content: flex-end;
    margin-top: 2px;
  }

  .datanoa-th.datanoa-th-selected .datanoa-col-select-btn {
    color: var(--text);
  }

  .datanoa-th-row-label {
    position: sticky;
    left: 0;
    z-index: 6;
    background: var(--surface);
    color: var(--text);
    font-weight: 500;
    border-right: 2px solid var(--border-strong);
  }

  .datanoa-th.datanoa-th-row-label {
    z-index: 16;
    background: var(--card);
    font-weight: 600;
    cursor: default;
  }

  .datanoa-grid-table.transposed .datanoa-tr:hover .datanoa-td.datanoa-th-row-label {
    background: color-mix(in srgb, var(--text) 6%, var(--surface));
  }

  .datanoa-transpose-field-name {
    color: var(--text);
    font-weight: 500;
  }

  .datanoa-transpose-pk {
    color: var(--info);
    font-size: 10px;
    font-weight: 600;
  }

  .datanoa-transpose-type {
    color: var(--muted-dim);
    font-size: 11px;
    font-weight: 400;
  }

  .datanoa-grid-table.transposed .datanoa-th-transpose-row {
    cursor: default;
  }

  .datanoa-grid-table.transposed .datanoa-th-transpose-row:hover {
    color: var(--text);
    background: var(--raised);
  }

  .datanoa-th-sort-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-left: 4px;
    width: 14px;
    height: 14px;
    color: var(--muted);
  }

  .datanoa-th.sorted .datanoa-th-sort-icon {
    color: var(--text);
  }

  .datanoa-resize-handle {
    position: absolute;
    right: -3px;
    top: 0;
    bottom: 0;
    width: 7px;
    cursor: col-resize;
    user-select: none;
    z-index: 12;
  }

  .datanoa-resize-handle::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 3px;
    width: 2px;
    background: transparent;
    transition: background 0.1s ease;
  }

  .datanoa-resize-handle:hover::after,
  .datanoa-resize-handle.resizing::after {
    background: var(--accent-ring);
  }

  .datanoa-resize-guide {
    position: fixed;
    left: 0;
    top: 0;
    width: 2px;
    background: var(--accent-ring);
    pointer-events: none;
    z-index: 9999;
    will-change: transform;
  }

  .datanoa-grid-container.datanoa-grid-resizing tbody {
    pointer-events: none;
  }

  .datanoa-tr {
    height: 22px;
    line-height: 21px;
    max-height: 22px;
    box-sizing: border-box;
  }

  .datanoa-tr.datanoa-tr-even {
    background: color-mix(in srgb, var(--text) 2.5%, var(--bg));
  }

  .datanoa-tr:hover {
    background: var(--hover);
  }

  .datanoa-tr.datanoa-row-selected {
    background: color-mix(in srgb, var(--text) 4%, var(--bg));
  }

  .datanoa-tr.datanoa-row-inserted,
  .datanoa-tr.datanoa-row-inserted:hover {
    background: color-mix(in srgb, var(--ok) 12%, transparent);
  }

  .datanoa-tr.datanoa-row-deleted,
  .datanoa-tr.datanoa-row-deleted:hover {
    background: color-mix(in srgb, var(--danger) 14%, transparent);
  }

  .datanoa-tr.datanoa-row-deleted .datanoa-td {
    text-decoration: line-through;
    color: var(--danger);
  }

  .datanoa-td {
    height: 22px;
    line-height: 21px;
    padding: 0 8px;
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: none;
    cursor: default;
    box-sizing: border-box;
    contain: style;
  }

  .datanoa-td.datanoa-h-spacer {
    padding: 0;
    border-right: none;
    background: transparent;
    pointer-events: none;
  }

  .datanoa-td.datanoa-cell-selected {
    outline: 1px solid var(--sel-focus);
    outline-offset: -1px;
    z-index: 2;
  }

  .datanoa-td.datanoa-cell-selected:not(.datanoa-col-pinned):not(.datanoa-th-row-label):not(.datanoa-td-rownum) {
    position: relative;
  }

  .datanoa-td.datanoa-cell-in-range {
    --sel-t: 0 0 0 0 transparent;
    --sel-r: 0 0 0 0 transparent;
    --sel-b: 0 0 0 0 transparent;
    --sel-l: 0 0 0 0 transparent;
    background: var(--sel-fill);
    box-shadow: var(--sel-t), var(--sel-r), var(--sel-b), var(--sel-l);
  }

  .datanoa-td.datanoa-cell-in-range.datanoa-cell-selected {
    background: color-mix(in srgb, var(--accent-ring) 6%, transparent);
    outline: 1px solid var(--sel-focus);
    outline-offset: -1px;
  }

  .datanoa-td.datanoa-range-top {
    --sel-t: inset 0 1px 0 0 var(--sel-edge);
  }

  .datanoa-td.datanoa-range-right {
    --sel-r: inset -1px 0 0 0 var(--sel-edge);
  }

  .datanoa-td.datanoa-range-bottom {
    --sel-b: inset 0 -1px 0 0 var(--sel-edge);
  }

  .datanoa-td.datanoa-range-left {
    --sel-l: inset 1px 0 0 0 var(--sel-edge);
  }

  .datanoa-td.datanoa-cell-staged {
    background: color-mix(in srgb, var(--info) 16%, transparent);
    font-weight: 500;
  }

  .datanoa-td.datanoa-cell-match {
    background: color-mix(in srgb, var(--warn) 22%, transparent);
  }

  .datanoa-td.datanoa-cell-match-active {
    background: color-mix(in srgb, var(--warn) 42%, transparent);
    outline: 1.5px solid var(--warn);
    outline-offset: -1.5px;
    z-index: 3;
  }

  /* Pinned / Frozen Columns (strictly opaque color-mix in Dark & Light modes) */
  .datanoa-col-pinned {
    position: sticky;
    z-index: 5;
    background: var(--bg);
  }

  .datanoa-tr.datanoa-tr-even .datanoa-col-pinned {
    background: color-mix(in srgb, var(--text) 2.5%, var(--bg));
  }

  .datanoa-tr:hover .datanoa-col-pinned {
    background: color-mix(in srgb, var(--text) 7%, var(--bg));
  }

  .datanoa-tr.datanoa-row-selected .datanoa-col-pinned {
    background: color-mix(in srgb, var(--accent-ring) 12%, var(--bg));
  }

  .datanoa-tr.datanoa-row-inserted .datanoa-col-pinned {
    background: color-mix(in srgb, var(--ok) 12%, var(--bg));
  }

  .datanoa-tr.datanoa-row-deleted .datanoa-col-pinned {
    background: color-mix(in srgb, var(--danger) 14%, var(--bg));
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-in-range {
    background: color-mix(in srgb, var(--accent-ring) 10%, var(--bg));
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-selected,
  .datanoa-td.datanoa-col-pinned.datanoa-cell-in-range.datanoa-cell-selected {
    background: color-mix(in srgb, var(--accent-ring) 14%, var(--bg));
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-staged {
    background: color-mix(in srgb, var(--info) 20%, var(--bg));
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-match {
    background: color-mix(in srgb, var(--warn) 22%, var(--bg));
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-match-active {
    background: color-mix(in srgb, var(--warn) 42%, var(--bg));
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-saving {
    background: color-mix(in srgb, var(--info) 24%, var(--bg)) !important;
  }

  .datanoa-td.datanoa-col-pinned.datanoa-cell-conflict {
    background: color-mix(in srgb, var(--danger) 26%, var(--bg)) !important;
  }

  .datanoa-th.datanoa-col-pinned {
    position: sticky;
    z-index: 14;
    background: var(--card);
  }

  .datanoa-th.datanoa-col-pinned:hover,
  .datanoa-th.datanoa-col-pinned.sorted {
    background: var(--raised);
  }

  .datanoa-th.datanoa-col-pinned.datanoa-th-selected {
    background: color-mix(in srgb, var(--accent-ring) 16%, var(--card));
  }

  .datanoa-col-pinned-last {
    border-right: 1px solid var(--border-strong);
    box-shadow: 3px 0 6px -2px rgba(0, 0, 0, 0.35);
  }

  html.light .datanoa-col-pinned-last,
  body.light .datanoa-col-pinned-last {
    box-shadow: 3px 0 6px -2px rgba(15, 23, 42, 0.14);
  }

  .datanoa-td.datanoa-cell-in-range.datanoa-col-pinned-last {
    box-shadow: var(--sel-t), var(--sel-r), var(--sel-b), var(--sel-l), 3px 0 6px -2px rgba(0, 0, 0, 0.35);
  }

  html.light .datanoa-td.datanoa-cell-in-range.datanoa-col-pinned-last,
  body.light .datanoa-td.datanoa-cell-in-range.datanoa-col-pinned-last {
    box-shadow: var(--sel-t), var(--sel-r), var(--sel-b), var(--sel-l), 3px 0 6px -2px rgba(15, 23, 42, 0.14);
  }

  /* Foreign Key Jump Badge inside FK cells */
  .datanoa-td.datanoa-td-has-fk {
    padding-right: 24px;
  }

  .datanoa-td.datanoa-td-has-fk:not(.datanoa-col-pinned):not(.datanoa-th-row-label):not(.datanoa-td-rownum),
  .datanoa-td.datanoa-cell-match-active:not(.datanoa-col-pinned):not(.datanoa-th-row-label):not(.datanoa-td-rownum),
  .datanoa-td.editing:not(.datanoa-col-pinned):not(.datanoa-th-row-label):not(.datanoa-td-rownum) {
    position: relative;
  }

  .datanoa-fk-badge {
    position: absolute;
    right: 3px;
    top: 50%;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    padding: 0;
    border-radius: 3px;
    border: 1px solid color-mix(in srgb, var(--info) 38%, transparent);
    background: color-mix(in srgb, var(--info) 12%, transparent);
    color: var(--info);
    font-size: 10px;
    line-height: 1;
    cursor: pointer;
    opacity: 0.72;
    transition: opacity 0.12s ease, background 0.12s ease, border-color 0.12s ease;
  }

  .datanoa-td:hover .datanoa-fk-badge,
  .datanoa-fk-badge:hover,
  .datanoa-fk-badge:focus-visible {
    opacity: 1;
    background: color-mix(in srgb, var(--info) 24%, transparent);
    border-color: var(--info);
  }

  .datanoa-td.editing {
    padding: 0;
    background: var(--input-bg);
  }

  .datanoa-td-rownum {
    position: sticky;
    left: 0;
    z-index: 6;
    font-family: var(--mono-font);
    font-size: 12px;
    font-style: normal;
    color: var(--muted-dim);
    text-align: right;
    padding: 0 8px;
    background: var(--surface);
    user-select: none;
    cursor: pointer;
    border-right: 1px solid var(--border-strong);
    border-bottom: 1px solid var(--border);
    box-sizing: border-box;
  }

  .datanoa-tr:hover .datanoa-td-rownum,
  html.light .datanoa-tr:hover .datanoa-td-rownum,
  body.light .datanoa-tr:hover .datanoa-td-rownum {
    background: color-mix(in srgb, var(--text) 7%, var(--surface));
  }

  .datanoa-tr.datanoa-row-selected .datanoa-td-rownum {
    color: var(--text);
    background: var(--raised);
  }

  .datanoa-td-rownum.row-selected,
  .datanoa-tr.datanoa-row-selected .datanoa-td-rownum.row-selected {
    color: var(--text);
    background: color-mix(in srgb, var(--accent-ring) 16%, var(--surface));
    font-weight: 600;
  }

  .datanoa-tr.datanoa-row-inserted .datanoa-td-rownum {
    color: var(--ok);
    font-weight: 600;
    box-shadow: inset 3px 0 0 0 var(--ok);
    background: color-mix(in srgb, var(--ok) 12%, var(--surface));
  }

  .datanoa-row-badge {
    display: inline-block;
    padding: 0 4px;
    border-radius: 3px;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
    line-height: 14px;
    background: color-mix(in srgb, var(--ok) 18%, transparent);
    color: var(--ok);
    border: 1px solid color-mix(in srgb, var(--ok) 42%, transparent);
    vertical-align: middle;
  }

  .datanoa-tr.datanoa-row-deleted .datanoa-td-rownum {
    color: var(--danger);
    box-shadow: inset 3px 0 0 0 var(--danger);
    background: color-mix(in srgb, var(--danger) 14%, var(--surface));
  }

  .datanoa-inline-input {
    width: 100%;
    height: 100%;
    font: inherit;
    font-size: 12px;
    padding: 0 7px;
    margin: 0;
    border: 1.5px solid var(--accent-ring);
    background: var(--input-bg);
    color: var(--text);
    user-select: text;
    box-sizing: border-box;
  }

  /* Cell Value Types */
  .datanoa-cell-null {
    color: var(--muted-dim);
    font-style: italic;
  }

  .datanoa-grid-empty-cell {
    padding: 28px 16px;
    text-align: center;
    color: var(--muted);
    font-style: italic;
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    box-sizing: border-box;
  }

  .datanoa-cell-numeric {
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-family: var(--mono-font);
  }

  .datanoa-cell-json {
    font-family: var(--mono-font);
    color: var(--info);
  }

  .datanoa-cell-text {
    color: var(--text);
  }

  .datanoa-cell-saving {
    background: color-mix(in srgb, var(--info) 22%, transparent) !important;
  }

  .datanoa-cell-conflict {
    background: color-mix(in srgb, var(--danger) 26%, transparent) !important;
    animation: flash-conflict 0.9s ease-out;
  }

  @keyframes flash-conflict {
    0% { background: var(--danger); color: var(--danger-fg); }
    100% { background: color-mix(in srgb, var(--danger) 26%, transparent); }
  }

  /* Dockable Bottom Value / JSON Inspector Drawer */
  .datanoa-value-inspector {
    border-top: 1px solid var(--border);
    background: var(--surface);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    height: 220px;
    min-height: 140px;
    max-height: 75%;
    overflow: hidden;
  }

  .datanoa-value-inspector-resizer {
    position: relative;
    height: 8px;
    flex-shrink: 0;
    cursor: row-resize;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    user-select: none;
  }

  .datanoa-value-inspector-resizer::before {
    content: '';
    width: 36px;
    height: 2px;
    border-radius: 2px;
    background: var(--border-strong);
    transform-origin: center;
    transition: background-color 140ms ease, transform 140ms ease;
  }

  .datanoa-value-inspector-resizer::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: -3px;
    bottom: -3px;
  }

  .datanoa-value-inspector-resizer:hover::before,
  .datanoa-value-inspector-resizer:focus-visible::before,
  .datanoa-value-inspector-resizer.resizing::before {
    background: var(--accent-ring);
    transform: scaleX(1.35);
  }

  .datanoa-value-inspector-resizer:focus-visible {
    outline: 1px solid var(--accent-ring);
    outline-offset: -1px;
  }

  .datanoa-value-inspector-body {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 12px;
    min-height: 0;
    overflow: hidden;
  }

  .datanoa-value-inspector-body .datanoa-json-status {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .datanoa-value-textarea {
    width: 100%;
    flex: 1 1 auto;
    min-height: 80px;
    height: 100%;
    padding: 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font-family: var(--mono-font);
    font-size: 12px;
    line-height: 1.45;
    resize: none;
    user-select: text;
  }

  .datanoa-value-textarea:focus {
    border-color: var(--accent-ring);
  }

  /* Fixed Right-Click Context Menu (Escapes overflow ancestors) */
  .datanoa-context-menu {
    position: fixed;
    z-index: 9999;
    min-width: 196px;
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    padding: 4px;
    border-radius: var(--radius);
    border: 1px solid var(--border-strong);
    background: var(--popover);
    box-shadow: var(--menu-shadow);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .datanoa-context-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: 8px;
    width: 100%;
    min-width: 0;
    padding: 6px 9px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--text);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .datanoa-context-item:hover:not(:disabled) {
    background: var(--hover);
  }

  .datanoa-context-item:disabled {
    opacity: 1;
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-context-item.danger {
    color: var(--danger);
  }

  .datanoa-context-sep {
    height: 1px;
    flex-shrink: 0;
    background: var(--border);
    margin: 2px 4px;
  }


  /* Query Execution Feedback Banner (Success & Error) */
  .datanoa-query-banner {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    margin: 8px 12px 4px 12px;
    padding: 8px 12px;
    border-radius: var(--radius);
    border: 1px solid var(--border-strong);
    font-size: 12px;
    line-height: 1.4;
    flex-shrink: 0;
  }

  .datanoa-query-banner.success {
    border: 1px solid color-mix(in srgb, var(--ok) 35%, var(--border));
    background: color-mix(in srgb, var(--ok) 8%, var(--surface));
    border-radius: var(--r-sm, 6px);
    color: var(--text);
  }

  .datanoa-query-banner.error {
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--border));
    background: color-mix(in srgb, var(--danger) 8%, var(--surface));
    border-radius: var(--r-sm, 6px);
    color: var(--text);
  }

  .datanoa-query-banner-body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .datanoa-query-banner-title {
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .datanoa-query-banner.success .datanoa-query-banner-title {
    color: var(--ok);
  }

  .datanoa-query-banner.error .datanoa-query-banner-title {
    color: var(--danger);
  }

  .datanoa-query-banner-detail {
    font-family: var(--mono-font);
    font-size: 12px;
    color: var(--text);
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 88px;
    overflow-y: auto;
  }

  .datanoa-query-banner-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    flex-shrink: 0;
  }


  /* Status Bar Selection Aggregate Readout */
  .datanoa-status-selection {
    display: inline-block;
    height: 20px;
    line-height: 18px;
    padding: 0 7px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: color-mix(in srgb, var(--text) 4%, var(--surface));
    color: var(--text);
    font-size: 11px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: middle;
    transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-status-selection:hover {
    background: var(--raised);
    border-color: var(--sel-edge);
  }

  /* Columns Visibility & Pin Popover */
  .datanoa-cols-popover {
    position: fixed;
    z-index: 10045;
    width: 268px;
    max-height: 360px;
    display: flex;
    flex-direction: column;
    background: var(--popover);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--menu-shadow);
    overflow: hidden;
  }

  .datanoa-cols-popover-head {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 6px;
    padding: 7px 8px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }

  .datanoa-cols-popover-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    contain: layout style;
  }

  .datanoa-cols-popover-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: 6px;
    padding: 4px 6px;
    border-radius: 4px;
    font-size: 12px;
  }

  .datanoa-cols-popover-row:hover {
    background: var(--hover);
  }

  /* Find & Highlight Inline Nav */
  .datanoa-find-nav {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .datanoa-find-count {
    font-family: var(--mono-font);
    font-size: 11.5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    padding: 0 4px;
    white-space: nowrap;
  }

  /* Bulk Fill Value Inline Popover */
  .datanoa-bulk-fill-popover {
    position: fixed;
    z-index: 10050;
    width: 276px;
    padding: 10px;
    border-radius: var(--radius);
    border: 1px solid var(--border-strong);
    background: var(--popover);
    box-shadow: var(--menu-shadow);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .datanoa-bulk-fill-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
  }

  .datanoa-bulk-fill-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
  }


  /* Value Inspector Badges, History Search, Clear Filter & Error Retry CTAs */
  .datanoa-null-badge {
    display: inline-flex;
    align-items: center;
    height: 19px;
    padding: 0 6px;
    border-radius: 4px;
    border: 1px solid var(--border-strong);
    background: var(--raised);
    color: var(--muted);
    font-family: var(--mono-font);
    font-size: 11px;
    font-weight: 600;
    font-style: italic;
  }

  .datanoa-json-status {
    display: inline-flex;
    align-items: center;
    height: 19px;
    padding: 0 6px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }

  .datanoa-json-status.valid {
    color: var(--ok);
    border: 1px solid color-mix(in srgb, var(--ok) 40%, transparent);
    background: color-mix(in srgb, var(--ok) 12%, transparent);
  }

  .datanoa-json-status.invalid {
    color: var(--danger);
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 12%, transparent);
  }

  .datanoa-history-search {
    height: 22px;
    flex: 1 1 180px;
    width: 180px;
    max-width: 180px;
    min-width: 48px;
    padding: 0 7px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }

  .datanoa-filter-clear-btn {
    height: 24px;
    min-width: 24px;
    padding: 0 6px;
    border-radius: 4px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--muted);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    flex-shrink: 0;
  }

  .datanoa-filter-clear-btn:hover:not(:disabled) {
    color: var(--danger);
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }

  .datanoa-error-retry-btn {
    border-color: color-mix(in srgb, var(--accent-ring) 65%, var(--border-strong));
    color: var(--text);
  }

  .datanoa-error-retry-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent-ring) 14%, transparent);
  }


  /* Compact Responsive Grid Chrome under 900px */
  @media (max-width: 900px) {
    .datanoa-toolbar {
      padding: 4px 8px;
      gap: 6px;
    }

    .datanoa-sql-toolbar {
      padding: 4px 8px;
      gap: 4px;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .datanoa-grid-toolbar .datanoa-btn-sm {
      padding: 0 6px;
      height: 22px;
      font-size: 11.5px;
    }

    .datanoa-grid-toolbar {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 3px 8px;
      gap: 4px;
    }

    .datanoa-filter-group {
      flex: 1 0 115px;
      min-width: 110px;
      gap: 4px;
    }

    .datanoa-client-search {
      width: 115px;
      flex: 0 0 115px;
      min-width: 95px;
    }
  }

  /* Cell Wrapping, Header Drag-Reorder & Conditional Highlighting (v1.3.0) */
  .datanoa-tr-wrap .datanoa-td,
  .datanoa-td.datanoa-cell-wrap {
    white-space: pre-wrap;
    word-break: break-word;
    line-height: 16px;
    vertical-align: top;
    overflow: hidden;
  }

  .datanoa-th-drop-target {
    box-shadow: inset 3px 0 0 var(--accent, var(--orca-primary, #38bdf8));
  }

  /* Row-level conditional highlights exclude cells with cell-level highlights so cell > row */
  .datanoa-tr.datanoa-hl-info > .datanoa-td:not(.datanoa-cell-selected):not(.datanoa-cell-in-range):not(.datanoa-hl-cell):not(.datanoa-hl-info):not(.datanoa-hl-ok):not(.datanoa-hl-warn):not(.datanoa-hl-danger):not(.datanoa-hl-accent) {
    background: color-mix(in srgb, var(--info, #3b82f6) 14%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr.datanoa-hl-ok > .datanoa-td:not(.datanoa-cell-selected):not(.datanoa-cell-in-range):not(.datanoa-hl-cell):not(.datanoa-hl-info):not(.datanoa-hl-ok):not(.datanoa-hl-warn):not(.datanoa-hl-danger):not(.datanoa-hl-accent) {
    background: color-mix(in srgb, var(--ok, #22c55e) 15%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr.datanoa-hl-warn > .datanoa-td:not(.datanoa-cell-selected):not(.datanoa-cell-in-range):not(.datanoa-hl-cell):not(.datanoa-hl-info):not(.datanoa-hl-ok):not(.datanoa-hl-warn):not(.datanoa-hl-danger):not(.datanoa-hl-accent) {
    background: color-mix(in srgb, var(--warn, #f59e0b) 16%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr.datanoa-hl-danger > .datanoa-td:not(.datanoa-cell-selected):not(.datanoa-cell-in-range):not(.datanoa-hl-cell):not(.datanoa-hl-info):not(.datanoa-hl-ok):not(.datanoa-hl-warn):not(.datanoa-hl-danger):not(.datanoa-hl-accent) {
    background: color-mix(in srgb, var(--danger, var(--orca-destructive, #ef4444)) 16%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr.datanoa-hl-accent > .datanoa-td:not(.datanoa-cell-selected):not(.datanoa-cell-in-range):not(.datanoa-hl-cell):not(.datanoa-hl-info):not(.datanoa-hl-ok):not(.datanoa-hl-warn):not(.datanoa-hl-danger):not(.datanoa-hl-accent) {
    background: color-mix(in srgb, var(--accent-ring, var(--orca-primary, #8b5cf6)) 18%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  /* Cell-level conditional highlights override row-level highlights in both Dark & Light themes */
  .datanoa-tr > .datanoa-td.datanoa-hl-info:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-cell.datanoa-hl-info:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-info:not(.datanoa-cell-selected):not(.datanoa-cell-in-range) {
    background: color-mix(in srgb, var(--info, #3b82f6) 14%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr > .datanoa-td.datanoa-hl-ok:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-cell.datanoa-hl-ok:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-ok:not(.datanoa-cell-selected):not(.datanoa-cell-in-range) {
    background: color-mix(in srgb, var(--ok, #22c55e) 15%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr > .datanoa-td.datanoa-hl-warn:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-cell.datanoa-hl-warn:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-warn:not(.datanoa-cell-selected):not(.datanoa-cell-in-range) {
    background: color-mix(in srgb, var(--warn, #f59e0b) 16%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr > .datanoa-td.datanoa-hl-danger:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-cell.datanoa-hl-danger:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-danger:not(.datanoa-cell-selected):not(.datanoa-cell-in-range) {
    background: color-mix(in srgb, var(--danger, var(--orca-destructive, #ef4444)) 16%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-tr > .datanoa-td.datanoa-hl-accent:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-cell.datanoa-hl-accent:not(.datanoa-cell-selected):not(.datanoa-cell-in-range),
  .datanoa-td.datanoa-hl-accent:not(.datanoa-cell-selected):not(.datanoa-cell-in-range) {
    background: color-mix(in srgb, var(--accent-ring, var(--orca-primary, #8b5cf6)) 18%, transparent);
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-cols-grip {
    color: var(--muted-dim, #8c8c8c);
    cursor: grab;
    font-size: 11px;
    letter-spacing: -1px;
    user-select: none;
  }

  .datanoa-cols-row-drop-target {
    border-top: 2px solid var(--accent-ring, var(--orca-primary, #38bdf8));
  }

  .datanoa-cols-popover-section {
    border-top: 1px solid var(--border, var(--orca-border, #2a2a2a));
    flex-shrink: 0;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    color: var(--text, var(--t1, var(--fg, #e6e6e6)));
  }

  .datanoa-cols-wrap-label,
  .datanoa-cols-wrap-lines,
  .datanoa-cols-hl-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .datanoa-cols-lines-input {
    width: 54px;
    height: 22px;
    padding: 0 6px;
  }

  .datanoa-cols-hl-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 140px;
    overflow: auto;
  }

  .datanoa-cols-hl-row {
    display: grid;
    grid-template-columns: 1fr 74px 1fr 56px 66px 24px;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
  }

  .datanoa-grid-stage {
    display: flex;
    flex-direction: row;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .datanoa-grid-pane-main {
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    position: relative;
    display: flex;
    flex-direction: column;
  }

  .datanoa-grid-subbar-sep {
    width: 1px;
    height: 14px;
    background: var(--border);
    margin: 0 2px;
    flex-shrink: 0;
  }

  .datanoa-grid-subbar .datanoa-grid-rail-icon {
    width: 12px;
    height: 12px;
  }

  .datanoa-grid-subbar .datanoa-grid-action-icon {
    display: none;
  }

  .datanoa-grid-view-rail {
    width: 74px;
    flex: 0 0 74px;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    padding: 6px 4px;
    background: var(--surface, var(--bg));
    border-right: 1px solid var(--border);
    box-sizing: border-box;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
    scroll-padding: 6px;
    scrollbar-width: none;
    -ms-overflow-style: none;
    z-index: 2;
  }

  .datanoa-grid-view-rail::after {
    content: '';
    display: block;
    flex: 1 1 0;
    min-height: 0;
    margin-top: 4px;
    pointer-events: none;
    background: linear-gradient(
      to bottom,
      color-mix(in srgb, var(--border) 65%, transparent) 0 1px,
      transparent 1px 100%
    );
  }

  .datanoa-grid-view-rail::-webkit-scrollbar {
    width: 0;
    height: 0;
    display: none;
  }

  .datanoa-grid-view-rail[hidden] {
    display: none;
  }

  .datanoa-grid-rail-sep {
    width: auto;
    height: 1px;
    background: var(--border);
    margin: 2px 2px;
    flex-shrink: 0;
  }

  .datanoa-grid-rail-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
    align-content: start;
    gap: 4px;
    width: 100%;
    min-width: 0;
    flex-shrink: 0;
  }

  .datanoa-grid-rail-actions > .datanoa-grid-rail-sep {
    grid-column: 1 / -1;
    margin: 2px 2px;
  }

  .datanoa-grid-rail-actions > button,
  .datanoa-grid-rail-actions > select {
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
    border-radius: var(--radius-control, 6px);
    flex-shrink: 0;
  }

  .datanoa-grid-rail-actions > button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--btn-fg);
    padding: 0;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile {
    width: 100%;
    height: 30px;
    min-height: 30px;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile .datanoa-grid-action-label {
    display: none;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile .datanoa-grid-action-icon {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile.is-loading .datanoa-live-timer {
    display: none;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-wide {
    grid-column: 1 / -1;
    width: 100%;
    height: 32px;
    min-height: 32px;
    padding: 0 4px;
    gap: 4px;
    font-size: 11px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-wide .datanoa-grid-action-icon {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
  }

  .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-wide .datanoa-grid-action-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-grid-rail-actions > button:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--btn-hover-fg);
  }

  .datanoa-grid-rail-actions > button.active:not(:disabled) {
    background: color-mix(in srgb, var(--text) 10%, var(--surface, var(--bg)));
    border-color: color-mix(in srgb, var(--text) 24%, var(--border));
    color: var(--text);
    font-weight: 600;
  }

  .datanoa-grid-rail-actions > button.datanoa-btn-primary.has-staged:not(:disabled) {
    background: var(--primary);
    border-color: var(--primary);
    color: var(--primary-fg);
    font-weight: 600;
  }

  .datanoa-grid-rail-actions > button.datanoa-btn-primary.has-staged:hover:not(:disabled) {
    background: var(--primary-hover, color-mix(in srgb, var(--primary) 88%, var(--bg)));
    border-color: var(--primary);
    color: var(--primary-fg);
  }

  .datanoa-grid-rail-actions > button:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-grid-rail-actions > select,
  .datanoa-grid-rail-actions > select.datanoa-export-select {
    grid-column: 1 / -1;
    width: 100%;
    min-width: 0;
    max-width: 100%;
    height: 32px;
    min-height: 32px;
    padding: 0 13px 0 4px;
    appearance: none;
    -webkit-appearance: none;
    background-color: var(--btn-bg);
    background-image:
      linear-gradient(45deg, transparent 50%, var(--muted) 50%),
      linear-gradient(135deg, var(--muted) 50%, transparent 50%);
    background-position:
      calc(100% - 9px) 50%,
      calc(100% - 5px) 50%;
    background-size: 4px 4px, 4px 4px;
    background-repeat: no-repeat;
    border: 1px solid var(--btn-border);
    color: var(--btn-fg);
    font-size: 11px;
    font-weight: 500;
  }

  .datanoa-grid-rail-actions > select:hover:not(:disabled),
  .datanoa-grid-rail-actions > select.datanoa-export-select:hover:not(:disabled) {
    background-color: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
  }

  .datanoa-grid-rail-icon {
    width: 15px;
    height: 15px;
    flex-shrink: 0;
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-label {
    display: block;
    max-width: 100%;
    font-size: 11px;
    font-weight: 500;
    line-height: 1.15;
    letter-spacing: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: center;
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn {
    position: relative;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: 32px;
    padding: 2px 2px;
    gap: 2px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: var(--radius-control, 6px);
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn:hover:not(:disabled) {
    background: var(--hover);
    border-color: var(--border);
    color: var(--text);
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn.active {
    background: color-mix(in srgb, var(--text) 10%, var(--surface, var(--bg)));
    border-color: color-mix(in srgb, var(--text) 24%, var(--border));
    color: var(--text);
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn.active .datanoa-grid-rail-icon {
    color: var(--text);
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn.active .datanoa-grid-rail-label {
    font-weight: 600;
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn.active::before {
    content: '';
    position: absolute;
    left: -4px;
    top: 5px;
    bottom: 5px;
    width: 2px;
    border-radius: 0 2px 2px 0;
    background: var(--text);
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn:disabled {
    opacity: 0.45;
    background: transparent;
    border-color: transparent;
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn:disabled .datanoa-grid-rail-icon {
    opacity: 0.7;
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn:disabled::before {
    display: none;
  }

  .datanoa-grid-view-rail .datanoa-grid-rail-btn:focus-visible,
  .datanoa-grid-rail-actions > button:focus-visible,
  .datanoa-grid-rail-actions > select:focus-visible,
  .datanoa-grid-rail-toggle-btn:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: 1px;
  }

  @media (pointer: coarse) {
    .datanoa-grid-view-rail .datanoa-grid-rail-btn {
      min-height: 44px;
      padding: 6px 4px;
    }

    .datanoa-grid-rail-actions > button,
    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile,
    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-wide,
    .datanoa-grid-rail-actions > select {
      height: 44px;
      min-height: 44px;
    }

    .datanoa-grid-rail-toggle-btn {
      min-width: 44px;
      min-height: 44px;
    }
  }

  @media (max-width: 600px) {
    .datanoa-grid-stage {
      flex-direction: column;
    }

    .datanoa-grid-view-rail {
      width: 100%;
      height: auto;
      min-height: 40px;
      flex: 0 0 auto;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      padding: 4px 6px;
      border-right: none;
      border-bottom: 1px solid var(--border);
      max-height: 45%;
      overflow: auto;
      scroll-padding: 6px;
    }

    .datanoa-grid-view-rail::after {
      display: none;
    }

    .datanoa-grid-rail-sep {
      width: 1px;
      height: 18px;
      margin: 0 2px;
    }

    .datanoa-grid-rail-actions {
      display: flex;
      flex: 1 0 100%;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      padding-top: 4px;
      border-top: 1px solid var(--border);
    }

    .datanoa-grid-rail-actions > button,
    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile,
    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-wide,
    .datanoa-grid-rail-actions > select,
    .datanoa-grid-rail-actions > select.datanoa-export-select {
      width: auto;
      height: 28px;
      min-height: 28px;
      padding: 0 8px;
      font-size: 11px;
      flex: 0 1 auto;
    }

    .datanoa-grid-rail-actions > select,
    .datanoa-grid-rail-actions > select.datanoa-export-select {
      padding: 0 20px 0 8px;
      background-position:
        calc(100% - 11px) 50%,
        calc(100% - 7px) 50%;
    }

    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile .datanoa-grid-action-label {
      display: inline;
    }

    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile .datanoa-grid-action-icon {
      width: 12px;
      height: 12px;
    }

    .datanoa-grid-rail-actions > .datanoa-grid-rail-sep:first-child {
      display: none;
    }

    .datanoa-grid-rail-actions .datanoa-grid-rail-sep {
      width: 1px;
      height: 16px;
      margin: 0 2px;
    }

    .datanoa-grid-view-rail .datanoa-grid-rail-btn {
      flex: 0 1 auto;
      width: auto;
      min-width: 36px;
      max-width: 140px;
      height: 32px;
      min-height: 32px;
      padding: 0 8px;
      gap: 4px;
      flex-direction: row;
    }

    .datanoa-grid-view-rail .datanoa-grid-rail-icon {
      width: 14px;
      height: 14px;
    }

    .datanoa-grid-view-rail .datanoa-grid-rail-label {
      flex: 0 1 auto;
      min-width: 0;
      font-size: 11px;
      max-width: 100%;
      text-align: left;
    }

    .datanoa-grid-view-rail .datanoa-grid-rail-btn.active::before {
      left: 6px;
      right: 6px;
      top: auto;
      bottom: -4px;
      width: auto;
      height: 2px;
      border-radius: 2px 2px 0 0;
    }
  }

  @media (max-width: 600px) and (pointer: coarse) {
    .datanoa-grid-rail-actions > button,
    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-tile,
    .datanoa-grid-rail-actions > button.datanoa-grid-rail-action-wide,
    .datanoa-grid-rail-actions > select,
    .datanoa-grid-rail-actions > select.datanoa-export-select,
    .datanoa-grid-view-rail .datanoa-grid-rail-btn {
      height: 44px;
      min-height: 44px;
      padding: 0 10px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .datanoa-grid-view-rail .datanoa-grid-rail-btn {
      transition: none;
    }
  }
`
