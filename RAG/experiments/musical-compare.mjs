import { composeRequest } from '../../apps/duodecim-studio/pipeline.mjs'
import { services, stop } from '../../apps/duodecim-studio/services.mjs'
import { dir, database } from '../src/inventory.mjs'
import { rank, similarity, rememberQuery } from '../src/knowledge.mjs'
import { withVectors, vector } from '../src/vectors.mjs'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { freemem, totalmem } from 'node:os'
import { remoteSettings } from '../../apps/duodecim-studio/remote.mjs'
const folder = join(dir, 'pilot-' + Date.now())
await mkdir(folder)

const queries = [
  'Generá un riff pesado con palm mute y silencios sincopados.',
  'Generá una melodía cromática ascendente con vibrato.',
]
const runs = [],
  weights = []
console.log(folder)
const db = await database(),
  signal = AbortSignal.timeout(120000)
await withVectors(signal, async () => {
  for (const q of [
    ...queries,
    'guitarra tapping',
    'bajo slide',
    'teclado acordes',
    'guitarra arpegio',
  ]) {
    const v = await vector(q, signal)
    rememberQuery(q, v)
    for (const w of [0, 0.3, 0.6, 1]) {
      const hits = rank(db, q, v, {}, w)
      weights.push({
        q,
        w,
        match: hits.reduce((s, h) => s + h.parts.instrument * h.parts.cues, 0) / 3,
      })
    }
  }
})
db.close()
await writeFile(join(folder, 'weights.json'), JSON.stringify(weights))
await new Promise((resolve) => setTimeout(resolve, 2500))
const remote = process.argv.includes('--remote') && (await remoteSettings()).remote.configured
try {
  await services({ action: 'text', model: 'hybrid' })
  for (const arm of remote ? 'ABCDE' : 'ABC') {
    if (arm === 'D') await stop()
    for (const [i, prompt] of queries.entries()) {
      const fragment = {
        title: 'Musical ' + (i + 1) + ' ' + arm,
        prompt,
        tuning: [64, 59, 55, 50, 45, 40, 35],
        bars: [{ meter: '4/4', bpm: 160, beats: [{ duration: 'whole', notes: [] }] }],
      }
      const row = { arm, prompt }
      runs.push(row)
      try {
        const request = {
          model: 'DE'.includes(arm) ? 'remote' : 'hybrid',
          fragment,
          options: { kind: i ? 'Melodía' : 'Riff', strategy: 'C · Híbrida', bars: 4, seed: 2026 },
          chain: arm === 'C',
          musicalRag: 'BCE'.includes(arm),
        }
        const { fragment: f, trace } = await composeRequest(request, { offlineSearch: true })
        const beats = f.bars.flatMap((b) => b.beats),
          notes = beats.flatMap((b) => b.notes)
        Object.assign(row, {
          fragment: f,
          trace,
          similarity: trace.flow.music?.similarity ?? (await similarity(f)),
          bars: new Set(f.bars.map((b) => JSON.stringify(b.beats))).size,
          rhythms: new Set(
            f.bars.map((b) =>
              b.beats.map((x) => x.duration + (x.notes.length ? '' : '-')).join(','),
            ),
          ).size,
          jumps: notes.slice(1).filter((n, j) => Math.abs(n.fret - notes[j].fret) > 4).length,
          rests: beats.filter((b) => !b.notes.length).length,
          pm: notes.filter((n) => n.palmMute).length,
          ram: Math.round((totalmem() - freemem()) / 1048576),
          vram: (await services({ action: 'status' })).used,
        })
      } catch (e) {
        row.error = e.message
      }
      console.log(
        arm,
        i,
        row.error ?? row.trace.flow.totalMs,
        row.trace?.flow.music?.semanticAvailable,
      )
      await writeFile(join(folder, 'pilot.json'), JSON.stringify({ weights, runs }))
    }
  }
} finally {
  await stop()
}
