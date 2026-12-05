export const STUDIO_DOCUMENT_HEADER_READ_BYTES = 16 * 1024

const STUDIO_DOCUMENT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidStudioDocumentUuid(value: unknown): value is string {
  return typeof value === 'string' && STUDIO_DOCUMENT_UUID_RE.test(value.trim())
}

export function extractDatanoaHeaderValue(
  document: string | Uint8Array,
  headerName: string
): string | null {
  const targetKey = headerName.trim().toLowerCase()
  if (!targetKey) return null
  const bytes = typeof document === 'string'
    ? new TextEncoder().encode(document.slice(0, STUDIO_DOCUMENT_HEADER_READ_BYTES))
    : document
  const head = new TextDecoder().decode(bytes.subarray(0, STUDIO_DOCUMENT_HEADER_READ_BYTES))
  for (const line of head.split('\n')) {
    const header = /^--\s*datanoa:\s*(.*)$/i.exec(line)
    if (!header) {
      if (!line.trim()) continue
      break
    }
    const entry = /^([a-z0-9_]+)=(.*)$/i.exec(header[1].trim())
    if (!entry) continue
    if (entry[1].toLowerCase() === targetKey) {
      const value = entry[2].trim()
      return value.length > 0 ? value : null
    }
  }
  return null
}

/** Read the same bounded header from the editor's text and the worker's file bytes. */
export function extractDatanoaDocumentKey(document: string | Uint8Array): string | null {
  const bytes = typeof document === 'string'
    ? new TextEncoder().encode(document.slice(0, STUDIO_DOCUMENT_HEADER_READ_BYTES))
    : document
  const head = new TextDecoder().decode(bytes.subarray(0, STUDIO_DOCUMENT_HEADER_READ_BYTES))
  let legacyNavToken: string | null = null
  for (const line of head.split('\n')) {
    const header = /^--\s*datanoa:\s*(.*)$/i.exec(line)
    if (!header) {
      if (!line.trim()) continue
      break
    }
    const entry = /^([a-z0-9_]+)=(.*)$/i.exec(header[1].trim())
    if (!entry) continue
    const value = entry[2].trim()
    if (!isValidStudioDocumentUuid(value)) continue
    const key = entry[1].toLowerCase()
    if (key === 'studioid') return value
    if (key === 'navtoken' && !legacyNavToken) legacyNavToken = value
  }
  return legacyNavToken
}
