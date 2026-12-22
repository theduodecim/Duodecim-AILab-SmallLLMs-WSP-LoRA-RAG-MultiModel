import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { embed, cosine } from '../../mcp_lab/embeddings.mjs'
const base = 'http://127.0.0.1:8092'
export async function vector(input, signal) {
  const v = await embed(input, {
    url: base + '/v1/embeddings',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  cosine(v, v)
  return new Float32Array(v)
}
export async function ready() {
  const p = await fetch(base + '/props', {
    redirect: 'error',
    signal: AbortSignal.timeout(1500),
  }).then((r) => r.json())
  return /Next-Hybrid/i.test(p.model_path) && p.embeddings !== false
}
export async function withVectors(signal, fn) {
  if (await ready().catch(() => false)) return fn()
  const cwd = fileURLToPath(new URL('../../', import.meta.url))
  const p = spawn(
    cwd + '.venv/Scripts/python.exe',
    [
      '-X',
      'utf8',
      'next_lab/launch.py',
      '--studio',
      '--variant',
      'Hybrid',
      '--embeddings',
      '--port',
      '8092',
    ],
    { cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] },
  )
  const closed = new Promise((resolve) => p.once('close', resolve))
  p.on('error', () => {})
  p.stdin.on('error', () => {})
  try {
    for (let i = 0; i < 90 && p.exitCode === null; i++) {
      await delay(400, null, { signal })
      if (await ready().catch(() => false)) return await fn()
    }
    throw Error('Sin embeddings Hybrid en 8092. Cerrá otros motores locales antes de indexar.')
  } finally {
    p.stdin.end()
    await closed
  }
}
