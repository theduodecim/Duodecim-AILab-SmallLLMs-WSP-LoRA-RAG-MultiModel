const { readFileSync } = require('node:fs')

const MAX_RESPONSE = 1_000_000

async function probe({ baseUrl, key, model, inference, timeoutMs }) {
  const started = performance.now()
  const signal = AbortSignal.timeout(timeoutMs)
  let httpStatus = null
  const result = (state, models = []) => ({
    state, httpStatus, latencyMs: Math.round(performance.now() - started), models,
  })
  try {
    const url = baseUrl + (inference ? '/chat/completions' : '/models')
    const response = await fetch(url, {
      method: inference ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + key,
        Accept: 'application/json',
        ...(inference ? { 'Content-Type': 'application/json' } : {}),
      },
      body: inference ? JSON.stringify({
        model, messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 16, stream: false,
      }) : undefined,
      redirect: 'manual',
      signal,
    })
    httpStatus = response.status

    // Read only a bounded body and never print provider messages or headers.
    let early
    if (httpStatus >= 300 && httpStatus < 400) early = 'redirect'
    if (httpStatus === 401 || httpStatus === 403) early = 'auth'
    if (httpStatus === 408 || httpStatus === 504) early = 'timeout'
    if (!inference && [404, 405, 501].includes(httpStatus)) early = 'no_catalog'
    if (early) {
      await response.body?.cancel()
      return result(early)
    }

    const chunks = []
    let length = 0
    for await (const chunk of response.body ?? []) {
      length += chunk.byteLength
      if (length > MAX_RESPONSE) return result('too_large')
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks).toString('utf8')
    let payload
    try { payload = JSON.parse(raw) } catch {
      return result(response.ok ? (inference ? 'invalid' : 'no_catalog') : 'http')
    }
    const code = payload?.error?.code
    if (inference && ['model_not_found', 'unknown_model', 'model_not_available', 'unavailable_model', 'invalid_model'].includes(code)) {
      return result('model_missing')
    }
    if (!response.ok || payload?.error) return result('http')
    if (inference) {
      const message = payload?.choices?.[0]?.message
      return result(typeof message?.content === 'string' && message.content.trim() ? 'inference_ok' : 'invalid')
    }
    if (!Array.isArray(payload?.data)) return result('no_catalog')
    const safe = (id) => typeof id === 'string' && id.length > 0 && id.length <= 256
      && id.trim() === id && !/[\x00-\x1f\x7f-\x9f]/.test(id)
      && id !== key && !(key.length >= 8 && id.includes(key))
    const ids = [...new Set(payload.data.map((item) => item?.id).filter(safe))]
    const visible = ids.slice(0, 128)
    if (model && !visible.includes(model) && ids.includes(model)) visible[visible.length - 1] = model
    if (!ids.length) return result('empty_catalog')
    return result(model && !ids.includes(model) ? 'model_missing' : 'available', visible)
  } catch {
    return result(signal.aborted ? 'timeout' : 'connection')
  }
}

async function main() {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  process.stdout.write(JSON.stringify(await probe(input)), () => process.exit(0))
}

main().catch(() => { process.exitCode = 1 })
