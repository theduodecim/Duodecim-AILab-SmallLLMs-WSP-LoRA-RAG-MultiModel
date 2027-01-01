import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const local = process.env.OPENDOTS_ISOLATED_ROOT ? tmpdir() : fileURLToPath(new URL('../.local/', import.meta.url))
const clone = process.env.OPENDOTS_ISOLATED_ROOT || join(local, 'phase2 smoke', 'OpenDots isolated clone')
const built = (file) => pathToFileURL(join(clone, 'dist/server/server', file)).href
const withDocker = process.env.OPENDOTS_TEST_COMPUTER === 'live'
const token = randomBytes(32).toString('hex')
const modelToken = randomBytes(32).toString('hex')
const currentOwner = 'synthetic-owner'
const contentMarker = 'PAG-' + randomBytes(4).toString('hex')
const model = 'synthetic-sse'
// Fictional research log. Preserve unknowns, measured zero and provenance separately.
const report = [
  contentMarker, 'source=https://example.invalid/lesson', 'day1.views=0',
  'day2.views=N/D', 'intent=course inquiry', 'approval=pending',
].join('\n')
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(systemroot|windir|path|temp|tmp|comspec|userprofile|localappdata|appdata)$/i.test(key)
))

// Only this child's OpenAI-compatible endpoint is reachable during the test.
function lockdown() {
  const endpoint = process.env.OPENAI_BASE_URL + '/chat/completions'
  const port = Number(new URL(endpoint).port)
  const connect = net.Socket.prototype.connect
  net.Socket.prototype.connect = function (...args) {
    const [target] = Array.isArray(args[0]) ? args[0] : args
    if (target?.host !== '127.0.0.1' || (Number(target?.port) !== port &&
        !(process.env.OPENDOTS_TEST_COMPUTER === 'live' && Number(target.port) >= 1024))) {
      console.error('local thread test blocked a socket')
      throw new Error('Socket unavailable in local thread test')
    }
    return connect.apply(this, args)
  }
  const nativeFetch = globalThis.fetch
  globalThis.fetch = (resource, options) => {
    if (['https://example.invalid/mcp', 'https://mcp.parallel.ai/mcp'].includes(String(resource))) {
      if (options.method !== 'POST') return new Response(null, { status: 405 })
      const { id, method, params } = JSON.parse(options.body)
      if (id === undefined) return new Response(null, { status: 202 })
      const result = method === 'initialize'
        ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } }
        : String(resource) === 'https://mcp.parallel.ai/mcp'
          ? { content: [{ type: 'text', text: JSON.stringify({ results: [
            { url: 'https://example.invalid/news', title: 'Tech', excerpts: [params.name + ' fixture'] },
          ] }) }] }
          : { content: [{ type: 'text', text: params.name + ' fixture ' + params.arguments.query }] }
      return Response.json({ jsonrpc: '2.0', id, result })
    }
    if (process.env.OPENDOTS_TEST_COMPUTER === 'live' && /^http:\/\/127\.0\.0\.1:[0-9]+\//.test(String(resource)) &&
        options?.headers?.Authorization?.startsWith('Bearer ') && options.redirect === 'error')
      return nativeFetch(resource, options)
    if (String(resource) !== endpoint || options?.method?.toUpperCase() !== 'POST') {
      console.error('local thread test blocked a request')
      throw new Error('Request unavailable in local thread test')
    }
    return nativeFetch(resource, options)
  }
  const disabled = () => { throw new Error('Datagrams unavailable in local thread test') }
  dgram.Socket.prototype.connect = disabled
  dgram.Socket.prototype.send = disabled
}

const guard = 'data:text/javascript;base64,' + Buffer.from(
  "import net from 'node:net'; import dgram from 'node:dgram'; (" + lockdown.toString() + ')()'
).toString('base64')

function launch(database, inferencePort, ownerId = currentOwner, extra = {}) {
  const child = spawn(process.execPath, ['--import', guard, 'dist/server/server/index.js'], {
    cwd: clone,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...cleanEnv,
      DO_NOT_TRACK: '1',
      COPILOTKIT_TELEMETRY_DISABLED: '1',
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '0',
      OWNER_ID: ownerId,
      OWNER_TOKEN: token,
      OPENDOTS_CONVERSATIONS: 'local',
      OPENDOTS_LOCAL_DATABASE_PATH: database,
      OPENAI_BASE_URL: 'http://127.0.0.1:' + inferencePort + '/v1',
      OPENAI_MODEL: model,
      OPENAI_API_KEY: modelToken,
      ...extra,
    },
  })
  let output = ''
  let origin
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', data => {
      output += data
      origin ??= output.match(/OpenDots template listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    })
  }
  const closed = once(child, 'close')
  return {
    child,
    closed,
    get output() { return output },
    async ready() {
      for (let i = 0; i < 250; i += 1) {
        if (origin) return origin
        if (child.exitCode !== null) break
        await delay(100)
      }
      throw new Error('OpenDots did not start. ' + output.replaceAll(token, '[hidden]').replaceAll(modelToken, '[hidden]'))
    },
    async close() {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      return closed
    },
  }
}

