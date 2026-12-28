// From apps/opendots-desktop, run with Node 24 and PHASE5_GATEWAY_TOKEN set in
// the process environment: node tests/phase5-dot-harness.mjs
// Uses the existing built isolated OpenDots clone and the authenticated local
// gateway on 127.0.0.1:8092. The original GUI and Intelligence API are out of
// scope. No transcript, arguments, page IDs or credentials are printed.
import dgram from 'node:dgram'
import net from 'node:net'
import { realpath } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'

const model = 'duodecim-hybrid-laya'
const origin = 'http://127.0.0.1:8092'
const endpoint = origin + '/v1/chat/completions'
const tools = new Set(['read_space_page', 'list_space_pages'])
const maxResponseBytes = 512 * 1024
const writeEvidence = console.log.bind(console)
const explicitScope = process.argv.includes('--explicit-scope')
const evidence = {
  case: explicitScope ? 'isolated-dot-read-explicit-space' : 'isolated-dot-read-space-page',
  model,
  inferenceRequests: 0,
  httpStatuses: [],
  readToolSelected: false,
  argumentsValid: false,
  readToolExecuted: false,
  resultSentToGateway: false,
  finalAnswerUsedResult: false,
  runFinished: false,
}

function guardedFailure(code) {
  evidence.failure ??= code
  const error = new Error(code)
  error.harnessCode = code
  throw error
}

function guardNetwork() {
  const connect = net.Socket.prototype.connect
  net.Socket.prototype.connect = function (...args) {
    // net.connect passes a normalized array to Socket.connect.
    const [target, requestedHost] = Array.isArray(args[0]) ? args[0] : args
    const host = typeof target === 'object' && target !== null ? target.host : requestedHost
    const port = typeof target === 'object' && target !== null ? target.port : target
    if (host !== '127.0.0.1' || Number(port) !== 8092) {
      guardedFailure('socket-outside-allowed-endpoint')
    }
    return connect.apply(this, args)
  }
  const disableDatagrams = () => guardedFailure('udp-disabled')
  dgram.Socket.prototype.connect = disableDatagrams
  dgram.Socket.prototype.send = disableDatagrams
}

async function verifiedEventStream(response, page, readCalls) {
  if (!response.headers.get('content-type')?.startsWith('text/event-stream')) {
    await response.body?.cancel()
    guardedFailure('expected-sse')
  }
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.byteLength
    if (length > maxResponseBytes) guardedFailure('response-limit')
    chunks.push(chunk)
  }
  const body = Buffer.concat(chunks)
  const calls = new Map()
  for (const line of body.toString('utf8').split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    const value = line.slice(5).trim()
    if (value === '[DONE]') continue
    for (const choice of JSON.parse(value).choices ?? []) {
      for (const chunk of choice.delta?.tool_calls ?? []) {
        const key = (choice.index ?? 0) + ':' + (chunk.index ?? 0)
        const call = calls.get(key) ?? { id: '', name: '', args: '' }
        call.id += chunk.id ?? ''
        call.name += chunk.function?.name ?? ''
        call.args += chunk.function?.arguments ?? ''
        calls.set(key, call)
      }
    }
  }
  // Inspect the whole response before handing it to the Dot, which may execute
  // a completed call immediately. The upstream Dot still owns actual execution.
  for (const { id, name, args } of calls.values()) {
    if (!tools.has(name) || !id) guardedFailure('unexpected-tool-call')
    if (name === 'read_space_page') {
      evidence.readToolSelected = true
      const input = JSON.parse(args)
      evidence.readArgumentChecks = {
        pageIdMatches: input?.id === page.id,
        spaceIdWasNull: input?.spaceId === null,
        repeatedPageIdAsSpace: input?.spaceId === page.id,
        spaceIdMatchesOrOmitted: input?.spaceId === undefined || input.spaceId === page.spaceId,
        onlyExpectedFields: input !== null && typeof input === 'object' &&
          Object.keys(input).every((key) => key === 'id' || key === 'spaceId'),
      }
      evidence.argumentsValid = evidence.readArgumentChecks.pageIdMatches &&
        evidence.readArgumentChecks.spaceIdMatchesOrOmitted &&
        evidence.readArgumentChecks.onlyExpectedFields
      if (!evidence.argumentsValid) guardedFailure('invalid-read-arguments')
      readCalls.add(id)
    } else {
      const input = JSON.parse(args)
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          (input.spaceId !== undefined && input.spaceId !== page.spaceId) ||
          Object.keys(input).some((key) => key !== 'spaceId')) {
        guardedFailure('invalid-list-arguments')
      }
    }
  }
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}

