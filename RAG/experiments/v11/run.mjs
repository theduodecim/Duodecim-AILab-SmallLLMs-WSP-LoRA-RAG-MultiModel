import { remoteChat, remoteSettings } from '../../../apps/duodecim-studio/remote.mjs'
import { grammar, schema, specs, load, save, has, parse } from './protocol.mjs'
if (!process.argv.includes('--remote')) throw Error('Requires --remote')
const { remote: r } = await remoteSettings()
if (!r.configured) throw Error('Remote profile required')
const config = {
  model: r.modelId,
  temperature: r.temperature,
  maxTokens: r.maxTokens,
  timeout: r.timeout,
}
if (has('remote') && JSON.stringify(load('remote')) !== JSON.stringify(config))
  throw Error('Changed profile')
save('remote', config)
const examples = [
  {
    aim: 'offbeats, contrast',
    rhythm: 'weak accents then space',
    melody: 'pedal then leap',
    harmony: 'open fifth',
    cells: '0 a2 R q4',
  },
  {
    aim: 'answer',
    rhythm: 'long then short',
    melody: 'descend by step',
    harmony: 'third into tonic',
    cells: 'v4 H d3 2',
  },
]
function context(ref, arm) {
  const { profile: p } = ref
  const compact = JSON.stringify({ ...p, articulations: ref.tags })
  const base =
    grammar +
    '\n' +
    ref.s.prompt +
    ' ' +
    ref.s.bpm +
    ' BPM. ' +
    (ref.s.high ? 'Upper' : 'Lower') +
    ' register.'
  const rag = '\nLocal abstract resources (optional, prioritize request): ' + ref.context
  const style =
    '\nStyle targets, approximate ratios. Density per 8 cells. Vary rather than copy. ' + compact
  const shots =
    '\nTwo invented half-bar examples of form and syntax. Generalize, do not repeat: ' +
    JSON.stringify([
      p.offbeats > 0.35
        ? examples[0]
        : {
            aim: 'resonance',
            rhythm: 'two pairs',
            melody: 'skip then turn',
            harmony: 'broken triad',
            cells: 'l0 l2 l4 l2',
          },
      p.chords > 0.25
        ? {
            aim: 'cadence',
            rhythm: 'short short long',
            melody: 'descending',
            harmony: 'fifths',
            cells: 'q4 q2 q0 H',
          }
        : examples[1],
    ])
  return (
    base +
    (arm === 'A' ? '' : rag) +
    ('AB'.includes(arm) ? '' : style) +
    ('ABC'.includes(arm) ? '' : shots)
  )
}
const planSchema = {
  type: 'object',
  properties: {
    form: { type: 'string', enum: ['AABA', 'ABAC', 'ABCA'] },
    motion: { type: 'string', enum: ['rise', 'fall', 'arch', 'pedal'] },
    contrast: { type: 'string', enum: ['rhythm', 'register', 'harmony'] },
  },
  required: ['form', 'motion', 'contrast'],
  additionalProperties: false,
}
// Record only numeric quota metadata and known classes, never raw error bodies.
const send = globalThis.fetch
let quota
globalThis.fetch = async (...args) => {
  const response = await send(...args)
  quota = {}
  for (const k of [
    'retry-after',
    'x-ratelimit-remaining',
    'x-ratelimit-reset',
    'x-ratelimit-limit',
  ]) {
    const v = response.headers.get(k)
    if (v && /^\d+$/.test(v)) quota[k] = Number(v)
  }
  if ([429, 502, 503].includes(response.status)) {
    const text = (await response.clone().text()).toLowerCase()
    quota.categories = [
      'daily',
      'minute',
      'hour',
      'quota',
      'exhausted',
      'cooldown',
      'upstream',
      'capacity',
      'provider',
      'model',
      'budget',
      'account',
      'unavailable',
      'limit',
      'credit',
      'balance',
      'retry',
    ].filter((k) => text.includes(k))
    console.log(response.status, quota)
  }
  return response
}
let last = 0
async function call(name, prompt, spec, s) {
  if (has(name)) return load(name)
  const attempts = has(name + '-transport') ? load(name + '-transport') : []
  for (let attempt = attempts.length; attempt < 3; attempt++) {
    await new Promise((r) => setTimeout(r, Math.max(0, last + 16500 - Date.now())))
    last = Date.now()
    const data = await request(name, prompt, spec, s)
    if (![429, 502, 503, 504].includes(data.trace?.status) || attempt === 2) {
      data.attempts = attempts
      save(name, data)
      return data
    }
    attempts.push(data)
    save(name + '-transport', attempts)
    await new Promise((r) =>
      setTimeout(
        r,
        1000 * Math.max(data.trace.status === 429 ? 70 : 50, data.quota?.['retry-after'] || 0),
      ),
    )
  }
}
async function request(name, prompt, spec, s) {
  if (has(name)) return load(name)
  quota = undefined
  const start = Date.now()
  let trace, result, error
  try {
    trace = await remoteChat(prompt, spec)
    result = JSON.parse(trace.text)
    if (spec === schema) parse(result.bars, s)
  } catch (e) {
    trace ??= e.diagnostic
    error = e.diagnostic?.code || (!trace ? 'connection' : e.message)
  }
  const data = { name, quota, trace, result, error, ms: Date.now() - start, chars: prompt.length }
  console.log(name, trace?.id, data.ms, error || 'ok')
  return data
}
async function task(s, arm) {
  const ref = load('ref-' + s.id),
    name = s.id + arm
  let prompt = context(ref, arm === 'H' ? 'C' : arm)
  if (arm === 'H') {
    const control = prompt.replace('Example of syntax for ONE bar: "p0 2 R q3 0 4 v2 H". ', '')
    if (control === prompt) throw Error('Syntax control drift')
    prompt = control
  }
  if (arm === 'G') {
    const plan = await call(
      s.id + 'P',
      'Interpret intent and plan form, melodic motion and contrast. ' +
        s.prompt +
        ' ' +
        JSON.stringify(ref.profile),
      planSchema,
      s,
    )
    if (plan.error) return plan
    prompt += '\nFollow this plan: ' + JSON.stringify(plan.result)
  }
  if (arm === 'F') {
    if (!has(s.id + 'E')) return
    const e = load(s.id + 'E')
    if (!e.bars) return
    prompt +=
      '\nRevise this generated draft once: ' +
      JSON.stringify(e.bars) +
      '\nPreserve strengths. Improve: ' +
      e.feedback.join(', ')
  }
  return call(name, prompt, schema, s)
}
const arms = process.argv.includes('--ablate')
  ? ['H']
  : process.argv.includes('--refine')
    ? ['F']
    : ['A', 'B', 'C', 'D', 'X', 'G']
const queue = arms.flatMap((_, i) => specs.map((s, j) => [s, arms[(i + j) % arms.length]]))
async function worker() {
  while (queue.length) {
    const [s, arm] = queue.shift()
    const cached = has(s.id + arm) || (arm === 'G' && has(s.id + 'P') && load(s.id + 'P').error)
    const x = await task(s, arm)
    if (!cached && x?.trace?.status === 429) {
      if (x.quota?.categories?.includes('daily')) throw Error('Daily quota, paused')
      await new Promise((r) => setTimeout(r, 1000 * Math.max(125, x.quota?.['retry-after'] || 0)))
    }
  }
}
await worker()