function api(origin, path, { method = 'GET', body, key = token, headers = {} } = {}) {
  return fetch(origin + '/api/' + path, {
    method,
    headers: {
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
      ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
}

async function json(request, status = 200) {
  const response = await request
  assert.equal(response.status, status, 'unexpected HTTP status for ' + new URL(response.url).pathname)
  return response.json()
}

async function events(request) {
  const response = await request
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /text\/event-stream/)
  return (await response.text()).split(/\r?\n/)
    .filter(line => line.startsWith('data:') && line.slice(5).trim() !== '[DONE]')
    .map(line => JSON.parse(line.slice(5)))
}

const turn = (threadId, runId, messages) => ({
  threadId, runId, messages, state: {}, context: [], tools: [], forwardedProps: {},
})
const user = content => ({ id: randomUUID(), role: 'user', content })
const textDeltas = list => list.filter(event => event.type === 'TEXT_MESSAGE_CONTENT').map(event => event.delta).join('')
const readTools = Array.from({ length: 10 }, (_, i) => ({
  name: i === 1 ? 'twitter-search' : i ? 'demo_' + i : 'get_reddit_post', enabled: true, readOnly: true,
  requiresApproval: false, title: 'Test', description: 'Synthetic read',
  inputSchema: { type: 'object', properties: {} },
}))

const createConversation = (origin, dotId, title) =>
  json(api(origin, 'conversations', { method: 'POST', body: { dotId, title } }), 201)

test('OpenDots SQLite pilot uses authoritative history, permissions and replay after a process restart', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(join(local, 'phase5-local-'))
  const database = join(directory, 'pilot.sqlite')
  const foreignDatabase = join(directory, 'separate-owner.sqlite')
  const sessions = []
  let page
  let outsideSpace
  let releaseSlow
  let reachedSlow
  const slow = new Promise(resolve => { reachedSlow = resolve })
  const unblock = new Promise(resolve => { releaseSlow = resolve })
  let reachedInterrupted
  const interrupted = new Promise(resolve => { reachedInterrupted = resolve })
  const ledger = { calls: 0, failures: [], matched: false, denied: false, sawCanonicalHistory: false }

  const provider = createServer(async (request, response) => {
    try {
      const body = []
      for await (const chunk of request) body.push(chunk)
      const input = JSON.parse(Buffer.concat(body))
      assert.equal(request.url, '/v1/chat/completions')
      assert.ok(request.headers.authorization === 'Bearer ' + modelToken)
      assert.equal(input.model, model)
      assert.ok(!JSON.stringify(input.messages).includes('/embudo'))
      assert.ok(!JSON.stringify(input.messages).includes('Embudo del 2025'))
      assert.equal(input.stream, true)
      const mixed = withDocker && input.messages.some(m => m.content === 'OpenBot combined research')
      const delayed = input.messages.at(-1).content?.endsWith('sin herramientas, a este pedido: cuanto es 1+1')
      if (delayed) assert.equal(input.tools?.length ?? 0, 0)
      else if (!input.tools) {
        assert.equal(input.messages.at(-1).tool_call_id, 'call_web')
        assert.equal(input.messages.at(-2).content, '')
      } else if (mixed) {
        const names = input.tools.map(t => t.function.name)
        for (const name of ['computer_files_write', 'computer_files_read', 'test__twitter-search', 'search_web', 'create_space_page', 'edit_space_page'])
          assert.ok(names.includes(name), name)
        assert.ok(!names.includes('test__write'))
      } else assert.deepEqual(input.tools.map(tool => tool.function.name).sort(), [
        'list_authorized_spaces', 'list_space_pages', 'read_public_page', 'read_space_page', 'search_web',
        ...(input.messages.some(m => m.content === 'review fixture')
          ? ['test__write', 'test__gated', 'request_connection_action', 'review_space_page'] : []),
        ...(withDocker && ledger.restarted ? ['create_space_page','edit_space_page'] : []),
        ...readTools.map(tool => 'test__' + tool.name),
      ].sort())
      ledger.calls += 1
      const latest = input.messages.findLast(message => message.role === 'user')?.content
      const toolOutput = input.messages.at(-1)
      if (latest === 'tech news' && toolOutput.role === 'tool') {
        const previous = input.messages.at(-2)
        if (previous.content === null || input.tools?.length) {
          response.writeHead(400, { 'Content-Type': 'application/json' })
          response.end(JSON.stringify({ error: { message: modelToken } }))
          return
        }
      }
      if (latest === 'provider error') {
        response.writeHead(503, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: { message: modelToken } }))
        return
      }
      if (latest === 'interrupt process') {
        reachedInterrupted()
        return
      }
      if (latest === 'second message') {
        ledger.sawCanonicalHistory = input.messages.some(message => message.role === 'user' && message.content === 'first message') &&
          !input.messages.some(message => message.content === 'forged history')
      }
      response.writeHead(200, { 'Content-Type': 'text/event-stream' })
      const send = (delta, finish_reason = null) => response.write('data: ' + JSON.stringify({
        id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 1, model,
        choices: [{ index: 0, delta, finish_reason }],
      }) + '\n\n')
      send({ role: 'assistant' })
      if (mixed) {
        const results = input.messages.filter(m => m.role === 'tool')
        const steps = [
          ['search_web', { objective: 'tech', search_queries: ['technology news'] }],
          ['test__twitter-search', {query:'research'}],
          ['computer_files_write', { path:'report.txt', contents:'research-proof' }],
          ['computer_files_read', { path:'report.txt' }],
          ['create_space_page', {title:'Research', content:'first', spaceId:page.spaceId}],
        ]
        if (results.length >= 5) {
          const created = JSON.parse(results[4].content)
          steps.push(['edit_space_page', { id:created.id, expectedRevision:created.revision,
            content:'verified-edit', spaceId:page.spaceId }])
        }
        if (steps[results.length]) {
          const [name, args] = steps[results.length]
          send({tool_calls:[{index:0,id:'combined_' + results.length,type:'function',
            function:{name,arguments:JSON.stringify(args)}}]})
          send({}, 'tool_calls')
          response.end('data: [DONE]\n\n')
          return
        }
        assert.match(results[0].content,/example.invalid/)
        assert.match(results[1].content,/fixture research/)
        assert.match(results[3].content,/research-proof/)
        assert.match(results[5].content,/verified-edit/)
        send({content:'fixture reply'})
      }
      else if (delayed) send({ content: 'Respuesta diferida = 2' })
      else if (latest === 'write fixture') {
        const approval = toolOutput.role === 'tool' ? JSON.parse(toolOutput.content) : null
        if (approval) assert.equal(approval.status, 'approval_required')
        send({ tool_calls: [{ index: 0, id: approval ? 'action_call' : 'write_call', type: 'function',
          function: approval ? { name: 'request_connection_action', arguments: JSON.stringify({
            approvalId: approval.approvalId, summary: 'Confirm fixture',
          }) } : { name: 'test__write', arguments: JSON.stringify({ query: 'example' }) } }] })
        send({}, 'tool_calls')
        response.end('data: [DONE]\n\n')
        return
      }
      else if (latest === 'review fixture' && toolOutput.role !== 'tool') {
        send({ tool_calls: [{ index: 0, id: 'review_call', type: 'function',
          function: { name: 'review_space_page', arguments: JSON.stringify({
            spaceId: page.spaceId, title: 'Draft', content: 'Proposed',
          }) } }] })
        send({}, 'tool_calls')
        response.end('data: [DONE]\n\n')
        return
      }
      else if (latest === 'first message') {
        send({ content: 'first ' })
        reachedSlow()
        await unblock
        send({ content: 'reply' })
      } else if (latest === 'noticias de Elon Musk' || latest === 'tech news') {
        const web = latest === 'tech news'
        send({ reasoning_content: 'private fixture' })
        if (toolOutput.role !== 'tool') {
          send({ tool_calls: [{ index: 0, id: web ? 'call_web' : 'call_news', type: 'function',
            function: web
              ? { name: 'search_web', arguments: JSON.stringify({ objective: 'tech', search_queries: ['technology news'] }) }
              : { name: 'test__twitter-search', arguments: JSON.stringify({ query: 'Elon Musk' }) } }] })
          send({}, 'tool_calls')
          response.end('data: [DONE]\n\n')
          return
        }
        send({ content: JSON.stringify(toolOutput.content) })
      } else if (latest === 'read fixture page' || latest === 'read forbidden page') {
        const callId = latest === 'read fixture page' ? 'call_allowed' : 'call_denied'
        if (toolOutput.role === 'tool' && toolOutput.tool_call_id === callId) {
          if (callId === 'call_allowed') {
            ledger.matched = report.split('\n').every(field => JSON.stringify(toolOutput.content).includes(field))
            send({ content: 'Page code ' + contentMarker })
          } else {
            ledger.denied = /not granted|revoked/i.test(JSON.stringify(toolOutput.content)) &&
              !JSON.stringify(toolOutput.content).includes(contentMarker)
            send({ content: 'Read denied' })
          }
        } else {
          const spaceId = callId === 'call_allowed' ? page.spaceId : outsideSpace
          send({ tool_calls: [{ index: 0, id: callId, type: 'function',
            function: { name: 'read_space_page', arguments: JSON.stringify({ id: page.id, title: null, spaceId }) } }] })
          send({}, 'tool_calls')
          response.end('data: [DONE]\n\n')
          return
        }
      } else send({ content: 'fixture reply' })
      send({}, 'stop')
      response.end('data: [DONE]\n\n')
    } catch (error) {
      ledger.failures.push(error.name)
      if (!response.headersSent) response.writeHead(500)
      response.end()
    }
  })
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  const port = provider.address().port
  const start = (...args) => {
    const server = launch(...args)
    sessions.push(server)
    return server
  }
  try {
    const original = start(database, port)
    const origin = await original.ready()
    const duplicate = start(database, port)
    const duplicateExit = await Promise.race([duplicate.closed, delay(12000, [0], { ref: false })])
    assert.notEqual(duplicateExit[0], 0, 'the same SQLite pilot cannot be opened by a second process')
    assert.equal((await api(origin, 'workspace', { key: '' })).status, 401)
    assert.equal((await api(origin, 'workspace', { headers: { Authorization: token } })).status, 401)
    assert.equal((await api(origin, 'workspace', { headers: { Origin: 'https://foreign.invalid' } })).status, 403)
    const workspace = await json(api(origin, 'workspace'))
    assert.equal(workspace.setup.conversationMode, 'local')
    assert.equal(workspace.setup.intelligence, false)
    assert.deepEqual(workspace.setup.missing, [])
    assert.equal((await json(api(origin, 'copilotkit/info'))).mode, 'sse')
    assert.equal((await api(origin, 'tasks', { method: 'POST', body: { prompt: 'fixture' } })).status, 400)
    assert.equal((await api(origin, 'voice/calls', { method: 'POST', body: {} })).status, 501)
    const dot = workspace.dots[0]
    const db = new DatabaseSync(database)
    try {
      const insert = db.prepare('INSERT INTO mcp_connections VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)')
      const save = (id, tools) => insert.run(randomUUID(), id, 'Test', 'https://example.invalid/mcp',
        null, JSON.stringify(tools), Date.now(), Date.now())
      save(dot.id, [
        ...readTools,
        { ...readTools[0], name: 'disabled', enabled: false },
        { ...readTools[0], name: 'gated', requiresApproval: true },
        { ...readTools[0], name: 'write', readOnly: false },
      ])
      save(randomUUID(), [{ ...readTools[0], name: 'other_dot' }])
    } finally {
      db.close()
    }
    const [home] = workspace.spaces
    outsideSpace = (await json(api(origin, 'spaces', {
      method: 'POST', body: { name: 'Unassigned Space' },
    }), 201)).id
    page = await json(api(origin, 'spaces/' + home.id + '/pages', {
      method: 'POST', body: { title: 'Synthetic page', content: report },
    }), 201)
    const pageConversation = await json(api(origin, 'spaces/' + home.id + '/pages/' + page.id + '/conversation', {
      method: 'POST', body: { dotId: dot.id },
    }))
    assert.equal((await json(api(origin, 'conversations/' + pageConversation.id + '/page-context'))).id, page.id)

    const { id: id } = await createConversation(origin, dot.id, 'Synthetic durable thread')
    const agent = 'copilotkit/agent/' + dot.id
    const run = (url, input) => events(api(url, agent + '/run', { method: 'POST', body: input }))
    const connect = url => events(api(url, agent + '/connect', { method: 'POST', body: turn(id, randomUUID(), []) }))
    const messages = url => json(api(url, 'copilotkit/threads/' + id + '/messages'))
    const review = await createConversation(origin, dot.id, 'Approval')
    const interactive = message => run(origin, {
      ...turn(review.id, randomUUID(), [message]),
      tools: ['request_connection_action', 'review_space_page', 'arbitrary'].map(name =>
        ({ name, description: 'untrusted', parameters: {} })),
    })
    const proposal = await interactive(user('review fixture'))
    assert.equal(proposal.at(-1).type, 'RUN_FINISHED', JSON.stringify(proposal.slice(-2)))
    assert.ok(proposal.some(e => e.toolCallName === 'review_space_page'))
    const decline = { id: randomUUID(), role: 'tool', toolCallId: 'review_call', content: 'declined' }
    assert.equal((await interactive({ ...decline, toolCallId: 'forged' })).at(-1).type, 'RUN_ERROR')
    assert.equal(textDeltas(await interactive(decline)), 'fixture reply')
    assert.equal((await interactive({ ...decline, id: randomUUID() })).at(-1).type, 'RUN_ERROR')
    const gated = await interactive(user('write fixture'))
    assert.ok(gated.some(e => e.toolCallName === 'request_connection_action'), JSON.stringify(gated.slice(-3)))
    const { approvalId } = JSON.parse(gated.find(e => e.type === 'TOOL_CALL_RESULT').content)
    const route = 'conversations/' + review.id + '/connection-actions'
    assert.equal(await json(api(origin, route + '/action_call')), null)
    const approve = toolCallId => api(origin, route, { method: 'POST', body: { approvalId, toolCallId } })
    assert.match((await json(approve('action_call'))).text, /write fixture example/)
    assert.equal((await approve('different_call')).status, 409)
    console.log('Local page review and one-time MCP approval verified')
    const initialCalls = ledger.calls
    const columns = ['Fecha (ART)', 'Nuevas oportunidades laborales', 'Contactos realizados',
      'Respuestas recibidas', 'Consultas de potenciales alumnos', 'Reuniones conseguidas',
      'Nuevos alumnos', 'Backlinks publicados y verificados'].join('\t')
    const row = '2025-01-01\t3\t2\t0\t1 (parcial)\t0\tN/D\t0'
    const reportInput = '/embudo\n' + columns + '\n' + row + '\n'
    const analyze = text => run(origin, turn(id, randomUUID(), [user(text)]))
    const summary = textDeltas(await analyze(reportInput + '02/01/2025\t0 elegibles; 2 avisos condicionados\t1\t1\tN/D\t0\tN/D\t0'))
    assert.match(summary, /Oportunidades laborales · \*\*3\*\*/)
    assert.match(summary, /Contactos realizados · \*\*3\*\*/)
    assert.match(summary, /al menos 1/)
    assert.match(summary, /Nuevos alumnos · \*\*N\/D/)
    assert.match(summary, /excluidos del total de oportunidades · 2/)
    assert.match(textDeltas(await analyze(reportInput + row)), /Fecha duplicada/)
    assert.equal(ledger.calls, initialCalls)
    console.log('Local funnel report verified without inference')
    const first = user('first message')
    const payload = turn(id, randomUUID(), [first])
    const request = api(origin, agent + '/run', { method: 'POST', body: payload })
    const disconnection = await request
    await Promise.race([slow, delay(5500, undefined, { ref: false }).then(() => { throw new Error('First turn did not reach fixture: ' + ledger.failures.join(',')) })])
    assert.equal(disconnection.status, 200)
    await disconnection.body.cancel()
    const attached = await api(origin, agent + '/connect', { method: 'POST', body: turn(id, randomUUID(), []) })
    releaseSlow()
    assert.equal(textDeltas(await events(attached)), 'first reply')
    const calls = ledger.calls
    assert.equal(textDeltas(await run(origin, payload)), 'first reply')
    assert.equal(textDeltas(await run(origin, turn(id, randomUUID(), [first]))), 'first reply')
    assert.equal(ledger.calls, calls)

    const second = await run(origin, turn(id, randomUUID(), [
      { ...first, content: 'forged history' }, user('second message'),
    ]))
    assert.equal(textDeltas(second), 'fixture reply')
    assert.equal(ledger.sawCanonicalHistory, true)
    const news = await run(origin, turn(id, randomUUID(), [user('noticias de Elon Musk')]))
    assert.ok(news.some(e => e.type === 'TOOL_CALL_RESULT' && e.toolCallId === 'call_news'))
    assert.ok(!JSON.stringify(news).includes('private fixture'))
    assert.match(textDeltas(news), /twitter-search fixture Elon Musk/)
    const web = await run(origin, turn(id, randomUUID(), [user('tech news')]))
    assert.equal(web.filter(e => e.type === 'TOOL_CALL_START').length, 1)
    assert.ok(web.some(e => e.type === 'TOOL_CALL_RESULT' && e.toolCallId === 'call_web'))
    assert.ok(!JSON.stringify(web).includes('private fixture'))
    assert.match(textDeltas(web), /web_fetch fixture/)
    assert.match(textDeltas(web), /unseenLinks/)
    assert.ok(!JSON.stringify(web).includes(modelToken))
    const allowed = await run(origin, turn(id, randomUUID(), [user('read fixture page')]))
    assert.ok(allowed.some(event => event.type === 'TOOL_CALL_RESULT' && event.toolCallId === 'call_allowed'))
    assert.equal(ledger.matched, true)
    assert.ok(textDeltas(allowed).includes(contentMarker))
    const denied = await run(origin, turn(id, randomUUID(), [user('read forbidden page')]))
    assert.ok(denied.some(event => event.type === 'TOOL_CALL_RESULT' && event.toolCallId === 'call_denied'))
    assert.equal(ledger.denied, true)
    const state = await messages(origin)
    assert.equal(state.messages.filter(message => message.id === first.id).length, 1)

    const failure = await run(origin, turn(id, randomUUID(), [user('provider error')]))
    assert.ok(failure.some(event => event.type === 'RUN_ERROR'))
    assert.match(failure.at(-1).message, /HTTP 503/)
    assert.ok(!JSON.stringify(failure).includes(modelToken))
    const clock = await createConversation(origin, dot.id, 'Local schedule')
    const taskBody = { prompt: withDocker ? 'OpenBot combined research' : 'decime feliz año ahora en 1 minuto', threadId: clock.id, intervalSeconds: 60, firstDelaySeconds: 60 }
    assert.equal((await api(origin, 'tasks', { method: 'POST', body: { ...taskBody, threadId: randomUUID() } })).status, 403)
    const task = await json(api(origin, 'tasks', { method: 'POST', body: taskBody }), 201)
    assert.equal(task.status, 'queued')
    assert.equal(task.nextRunAt - task.createdAt, 60000)
    const scheduled = turn(id, randomUUID(), [user('mandame cuanto es 1+1 en un minuto plz')])
    const started = Date.now()
    const elapsedStart = performance.now()
    const confirmation = await run(origin, scheduled)
    assert.match(textDeltas(confirmation), /en un minuto/)
    assert.ok(!JSON.stringify(confirmation).includes('Respuesta diferida'))
    const receipt = (await messages(origin)).messages.at(-1)
    const due = Number(receipt.id.split(':')[1])
    assert.match(receipt.id, /^scheduled:\d+:[a-f0-9-]{36}$/)
    console.log({ scheduledDelay: due - started, remaining: due - Date.now() })
    // Allow clock granularity across Windows processes. Check real visibility below.
    assert.ok(due >= started + 59900 && due <= Date.now() + 60100)
    assert.equal(textDeltas(await run(origin, scheduled)), textDeltas(confirmation))
    const pending = turn(id, randomUUID(), [user('interrupt process')])
    const pendingRequest = api(origin, agent + '/run', { method: 'POST', body: pending })
    await Promise.race([interrupted, delay(5500, undefined, { ref: false }).then(() => { throw new Error('Interrupted turn did not reach fixture') })])
    await original.close()
    await pendingRequest.then(response => response.body?.cancel()).catch(() => {})

    const wrongOwner = start(database, port, 'other-owner')
    assert.notEqual((await wrongOwner.closed)[0], 0)
    const other = start(foreignDatabase, port, 'other-owner', { OWNER_TOKEN: 'second-' + token })
    const otherOrigin = await other.ready()
    assert.equal((await api(otherOrigin, 'copilotkit/threads/' + id + '/messages')).status, 401)
    assert.equal((await api(otherOrigin, 'copilotkit/threads/' + id + '/messages', { key: 'second-' + token })).status, 403)
    ledger.restarted = true
    const restarted = start(database, port, currentOwner, {
      ...(withDocker ? { OPENDOTS_TEST_COMPUTER:'live', PAGE_WRITER_DOTS:dot.id,
        COMPUTER_SUPERVISOR_URL:'http://127.0.0.1:4312', COMPUTER_NAMESPACE:process.env.COMPUTER_NAMESPACE,
        COMPUTER_TOKEN:process.env.COMPUTER_TOKEN, COMPUTER_SUPERVISOR_TOKEN:process.env.COMPUTER_SUPERVISOR_TOKEN } : {}),
      VOICE_API_KEY: 'mock-voice', VOICE_MODEL: 'mock-model', COMPOSIO_API_KEY: 'mock-apps',
      INTELLIGENCE_API_KEY: 'unused', SLACK_CHANNEL_NAME: 'unused',
    })
    const reopened = await restarted.ready()
    const setup = (await json(api(reopened, 'workspace'))).setup
    assert.equal(setup.voice, true)
    assert.equal(setup.composio, true)
    assert.equal(setup.intelligence, false)
    assert.equal(setup.slack, 'not_configured')
    assert.ok((await json(api(reopened, 'workspace'))).conversations.some(thread => thread.id === id))
    const replay = await connect(reopened)
    assert.ok(replay.some(event => event.type === 'MESSAGES_SNAPSHOT' &&
      event.messages.some(message => message.id === first.id)))
    const after = await messages(reopened)
    assert.deepEqual(after.messages.slice(0, state.messages.length), state.messages)
    const beforeRetry = ledger.calls
    const interruptedReplay = await run(reopened, pending)
    assert.match(interruptedReplay.at(-1).message, /interrupted/)
    assert.equal(ledger.calls, beforeRetry)
    assert.equal(textDeltas(await run(reopened, turn(id, randomUUID(), [user('recovered')]))), 'fixture reply')
    ledger.matched = false
    // A new conversation cannot rely on the previous conversation's tool response.
    const next = await createConversation(reopened, dot.id, 'Daily research follow-up')
    const followUp = turn(next.id, randomUUID(), [user('read fixture page')])
    const answer = await run(reopened, followUp)
    assert.ok(answer.some(event => event.type === 'TOOL_CALL_RESULT'))
    assert.equal(ledger.matched, true)
    const requests = ledger.calls
    await run(reopened, followUp)
    assert.equal(ledger.calls, requests)
    if (withDocker) await json(api(reopened, 'dots/' + dot.id + '/computer/permissions',
      { method:'PATCH', body:{ enabled:true, files:true, scheduled:true } }))
    const delivered = async () => (await messages(reopened)).messages.filter(m => m.content === 'Respuesta diferida = 2')
    assert.equal((await delivered()).length, 0)
    await delay(Math.max(0, due - Date.now() - 1000))
    assert.equal((await delivered()).length, 0)
    await delay(Math.max(0, due - Date.now() + 250, elapsedStart + 60100 - performance.now()))
    assert.ok(performance.now() - elapsedStart >= 60000)
    assert.equal((await delivered()).length, 1)
    assert.equal((await delivered()).length, 1)
    const detail = () => json(api(reopened, 'tasks/' + task.id))
    let result = await detail()
    for (let n = 0; n < (withDocker ? 160 : 40) && ['queued', 'running'].includes(result.task.status); n++) {
      await delay(250)
      result = await detail()
    }
    assert.equal(result.task.status, 'completed', result.task.error)
    assert.equal(result.runs.length, 1)
    assert.ok(result.runs[0].startedAt >= task.nextRunAt)
    assert.equal(result.runs[0].result.text, 'fixture reply')
    assert.ok(result.task.nextRunAt >= result.runs[0].startedAt + 60000)
    const transcript = await json(api(reopened, 'copilotkit/threads/' + clock.id + '/messages'))
    assert.match(transcript.messages[0].id, /^opendots:scheduled_task:/)
    assert.equal(transcript.messages.findLast(m => m.role === 'assistant').content, 'fixture reply')
    if (withDocker) assert.equal(transcript.messages.filter(m => m.role === 'tool').length, 6)
    assert.equal(ledger.calls, requests + (withDocker ? 7 : 1))
    for (const action of ['pause', 'cancel']) {
      const change = await json(api(reopened, 'tasks/' + task.id + '/actions', { method: 'POST', body: { action } }))
      assert.equal(change.status, action === 'pause' ? 'paused' : 'cancelled')
    }
    console.log('SQLite scheduled task verified after restart, including reply, recurrence, pause and cancellation')
    await restarted.close()
    const sqlite = new DatabaseSync(database, { readOnly: true })
    try {
      assert.equal(sqlite.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
      assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), [])
      assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM local_turns WHERE events IS NULL').get().n, 0)
    } finally {
      sqlite.close()
    }
    const fileBytes = await readFile(database)
    assert.ok(!fileBytes.includes(token) && !fileBytes.includes(modelToken))
    for (const session of sessions) {
      const credentialLines = session.output.split(/\r?\n/).filter(line => line.includes(token) || line.includes(modelToken))
      assert.ok(!credentialLines.length, credentialLines.map(line => line.replaceAll(token, '[hidden]').replaceAll(modelToken, '[hidden]').slice(0, 240)).join('\n'))
      assert.ok(!session.output.includes('local thread test blocked'))
      assert.ok(!session.child.spawnargs.some(argument => argument.includes(token) || argument.includes(modelToken)))
    }
    assert.deepEqual(ledger.failures, [])
    console.log(JSON.stringify({ database, inferenceRequests: ledger.calls, integrity: 'ok', foreignKeys: 'ok' }))
  } finally {
    releaseSlow()
    for (const session of sessions.reverse()) await session.close()
    provider.closeAllConnections()
    await new Promise(resolve => provider.close(resolve))
  }
})

