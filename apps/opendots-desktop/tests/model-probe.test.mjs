import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { test } from 'node:test'
import { createProvider } from './model-provider-fixture.mjs'

const script = fileURLToPath(new URL('../scripts/probe-model.cjs', import.meta.url))

test('isolated provider checks catalog, inference, errors and redirect policy', { timeout: 15_000 }, async (t) => {
  const { server, requests } = createProvider()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections()
  }))

  async function probe(params = {}) {
    const { prefix = '', ...input } = params
    const baseUrl = 'http://127.0.0.1:' + server.address().port + prefix + '/v1'
    const child = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    const finished = once(child, 'close')
    child.stdin.end(JSON.stringify({ baseUrl, key: 'local', model: '', inference: false, timeoutMs: 2000, ...input }))
    const body = []
    for await (const chunk of child.stdout) body.push(chunk)
    const [status] = await finished
    assert.equal(status, 0)
    const result = JSON.parse(Buffer.concat(body).toString('utf8'))
    assert.ok(result.latencyMs >= 0)
    assert.ok(!JSON.stringify(result).includes('provider-body-must-not-be-returned'))
    return result
  }

  const catalog = await probe()
  assert.equal(catalog.state, 'available')
  assert.deepEqual(catalog.models, ['fixture-model-a', 'fixture-model-b'])
  assert.equal(catalog.httpStatus, 200)
  assert.equal((await probe({ model: 'absent' })).state, 'model_missing')
  assert.equal((await probe({ prefix: '/nocatalog' })).state, 'no_catalog')
  assert.equal((await probe({ prefix: '/empty' })).state, 'empty_catalog')
  assert.equal((await probe({ prefix: '/nocatalog', model: 'manual-model', inference: true })).state, 'inference_ok')
  assert.equal((await probe({ model: 'absent', inference: true })).state, 'model_missing')
  assert.equal((await probe({ key: 'bad' })).state, 'auth')
  assert.equal((await probe({ prefix: '/unavailable' })).httpStatus, 503)
  for (const inference of [false, true]) {
    const redirection = await probe({ prefix: '/redirect', inference, model: 'fixture-model-a' })
    assert.equal(redirection.state, 'redirect')
    assert.equal(redirection.httpStatus, 307)
  }
  const timeout = await probe({ prefix: '/slow', timeoutMs: 250 })
  assert.equal(timeout.state, 'timeout')
  assert.ok(requests.some((request) => request.path === '/slow/v1/models'))
  assert.ok(requests.some((request) => request.path === '/v1/models' && request.authenticated))
  assert.ok(requests.every((request) => !request.path.startsWith('/target/') && !request.path.includes('/v1/v1/')))
})
