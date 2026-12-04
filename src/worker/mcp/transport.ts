import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import { TextDecoder } from 'node:util'
import { scrubDriverErrorText } from '../../drivers/common/sql-credentials'
import { DATANOA_APP_VERSION } from '../../shared-constants'
import { scrubSensitiveText } from '../../shared-sql-safety.js'
import { shutdownLocalPeerVerifier, verifyLocalPeer } from './peer-owner'

const LOOPBACK = '127.0.0.1'
const PROTOCOL_VERSIONS = new Set(['2025-11-25', '2025-06-18'])
const LATEST_PROTOCOL = '2025-11-25'
const MAX_BODY_BYTES = 256 * 1024
const MAX_JSON_DEPTH = 32
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const MAX_ACTIVE_REQUESTS = 16
const MAX_TOOL_CALLS = 4
const MAX_PEER_LOOKUPS = 16
const PEER_CACHE_TTL_MS = 30_000
const TRANSPORT_TIMEOUT_MS = 60_000
const SHUTDOWN_GRACE_MS = 5000
const CLIENT_WINDOW_MS = 15_000
const MAX_CLIENT_REQUESTS = 60
const MAX_CLIENT_WINDOWS = 128
const SERVER_INSTRUCTIONS =
  'Start with list_connections to discover shared profiles and capabilities. ' +
  'Use list_databases, list_schemas, list_objects, describe_object, and get_table_ddl to inspect metadata. ' +
  'Use read_sql, browse_table, count_rows, explain_query, or read_nosql for read-only inspection. ' +
  'write_sql and write_nosql require interactive user approval by default, unless the user explicitly enables Auto-approve write operations in Datanoa. ' +
  'Write tools are unavailable on read-only profiles; client grants and Read & Write connection policies still apply.'
const decoder = new TextDecoder('utf-8', { fatal: true })
const drainingListeners = new Set<Promise<void>>()
const activeDefaultPeerTransports = new Set<symbol>()

export interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: Record<string, unknown>
}

interface McpTransportOptions {
  port: number
  authenticate(token: string): string | null
  tools: readonly McpTool[]
  callTool(
    clientId: string,
    tool: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    markDispatched?: () => void,
  ): Promise<unknown>
  verifyPeer?: (socket: Socket) => Promise<boolean>
}

type RpcId = string | number

class HttpError extends Error {
  constructor(readonly status: number, readonly rpcCode: number, message: string) {
    super(message)
  }
}

export class McpToolError extends Error {
  readonly safeMessage: string

