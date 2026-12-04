import { execFile, spawn, type ChildProcessByStdio } from 'node:child_process'
import { createReadStream } from 'node:fs'
import type { Socket } from 'node:net'
import { endianness } from 'node:os'
import { win32 } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { promisify } from 'node:util'

const run = promisify(execFile)
const LOOPBACK = '127.0.0.1'
const MAPPED_LOOPBACK = '::ffff:127.0.0.1'
const MAX_TABLE_BYTES = 4 * 1024 * 1024
const WINDOWS_PROBE_TIMEOUT_MS = 20_000
const WINDOWS_IDLE_CLOSE_MS = 30_000
const WINDOWS_SID_CACHE_TTL_MS = 15_000
const MAX_PENDING_WINDOWS_PROBES = 16
const MAC_PROBE_TIMEOUT_MS = 8_000

export interface LoopbackPorts {
  server: number
  client: number
  ipv6: boolean
}

function isTcpPort(port: number | undefined): port is number {
  return port !== undefined && Number.isInteger(port) && port > 0 && port <= 65535
}

export function extractLoopbackPorts(socket: Socket): LoopbackPorts | null {
  const local = socket.localAddress
  if (socket.destroyed || (local !== LOOPBACK && local !== MAPPED_LOOPBACK) || socket.remoteAddress !== local) return null
  const { localPort, remotePort } = socket
  if (!isTcpPort(localPort) || !isTcpPort(remotePort) || localPort === remotePort) return null
  return { server: localPort, client: remotePort, ipv6: local === MAPPED_LOOPBACK }
}

const socketPorts = extractLoopbackPorts

function endpointPort(endpoint: string, ipv6: boolean): number | null {
  const [address, suffix, ...extra] = endpoint.toUpperCase().split(':')
  const littleEndian = endianness() === 'LE'
  const loopback = ipv6
    ? (littleEndian ? '0000000000000000FFFF00000100007F' : '00000000000000000000FFFF7F000001')
    : (littleEndian ? '0100007F' : '7F000001')
  if (extra.length || address !== loopback || !/^[0-9A-F]{4}$/.test(suffix ?? '')) return null
  return Number.parseInt(suffix, 16)
}

async function readTcpTable(path: string, signal: AbortSignal): Promise<string> {
  const stream = createReadStream(path, { signal })
  const chunks: Buffer[] = []
  const size = { bytes: 0 }
  try {
    for await (const chunk of stream) {
      if (!Buffer.isBuffer(chunk)) throw new Error('Invalid TCP table data')
      size.bytes += chunk.length
      if (size.bytes > MAX_TABLE_BYTES) throw new Error('TCP table is too large')
      chunks.push(chunk)
    }
  } catch (error) {
    if (path.endsWith('tcp6') && error instanceof Error && 'code' in error && error.code === 'ENOENT') return ''
    throw error
  }
  return Buffer.concat(chunks).toString('ascii')
}

export function parseLinuxTcpTable(table: string, ports: LoopbackPorts, ipv6: boolean) {
  const client: number[] = []
  const server: number[] = []
  for (const line of table.split('\n')) {
    const [, local, remote, state, , , , uid] = line.trim().split(/\s+/)
    if (state !== '01' || !local || !remote || !/^\d+$/.test(uid ?? '')) continue
    const localPort = endpointPort(local, ipv6)
    const remotePort = endpointPort(remote, ipv6)
    if (localPort === ports.client && remotePort === ports.server) client.push(Number(uid))
    if (localPort === ports.server && remotePort === ports.client) server.push(Number(uid))
  }
  return { client, server }
}

async function verifyLinuxOwner(ports: LoopbackPorts): Promise<boolean> {
  const uid = process.geteuid?.()
  if (uid === undefined) return false
  const signal = AbortSignal.timeout(1500)
  const [tcp4, tcp6] = await Promise.all([
    readTcpTable('/proc/self/net/tcp', signal),
    readTcpTable('/proc/self/net/tcp6', signal),
  ])
  const ipv4 = parseLinuxTcpTable(tcp4, ports, false)
  const mapped = parseLinuxTcpTable(tcp6, ports, true)
  const client = [...ipv4.client, ...mapped.client]
  const server = [...ipv4.server, ...mapped.server]
  return client.length === 1 && server.length === 1 && client[0] === uid && server[0] === uid
}

