import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { dir } from '../../src/inventory.mjs'
import { cosine } from '../../../mcp_lab/embeddings.mjs'
import { decode } from '../../src/features.mjs'
import { specs, save, load, has, mean, uniq, weights, grammar, schema } from './protocol.mjs'
const timing = process.argv.includes('--timing')
if (has('design') && !timing) throw Error('Use a fresh RAG_RUN')
const begin = performance.now(),
  durations = []
const db = new DatabaseSync(join(dir, 'library.sqlite'), { readOnly: true })
const vectors = new Map(
  db
    .prepare('SELECT * FROM vectors')
    .all()
    .map((r) => [r.embedding, new Float32Array(r.v.slice().buffer)]),
)
const all = [],
  groups = new Map()
for (const row of db.prepare('SELECT * FROM chunks').iterate()) {
  const f = JSON.parse(row.features)
  const g = groups.get(row.embedding) || {
    n: 0,
    patterns: new Set(),
    descriptions: new Set(),
    bpms: new Set(),
  }
  g.n++
  g.patterns.add(f.fingerprint)
  g.descriptions.add(f.description)
  g.bpms.add(f.bpm)
  groups.set(row.embedding, g)
  if (f.instrument === 'guitarra') all.push({ key: row.key, id: row.id, f })
}
const gs = [...groups.values()]
const count = (fn) => gs.filter(fn).reduce((a, g) => a + g.n, 0)
const stats = {
  n: count(() => true),
  vectors: vectors.size,
  max: Math.max(...gs.map((g) => g.n)),
  multiFingerprint: count((g) => g.patterns.size > 1),
  multiBpm: count((g) => g.bpms.size > 1),
  multiDescription: count((g) => g.descriptions.size > 1),
  guitars: all.length,
  missingTags: all.filter(({ f }) => f.explicit.length + f.inferred.length > 2).length,
}
console.log(stats)
const round = (x) => Math.round(x * 100) / 100
const startup = performance.now() - begin
for (const s of specs) {
  const start = performance.now()
  const coverage = (text) => mean(s.tags.map((t) => +text.includes(t)))
  const seeds = [...vectors]
    .filter(([k]) => k.startsWith('guitarra'))
    .map(([k, v]) => ({ v, c: coverage(k) }))
  const top = Math.max(...seeds.map((x) => x.c))
  const selected = seeds.filter((x) => x.c === top)
  const centroid = Float32Array.from({ length: 1024 }, (_, i) => mean(selected.map((x) => x.v[i])))
  const sim = new Map([...vectors].map(([k, v]) => [k, cosine(v, centroid)]))
  const ranked = all.map(({ key, id, f }) => {
    const semantic = sim.get(f.embeddingText),
      match = coverage(f.description)
    const musical =
      0.7 * match +
      0.15 * Math.max(0, 1 - Math.abs(f.bpm - s.bpm) / 60) +
      0.1 * (f.meter === '4/4') +
      0.05 * (f.size === 4)
    return { key, id, f, semantic, musical, match, combined: 0.25 * semantic + 0.75 * musical }
  })
  const pick = (field) => {
    const hits = []
    for (const h of ranked.sort((a, b) => b[field] - a[field] || a.key.localeCompare(b.key))) {
      if (hits.some((x) => x.id === h.id || x.f.fingerprint === h.f.fingerprint)) continue
      hits.push(h)
      if (hits.length === 5) break
    }
    return hits
  }
  const semanticOnly = mean(pick('semantic').map((x) => x.match))
  const structured = mean(pick('musical').map((x) => x.match))
  const hits = pick('combined')
  const profiles = hits.map(({ id, f }) => {
    const bars = decode(db.prepare('SELECT raw FROM scores WHERE id=?').get(id).raw).tracks[
      f.trackIndex
    ].bars.slice(f.start - 1, f.start - 1 + f.size)
    const beats = bars.flatMap((b) => b.beats),
      a = beats.filter((b) => b.notes.length)
    const roots = bars
      .map((b) => b.beats.find((x) => x.notes.length)?.notes[0].midi)
      .filter(Number.isFinite)
    const distances = f.intervals.map(Math.abs)
    const rhythm = f.pattern.map((b) => JSON.stringify(b))
    const pcs = a.flatMap((b) => b.notes.map((n) => n.midi % 12))
    const fit = (mode) =>
      Math.max(
        ...Array.from({ length: 12 }, (_, i) =>
          mean(pcs.map((p) => +mode.includes((12 + p - i) % 12))),
        ),
      )
    return {
      density: Math.min(1, a.length / bars.length / 8),
      rests: 1 - a.length / beats.length,
      steps: mean(distances.map((x) => +(x > 0 && x <= 2))),
      leaps: mean(distances.map((x) => +(x >= 5))),
      chords: mean(a.map((b) => +(b.notes.length > 1))),
      variation: uniq(rhythm) / bars.length,
      rootChanges: mean(roots.slice(1).map((r, i) => +(r % 12 !== roots[i] % 12))),
      diatonicFit: fit([0, 2, 3, 5, 7, 8, 10]),
      offbeats: mean(a.map((b) => +(b.start % 960 !== 0))),
      sustained: mean(a.map((b) => +(b.duration >= 960))),
    }
  })
  const profile = Object.fromEntries(
    Object.keys(profiles[0]).map((k) => [k, round(mean(profiles.map((p) => p[k])))]),
  )
  const tags = [...new Set(hits.flatMap((h) => h.f.explicit))].filter(
    (t) => hits.filter((h) => h.f.explicit.includes(t)).length >= 2,
  )
  const context = [...new Set(hits.map((h) => h.f.description))].join(' / ')
  const retrieval = mean(hits.map((x) => x.match))
  console.log(s.id, ranked.filter((x) => x.match === 1).length, semanticOnly, structured, retrieval)
  const data = {
    s,
    hits,
    semanticOnly,
    structured,
    retrieval,
    profiles,
    profile,
    tags,
    context,
    seeds: selected.length,
    support: ranked.filter((x) => x.match === 1).length,
  }
  durations.push(performance.now() - start)
  if (timing) {
    if (JSON.stringify(load('ref-' + s.id)) !== JSON.stringify(data))
      throw Error('retrieval drift ' + s.id)
  } else save('ref-' + s.id, data)
}
if (timing) save('timing', { startup, durations })
else save('design', { stats, specs, weights, grammar, schema })
db.close()
