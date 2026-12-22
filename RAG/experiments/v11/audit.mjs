import { join } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dir } from '../../src/inventory.mjs'
import { specs, load, save, mean, uniq, has, parse } from './protocol.mjs'
const prior = []
for (const d of readdirSync(dir).filter((x) => x.startsWith('pilot-'))) {
  const p = join(dir, d, 'pilot.json')
  if (!existsSync(p)) continue
  const runs = JSON.parse(readFileSync(p)).runs
  for (const r of runs.filter((x) => ['D', 'E'].includes(x.arm) && x.trace?.model?.raw)) {
    const { model, corrections, algorithm, flow } = r.trace
    const indices = JSON.parse(model.text).indices
    if (!indices) continue
    const beats = r.fragment.bars.flatMap((b) => b.beats)
    const notes = beats.flatMap((b) => b.notes)
    const pitches = notes.map((n) => r.fragment.tuning[n.string - 1] + n.fret)
    const pool = algorithm
      .find((x) => x.includes('trastes'))
      ?.match(/\d+/g)
      ?.map(Number)
    if (!pool) continue
    const [string, ...frets] = pool
    const desired = indices.map((i) => r.fragment.tuning[string - 1] + frets[i])
    const realized = r.fragment.bars.flatMap((b) =>
      b.beats.map((e, j) =>
        e.notes.some((n) => r.fragment.tuning[n.string - 1] + n.fret === desired[j % 8]),
      ),
    )
    prior.push({
      arm: r.arm,
      prompt: r.prompt,
      model: model.id,
      indices,
      contextChars: flow.context.length,
      desired,
      pitches,
      uniqueDesired: uniq(desired),
      uniqueRealized: uniq(pitches),
      realizedAtSameSlot: realized.filter(Boolean).length,
      slots: beats.length,
      rests: beats.filter((b) => !b.notes.length).length,
      algorithm,
      corrections,
    })
  }
}
const { rows, calls } = load('rank')
const prompts = specs.map((s) => {
  const ref = load('ref-' + s.id)
  const loss = ref.hits.map(
    ({ f }) => [...f.explicit, ...f.inferred].filter((t) => !f.embeddingText.includes(t)).length,
  )
  return {
    id: s.id,
    support: ref.support,
    semantic: ref.semanticOnly,
    structured: ref.structured,
    hybrid: ref.retrieval,
    seeds: ref.seeds,
    meanTruncated: mean(loss),
  }
})
const rawResponses = []
const syntaxExample = 'p0 2 R q3 0 4 v2 H'
for (const { id } of specs) {
  for (const arm of 'ABCDXFGH') {
    const name = id + arm
    if (!has(name)) continue
    const t = load(name)
    if (!t.result?.bars) continue
    const bars = t.result.bars.map((b) => b.trim().split(/\s+/).join(' '))
    const shots = ['0 a2 R q4', 'l0 l2 l4 l2', 'q4 q2 q0 H', 'v4 H d3 2'].filter((x) =>
      t.trace.prompt.includes(x),
    )
    rawResponses.push({
      name,
      arm,
      valid: !t.error,
      example: bars.includes(syntaxExample),
      shot: bars.some((b) => shots.some((x) => b.includes(x))),
      uniqueBars: uniq(bars),
      wordCounts: bars.map((b) => b.split(' ').length),
      canonical: bars.join('|'),
    })
  }
}
const failed = rawResponses
  .filter((x) => !x.valid)
  .map((x) => {
    const cells = x.canonical.split('|').map((b) => b.split(' '))
    const illegal = cells.flat().filter((k) => !/^([pvltrqda]?[0-9]|R|H)$/.test(k))
    const hold = cells.some((b) =>
      b.some((c, i) => c === 'H' && (!i || ['H', 'R'].includes(b[i - 1]))),
    )
    return {
      name: x.name,
      badCount: x.wordCounts.some((n) => n !== 8),
      illegal,
      hold,
      reason: load(x.name).error,
    }
  })
