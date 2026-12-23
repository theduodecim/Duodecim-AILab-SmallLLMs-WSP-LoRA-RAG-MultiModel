import { services, stop } from './services.mjs'
import { rank, excerpts, interpretTask, planTask } from './research.mjs'
import { generate } from './generator.mjs'
import { writeFile, readFile } from 'node:fs/promises'
import { totalmem, freemem } from 'node:os'

const queries = [
  'Generá un riff inspirado en Dimmu Borgir.',
  'Generá un riff de metal progresivo oscuro y melódico.',
  'Generá un riff cromático con groove y pedal grave.',
  'Generá una melodía de death metal melódico.',
  'Generá una introducción atmosférica con arpegios.',
  'Generá un riff pesado con silencios sincopados.',
]
const control = [
  'Dimmu Borgir combina metal sinfónico, trémolo y melodías menores.',
  'Metal progresivo oscuro con acentos desplazados y motivos melódicos.',
  'Riff cromático con groove, pedal grave y aproximación por semitono.',
  'Death metal melódico con terceras y frases ascendentes de guitarra.',
  'Introducción atmosférica con arpegios limpios y notas largas.',
  'Riff pesado con silencios sincopados y ataques cortos.',
  'La banda presenta una gira de festivales en primavera.',
].map((content) => ({ content }))

const model = 'hybrid'
const mode = process.argv[2]
const file = '.local/research23.json'
const memory = async () => ({
  ramMiB: Math.round((totalmem() - freemem()) / 1048576),
  vramMiB: (await services({ action: 'status' })).used,
})
if (mode === 'rank') {
  try {
    await services({ action: 'embeddings', model })
    const rankings = []
    for (const prompt of queries) rankings.push(await rank(prompt, control))
    const extra = []
    for (const prompt of [
      'Proponé acordes en menor',
      'Variá este riff',
      'Buscá referencias musicales',
      'Abrí mi canción guardada',
      'Guardá esto en TuxGuitar',
    ]) {
      const { routes, suggestion } = await rank(prompt, [])
      extra.push({ prompt, routes, suggestion })
    }
    await writeFile(
      file,
      JSON.stringify({ queries, control, rankings, extra, embeddingMemory: await memory() }),
    )
    console.log(
      rankings.map((r, i) => [
        r.suggestion,
        r.chunks.findIndex((x) => x.text === control[i].content) + 1,
        r.ms,
      ]),
      extra.map((x) => x.suggestion),
    )
  } finally {
    await stop()
  }
}
function musical(f) {
  const beats = f.bars.flatMap((b) => b.beats),
    notes = beats.flatMap((b) => b.notes)
  const midi = notes.map((n) => f.tuning[n.string - 1] + n.fret)
  const distances = midi.slice(1).map((v, i) => Math.abs(v - midi[i]))
  return {
    fourAt160: f.bars.length === 4 && f.bars.every((b) => b.bpm === 160 && b.meter === '4/4'),
    uniqueBars: new Set(f.bars.map((b) => JSON.stringify(b.beats))).size,
    rhythms: new Set(
      f.bars.map((b) => b.beats.map((x) => x.duration + (x.notes.length ? '' : '-')).join(',')),
    ).size,
    strings: new Set(notes.map((n) => n.string)).size,
    chromatic: distances.filter((n) => n === 1).length,
    pedal: midi.filter((n) => n === 35).length,
    maxLeap: Math.max(0, ...distances),
    fretJumps: notes.slice(1).filter((n, i) => Math.abs(n.fret - notes[i].fret) > 4).length,
    rests: beats.filter((b) => !b.notes.length).length,
    articulations: notes.filter((n) => Object.keys(n).length > 2).length,
    notes: notes.length,
  }
}
const output = '.local/compare23.json'
if (mode === 'run') {
  const data = JSON.parse(await readFile(file))
  const runs = []
  try {
    await services({ action: 'text', model })
    data.textMemory = await memory()
    for (const [i, prompt] of queries.entries())
      for (const seed of [2026, 2027])
        for (const arm of seed === 2026 ? 'ABCDE' : 'EDCBA') {
          const row = {
            i,
            seed,
            arm,
            calls: [],
            retries: 0,
            searchMs: null,
            embeddingMs: 'CE'.includes(arm) ? data.rankings[i].ms : 0,
          }
          const start = performance.now()
          function record({ ms, text, tokens, inputTokens, tps }) {
            row.calls.push({ ms, text, tokens, inputTokens, tps })
          }
          try {
            const references =
              arm === 'A' ? [] : 'CE'.includes(arm) ? data.rankings[i].selected : excerpts(control)
            let context = references.join(' ')
            if ('DE'.includes(arm)) {
              const intent = await interpretTask(model, prompt, seed)
              record(intent.response)
              const plan = await planTask(model, prompt, seed, intent.data, references)
              record(plan.response)
              context = JSON.stringify(plan.data)
            }
            const fragment = {
              title: 'Lab ' + (i + 1) + ' ' + seed + ' ' + arm,
              prompt,
              tuning: [64, 59, 55, 50, 45, 40, 35],
              bars: [{ meter: '4/4', bpm: 160, beats: [{ duration: 'whole', notes: [] }] }],
            }
            const result = await generate({
              model,
              fragment,
              context,
              options: {
                kind: i === 3 ? 'Melodía' : 'Riff',
                strategy: 'C · Híbrida',
                bars: 4,
                seed,
              },
            })
            record(result.trace.model)
            row.metrics = musical(result.fragment)
            row.fragment = result.fragment
          } catch (e) {
            row.error = e.message
          }
          row.totalMs = Math.round(performance.now() - start) + row.embeddingMs
          runs.push(row)
          console.log(i, seed, arm, row.totalMs, row.error ?? 'ok')
        }
    await writeFile(output, JSON.stringify({ ...data, runs }))
  } finally {
    await stop()
  }
}
if (mode === 'report') {
  const { runs, ...header } = JSON.parse(await readFile(output))
  const compact = runs.map(({ fragment, ...r }) =>
    JSON.stringify({
      ...r,
      score: fragment?.bars.map((b) =>
        b.beats
          .map(
            (x) =>
              x.duration[0] +
              x.notes
                .map((n) => n.string + '/' + n.fret + (n.palmMute ? 'p' : n.letRing ? 'l' : ''))
                .join('+'),
          )
          .join(' '),
      ),
    }),
  )
  console.log([JSON.stringify(header), ...compact].join('\n'))
}
if (mode === 'gp5') {
  if (process.env.STUDIO_EXPORT_TEST !== '1' || !process.env.STUDIO_EXPORT_TEST_DIR)
    throw Error('Se requiere destino de prueba y confirmación')
  const { exportGp5 } = await import('./music.mjs')
  const { runs } = JSON.parse(await readFile(output))
  for (const r of runs.filter(
    (x) =>
      x.i === Number(process.argv[3]) && x.seed === Number(process.argv[4] ?? 2026) && x.fragment,
  ))
    console.log(await exportGp5(r.fragment, true))
}
