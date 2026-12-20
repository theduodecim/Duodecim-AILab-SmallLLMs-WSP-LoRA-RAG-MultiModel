import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { status } from './inference.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const models = { v10: 'Duodecim-LFM-350M-WSP-v10.gguf', hybrid: 'DuodecimModel-Next-Hybrid.gguf' }
let child, mode

function occupied() {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.once('error', () => resolve(true))
    probe.listen(8091, '127.0.0.1', () => probe.close(() => resolve(false)))
  })
}
async function info() {
  let used = null,
    total = null
  try {
    const { stdout } = await promisify(execFile)(
      'nvidia-smi',
      ['--query-gpu=memory.used,memory.total', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 4000 },
    )
    ;[used, total] = stdout.split(/\r?\n/)[0].split(',').map(Number)
  } catch {}
  return {
    models: Object.keys(models).filter((k) => existsSync(root + 'models/' + models[k])),
    occupied: await occupied(),
    used,
    total,
    owned: !!child,
    mode,
  }
}

export async function stop() {
  const current = child
  if (!current) return
  const done = once(current, 'close')
  current.stdin.end()
  await done
}

export async function services({ action, model }) {
  if (action === 'status' || action === 'refresh') return info()
  if (action === 'offline') {
    await stop()
    return info()
  }
  if (action === 'ensureText' || action === 'ensureEmbeddings') {
    if (!Object.hasOwn(models, model)) throw Error('Modelo desconocido.')
    const embeddings = action === 'ensureEmbeddings'
    const before = await info()
    if (before.occupied) {
      const active = await status()
      if (active.model === model && active.embeddings === embeddings) return before
      if (!child) throw Error('Otro proceso ocupa el puerto 8091. Studio no lo detuvo.')
    }
    if (!before.models.includes(model)) throw Error('Modelo no disponible.')
    await stop()
    return services({ action: embeddings ? 'embeddings' : 'text', model })
  }
  if (action === 'stop') {
    if (!child) throw Error('Studio no tiene un motor propio en ejecución.')
    await stop()
    return info()
  }
  if (!['text', 'embeddings'].includes(action) || !Object.hasOwn(models, model))
    throw Error('Servicio desconocido.')
  const before = await info()
  if (child || before.occupied) throw Error('Puerto 8091 ocupado. No se inició otro motor.')
  if (!before.models.includes(model)) throw Error('No se encontró el GGUF seleccionado.')
  if (!Number.isFinite(before.used) || before.used >= 3000)
    throw Error('VRAM ocupada o no disponible. Revisá nvidia-smi.')
  const args = [
    '-X',
    'utf8',
    'next_lab/launch.py',
    '--studio',
    '--variant',
    model === 'v10' ? 'v10' : 'Hybrid',
  ]
  if (action === 'embeddings') args.push('--embeddings')
  const proc = spawn(root + '.venv/Scripts/python.exe', args, {
    cwd: root,
    windowsHide: true,
    stdio: ['pipe', 'ignore', 'pipe'],
  })
  child = proc
  mode = model + ' · ' + action
  let reason = ''
  proc.stdin.on('error', () => {})
  proc.stderr.on('data', (chunk) => {
    reason = (reason + chunk).slice(-4000)
  })
  proc.on('error', () => {
    reason = 'Python no disponible'
  })
  proc.once('close', () => {
    if (child === proc) {
      child = null
      mode = null
    }
  })
  const deadline = Date.now() + 45000
  while (Date.now() < deadline && child === proc) {
    await delay(300)
    if (child !== proc) break
    if (await occupied()) {
      const active = await status()
      if (child === proc && active.model === model && active.embeddings === (action === 'embeddings'))
        return info()
    }
  }
  const timedOut = child === proc
  await stop()
  if (timedOut) throw Error('El motor no respondió en 45 segundos. Se canceló el inicio.')
  if (reason.includes('Another llama-server'))
    throw Error('Ya hay un proceso de llama.cpp en otro puerto. No se inició un segundo motor.')
  throw Error(
    reason.includes('Hash mismatch')
      ? 'Hash inesperado del modelo o motor. Inicio cancelado.'
      : 'No se pudo iniciar llama.cpp. Verificá Python, CUDA, VRAM y el puerto 8091.',
  )
}
