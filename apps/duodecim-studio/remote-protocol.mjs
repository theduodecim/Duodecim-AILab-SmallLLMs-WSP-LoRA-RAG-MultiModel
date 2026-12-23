import Ajv from 'ajv'
import { AsyncLocalStorage } from 'node:async_hooks'

// A single desktop request may involve several model calls and an optional search.
export const requestScope = new AsyncLocalStorage()
export const fail = (code, message) =>
  Object.assign(new Error(message), { code, diagnosticSafe: true })
function httpFailure(status, body) {
  const details = String(body?.error?.code ?? '') + ' ' + String(body?.error?.message ?? '')
  if (status === 401 || status === 403)
    return fail('auth', 'Autenticación rechazada. Revisá la clave y los permisos.')
  if (status === 429)
    return fail('rate', 'Límite de solicitudes alcanzado. Esperá antes de reintentar.')
  if (status === 408 || status === 504)
    return fail('timeout', 'El servidor agotó su tiempo de espera.')
  if (
    /model.*(not.found|unknown|invalid|unavailable|does not exist)|unknown.model|no.*model.*available/i.test(
      details,
    )
  )
    return fail('model', 'Modelo no disponible. Revisá el Model ID.')
  if (status === 400 || status === 422)
    return fail(
      'parameters',
      'El servidor rechazó los parámetros. Revisá el formato JSON, la temperatura y el límite de tokens.',
    )
  return fail('http', 'Error HTTP del proveedor' + (status === 404 ? '. Revisá la URL base.' : '.'))
}
export async function post(url, key, body, timeout, trace = {}) {
  const deadline = AbortSignal.timeout(timeout)
  const client = requestScope.getStore()
  const signal = client ? AbortSignal.any([client, deadline]) : deadline
  try {
    signal.throwIfAborted()
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal,
    })
    trace.status = res.status
    let length = 0
    const chunks = []
    for await (const chunk of res.body ?? []) {
      length += chunk.byteLength
      if (length > 1000000) throw fail('size', 'Respuesta demasiado grande.')
      chunks.push(chunk)
    }
    const payload = Buffer.concat(chunks).toString('utf8')
    let value
    if (payload.includes(key))
      throw fail('protected', 'Respuesta omitida por contener datos de acceso.')
    try {
      value = JSON.parse(payload, (_, v) => {
        if (typeof v === 'string' && v.includes(key))
          throw fail('protected', 'Respuesta omitida por contener datos de acceso.')
        return v
      })
    } catch (e) {
      if (e.code === 'protected') throw e
      if (res.ok) {
        if (!payload.trim()) throw fail('empty', 'El servidor devolvió una respuesta vacía.')
        throw fail('json', 'El servidor no devolvió una respuesta HTTP en formato JSON válido.')
      }
    }
    if (!res.ok || value?.error) {
      const error = httpFailure(res.status, value)
      error.message += ' (HTTP ' + res.status + ')'
      throw error
    }
    return value
  } catch (e) {
    if (client?.aborted) throw client.reason
    if (deadline.aborted || e.name === 'TimeoutError')
      throw fail(
        'timeout',
        'Se agotó la espera de ' + timeout / 1000 + ' s. Podés ampliarla en Remoto.',
      )
    if (e.diagnosticSafe) throw e
    throw fail(
      'connection',
      'No se pudo conectar con el servidor. Revisá la URL y la disponibilidad del servicio.',
    )
  }
}
const ajv = new Ajv({ strict: false, addUsedSchema: false })
export function parseMusic(raw, schema) {
  const text = raw.trim().replace(/^\uFEFF/, '')
  const fenced = text.match(/^\x60{3}(?:json)?\s*([\s\S]+?)\s*\x60{3}$/i)
  let data
  try {
    data = JSON.parse(fenced?.[1] ?? text)
  } catch {
    throw fail('json', 'El modelo devolvió JSON inválido. Se conservó la tablatura.')
  }
  // Some gateways strip the one-field envelope. Restore only an unambiguous
  // array field, then enforce every original bound and enum unchanged.
  const [field] = schema.required ?? []
  if (
    Array.isArray(data) &&
    schema.required?.length === 1 &&
    Object.keys(schema.properties ?? {}).length === 1 &&
    schema.properties[field]?.type === 'array'
  ) {
    data = { [field]: data }
  }
  const check = ajv.compile(schema)
  // Each motif builds a new schema. Avoid retaining every past generation.
  ajv.removeSchema(schema)
  if (!check(data)) {
    const { keyword, instancePath: path, params } = check.errors[0]
    const why =
      {
        type: 'se esperaba ' + params.type,
        additionalProperties: 'hay campos adicionales',
        required: 'falta el campo ' + params.missingProperty,
        enum: 'valor fuera de la lista permitida',
        minItems: 'faltan valores',
        maxItems: 'sobran valores',
      }[keyword] ?? keyword
    const size =
      Array.isArray(data?.[path.slice(1)]) && ['minItems', 'maxItems'].includes(keyword)
        ? ' (se esperaban ' + params.limit + ', llegaron ' + data[path.slice(1)].length + ')'
        : ''
    throw fail(
      'schema',
      'JSON musical incompatible en ' +
        (path || 'la raíz') +
        ': ' +
        why +
        size +
        '. Se conservó la tablatura.',
    )
  }
  return JSON.stringify(data)
}
