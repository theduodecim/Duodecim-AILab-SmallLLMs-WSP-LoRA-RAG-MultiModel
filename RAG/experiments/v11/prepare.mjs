import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { dir } from '../../src/inventory.mjs'
import { cosine } from '../../../mcp_lab/embeddings.mjs'
import { styleProfile } from '../../src/style-profile.mjs'
import { specs, save, load, has, mean, weights, grammar, schema } from './protocol.mjs'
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
  const { profiles, profile, tags, context } = styleProfile(db, hits)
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
