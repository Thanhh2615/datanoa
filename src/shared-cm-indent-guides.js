// src/shared-cm-indent-guides.js
// Lightweight CodeMirror 6 ViewPlugin drawing hairline vertical indent guides across visible lines.

import { Decoration, ViewPlugin } from '../vendor/codemirror.js'

const DEFAULT_INDENT_STEP_SPACES = 2
const MAX_INDENT_SCAN_CHARS = 256
const MAX_INDENT_STOPS_PER_LINE = 64

const indentGuideMark = Decoration.mark({ class: 'cm-indent-guide-stop' })

function appendLineIndentGuides(line, stepSpaces, decos) {
  if (line.length === 0) return
  const firstCode = line.text.charCodeAt(0)
  if (firstCode !== 32 && firstCode !== 9) return

  const text = line.text
  const scanLimit = Math.min(text.length, MAX_INDENT_SCAN_CHARS)
  let spaceRunStart = -1
  let spaceRunLen = 0
  let stopCount = 0

  for (let i = 0; i < scanLimit && stopCount < MAX_INDENT_STOPS_PER_LINE; i++) {
    const code = text.charCodeAt(i)
    if (code === 9) {
      const stopStart = spaceRunStart >= 0 ? spaceRunStart : i
      decos.push(indentGuideMark.range(line.from + stopStart, line.from + i + 1))
      spaceRunStart = -1
      spaceRunLen = 0
      stopCount += 1
      continue
    }
    if (code === 32) {
      if (spaceRunLen === 0) spaceRunStart = i
      spaceRunLen += 1
      if (spaceRunLen === stepSpaces) {
        decos.push(indentGuideMark.range(line.from + spaceRunStart, line.from + i + 1))
        spaceRunStart = -1
        spaceRunLen = 0
        stopCount += 1
      }
      continue
    }
    break
  }
}

function buildIndentGuideDecorations(view, stepSpaces) {
  const decos = []
  const doc = view.state.doc
  let lastLineFrom = -1

  for (const range of view.visibleRanges) {
    let pos = range.from
    while (pos <= range.to) {
      const line = doc.lineAt(pos)
      if (line.from !== lastLineFrom) {
        lastLineFrom = line.from
        appendLineIndentGuides(line, stepSpaces, decos)
      }
      if (line.to >= range.to) break
      pos = line.to + 1
    }
  }

  return Decoration.set(decos, true)
}

/**
 * Creates a CodeMirror 6 extension that marks indentation stops with zero-width hairline guides.
 */
export function createCmIndentGuidesExtension(options = {}) {
  const rawStep = Number(options?.stepSpaces)
  const stepSpaces =
    Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= 8
      ? rawStep
      : DEFAULT_INDENT_STEP_SPACES

  return ViewPlugin.fromClass(
    class IndentGuidesPlugin {
      constructor(view) {
        this.decorations = buildIndentGuideDecorations(view, stepSpaces)
      }

      update(update) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildIndentGuideDecorations(update.view, stepSpaces)
        }
      }
    },
    {
      decorations: (plugin) => plugin.decorations,
    }
  )
}