  constructor(readonly code: string, safeMessage?: string) {
    super('Datanoa could not complete this tool call')
    this.safeMessage = safeMessage ? scrubDriverErrorText(scrubSensitiveText(safeMessage))
      .replace(/(["'])(?:[a-z]:[\\/]|\\\\|\/)[^\r\n]*?\1|(?:\b[a-z]:[\\/]|\\\\)[^\s"'<>,;]+|(?<![:/\w])\/(?:[^/\s"'<>,;]+\/)*[^/\s"'<>,;]+/gi, '[REDACTED]')
      .replace(/[\r\n\u2028\u2029]+/g, ' ').trim().slice(0, 400) : ''
  }
}

function isRpcId(value: unknown): value is RpcId {
  return (typeof value === 'string' && value.length <= 256) || (typeof value === 'number' && Number.isSafeInteger(value))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function header(req: IncomingMessage, name: string): string | undefined {
  const values = req.headersDistinct[name]
  if (values && values.length !== 1) throw new HttpError(400, -32600, 'Ambiguous request header')
  return values?.[0]
}

function sendJson(res: ServerResponse, status: number, payload: string): void {
  if (res.destroyed || res.writableEnded) return
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

function sendError(res: ServerResponse, id: RpcId | null, status: number, code: number, message: string): void {
  if (res.destroyed || res.writableEnded) return
  if (status !== 200) res.setHeader('Connection', 'close')
  if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer')
  if (status === 405) res.setHeader('Allow', 'POST')
  sendJson(res, status, JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }))
}

function sendResult(res: ServerResponse, id: RpcId, result: unknown): void {
  const body = JSON.stringify({ jsonrpc: '2.0', id, result })
  if (Buffer.byteLength(body) > MAX_RESPONSE_BYTES) {
    sendError(res, id, 200, -32000, 'Response exceeds the MCP size limit')
    return
  }
  sendJson(res, 200, body)
}

function sendToolError(res: ServerResponse, id: RpcId, code: string, message?: string): void {
  sendResult(res, id, {
    isError: true,
    content: [{ type: 'text', text: message ? code + ': ' + message : code }],
    structuredContent: message ? { code, message } : { code },
  })
}

function readBody(req: IncomingMessage, signal: AbortSignal): Promise<Buffer> {
  if (signal.aborted) return Promise.reject(new HttpError(408, -32600, 'Request closed or timed out'))
  const length = header(req, 'content-length')
  if (length !== undefined) {
    if (!/^\d+$/.test(length)) throw new HttpError(400, -32600, 'Invalid Content-Length header')
    if (Number(length) > MAX_BODY_BYTES) throw new HttpError(413, -32600, 'Request body is too large')
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    const state = { size: 0 }
    const cleanup = () => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', cancel)
      req.off('data', onData)
      req.off('end', onEnd)
    }
    const expire = () => {
      req.pause()
      cleanup()
      reject(new HttpError(408, -32600, 'Request closed or timed out'))
    }
    const timeout = setTimeout(expire, 10_000)
    timeout.unref()
    const cancel = () => expire()
    const onData = (chunk: Buffer) => {
      state.size += chunk.length
      if (state.size > MAX_BODY_BYTES) {
        req.pause()
        cleanup()
        reject(new HttpError(413, -32600, 'Request body is too large'))
        return
      }
      chunks.push(chunk)
    }
    const onEnd = () => {
      cleanup()
      resolve(Buffer.concat(chunks))
    }
    signal.addEventListener('abort', cancel, { once: true })
    req.on('data', onData)
    req.once('end', onEnd)
  })
}

function parseRpc(body: Buffer): { id: RpcId | null; method: string; params: Record<string, unknown> } {
  const payload: unknown = (() => {
    try {
      return JSON.parse(decoder.decode(body))
    } catch {
      throw new HttpError(400, -32700, 'Invalid JSON')
    }
  })()
  if (exceedsJsonDepth(payload, MAX_JSON_DEPTH)) throw new HttpError(400, -32600, 'JSON nesting is too deep')
  if (!isRecord(payload) || payload.jsonrpc !== '2.0' || typeof payload.method !== 'string' ||
      payload.method.length > 128 || !payload.method || Object.keys(payload).some((key) => !['jsonrpc', 'method', 'id', 'params'].includes(key))) {
    throw new HttpError(400, -32600, 'Invalid JSON-RPC message')
  }
  const hasId = Object.hasOwn(payload, 'id')
  const id = payload.id
  if (hasId && !isRpcId(id)) {
    throw new HttpError(400, -32600, 'Invalid JSON-RPC request ID')
  }
  if (payload.params !== undefined && !isRecord(payload.params)) throw new HttpError(400, -32602, 'Invalid parameters')
  return { id: typeof id === 'number' || typeof id === 'string' ? id : null, method: payload.method, params: payload.params ?? {} }
}

function exceedsJsonDepth(value: unknown, remaining: number): boolean {
  if (typeof value !== 'object' || value === null) return false
  if (remaining === 0) return true
  return Object.values(value).some((child: unknown) => exceedsJsonDepth(child, remaining - 1))
}

function acceptsPostResponse(accept: string | undefined): boolean {
  const mediaTypes = new Set(accept?.toLowerCase().split(',').flatMap((entry) => {
    const [type, quality, ...extra] = entry.trim().split(/\s*;\s*/)
    if (extra.length || (quality !== undefined && !/^q=(?:1(?:\.0{0,3})?|0\.(?!0{1,3}$)[0-9]{1,3})$/.test(quality))) return []
    return [type]
  }))
  return mediaTypes.has('application/json')
}