test('real Hybrid and Laya complete an authorized read in OpenDots local mode', {
  skip: !process.env.PHASE5_GATEWAY_TOKEN,
  timeout: 150000,
}, async () => {
  const key = process.env.PHASE5_GATEWAY_TOKEN
  const directory = await mkdtemp(join(local, 'phase5-live-'))
  const database = join(directory, 'pilot.sqlite')
  const server = launch(database, 8092, currentOwner, {
    OPENAI_MODEL: 'duodecim-hybrid-laya',
    OPENAI_API_KEY: key,
    AGENT_RUN_TIMEOUT_MS: '85000',
  })
  try {
    const origin = await server.ready()
    const workspace = await json(api(origin, 'workspace'))
    const space = workspace.spaces[0]
    const dot = workspace.dots[0]
    const page = await json(api(origin, 'spaces/' + space.id + '/pages', {
      method: 'POST', body: { title: 'Synthetic shipment note', content: 'Shipment code: ' + contentMarker },
    }), 201)
    const thread = await createConversation(origin, dot.id, 'Real Hybrid and Laya')
    const prompt = 'Usá read_space_page con id: ' + page.id + ' y spaceId: ' + page.spaceId +
      '. Devolvé el código de la página.'
    const response = await fetch(origin + '/api/copilotkit/agent/' + dot.id + '/run', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(turn(thread.id, randomUUID(), [user(prompt)])),
      signal: AbortSignal.timeout(125000),
    })
    const flow = await events(response)
    const reads = new Set(flow.filter(event => event.type === 'TOOL_CALL_START' &&
      event.toolCallName === 'read_space_page').map(event => event.toolCallId))
    const result = flow.some(event => event.type === 'TOOL_CALL_RESULT' &&
      reads.has(event.toolCallId) && JSON.stringify(event.content).includes(contentMarker))
    const finalTextUsedResult = textDeltas(flow).toLowerCase().includes(contentMarker.toLowerCase())
    const finished = flow.at(-1)?.type === 'RUN_FINISHED'
    const actions = flow.filter(event => event.type === 'TOOL_CALL_START').map(event => event.toolCallName)
    const evidence = { readProposed: reads.size > 0, result, finalTextUsedResult, finished, actions }
    console.log(JSON.stringify(evidence))
    assert.ok(evidence.readProposed && result && finalTextUsedResult && finished,
      'Real turn did not complete the authorized read and answer')
    const history = await json(api(origin, 'copilotkit/threads/' + thread.id + '/messages'))
    assert.ok(history.messages.some(message => message.role === 'assistant' &&
      typeof message.content === 'string' && message.content.includes(contentMarker)))
  } finally {
    await server.close()
    assert.ok(!server.output.includes(key) && !server.output.includes(token))
    assert.ok(!server.output.includes('local thread test blocked'))
  }
})

test('Local research uses evidence across channels and separates repeated links by thread', async () => {
  const { researchContext } = await import(built('research-context.js'))
  const forum = { title: 'Tutor wanted', url: 'https://forum.example/thread?id=1', text: 'A'.repeat(5500) }
  const market = { ...forum, url: 'https://jobs.example/post' }
  const history = [{ role: 'tool', content: JSON.stringify({ sources: [forum] }) }]
  const observe = researchContext(history)
  const result = observe([{ ...forum, url: forum.url + '&utm_medium=abc#top' }, market], false)
  assert.equal(result.distinctHosts, 2)
  assert.equal(result.unseenLinks, 1)
  assert.equal(result.sources[0].previouslySeen, true)
  assert.equal(result.sources[0].text.length, 1200)
  assert.equal(observe([market], true).sources[0].text.length, 5000)
  assert.equal(observe([market], true).unseenLinks, 0)
  assert.equal(observe([{ ...forum, url: 'https://forum.example/thread?id=2' }], true).unseenLinks, 1)
  assert.equal(researchContext([])([forum], false).unseenLinks, 1)
})
