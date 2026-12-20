// Single sequential smoke comparison, with an already running local text server.
import { generate } from './generator.mjs'
import choices from './generator-options.json' with { type: 'json' }

const model = process.argv[2]
if (!['v10', 'hybrid'].includes(model)) throw Error('Uso: node generator-compare.mjs v10|hybrid')
const fragment = {
  title: 'First Contact',
  prompt: 'Proponé un riff de metal moderno en Si menor.',
  tuning: [64, 59, 55, 50, 45, 40, 35],
  bars: [
    {
      bpm: 160,
      meter: '4/4',
      beats: [0, 0, 3, 0, 5, 0, 6, 5].map((fret) => ({
        duration: 'eighth',
        notes: [{ string: 7, fret, palmMute: true }],
      })),
    },
  ],
}
for (const strategy of choices.strategy) {
  try {
    const { fragment: idea, trace } = await generate({
      fragment,
      model,
      options: { strategy, seed: 2026, bars: 1, technique: 'Natural' },
    })
    const frets = idea.bars[0].beats.map((b) => b.notes[0].fret)
    const { text, ms, tokens, tps } = trace.model ?? {}
    console.log(
      JSON.stringify({
        model: trace.model?.id ?? null,
        strategy,
        text,
        ms,
        tokens,
        tps,
        frets,
        distinct: new Set(frets).size,
      }),
    )
  } catch (error) {
    console.error(strategy, error.message)
    process.exitCode = 1
  }
}
