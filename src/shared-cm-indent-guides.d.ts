import type { Extension } from '../vendor/codemirror.js'

export interface IndentGuidesOptions {
  stepSpaces?: number
}

export function createCmIndentGuidesExtension(options?: IndentGuidesOptions): Extension