export const WINDOWS_PEER_CSHARP_SOURCE = `
using System;
using System.Collections.Generic;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Principal;

public static class DatanoaTcpPeer {
  private const int AddressFamilyV4 = 2;
  private const int AddressFamilyV6 = 23;
  private const int OwnerPidConnections = 4;
  private const int Established = 5;
  private const int InsufficientBuffer = 122;
  private const int QueryLimitedInformation = 0x1000;
  private const int TokenQuery = 0x0008;
  private const int MaxTableBytes = ${MAX_TABLE_BYTES};
  private const long SidCacheTtlTicks = ${WINDOWS_SID_CACHE_TTL_MS}L * 10000L;
  private static readonly Dictionary<string, long> VerifiedPids = new Dictionary<string, long>();

  [DllImport("iphlpapi.dll")]
  private static extern int GetExtendedTcpTable(IntPtr table, ref int size, bool order, int family, int tableClass, int reserved);
  [DllImport("kernel32.dll")]
  private static extern IntPtr OpenProcess(int access, bool inheritHandle, int pid);
  [DllImport("kernel32.dll")]
  private static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
  [DllImport("advapi32.dll")]
  private static extern bool OpenProcessToken(IntPtr process, int access, out IntPtr token);
  [DllImport("kernel32.dll")]
  private static extern bool CloseHandle(IntPtr handle);

  private sealed class Owners {
    public int ClientPid, ServerPid, ClientMatches, ServerMatches;
  }

  private static bool IsLoopback(IntPtr row, int offset, byte[] loopback) {
    for (int i = 0; i < loopback.Length; i++) {
      if (Marshal.ReadByte(row, offset + i) != loopback[i]) return false;
    }
    return true;
  }

  private static int ReadPort(IntPtr row, int offset) {
    return (ushort)IPAddress.NetworkToHostOrder((short)Marshal.ReadInt32(row, offset));
  }

  private static bool ReadOwners(Owners owners, int client, int server, bool ipv6) {
    int family = ipv6 ? AddressFamilyV6 : AddressFamilyV4;
    int size = 0;
    int status = GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, OwnerPidConnections, 0);
    if (status != InsufficientBuffer) return false;
    for (int attempt = 0; attempt < 4; attempt++) {
      if (size < sizeof(int) || size > MaxTableBytes) return false;
      IntPtr table = Marshal.AllocHGlobal(size);
      try {
        status = GetExtendedTcpTable(table, ref size, false, family, OwnerPidConnections, 0);
        if (status == InsufficientBuffer) continue;
        if (status != 0) return false;
        // MIB_TCPROW_OWNER_PID and MIB_TCP6ROW_OWNER_PID have different address and state layouts.
        int rowSize = ipv6 ? 56 : 24;
        int count = Marshal.ReadInt32(table);
        if (count < 0 || count > (size - sizeof(int)) / rowSize) return false;
        byte[] loopback = (ipv6 ? IPAddress.Loopback.MapToIPv6() : IPAddress.Loopback).GetAddressBytes();
        for (int i = 0; i < count; i++) {
          IntPtr row = IntPtr.Add(table, sizeof(int) + i * rowSize);
          if (Marshal.ReadInt32(row, ipv6 ? 48 : 0) != Established) continue;
          int local = ReadPort(row, ipv6 ? 20 : 8);
          int remote = ReadPort(row, ipv6 ? 44 : 16);
          bool clientRow = local == client && remote == server;
          bool serverRow = local == server && remote == client;
          if ((!clientRow && !serverRow) || !IsLoopback(row, ipv6 ? 0 : 4, loopback) ||
            !IsLoopback(row, ipv6 ? 24 : 12, loopback)) continue;
          int pid = Marshal.ReadInt32(row, ipv6 ? 52 : 20);
          if (clientRow) { owners.ClientPid = pid; owners.ClientMatches++; }
          if (serverRow) { owners.ServerPid = pid; owners.ServerMatches++; }
        }
        return true;
      } finally {
        Marshal.FreeHGlobal(table);
      }
    }
    return false;
  }

  private static int FindPeer(int client, int server, int serverPid, bool requireIpv6) {
    Owners owners = new Owners();
    if (requireIpv6) {
      if (!ReadOwners(owners, client, server, true)) return 0;
      ReadOwners(owners, client, server, false);
    } else {
      if (!ReadOwners(owners, client, server, false)) return 0;
      // IPv6 table is optional when probing an IPv4 loopback socket (host may have IPv6 disabled).
      ReadOwners(owners, client, server, true);
    }
    return owners.ClientMatches == 1 && owners.ServerMatches == 1 && owners.ServerPid == serverPid ? owners.ClientPid : 0;
  }

  public static bool Verify(int client, int server, int serverPid, bool requireIpv6 = false) {
    long observedAt = DateTime.UtcNow.ToFileTimeUtc();
    int pid = FindPeer(client, server, serverPid, requireIpv6);
    if (pid <= 0) return false;
    IntPtr process = OpenProcess(QueryLimitedInformation, false, pid);
    if (process == IntPtr.Zero) return false;
    try {
      long created, exited, kernel, user;
      if (!GetProcessTimes(process, out created, out exited, out kernel, out user) ||
        created > observedAt || exited != 0) return false;
      string cacheKey = pid.ToString() + ":" + created.ToString();
      long expiresAt;
      if (VerifiedPids.TryGetValue(cacheKey, out expiresAt) && expiresAt > observedAt) {
        return FindPeer(client, server, serverPid, requireIpv6) == pid;
      }
      VerifiedPids.Remove(cacheKey);
      IntPtr token;
      if (!OpenProcessToken(process, TokenQuery, out token)) return false;
      try {
        using (WindowsIdentity peer = new WindowsIdentity(token))
        using (WindowsIdentity self = WindowsIdentity.GetCurrent()) {
          bool same = self.User != null && self.User.Equals(peer.User) && FindPeer(client, server, serverPid, requireIpv6) == pid;
          if (same) {
            if (VerifiedPids.Count >= 256) VerifiedPids.Clear();
            VerifiedPids[cacheKey] = observedAt + SidCacheTtlTicks;
          }
          return same;
        }
      } finally {
        CloseHandle(token);
      }
    } finally {
      CloseHandle(process);
    }
  }
}
`

