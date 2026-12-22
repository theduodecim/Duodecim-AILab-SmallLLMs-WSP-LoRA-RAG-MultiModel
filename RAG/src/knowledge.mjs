import { chooseDirectory } from '../../apps/duodecim-studio/exports.mjs'
import { Worker } from 'node:worker_threads'
import { database, currentRoot, dir } from './inventory.mjs'
import { decode, signature } from './features.mjs'
import { withVectors, vector } from './vectors.mjs'
import { cosine } from '../../mcp_lab/embeddings.mjs'
import { services, stop } from '../../apps/duodecim-studio/services.mjs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const normalize = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const histogram = (values) =>
  Object.fromEntries(Object.entries(Object.groupBy(values, String)).map(([k, v]) => [k, v.length]))
function catalog(db) {
  const songs = new Map(
    db
      .prepare('SELECT * FROM songs')
      .all()
      .map((x) => [x.id, JSON.parse(x.meta)]),
  )
  return db
    .prepare("SELECT * FROM files WHERE state!='ignored' ORDER BY path")
    .all()
    .map((file) => {
      const song = songs.get(file.id)
      const label = normalize([song?.title, file.path.split(/[\\/]/).pop()].join(' '))
      const category = /ejercicio|exercise|lesson|practica|estudio|warm.up/.test(label)
        ? 'posible ejercicio'
        : /mi tema|mi cancion|mi composicion|idea propia|original mio/.test(label)
          ? 'posible composición personal'
          : song?.artist
            ? 'posible canción'
            : 'sin clasificar'
      return { ...file, ...song, category }
    })
}
export function report(db) {
  const files = catalog(db),
    parsed = files.filter((f) => f.tracks)
  const unique = [...new Map(parsed.map((f) => [f.id, f])).values()]
  const tracks = unique.flatMap((f) => f.tracks)
  const counts = db.prepare('select ext,count(*) n from files group by ext').all()
  const groups = Object.values(Object.groupBy(unique, (f) => f.fingerprint)).filter(
    (g) => new Set(g.map((f) => f.ext)).size > 1,
  )
  const summary = {
    total: counts.reduce((s, x) => s + x.n, 0),
    formats: Object.fromEntries(counts.map((x) => [x.ext, x.n])),
    states: histogram(files.map((x) => x.state)),
    unique: unique.length,
    tracks: tracks.length,
    bars: unique.reduce((n, s) => n + s.bars, 0),
    instruments: histogram(tracks.map((t) => t.instrument)),
    artists: histogram(unique.map((s) => s.artist).filter(Boolean)),
    tunings: histogram(tracks.map((t) => t.tuning.join('-'))),
    bpmByBar: histogram(unique.flatMap((f) => f.tempos)),
    categories: histogram(unique.map((s) => s.category)),
    crossFormatCandidates: groups.map((g) => g.map((x) => x.path)),
    duplicates: Object.values(Object.groupBy(parsed, (x) => x.id))
      .filter((g) => g.length > 1)
      .map((g) => g.map((x) => x.path)),
    ...db
      .prepare(
        'SELECT count(*) fragments,count(v) embedded FROM chunks LEFT JOIN vectors USING(embedding)',
      )
      .get(),
  }
  for (const field of ['explicit', 'inferred'])
    summary[field] = Object.fromEntries(
      db
        .prepare(
          "SELECT value,count(*) n FROM chunks,json_each(features,'$." +
            field +
            "') GROUP BY value",
        )
        .all()
        .map((r) => [r.value, r.n]),
    )
  const tags = new Map()
  for (const field of ['explicit', 'inferred']) {
    for (const row of db
      .prepare(
        "SELECT DISTINCT chunks.id AS source,value FROM chunks,json_each(features,'$." +
          field +
          "')",
      )
      .iterate()) {
      if (!tags.has(row.source)) tags.set(row.source, new Set())
      tags.get(row.source).add(row.value)
    }
  }
  for (const file of files) file.techniques = [...(tags.get(file.id) ?? [])]
  return { files, summary }
}
const cues = [
  [/palm mute|\bpm\b/, 'palm mute'],
  [/arpeg/, 'arpegio'],
  [/silencio/, 'silencios'],
  [/sincop/, 'sincopa'],
  [/power chord|quinta/, 'quintas'],
  [/acorde/, 'acordes'],
  [/tremolo/, 'tremolo'],
  [/tap/, 'tapping'],
  [/bend/, 'bend'],
  [/vibrato/, 'vibrato'],
  [/slide/, 'slide'],
  [/hammer|pull.off/, 'hammer'],
  [/cromatic|semitono/, 'semitono'],
  [/altern/, 'alternate'],
  [/facil|moderad/, 'moderado'],
  [/dificil|avanzad/, 'avanzado'],
  [/rapido|denso/, 'denso'],
  [/espaciado/, 'espaciado'],
  [/repet/, 'repeticion'],
]
export function rank(db, query, v, opts = {}, weight = 0.3) {
  const q = normalize(query)
  const instrument = q.match(/\b(bajo|bateria|teclado|guitarra)\b/)?.[1] ?? 'guitarra'
  const avoidPM = /sin (?:palm mute|pm)\b/.test(q)
  const wanted = cues.filter(([re]) => re.test(q)).map((x) => x[1])
  const bpm = Number(q.match(/(\d+)\s*bpm/)?.[1] ?? opts.bpm)
  const scores = new Map()
  if (v)
    for (const row of db.prepare('select * from vectors').iterate())
      scores.set(row.embedding, cosine(v, new Float32Array(row.v.slice().buffer)))
  const sources = new Map(catalog(db).map((s) => [s.id, s]))
  const best = new Map()
  for (const row of db.prepare('select * from chunks').iterate()) {
    const f = JSON.parse(row.features),
      description = normalize(f.description)
    const parts = { instrument: +(normalize(f.instrument) === instrument) }
    if (bpm) parts.tempo = Math.max(0, 1 - Math.abs(bpm - f.bpm) / 60)
    if (opts.tuning) parts.tuning = +(String(opts.tuning) === String(f.tuning))
    if (opts.size) parts.length = +(opts.size === f.size)
    if (opts.meter) parts.meter = +(opts.meter === f.meter)
    if (/corchea|semicorchea/.test(q))
      parts.pattern = +f.pattern.some((bar) =>
        bar.some((x) => x[1] === (q.includes('semicorchea') ? 240 : 480)),
      )
    if (/ascend|descend/.test(q))
      parts.direction = +(
        f.intervals.reduce((a, b) => a + b, 0) * (q.includes('ascend') ? 1 : -1) >
        0
      )
    const values = Object.values(parts)
    if (wanted.length)
      parts.cues =
        wanted.filter((x) =>
          x === 'palm mute' && avoidPM ? !description.includes(x) : description.includes(x),
        ).length / wanted.length
    const base = values.reduce((a, b) => a + b) / values.length
    const musical = wanted.length ? 0.38 * base + 0.62 * parts.cues : base
    const semantic = scores.get(row.embedding) ?? null
    const combined = semantic === null ? musical : weight * semantic + (1 - weight) * musical
    if ((best.get(row.id)?.combined ?? -Infinity) >= combined) continue
    const src = sources.get(row.id)
    if (src)
      best.set(row.id, {
        key: row.key,
        source: src.path,
        artist: src.artist,
        title: src.title,
        semantic,
        musical,
        combined,
        parts,
        ...f,
      })
  }
  const results = [],
    seen = new Set()
  for (const item of [...best.values()].sort((a, b) => b.combined - a.combined)) {
    if (seen.has(item.description) || seen.has(item.fingerprint)) continue
    results.push(item)
    seen.add(item.description)
    seen.add(item.fingerprint)
    if (results.length === 3) break
  }
  return results
}
const cache = new Map()
export function rememberQuery(q, v) {
  cache.set(q, v)
}
export async function retrieve(query, opts = {}, weight) {
  const start = performance.now(),
    db = await database()
  try {
    if (worker) throw Error('Índice en curso')
    if (
      !db.prepare("SELECT 1 FROM sqlite_master WHERE name='chunks'").get() ||
      !db.prepare('SELECT 1 FROM chunks').get()
    )
      throw Error('Construí el índice musical primero.')
    let v = cache.get(query)
    if (!v) {
      const state = await services({ action: 'status' })
      if (state.owned) await stop()
      try {
        const signal = AbortSignal.timeout(50000)
        v = await withVectors(signal, () => vector(query, signal))
        if (cache.size >= 32) cache.delete(cache.keys().next().value)
        cache.set(query, v)
      } catch {
      } finally {
        if (state.owned)
          await services({
            action: state.mode.endsWith('text') ? 'text' : 'embeddings',
            model: state.mode.split(' ')[0],
          })
      }
    }
    const results = rank(db, query, v, opts, weight)
    // Only controlled vocabulary leaves the local retrieval boundary.
    const context = results.map((r) => r.description).join(' / ')
    return {
      query,
      results,
      context,
      ms: Math.round(performance.now() - start),
      estimatedTokens: Math.ceil(context.length / 4),
      semanticAvailable: !!v && results.every((r) => r.semantic !== null),
    }
  } finally {
    db.close()
  }
}
export async function similarity(score) {
  const db = await database()
  try {
    const notes = signature(score.bars, score.tuning).join(',').split(',').filter(Boolean)
    const width = Math.min(8, notes.length)
    if (width < 4) return null
    const grams = (xs) => xs.slice(width - 1).map((_, i) => xs.slice(i, i + width).join(','))
    const target = grams(notes)
    let best = { fraction: 0, width }
    for (const { id, raw } of db.prepare('SELECT * FROM scores').iterate()) {
      const song = decode(raw)
      for (const [track, t] of song.tracks.entries()) {
        if (t.program === 128) continue
        const set = new Set(grams(signature(t.bars).join(',').split(',').filter(Boolean)))
        const fraction = target.filter((g) => set.has(g)).length / target.length
        if (fraction > best.fraction) best = { fraction, width, id, track }
      }
    }
    return best
  } finally {
    db.close()
  }
}
let worker,
  status = {}
