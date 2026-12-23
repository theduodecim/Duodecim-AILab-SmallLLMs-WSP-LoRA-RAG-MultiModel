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
const arrangement = process.argv.includes('--chords')
if (arrangement)
  fragment.prompt =
    'Generá un riff de cuatro compases con acordes B5, G5, D5 y A5, blancas y negras sin palm mute a 150 BPM.'
for (const strategy of choices.strategy) {
  try {
    const start = performance.now()
    const { fragment: idea, trace } = await generate({
      fragment,
      model,
      options: arrangement
        ? { strategy, seed: 2026, bars: strategy.startsWith('A') ? 1 : 4 }
        : { strategy, seed: 2026, bars: 1, technique: 'Natural' },
    })
    const frets = idea.bars[0].beats.flatMap((b) => b.notes.map((n) => n.fret))
    if (arrangement) {
      console.log(
        strategy,
        Math.round(performance.now() - start),
        trace.model?.text,
        idea.bars
          .map((bar) =>
            bar.beats
              .map(
                (b) =>
                  b.duration[0] +
                  b.notes.map((n) => n.string + '/' + n.fret + (n.palmMute ? 'p' : '')).join('+'),
              )
              .join(' '),
          )
          .join(' | '),
      )
      continue
    }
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