interface WindowsPeerWorker {
  readonly child: ChildProcessByStdio<Writable, Readable, null>
  readLine(timeoutMs: number): Promise<string | null>
  dispose(): void
}

let windowsWorker: WindowsPeerWorker | null = null
let windowsIdleTimer: ReturnType<typeof setTimeout> | null = null
let windowsQueue: Promise<unknown> = Promise.resolve()
let windowsPendingCount = 0
let windowsEpoch = 0

function unrefHandle(handle: object | null | undefined): void {
  if (!handle) return
  const unref: unknown = Reflect.get(handle, 'unref')
  if (typeof unref === 'function') unref.call(handle)
}

function clearWindowsIdleTimer(): void {
  if (windowsIdleTimer) {
    clearTimeout(windowsIdleTimer)
    windowsIdleTimer = null
  }
}

export function shutdownLocalPeerVerifier(): void {
  windowsEpoch += 1
  clearWindowsIdleTimer()
  const active = windowsWorker
  windowsWorker = null
  if (active) active.dispose()
}

function scheduleWindowsIdleShutdown(): void {
  clearWindowsIdleTimer()
  if (!windowsWorker || windowsPendingCount > 0) return
  windowsIdleTimer = setTimeout(() => {
    windowsIdleTimer = null
    if (windowsPendingCount === 0) shutdownLocalPeerVerifier()
  }, WINDOWS_IDLE_CLOSE_MS)
  windowsIdleTimer.unref()
}

