import { specs, has, load, save, out, weights, mean, uniq } from './protocol.mjs'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
const round = (x) => Math.round(x * 100) / 100
const sum = (a) => a.reduce((s, x) => s + x, 0)
const sorted = (xs) => xs.sort((a, b) => b.score - a.score)
const rows = [],
  calls = [],
  arms = 'ABCDEFGHX'
const flat = (t) => [...(t.attempts || []), t]
const extras = { E: 'DX', F: 'DXF', G: 'PG' }
function csv(name, items) {
  if (!items.length) return
  const fields = Array.from(new Set(items.flatMap((x) => Object.keys(x))))
  const cell = (x) => (typeof x === 'string' ? '"' + x.replaceAll('"', '""') + '"' : (x ?? ''))
  writeFileSync(
    join(out, name + '.csv'),
    '\ufeff' +
      [fields.join(','), ...items.map((x) => fields.map((k) => cell(x[k])).join(','))].join('\r\n'),
  )
}
for (const spec of specs) {
  const { id } = spec
  for (const arm of 'ABCDXFGPH') {
    const name = id + arm
    if (has(name))
      for (const t of flat(load(name)))
        calls.push({
          name,
          code: t.trace?.status,
          id: t.trace?.id,
          error: t.error,
          chars: t.chars,
          ms: t.ms,
          input: t.trace?.inputTokens,
          output: t.trace?.tokens,
        })
  }
  for (const arm of arms) {
    const name = id + arm
    const source = arm === 'E' && has(name) ? load(name).winner : name
    const refs = [...(extras[arm] || arm)].map((a) => id + a)
    const attempts = refs.filter(has).flatMap((k) => flat(load(k)))
    const gp = has(name + '-gp5') ? load(name + '-gp5') : null
    const m = has(name + '-music') ? load(name + '-music') : null
    const valid = !!gp?.file
    const dim = valid ? { ...m.dimensions, fidelity: gp.fidelity } : {}
    if (arm === 'A') delete dim.recovery
    const avg = (ignore = []) => {
      const keys = Object.keys(dim).filter((k) => !ignore.includes(k))
      return valid
        ? round(
            (100 * sum(keys.map((k) => dim[k] * weights[k]))) / sum(keys.map((k) => weights[k])),
          )
        : 0
    }
    const final = source && has(source) ? load(source) : null
    const stats = {
      id,
      arm,
      source,
      score: avg(),
      common: avg(['recovery']),
      external: avg(['recovery', 'style', 'adherence', 'diversity']),
      valid,
      reason: valid ? '' : final?.error || gp?.error || 'unavailable',
      model: final?.trace?.id,
      ms: sum(attempts.map((t) => t.ms)),
      calls: attempts.length,
      input: sum(attempts.map((t) => t.trace?.inputTokens || 0)),
      output: sum(attempts.map((t) => t.trace?.tokens || 0)),
      chars: sum(attempts.map((t) => t.chars)),
      missed: m?.missed.join(' '),
      file: gp?.file,
    }
    for (const k in dim) stats[k] = round(100 * dim[k])
    if (m) {
      stats.literal = round(m.match.literal.fraction)
      stats.transposed = round(m.match.relative.fraction)
      stats.exampleBars = m.bars.filter(
        (bar) =>
          bar
            .map((e) => e.fx + (e.pitches.length ? e.pitches[0] - (spec.high ? 52 : 40) : 'R'))
            .join(',') === 'p0,3,R,q5,0,7,v3',
      ).length
      stats.barTypes = uniq(m.bars.map((b) => JSON.stringify(b)))
      stats.changed = gp?.changes?.length
    }
    rows.push(stats)
  }
}
const summary = sorted(
  [...arms].map((arm) => {
    const all = rows.filter((x) => x.arm === arm),
      valid = all.filter((x) => x.valid)
    const r = {
      arm,
      valid: valid.length,
      score: round(mean(all.map((x) => x.score))),
      calls: sum(all.map((x) => x.calls)),
    }
    for (const k of [
      'score',
      'common',
      'external',
      'ms',
      'chars',
      'input',
      'output',
      ...Object.keys(weights),
    ]) {
      const a = (['ms', 'chars', 'input', 'output'].includes(k) ? all : valid)
        .map((x) => x[k])
        .filter(Number.isFinite)
      r[k === 'score' ? 'validScore' : k] = a.length ? round(mean(a)) : null
    }
    return r
  }),
)
const pairs = []
for (const [left, right] of ['AB', 'BC', 'CD', 'DX', 'DE', 'EF', 'DG', 'CH']) {
  const matches = specs
    .map(({ id }) => [left, right].map((a) => rows.find((r) => r.arm === a && r.id === id)))
    .filter((pair) => pair.every((x) => x.valid))
  const delta = matches.map(([x, y]) => y.common - x.common)
  pairs.push({
    left,
    right,
    n: matches.length,
    delta: delta.length ? round(mean(delta)) : null,
    wins: delta.filter((x) => x > 0).length,
    losses: delta.filter((x) => x < 0).length,
    identical: matches.filter(
      ([a, b]) =>
        JSON.stringify(load(a.id + a.arm + '-music').bars) ===
        JSON.stringify(load(b.id + b.arm + '-music').bars),
    ).length,
    sameModel: matches.filter(([a, b]) => a.model === b.model).length,
  })
}
const byPrompt = specs.map(({ id, prompt }) => ({
  id,
  prompt,
  ...Object.fromEntries(
    sorted(rows.filter((x) => x.id === id && x.arm !== 'X')).map((x, i) => [
      'rank' + (i + 1),
      x.arm + ' ' + (x.valid ? x.score : '—'),
    ]),
  ),
}))
const byDimension = Object.keys(weights).map((k) => ({
  dimension: k,
  ...Object.fromEntries(
    summary
      .filter((r) => r[k] != null && r.arm !== 'X')
      .sort((a, b) => b[k] - a[k])
      .map((r, i) => ['rank' + (i + 1), r.arm + ' ' + r[k]]),
  ),
}))
const errors = summary.map(({ arm }) => {
  const all = rows.filter((r) => r.arm === arm)
  const received = all.filter((r) => r.model).length
  const rejected = all.filter((r) => r.model && !r.valid).length
  return {
    arm,
    received,
    rejected,
    noOutput: all.length - received,
    failedPct: round(100 * mean(all.map((r) => +!r.valid))),
  }
})
const aggregate = { errors, summary, pairs, byPrompt, byDimension, rows: sorted(rows), calls }
save('rank', aggregate)
for (const [name, data] of Object.entries(aggregate)) csv(name, data)
console.table(
  summary.map(({ arm, valid, score, validScore, common, calls, ms }) => ({
    arm,
    valid,
    score,
    validScore,
    common,
    calls,
    ms,
  })),
)
console.table(pairs)
console.log(calls.length, 'calls, errors', calls.filter((t) => t.error).length)
