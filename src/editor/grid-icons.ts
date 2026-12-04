// src/editor/grid-icons.ts
// Shared DOM traversal helpers, SVG icon builders, and fixed popup clamping for VirtualDataGrid

import { updateLoadingButtonOriginalLabel } from './db-icons.js'

export function isEditableInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return target.isContentEditable === true
}

export function findClosestTableCell(target: EventTarget | null): HTMLTableCellElement | null {
  if (!(target instanceof Node)) return null
  let cur: Node | null = target
  while (cur) {
    if (cur instanceof HTMLTableCellElement) {
      return cur
    }
    cur = cur.parentNode
  }
  return null
}

export function findClosestFkBadge(target: EventTarget | null): HTMLButtonElement | null {
  if (!(target instanceof Node)) return null
  let cur: Node | null = target
  while (cur) {
    if (cur instanceof HTMLButtonElement && cur.classList.contains('datanoa-fk-badge')) {
      return cur
    }
    cur = cur.parentNode
  }
  return null
}

export function createSvgEl(tag: string, attrs: Record<string, string>): Element {
  const el =
    typeof document.createElementNS === 'function'
      ? document.createElementNS('http://www.w3.org/2000/svg', tag)
      : document.createElement(tag)
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val)
  }
  return el
}

export function createSortArrowSvg(direction: 'ASC' | 'DESC'): Element {
  const svg = createSvgEl('svg', {
    width: '11',
    height: '11',
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  svg.appendChild(createSvgEl('path', { d: 'M6 9.5V2.5' }))
  svg.appendChild(
    createSvgEl('path', {
      d: direction === 'ASC' ? 'M2.75 5.75L6 2.5L9.25 5.75' : 'M2.75 6.25L6 9.5L9.25 6.25',
    })
  )
  return svg
}

export function createColSelectSvg(): Element {
  const svg = createSvgEl('svg', {
    width: '10',
    height: '10',
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  svg.appendChild(createSvgEl('path', { d: 'M3 4.5L6 7.5L9 4.5' }))
  return svg
}

export function createPinSvg(): Element {
  const svg = createSvgEl('svg', {
    width: '10',
    height: '10',
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.4',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  svg.appendChild(createSvgEl('path', { d: 'M4 2h4l-.5 3.5L9 7H3l1.5-1.5L4 2z' }))
  svg.appendChild(createSvgEl('path', { d: 'M6 7v3.5' }))
  return svg
}

export function createFkJumpSvg(): Element {
  const svg = createSvgEl('svg', {
    width: '10',
    height: '10',
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  svg.appendChild(createSvgEl('path', { d: 'M3.5 8.5L8.5 3.5' }))
  svg.appendChild(createSvgEl('path', { d: 'M4.5 3.5h4v4' }))
  return svg
}

export type GridRailIconKind = 'table' | 'transpose' | 'inspect' | 'editTable' | 'railDock'
export type GridActionIconKind =
  | 'addRow'
  | 'delRow'
  | 'clone'
  | 'dmlPreview'
  | 'revert'
  | 'columns'
  | 'importData'

function createRailBaseSvg(size: string, className = 'datanoa-grid-rail-icon'): Element {
  return createSvgEl('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: className,
    'aria-hidden': 'true',
  })
}

export function createGridRailIconSvg(kind: GridRailIconKind): Element {
  const svg = createRailBaseSvg('16')
  if (kind === 'table') {
    svg.appendChild(createSvgEl('rect', { x: '2', y: '2.5', width: '12', height: '11', rx: '1.75' }))
    svg.appendChild(createSvgEl('path', { d: 'M2 6.25h12M6 6.25v7.25' }))
    return svg
  }
  if (kind === 'transpose') {
    svg.appendChild(createSvgEl('path', { d: 'M11 2.25 13.75 5 11 7.75' }))
    svg.appendChild(createSvgEl('path', { d: 'M2.25 8V6.5A1.5 1.5 0 0 1 3.75 5h10' }))
    svg.appendChild(createSvgEl('path', { d: 'M5 13.75 2.25 11 5 8.25' }))
    svg.appendChild(createSvgEl('path', { d: 'M13.75 8v1.5A1.5 1.5 0 0 1 12.25 11h-10' }))
    return svg
  }
  if (kind === 'inspect') {
    svg.appendChild(createSvgEl('rect', { x: '2', y: '2.5', width: '12', height: '11', rx: '1.75' }))
    svg.appendChild(createSvgEl('path', { d: 'M9.75 2.5v11M4.5 6.25h2.75M4.5 9.25h2.75' }))
    return svg
  }
  if (kind === 'editTable') {
    svg.appendChild(createSvgEl('path', { d: 'M3 4.5h10M3 8h5.25M3 11.5h4.25' }))
    svg.appendChild(createSvgEl('path', { d: 'm10.75 11.75 2.75-2.75a1.1 1.1 0 0 1 1.55 1.55l-2.75 2.75-2.05.5.5-2.05z' }))
    return svg
  }
  svg.appendChild(createSvgEl('rect', { x: '2', y: '2.5', width: '12', height: '11', rx: '1.75' }))
  svg.appendChild(createSvgEl('path', { d: 'M5.75 2.5v11' }))
  return svg
}

/** Build uniform 1.5-stroke vector glyphs for Data Grid rail action buttons. */
export function createGridActionIconSvg(kind: GridActionIconKind): Element {
  const svg = createRailBaseSvg('15', 'datanoa-grid-action-icon')
  if (kind === 'addRow') {
    svg.appendChild(createSvgEl('path', { d: 'M8 3.25v9.5M3.25 8h9.5' }))
    return svg
  }
  if (kind === 'delRow') {
    svg.appendChild(createSvgEl('path', { d: 'M3.25 8h9.5' }))
    return svg
  }
  if (kind === 'clone') {
    svg.appendChild(createSvgEl('rect', { x: '5.5', y: '5.5', width: '8', height: '8', rx: '1.5' }))
    svg.appendChild(createSvgEl('path', { d: 'M3.5 10.5H3.25A1.5 1.5 0 0 1 1.75 9V3.25A1.5 1.5 0 0 1 3.25 1.75H9A1.5 1.5 0 0 1 10.5 3.25v.25' }))
    return svg
  }
  if (kind === 'dmlPreview') {
    svg.appendChild(createSvgEl('path', { d: 'M5.25 5 2.25 8l3 3M10.75 5l3 3-3 3M9 3.75 7 12.25' }))
    return svg
  }
  if (kind === 'revert') {
    svg.appendChild(createSvgEl('path', { d: 'M3 4.25v3.25h3.25' }))
    svg.appendChild(createSvgEl('path', { d: 'M3.25 7.5A5.25 5.25 0 1 1 4.5 11.75' }))
    return svg
  }
  if (kind === 'columns') {
    svg.appendChild(createSvgEl('rect', { x: '2', y: '2.75', width: '12', height: '10.5', rx: '1.5' }))
    svg.appendChild(createSvgEl('path', { d: 'M6 2.75v10.5M10 2.75v10.5' }))
    return svg
  }
  svg.appendChild(createSvgEl('path', { d: 'M8 2.5v7M5.5 7 8 9.5 10.5 7' }))
  svg.appendChild(createSvgEl('path', { d: 'M2.5 10.25v2.25A1.25 1.25 0 0 0 3.75 13.75h8.5a1.25 1.25 0 0 0 1.25-1.25v-2.25' }))
  return svg
}

export function attachGridRailIconAndLabel(
  btn: HTMLButtonElement,
  kind: GridRailIconKind,
  label = ''
): HTMLSpanElement {
  btn.textContent = ''
  btn.appendChild(createGridRailIconSvg(kind))
  const span = document.createElement('span')
  span.className = 'datanoa-grid-rail-label'
  span.textContent = label
  btn.appendChild(span)
  return span
}

/** Populate an action button with optional vector icon plus preserved text span for toolbar/rail switching. */
export function attachGridActionContent(
  btn: HTMLButtonElement,
  kind: GridActionIconKind | null,
  label = ''
): HTMLSpanElement {
  btn.textContent = ''
  if (kind) {
    btn.appendChild(createGridActionIconSvg(kind))
  }
  const span = document.createElement('span')
  span.className = 'datanoa-grid-action-label'
  span.textContent = label
  btn.appendChild(span)
  return span
}

export function setGridRailButtonLabel(btn: HTMLButtonElement, label: string): void {
  if (updateLoadingButtonOriginalLabel(btn, label)) {
    return
  }
  const span = btn.querySelector('.datanoa-grid-rail-label, .datanoa-grid-action-label')
  if (span) {
    span.textContent = label
    return
  }
  btn.textContent = label
}

export function createColFilterSvg(): Element {
  const svg = createSvgEl('svg', {
    viewBox: '0 0 12 12',
    width: '10',
    height: '10',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.3',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  })
  svg.appendChild(createSvgEl('path', { d: 'M1.5 2.25h9L7.2 6.1v3.4l-2.4 1V6.1L1.5 2.25z' }))
  return svg
}

export function clampFixedPopup(el: HTMLElement, clientX: number, clientY: number): void {
  const rect = el.getBoundingClientRect()
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024
  let vh = typeof window !== 'undefined' ? window.innerHeight : 768
  if (typeof document !== 'undefined') {
    const inspector = document.querySelector('.datanoa-value-inspector') as HTMLElement | null
    if (inspector && inspector.style.display !== 'none') {
      const inspRect = inspector.getBoundingClientRect()
      if (inspRect.height > 0 && inspRect.top > 140) {
        vh = Math.min(vh, inspRect.top)
      }
    }
  }
  const maxH = Math.max(120, vh - 14)
  el.style.maxHeight = `${maxH}px`
  const effHeight = Math.min(rect.height, maxH)
  const left = Math.max(6, Math.min(clientX, vw - rect.width - 8))
  const top = Math.max(6, Math.min(clientY, vh - effHeight - 8))
  el.style.left = `${left}px`
  el.style.top = `${top}px`
}