const stage = []
for (const r of rows.filter((x) => x.valid)) {
  const ref = load('ref-' + r.id)
  const a = load(r.source)
  const n = r.id + r.arm
  const { bars, missed } = load(n + '-music')
  const tab = load(n + '-gp5')
  const template = parse(Array(4).fill('p0 2 R q3 0 4 v2 H'), ref.s)[0]
  const rhythm = (b) => JSON.stringify(b.map((e) => [e.time, e.duration, e.pitches.length > 0]))
  const sameTemplate = bars.filter((b) => JSON.stringify(b) === JSON.stringify(template)).length
  const moves = tab.tabs
    .flat()
    .filter((row) => row.length)
    .map((row) => row[0][1])
  const jumps = moves.slice(1).filter((x, i) => Math.abs(x - moves[i]) > 4).length
  const sourceText = a.trace.prompt
  const containsPrivate =
    ref.hits.some(
      (h) =>
        sourceText.includes(h.id) ||
        sourceText.includes(h.key) ||
        sourceText.includes(h.f.fingerprint),
    ) || /[a-z]:[\\/]/i.test(sourceText)
  stage.push({
    name: n,
    events: bars.flat().length,
    changed: tab.changes.length,
    template: sameTemplate,
    templateRhythm: bars.filter((b) => rhythm(b) === rhythm(template)).length,
    missingGoals: missed,
    largeFretJumps: jumps,
    containsPrivate,
  })
}
const paired = specs.map((s) => {
  const get = (arm) => rows.find((x) => x.arm === arm && x.id === s.id)
  const e = has(s.id + 'E') ? load(s.id + 'E') : {}
  const d = get('D'),
    x = get('X'),
    g = get('G'),
    f = get('F'),
    best = get('E')
  return {
    id: s.id,
    selected: e.winner,
    dReplicateSpread: d.valid && x.valid ? Math.abs(d.common - x.common) : null,
    selectionVsPool:
      d.valid && x.valid && best.valid ? best.common - (d.common + x.common) / 2 : null,
    chainVsPool: d.valid && x.valid && g.valid ? g.common - (d.common + x.common) / 2 : null,
    revisionDelta: f.valid && best.valid ? f.common - best.common : null,
  }
})
// Post-hoc collapse test. Remove only the octave imposed by the brief, not the melodic contour.
const crossPrompt = [...'ABCDEFGHX'].map((arm) => {
  const valid = rows.filter((t) => t.arm === arm && t.valid)
  const groups = new Map()
  for (const r of valid) {
    const shift = load('ref-' + r.id).s.high ? 12 : 0
    const signature = JSON.stringify(
      load(r.id + r.arm + '-music').bars.map((b) =>
        b.map((e) => [e.time, e.duration, e.fx, e.pitches.map((n) => n - shift)]),
      ),
    )
    if (!groups.has(signature)) groups.set(signature, [])
    groups.get(signature).push(r.id)
  }
  const clusters = [...groups.values()].sort((a, b) => b.length - a.length)
  const unique = clusters.length
  const median = valid.map((r) => r.ms).sort((a, b) => a - b)
  return {
    arm,
    valid: valid.length,
    unique,
    clusters,
    slotExample: valid.filter((x) => x.exampleBars > 0).length,
    medianValidMs: median.length
      ? mean([median[Math.floor((median.length - 1) / 2)], median[Math.floor(median.length / 2)]])
      : null,
  }
})
const report = {
  crossPrompt,
  failed,
  rawResponses,
  prior,
  prompts,
  stage,
  paired,
  calls: calls.length,
  providerErrors: calls.filter((c) => c.code !== 200).length,
  models: [...new Set(calls.map((x) => x.id))],
  tokens: calls.reduce((a, c) => a + (c.input || 0) + (c.output || 0), 0),
}
save('audit', report)
console.log(
  'v1',
  prior.map((x) => [x.arm, x.uniqueDesired, x.uniqueRealized, x.realizedAtSameSlot, x.slots]),
)
console.log(
  'v1.1',
  stage.length,
  'traces',
  stage.filter((x) => x.containsPrivate).length,
  'path or ID matches',
)
