import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { services } from './services.mjs'
import { studio } from './server.mjs'
import { request } from 'node:http'

test('Studio never stops or replaces an external listener', async (t) => {
  const external = createServer()
  external.listen(8091, '127.0.0.1')
  try {
    await once(external, 'listening')
  } catch (error) {
    if (error.code === 'EADDRINUSE') return t.skip('Puerto 8091 en uso')
    throw error
  }
  t.after(() => external.close())
  await assert.rejects(services({ action: 'stop' }), /propio/)
  await assert.rejects(services({ action: 'text', model: 'v10' }), /ocupado/)
  assert.equal(external.listening, true)
  assert.equal((await services({ action: 'offline' })).owned, false)
  assert.equal(external.listening, true)
})

test('Server limits cross-origin requests, service actions and unconfirmed writes', async (t) => {
  const server = studio().listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const host = '127.0.0.1:1420'
  const send = (path, body, origin = 'http://' + host) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          path,
          method: 'POST',
          headers: { Host: host, Origin: origin, 'Content-Type': 'application/json' },
        },
        (res) => {
          res.resume()
          resolve(res.statusCode)
        },
      )
      req.on('error', reject)
      req.end(JSON.stringify(body))
    })
  assert.equal(await send('/services', { action: 'stop' }, 'http://localhost:9000'), 403)
  assert.equal(await send('/services', { action: 'exec' }), 400)
  assert.equal(await send('/services', { action: 'text', model: 'constructor' }), 400)
  assert.equal(await send('/export', { confirmed: false }), 400)
  assert.equal(await send('/open', { confirmed: false }), 400)
  assert.equal(await send('/other', {}), 404)
})