function validateTransport(req: IncomingMessage, port: number, authenticate: McpTransportOptions['authenticate']): { token: string; clientId: string } {
  const host = header(req, 'host')
  const local = req.socket.localAddress
  if ((local !== LOOPBACK && local !== '::ffff:127.0.0.1') || req.socket.remoteAddress !== local ||
    (host !== LOOPBACK + ':' + port && host !== 'localhost:' + port) || header(req, 'origin') !== undefined) {
    throw new HttpError(403, -32000, 'Request origin denied')
  }
  const token = header(req, 'authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1]
  const clientId = token ? authenticate(token) : null
  if (!token || !clientId) throw new HttpError(401, -32000, 'Client authentication required')
  if (req.url !== '/mcp') throw new HttpError(404, -32000, 'Unknown endpoint')
  if (req.method !== 'POST') throw new HttpError(405, -32000, 'Streaming HTTP responses are unavailable')
  const type = header(req, 'content-type')
  const encoding = header(req, 'content-encoding')
  if (!type || !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(type) || (encoding && encoding !== 'identity')) {
    throw new HttpError(415, -32600, 'JSON UTF-8 is required')
  }
  if (!acceptsPostResponse(header(req, 'accept'))) {
    throw new HttpError(406, -32600, 'Accept must include application/json')
  }
  const version = header(req, 'mcp-protocol-version')
  if (version !== undefined && !PROTOCOL_VERSIONS.has(version)) throw new HttpError(400, -32600, 'Unsupported MCP protocol version')
  if (header(req, 'mcp-session-id') !== undefined) throw new HttpError(404, -32000, 'Unknown MCP session')
  return { token, clientId }
}

function verifyPeerOnce(verify: NonNullable<McpTransportOptions['verifyPeer']>) {
  const ownedSockets = new WeakMap<Socket, { pending: Promise<boolean>; expiresAt: number }>()
  const lookups = { count: 0 }
  return async (socket: Socket): Promise<void> => {
    const cached = ownedSockets.get(socket)
    if (cached && cached.expiresAt > performance.now()) {
      if (await cached.pending) return
      throw new HttpError(403, -32000, 'TCP peer ownership could not be verified')
    }
    if (lookups.count >= MAX_PEER_LOOKUPS) throw new HttpError(503, -32000, 'TCP peer verification is busy')
    lookups.count += 1
    const entry = {
      pending: Promise.resolve().then(() => verify(socket)).catch(() => false).finally(() => { lookups.count -= 1 }),
      expiresAt: Infinity,
    }
    ownedSockets.set(socket, entry)
    if (!await entry.pending) {
      ownedSockets.delete(socket)
      throw new HttpError(403, -32000, 'TCP peer ownership could not be verified')
    }
    entry.expiresAt = performance.now() + PEER_CACHE_TTL_MS
  }
}

function createRequestLimiter() {
  const windows = new Map<string, { expires: number; count: number }>()
  return (clientId: string): void => {
    const now = performance.now()
    const active = windows.get(clientId)
    if (active && active.expires > now) {
      if (active.count >= MAX_CLIENT_REQUESTS) throw new HttpError(429, -32000, 'MCP request limit reached')
      active.count += 1
      return
    }
    for (const [key, window] of windows) {
      if (window.expires <= now) windows.delete(key)
    }
    if (windows.size >= MAX_CLIENT_WINDOWS) throw new HttpError(429, -32000, 'MCP request limit reached')
    windows.set(clientId, { expires: now + CLIENT_WINDOW_MS, count: 1 })
  }
}

function createDispatcher(options: McpTransportOptions) {
  const tools = new Map(options.tools.map((tool) => [tool.name, tool]))
  const calls = { count: 0 }
  const active = new Map<string, Map<RpcId, AbortController>>()
  return async (
    rpc: ReturnType<typeof parseRpc>, res: ServerResponse, clientId: string, signal: AbortSignal,
    onDispatch: (id: RpcId, readOnly: boolean) => () => void,
  ): Promise<void> => {
    const { id, method, params } = rpc
    if (id === null) {
      if (method !== 'notifications/initialized' && method !== 'notifications/cancelled') {
        throw new HttpError(400, -32600, 'Unsupported MCP notification')
      }
      if (method === 'notifications/cancelled') {
        if (!isRpcId(params.requestId)) throw new HttpError(400, -32602, 'Invalid cancellation parameters')
        active.get(clientId)?.get(params.requestId)?.abort()
      }
      res.writeHead(202).end()
      return
    }
    if (method === 'initialize') {
      const { protocolVersion, capabilities, clientInfo } = params
      if (typeof protocolVersion !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(protocolVersion) || !isRecord(capabilities) ||
          !isRecord(clientInfo) || typeof clientInfo.name !== 'string' || typeof clientInfo.version !== 'string') {
        sendError(res, id, 200, -32602, 'Invalid initialization parameters')
        return
      }
      sendResult(res, id, {
        protocolVersion: PROTOCOL_VERSIONS.has(protocolVersion) ? protocolVersion : LATEST_PROTOCOL,
        serverInfo: { name: 'datanoa', version: DATANOA_APP_VERSION },
        capabilities: { tools: {} },
        instructions: SERVER_INSTRUCTIONS,
      })
      return
    }
    if (method === 'ping' || method === 'tools/list') {
      sendResult(res, id, method === 'ping' ? {} : { tools: options.tools })
      return
    }
    if (method !== 'tools/call') {
      sendError(res, id, 200, -32601, 'Method not found')
      return
    }
    const { name, arguments: args, _meta } = params
    const tool = typeof name === 'string' ? tools.get(name) : undefined
    if (!tool || (args !== undefined && !isRecord(args)) ||
        (_meta !== undefined && !isRecord(_meta)) || Object.keys(params).some((key) => !['name', 'arguments', '_meta'].includes(key))) {
      sendError(res, id, 200, -32602, 'Invalid tool parameters')
      return
    }
    if (calls.count >= MAX_TOOL_CALLS) throw new HttpError(503, -32000, 'MCP tool execution is busy')
    const clientCalls = active.get(clientId) ?? new Map<RpcId, AbortController>()
    if (clientCalls.has(id)) throw new HttpError(400, -32600, 'Request ID is already in use')
    const cancelled = new AbortController()
    const callSignal = AbortSignal.any([signal, cancelled.signal])
    active.set(clientId, clientCalls)
    clientCalls.set(id, cancelled)
    calls.count += 1
    try {
      callSignal.throwIfAborted()
      const readOnly = tool.annotations?.readOnlyHint === true
      const markDispatched = onDispatch(id, readOnly)
      const value = readOnly
        ? await options.callTool(clientId, tool.name, args ?? {}, callSignal)
        : await options.callTool(clientId, tool.name, args ?? {}, callSignal, markDispatched)
      if (res.destroyed || res.writableEnded) return
      const serialized = JSON.stringify(value ?? null)
      const toolResult = {
        content: [{ type: 'text', text: serialized }],
        ...(isRecord(value) ? { structuredContent: value } : {}),
      }
      const body = JSON.stringify({ jsonrpc: '2.0', id, result: toolResult })
      if (Buffer.byteLength(body) > MAX_RESPONSE_BYTES) {
        throw new McpToolError('response_too_large')
      }
      sendJson(res, 200, body)
    } catch (error) {
      const safe = error instanceof McpToolError && /^[a-z\d][a-z_\d-]{0,63}$/i.test(error.code) ? error : null
      sendToolError(res, id, safe?.code ?? 'tool_failed', safe?.safeMessage)
    } finally {
      calls.count -= 1
      clientCalls.delete(id)
      if (clientCalls.size === 0) active.delete(clientId)
    }
  }
}

function drainToolCalls(pending: ReadonlySet<Promise<void>>): Promise<void> {
  if (pending.size === 0) return Promise.resolve()
  const drained = Promise.all(pending).then(() => {})
  drainingListeners.add(drained)
  return new Promise<void>((resolve) => {
    const deadline = setTimeout(resolve, SHUTDOWN_GRACE_MS)
    deadline.unref()
    void drained.then(() => {
      clearTimeout(deadline)
      drainingListeners.delete(drained)
      resolve()
    })
  })
}

export async function startMcpTransport(options: McpTransportOptions): Promise<{ port: number; close(): Promise<void> }> {
  if (drainingListeners.size > 0) throw new Error('Previous Local MCP requests are still shutting down')
  const verifyPeer = verifyPeerOnce(options.verifyPeer ?? verifyLocalPeer)
  const limitClient = createRequestLimiter()
  const dispatch = createDispatcher(options)
  const active = new Set<AbortController>()
  const pending = new Set<Promise<void>>()
  const state: { port: number; closing: Promise<void> | null } = { port: 0, closing: null }
  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const controller = new AbortController()
    const abort = () => controller.abort()
    let replyOnTimeout: (() => void) | undefined
    const deadline = setTimeout(() => {
      abort()
      if (replyOnTimeout) return replyOnTimeout()
      sendError(res, null, 408, -32000, 'MCP request timed out')
    }, TRANSPORT_TIMEOUT_MS)
    deadline.unref()
    req.on('error', abort)
    res.on('error', abort)
    res.once('close', abort)
    try {
      const { clientId, token } = validateTransport(req, state.port, options.authenticate)
      if (state.closing || active.size >= MAX_ACTIVE_REQUESTS) throw new HttpError(503, -32000, 'MCP server is busy')
      limitClient(clientId)
      active.add(controller)
      const rpc = parseRpc(await readBody(req, controller.signal))
      await verifyPeer(req.socket)
      controller.signal.throwIfAborted()
      if (req.socket.destroyed) return
      if (options.authenticate(token) !== clientId) throw new HttpError(401, -32000, 'Client authentication required')
      let settle = () => {}
      const completion = new Promise<void>((resolve) => { settle = resolve })
      try {
        await dispatch(rpc, res, clientId, controller.signal, (id, readOnly) => {
          pending.add(completion)
          let dispatched = false
          replyOnTimeout = () => sendToolError(
            res, id, (!readOnly && dispatched) ? 'commit_outcome_unknown' : 'timed_out',
          )
          return () => { dispatched = true }
        })
      } finally {
        pending.delete(completion)
        settle()
      }
    } catch (error) {
      if (error instanceof HttpError) sendError(res, null, error.status, error.rpcCode, error.message)
      else sendError(res, null, 500, -32603, 'Internal MCP error')
    } finally {
      clearTimeout(deadline)
      active.delete(controller)
    }
  }
  const server = createServer({ maxHeaderSize: 8 * 1024, headersTimeout: 5000, requestTimeout: 10_000, connectionsCheckingInterval: 1000 }, handle)
  server.maxConnections = 32
  server.maxRequestsPerSocket = 1000
  server.keepAliveTimeout = 60_000
  server.on('checkContinue', (_req, res) => sendError(res, null, 417, -32600, 'Continue requests are unavailable'))
  server.on('checkExpectation', (_req, res) => sendError(res, null, 417, -32600, 'Unsupported HTTP expectation'))
  const port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port, LOOPBACK, () => {
      server.off('error', reject)
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Local MCP server has no TCP listener'))
        return
      }
      state.port = address.port
      resolve(address.port)
    })
  })
  const defaultPeerToken = options.verifyPeer ? null : Symbol('default-peer')
  if (defaultPeerToken) activeDefaultPeerTransports.add(defaultPeerToken)
  return {
    port,
    close() {
      if (state.closing) return state.closing
      state.closing = Promise.resolve().then(async () => {
        const drain = drainToolCalls(pending)
        for (const controller of active) controller.abort()
        const closed = new Promise<void>((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve())
          server.closeAllConnections()
        })
        await Promise.all([closed, drain])
        if (defaultPeerToken) {
          activeDefaultPeerTransports.delete(defaultPeerToken)
          if (activeDefaultPeerTransports.size === 0) shutdownLocalPeerVerifier()
        }
      })
      return state.closing
    },
  }
}
