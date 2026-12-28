import { deepEqual, equal, match, ok } from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createConnection, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'

const address = '127.0.0.1'

async function reservePort() {
  const listener = createServer().listen(0, address)
  await once(listener, 'listening')
  return listener
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'OpenDots Phase Three transport '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const client = join(root, 'dist/client')
  const server = join(root, 'dist/server/server')
  await mkdir(client, { recursive: true })
  await mkdir(server, { recursive: true })
  await writeFile(join(client, 'index.html'), '<!doctype html><title>Synthetic fixture</title>')
  await writeFile(join(client, 'fixture.js'), '')
  const entry = join(server, 'index.cjs')
  await copyFile(new URL('./phase3-test-server.cjs', import.meta.url), entry)

  const first = await reservePort()
  const second = await reservePort()
  const port = first.address().port
  const external = second.address().port
  await Promise.all([first, second].map((listener) => new Promise((resolve) => listener.close(resolve))))
  const child = spawn(process.execPath, [entry], {
    cwd: root, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, PORT: String(port), PHASE3_TEST_EXTERNAL_PORT: String(external) },
  })
  const ended = once(child, 'exit')
  // Await the exit before the directory cleanup registered above runs.
  let ready
  try {
    const deadline = Date.now() + 10_000
    for (;;) {
      ready = await readFile(join(root, 'backend-ready.json'), 'utf8').catch(() => '')
      if (ready) break
      ok(child.exitCode === null && Date.now() < deadline, 'synthetic server did not become ready')
      await delay(50)
    }
    return { port, external, origin: 'http://' + address + ':' + port, child, ended }
  } catch (error) {
    child.kill()
    await ended
    throw error
  }
}

async function socketReply(port, origin) {
  const request = [
    'GET /ws HTTP/1.1', 'Host: ' + address + ':' + port, 'Connection: Upgrade',
    'Upgrade: websocket', 'Sec-WebSocket-Version: 13',
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', 'Origin: ' + origin, '', '',
  ].join('\r\n')
  const socket = createConnection({ host: address, port })
  socket.setTimeout(4000, () => socket.destroy(new Error('WebSocket timed out')))
  socket.end(request)
  const parts = []
  for await (const part of socket) parts.push(part)
  return Buffer.concat(parts)
}

test('synthetic loopback fixture has bearer auth, independent cookies, SSE and WebSocket', { timeout: 15_000 }, async (t) => {
  const { origin, port, child, ended } = await fixture(t)
  try {
    const noToken = await fetch(origin + '/owner')
    equal(noToken.status, 401)
    const authorized = await fetch(origin + '/owner', {
      headers: { Authorization: 'Bearer phase3-fixture-owner' },
    })
    equal(authorized.status, 200)
    const prepared = await fetch(origin + '/prepare', { method: 'POST', headers: { Origin: origin } })
    equal(prepared.status, 200)
    const cookies = prepared.headers.getSetCookie()
    equal(cookies.length, 2)
    match(cookies[0], /Max-Age=3600.*HttpOnly/)
    ok(!cookies[1].includes('Max-Age'))
    const cookieResponse = await fetch(origin + '/cookies', {
      headers: { Cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; ') },
    })
    deepEqual(await cookieResponse.json(), { persistent: true, session: true })
    const stream = await fetch(origin + '/sse')
    equal(stream.headers.get('content-type'), 'text/event-stream')
    equal(await stream.text(), 'data: primer fragmento\n\ndata: segundo fragmento\n\n')
    const response = await socketReply(port, origin)
    const separator = response.indexOf('\r\n\r\n')
    match(response.subarray(0, separator).toString(), /^HTTP\/1\.1 101/)
    const frame = response.subarray(separator + 4)
    equal(frame[0], 0x81)
    equal(frame.subarray(2, 2 + frame[1]).toString(), 'phase3 loopback')
  } finally {
    child.kill()
    await ended
  }
})