export async function knowledge({ action, root, query }) {
  if (action === 'choose') return { root: await chooseDirectory((await currentRoot()) || dir) }
  if (action === 'cancel') worker?.postMessage('cancel')
  if (action === 'scan' || action === 'index') {
    if (worker || typeof root !== 'string' || !root.trim())
      throw Error('Revisá la carpeta o esperá al proceso actual')
    if (action === 'index' && (await services({ action: 'status' })).owned) await stop()
    status = { stage: 'Inventario' }
    worker = new Worker(new URL('./index-music.mjs', import.meta.url), {
      workerData: { root, action },
    })
    worker.on('message', (m) => Object.assign(status, m))
    worker.on('error', () => (status.error = 'Error en el índice'))
    worker.on('exit', () => {
      worker = null
      status.stage = status.error ? 'Interrumpido' : 'Listo'
    })
  }
  if (action === 'search' && worker) throw Error('Esperá a que termine el índice.')
  if (action === 'search' && typeof query === 'string' && query.trim() && query.length <= 1000)
    return retrieve(query)
  const info = { root: await currentRoot(), status, running: !!worker }
  if (worker || action !== 'report') return info
  const db = await database()
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='songs'").get()) return info
    const result = report(db)
    await writeFile(join(dir, 'inventory.json'), JSON.stringify(result, null, 2))
    return { ...info, ...result }
  } finally {
    db.close()
  }
}