function createWindowsWorker(powerShellPath: string): WindowsPeerWorker {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    "Add-Type -TypeDefinition @'",
    WINDOWS_PEER_CSHARP_SOURCE,
    "'@",
    "[Console]::Out.WriteLine('ready')",
    '[Console]::Out.Flush()',
    'while (($line = [Console]::In.ReadLine()) -ne $null) {',
    '  try {',
    "    $parts = $line.Split(':')",
    '    if ($parts.Length -eq 3 -or $parts.Length -eq 4) {',
    "      $requireIpv6 = $parts.Length -eq 4 -and $parts[3] -eq '1'",
    '      $ok = [DatanoaTcpPeer]::Verify([int]$parts[0], [int]$parts[1], [int]$parts[2], $requireIpv6)',
    "      [Console]::Out.WriteLine($(if ($ok) { '1' } else { '0' }))",
    '    } else {',
    "      [Console]::Out.WriteLine('0')",
    '    }',
    '  } catch {',
    "    [Console]::Out.WriteLine('0')",
    '  }',
    '  [Console]::Out.Flush()',
    '}',
  ].join('\n')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const child = spawn(powerShellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  child.unref()
  unrefHandle(child.stdin)
  unrefHandle(child.stdout)

  let buffer = ''
  let closed = false
  const lines: string[] = []
  let waiter: { resolve: (line: string | null) => void; timer: ReturnType<typeof setTimeout> } | null = null

  const settleWaiter = (line: string | null) => {
    const activeWaiter = waiter
    if (!activeWaiter) return
    waiter = null
    clearTimeout(activeWaiter.timer)
    activeWaiter.resolve(line)
  }

  const dispose = () => {
    if (closed) return
    closed = true
    if (windowsWorker === worker) windowsWorker = null
    settleWaiter(null)
    child.stdout.off('data', onData)
    child.off('close', dispose)
    child.off('error', dispose)
    child.stdin.off('error', dispose)
    try { child.stdin.destroy() } catch { /* Best-effort teardown */ }
    try { child.stdout.destroy() } catch { /* Best-effort teardown */ }
    try { child.kill() } catch { /* Best-effort teardown */ }
  }

  const onData = (chunk: Buffer | string) => {
    buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
    for (;;) {
      const nl = buffer.indexOf('\n')
      if (nl < 0) break
      const line = buffer.slice(0, nl).replace(/\r$/, '')
      buffer = buffer.slice(nl + 1)
      if (waiter) settleWaiter(line)
      else lines.push(line)
    }
  }

  child.stdout.on('data', onData)
  child.once('close', dispose)
  child.once('error', dispose)
  child.stdin.on('error', dispose)

  const worker: WindowsPeerWorker = {
    child,
    readLine: (timeoutMs) => {
      if (lines.length > 0) return Promise.resolve(lines.shift() ?? null)
      if (closed) return Promise.resolve(null)
      return new Promise<string | null>((resolve) => {
        const timer = setTimeout(() => {
          dispose()
          resolve(null)
        }, timeoutMs)
        timer.unref()
        waiter = { resolve, timer }
      })
    },
    dispose,
  }
  return worker
}

async function runWindowsProbe(powerShellPath: string, ports: LoopbackPorts, epoch: number): Promise<boolean> {
  if (epoch !== windowsEpoch) return false
  clearWindowsIdleTimer()
  let worker = windowsWorker
  if (!worker) {
    worker = createWindowsWorker(powerShellPath)
    windowsWorker = worker
    const ready = await worker.readLine(WINDOWS_PROBE_TIMEOUT_MS)
    if (ready !== 'ready' || epoch !== windowsEpoch) {
      worker.dispose()
      return false
    }
  }
  try {
    const wrote = worker.child.stdin.write(`${ports.client}:${ports.server}:${process.pid}:${ports.ipv6 ? 1 : 0}\n`)
    if (!wrote) {
      const drained = await new Promise<boolean>((resolve) => {
        const currentWorker = worker
        if (!currentWorker) {
          resolve(false)
          return
        }
        const onDrain = () => {
          cleanup()
          resolve(true)
        }
        const onFail = () => {
          cleanup()
          resolve(false)
        }
        const timer = setTimeout(() => {
          currentWorker.dispose()
          onFail()
        }, WINDOWS_PROBE_TIMEOUT_MS)
        timer.unref()
        const cleanup = () => {
          clearTimeout(timer)
          currentWorker.child.stdin.off('drain', onDrain)
          currentWorker.child.stdin.off('error', onFail)
          currentWorker.child.stdin.off('close', onFail)
          currentWorker.child.off('close', onFail)
          currentWorker.child.off('error', onFail)
        }
        currentWorker.child.stdin.once('drain', onDrain)
        currentWorker.child.stdin.once('error', onFail)
        currentWorker.child.stdin.once('close', onFail)
        currentWorker.child.once('close', onFail)
        currentWorker.child.once('error', onFail)
      })
      if (!drained || epoch !== windowsEpoch) {
        worker.dispose()
        return false
      }
    }
    const line = await worker.readLine(WINDOWS_PROBE_TIMEOUT_MS)
    if (epoch !== windowsEpoch) return false
    if (line === '1') return true
    if (line !== '0') worker.dispose()
    return false
  } catch {
    worker.dispose()
    return false
  }
}

