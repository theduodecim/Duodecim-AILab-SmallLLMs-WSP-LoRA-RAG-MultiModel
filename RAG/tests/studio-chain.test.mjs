import assert from 'node:assert/strict'
import test from 'node:test'
import { composeRequest } from '../../apps/duodecim-studio/pipeline.mjs'
import { validate } from '../../apps/duodecim-studio/music.mjs'
import { arrange } from '../src/studio-chain.mjs'
import { parse } from '../src/event-score.mjs'

const tuning = [64, 59, 55, 50, 45, 40]
const events = parse(Array(4).fill('p0 v2 l4 t5 r6 a7 q8 d9'), { high: true })
const fragment = { title: 'Studio G', prompt: 'Solo', tuning, bars: arrange(events, 120) }

test('G requires both Remote and Musical RAG before accessing the catalog', async () => {
  const options = { strategy: 'G · Prompt Chaining' }
  for (const [model, musicalRag] of [['remote', false], ['offline', true]]) {
    await assert.rejects(composeRequest({ fragment, options, model, musicalRag }), /G requiere/)
  }
})

test('G preserves pitches, chords and effects in the Studio editor', () => {
  validate(fragment)
  for (const [i, bar] of fragment.bars.entries()) {
    for (const [j, beat] of bar.beats.entries()) {
      assert.deepEqual(beat.notes.map(n => tuning[n.string - 1] + n.fret), events[i][j].pitches)
    }
    const effects = ['palmMute', 'vibrato', 'letRing', 'tapping', 'tremoloPicking', 'accent']
    effects.forEach((key, index) => assert.equal(bar.beats[index].notes[0][key], true))
  }
})

test('G counts sustains and rests and rejects short bars', () => {
  const bars = arrange(parse(Array(4).fill('0 H R 2 3 4 5 6'), {}), 100)
  validate({ ...fragment, bars })
  assert.equal(bars[0].beats[0].duration, 'quarter')
  assert.deepEqual(bars[0].beats[1].notes, [])
  assert.throws(() => parse(Array(4).fill('0 H 2 3 4 5 6'), {}), /cells 7/)
})