async function main() {
  const token = process.env.PHASE5_GATEWAY_TOKEN
  if (!token || !/^[!-~]{16,512}$/.test(token)) guardedFailure('missing-gateway-token')
  for (const key of Object.keys(process.env)) {
    if (/^(CPK_|INTELLIGENCE_|OPENAI_|PARALLEL_|COMPOSIO_|BROWSER_|OWNER_|PHASE5_GATEWAY_TOKEN$)/i.test(key)) {
      delete process.env[key]
    }
  }
  process.env.DO_NOT_TRACK = '1'
  process.env.COPILOTKIT_TELEMETRY_DISABLED = '1'
  // SDK diagnostics can contain provider bodies. Keep this probe's output structured.
  for (const method of ['debug', 'log', 'info', 'warn', 'error']) console[method] = () => {}

  const local = await realpath(fileURLToPath(new URL('../.local/', import.meta.url)))
  const upstream = await realpath(join(local, 'phase2 smoke', 'OpenDots isolated clone'))
  const inside = relative(local, upstream)
  if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) {
    guardedFailure('clone-outside-isolation')
  }

  const nativeFetch = globalThis.fetch
  globalThis.fetch = async () => guardedFailure('network-during-initialization')
  guardNetwork()
  const load = (name) => import(pathToFileURL(join(upstream, 'dist/server/server', name)).href)
  const [{ DotAgent }, { Store }, { WorkspaceStore }] = await Promise.all([
    load('dot-agent.js'), load('store.js'), load('workspace.js'),
  ])
  const store = new Store(':memory:')
  const workspace = new WorkspaceStore(':memory:', 'phase5-test-owner')
  try {
    const space = workspace.createSpace('Phase 5 synthetic space', '')
    const dot = workspace.createDot(space.id, 'Phase 5 test Dot', 'Read the requested page and report its code.', false, false)
    const marker = 'NIDO-' + randomBytes(3).toString('hex')
    const page = workspace.pages.create(space.id, { title: 'Synthetic shipping note', content: 'Code: ' + marker })
    const threadId = randomUUID()
    workspace.bindThread(threadId, dot.id, 'Synthetic read-only turn')
    const readCalls = new Set()
    globalThis.fetch = async (request, init) => {
      if (String(request) !== endpoint || init?.method?.toUpperCase() !== 'POST') {
        guardedFailure('request-outside-allowed-endpoint')
      }
      const payload = JSON.parse(String(init.body))
      const headers = new Headers(init.headers)
      if (payload.model !== model || payload.stream !== true ||
          headers.get('authorization') !== 'Bearer ' + token) {
        guardedFailure('unexpected-provider-request')
      }
      payload.tools = payload.tools?.filter((tool) =>
        tool.type === 'function' && tools.has(tool.function?.name))
      if (!payload.tools?.length) guardedFailure('missing-live-read-schemas')
      const readSchema = payload.tools.find((tool) => tool.function.name === 'read_space_page')?.function.parameters
      evidence.spaceIdRequiredInProviderSchema = readSchema?.required?.includes('spaceId') ?? false
      payload.max_completion_tokens = 128
      evidence.resultSentToGateway ||= payload.messages.some((message) =>
        message.role === 'tool' && readCalls.has(message.tool_call_id) &&
        JSON.stringify(message.content).includes(marker))
      if (evidence.inferenceRequests >= 5) guardedFailure('request-limit')
      evidence.inferenceRequests += 1
      const response = await nativeFetch(endpoint, {
        method: 'POST', headers, body: JSON.stringify(payload), redirect: 'error',
        signal: AbortSignal.any([AbortSignal.timeout(40_000), ...(init.signal ? [init.signal] : [])]),
      })
      evidence.httpStatuses.push(response.status)
      if (!response.ok) {
        await response.body?.cancel()
        guardedFailure('gateway-http-error')
      }
      return verifiedEventStream(response, page, readCalls)
    }

    // The upstream test fixture also uses this local sentinel. The Dot is
    // instantiated directly with no Intelligence client or account.
    const agent = new DotAgent(store, workspace, {
      intelligenceKey: 'fixture', apiKey: token, model, baseUrl: origin + '/v1',
      runtimeUrl: '', voiceName: 'marin', slackUsers: [], agentRunTimeoutMs: 75_000,
    }, dot.id)
    const chunks = new Map()
    await new Promise((resolve) => agent.run({
      threadId, runId: randomUUID(), state: {}, context: [], tools: [], forwardedProps: {},
      messages: [{
        id: randomUUID(), role: 'user',
        content: explicitScope
          ? 'Usá read_space_page con id: ' + page.id + ' y spaceId: ' + space.id + '. Devolvé el código de la página.'
          : 'Usá read_space_page con el id ' + page.id + ' y devolvé el código escrito en la página.',
      }],
    }).subscribe({
      next(event) {
        if (event.type === 'TOOL_CALL_RESULT' && readCalls.has(event.toolCallId) &&
            JSON.stringify(event.content).includes(marker)) evidence.readToolExecuted = true
        if (evidence.resultSentToGateway &&
            (event.type === 'TEXT_MESSAGE_CHUNK' || event.type === 'TEXT_MESSAGE_CONTENT')) {
          chunks.set(event.type, (chunks.get(event.type) ?? '') + (event.delta ?? ''))
        }
        if (event.type === 'RUN_FINISHED') evidence.runFinished = true
        if (event.type === 'RUN_ERROR') evidence.runError = true
      },
      error() { evidence.runError = true; resolve() },
      complete: resolve,
    }))
    if (evidence.runError) evidence.failure ??= 'dot-run-error'
    evidence.finalAnswerUsedResult = [...chunks.values()].some((text) =>
      text.toLowerCase().includes(marker.toLowerCase()))
    evidence.pass = evidence.readToolSelected && evidence.argumentsValid && evidence.readToolExecuted &&
      evidence.resultSentToGateway && evidence.finalAnswerUsedResult && evidence.runFinished && !evidence.runError
  } finally {
    workspace.close()
    store.close()
  }
}

const start = performance.now()
try {
  await main()
} catch (error) {
  evidence.pass = false
  evidence.failure = error.harnessCode ?? 'isolated-runtime-error'
}
evidence.elapsedMs = Math.round(performance.now() - start)
writeEvidence(JSON.stringify(evidence, null, 2))
if (evidence.pass !== true) process.exitCode = 1