async function verifyWindowsOwner(ports: LoopbackPorts): Promise<boolean> {
  const windows = process.env.SystemRoot
  if (!windows || !win32.isAbsolute(windows)) return false
  if (windowsPendingCount >= MAX_PENDING_WINDOWS_PROBES) return false
  const epoch = windowsEpoch
  const powerShell = win32.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  windowsPendingCount += 1
  const runProbe = () => epoch === windowsEpoch ? runWindowsProbe(powerShell, ports, epoch) : Promise.resolve(false)
  const attempt = windowsQueue.then(runProbe, runProbe)
  windowsQueue = attempt.then(() => undefined, () => undefined)
  try {
    return await attempt
  } finally {
    windowsPendingCount -= 1
    scheduleWindowsIdleShutdown()
  }
}

export function parseMacLsofOutput(stdout: string, ports: LoopbackPorts, uid: number): boolean {
  const prefixes = [LOOPBACK, '[' + MAPPED_LOOPBACK + ']']
  const endpoints = prefixes.flatMap((server) => prefixes.map((client) => ({
    server: server + ':' + ports.server,
    client: client + ':' + ports.client,
  })))
  const clientNames = new Set(endpoints.map(({ server, client }) => client + '->' + server))
  const serverNames = new Set(endpoints.map(({ server, client }) => server + '->' + client))
  const owners: { uid: number | null; client: number[]; server: number[] } = { uid: null, client: [], server: [] }
  for (const field of stdout.split('\0')) {
    const value = field.replace(/^\n/, '')
    if (/^p\d+$/.test(value)) owners.uid = null
    if (/^u\d+$/.test(value)) owners.uid = Number(value.slice(1))
    if (!value.startsWith('n') || owners.uid === null) continue
    if (clientNames.has(value.slice(1))) owners.client.push(owners.uid)
    if (serverNames.has(value.slice(1))) owners.server.push(owners.uid)
  }
  return owners.client.length === 1 && owners.server.length === 1 && owners.client[0] === uid && owners.server[0] === uid
}

async function verifyMacOwner(ports: LoopbackPorts): Promise<boolean> {
  const uid = process.geteuid?.()
  if (uid === undefined) return false
  const { stdout } = await run('/usr/sbin/lsof', ['-nP', '-l', '-a', '-iTCP', '-sTCP:ESTABLISHED', '-F0pun'], {
    timeout: MAC_PROBE_TIMEOUT_MS,
    maxBuffer: MAX_TABLE_BYTES,
  })
  return parseMacLsofOutput(stdout, ports, uid)
}

export async function verifyLocalPeer(socket: Socket): Promise<boolean> {
  const ports = socketPorts(socket)
  if (!ports) return false
  const verifiers: Partial<Record<NodeJS.Platform, (ports: LoopbackPorts) => Promise<boolean>>> = {
    win32: verifyWindowsOwner,
    linux: verifyLinuxOwner,
    darwin: verifyMacOwner,
  }
  try {
    const verify = verifiers[process.platform]
    if (!verify || !await verify(ports)) return false
    const live = socketPorts(socket)
    return live?.client === ports.client && live.server === ports.server
  } catch {
    return false
  }
}
