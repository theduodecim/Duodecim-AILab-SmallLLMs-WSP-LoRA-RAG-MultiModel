import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { status } from './inference.mjs'

const origin = 'http://127.0.0.1:1420'
async function post(path, body) {
  const response = await fetch(origin + path, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}

test(
  'Desktop EOF releases the backend and its own model server',
  { skip: process.env.STUDIO_ENGINE_TEST !== '1', timeout: 90000 },
  async (t) => {
    const child = spawn(process.execPath, ['server.mjs', '--desktop'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      windowsHide: true,
    })
    t.after(() => child.stdin.end())
    const closed = once(child, 'close')
    const [ready] = await once(child.stdout, 'data')
    assert.match(ready.toString(), /Music Lab/)
    const service = (action, model) => post('/services', { action, model })
    assert.equal((await service('ensureText', 'v10')).owned, true)
    assert.equal((await service('ensureText', 'v10')).owned, true)
    await assert.rejects(service('embeddings', 'hybrid'), /ocupado/)
    assert.equal((await service('ensureEmbeddings', 'hybrid')).owned, true)
    const result = await post('/analyze', { model: 'hybrid', prompt: 'Cambiar tempo a 160 bpm' })
    assert.equal(result.tool, 'set_tempo')
    child.stdin.end()
    assert.equal((await closed)[0], 0)
    assert.equal((await status()).id, '')
    await assert.rejects(post('/status', {}))
  },
)
