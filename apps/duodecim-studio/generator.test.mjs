import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generate } from './generator.mjs'
import { validate } from './music.mjs'
import choices from './generator-options.json' with { type: 'json' }

const notes = [0, 0, 3, 0, 5, 0, 6, 5].map((fret) => ({
  duration: 'eighth',
  notes: [{ string: 7, fret, palmMute: true }],
}))
const fragment = {
  title: 'First Contact',
  prompt: 'metal',
  tuning: [64, 59, 55, 50, 45, 40, 35],
  bars: [{ bpm: 160, meter: '4/4', beats: notes }],
}
const run = (options) => generate({ fragment, model: 'v10', options: { seed: 2026, ...options } })

test('seeded local generation is repeatable and validates all meters, scales, styles and guitar sizes', async () => {
  const original = structuredClone(fragment)
  for (const meter of ['4/4', '3/4', '6/8'])
    for (const style of choices.style)
      for (const scale of choices.scale) {
        for (const strings of [6, 7]) {
          const input = {
            ...fragment,
            tuning: fragment.tuning.slice(0, strings),
            bars: [
              {
                meter,
                bpm: 140,
                beats: notes.slice(0, meter === '4/4' ? 8 : 6).map((b) => ({ ...b, notes: [] })),
              },
            ],
          }
          const options = {
            seed: 1212,
            scale,
            style,
            bars: 16,
            rhythm: 'Sincopado',
            chords: true,
            rests: true,
          }
          const result = await generate({ fragment: input, options })
          assert.equal(result.fragment.bars.length, 16)
          assert.equal(result.trace.model, null)
          validate(result.fragment)
          assert.deepEqual(await generate({ fragment: input, options }), result)
        }
      }
  assert.deepEqual(fragment, original)
})
test('preserve note sequence on rhythm transformation, reject invalid controls', async () => {
  const result = await run({ kind: 'Cambiar ritmo' })
  const beats = result.fragment.bars[0].beats
  assert.deepEqual(
    beats.flatMap((b) => b.notes),
    notes.flatMap((b) => b.notes),
  )
  assert.notDeepEqual(beats, notes)
  for (const invalid of [
    { bars: 17 },
    { seed: 0 },
    { strategy: 'exec' },
    { key: 'B#' },
    { rhythm: null },
    { rests: 3 },
  ])
    await assert.rejects(run(invalid))
})
test('local kinds, scale pitches, varied seeds, chords and articulations', async () => {
  for (const kind of choices.kind) validate((await run({ kind })).fragment)
  const result = await run({ seed: 133, technique: 'Staccato', chords: true })
  const beats = result.fragment.bars.flatMap((b) => b.beats)
  assert.ok(beats.some((b) => b.notes.length > 1))
  for (const n of beats.flatMap((b) => b.notes)) {
    assert.equal(n.staccato, true)
    assert.ok([0, 2, 3, 5, 7, 8, 10].includes((fragment.tuning[n.string - 1] + n.fret - 11) % 12))
  }
  assert.notDeepEqual((await run({ seed: 133 })).fragment, (await run({ seed: 557 })).fragment)
})
test('A validates exact model frets, B uses contour, C uses pitch indices. No silent fallback.', async (t) => {
  let output
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    if (url.endsWith('/props'))
      return Response.json({ model_path: 'Duodecim-LFM-350M-WSP-v10.gguf', embeddings: false })
    assert.equal(url, 'http://127.0.0.1:8091/v1/chat/completions')
    const request = JSON.parse(body)
    assert.equal(request.seed, 2026)
    assert.equal(request.response_format.type, 'json_object')
    return Response.json({
      choices: [{ message: { content: JSON.stringify(output) } }],
      usage: { completion_tokens: 16 },
      timings: { predicted_per_second: 35 },
    })
  })
  const [, a, b, c] = choices.strategy
  output = { frets: [0, 0, 3, 0, 5, 0, 7, 5] }
  const direct = await run({ strategy: a, bars: 1 })
  assert.deepEqual(
    direct.fragment.bars[0].beats.map((b) => b.notes[0].fret),
    output.frets,
  )
  assert.equal(direct.trace.model.tps, 35)
  output = { frets: [3] }
  await assert.rejects(run({ strategy: a, bars: 1 }), /inválida/)
  output = { contour: 'rise' }
  const rise = await run({ strategy: b })
  output = { contour: 'fall' }
  assert.notDeepEqual(rise.fragment, (await run({ strategy: b })).fragment)
  output = { indices: Array(8).fill(0) }
  const low = await run({ strategy: c })
  output = { indices: Array(8).fill(3) }
  assert.notDeepEqual(low.fragment, (await run({ strategy: c })).fragment)
  const chords = async (indices) => {
    output = { indices }
    return (
      await generate({
        fragment: { ...fragment, prompt: 'B5 G5 D5 A5 con blancas y negras sin PM' },
        model: 'v10',
        options: { strategy: c, seed: 2026 },
      })
    ).fragment.bars
  }
  const lowShapes = await chords(Array(8).fill(0))
  const highShapes = await chords(Array(8).fill(7))
  assert.notDeepEqual(lowShapes, highShapes)
  for (const bars of [lowShapes, highShapes]) {
    assert.deepEqual(
      bars.map((b) => b.beats[0].notes.map((n) => (fragment.tuning[n.string - 1] + n.fret) % 12)),
      [
        [11, 6],
        [7, 2],
        [2, 9],
        [9, 4],
      ],
    )
  }
  output = { indices: Array(8).fill(99) }
  await assert.rejects(run({ strategy: c }), /inválida/)
})

test('transition connects MIDI endpoints across tunings, ignores rests and changes meter and tempo', async () => {
  const target = {
    title: 'Resolución',
    prompt: '',
    tuning: [64, 59, 55, 50, 45, 40],
    bars: [
      {
        bpm: 100,
        meter: '3/4',
        beats: [
          { duration: 'quarter', notes: [] },
          {
            duration: 'half',
            notes: [
              { string: 6, fret: 0 },
              { string: 1, fret: 2 },
            ],
          },
        ],
      },
    ],
  }
  const original = structuredClone(target)
  const options = { kind: 'Transición', seed: 17, bars: 3, rests: true, rhythm: 'Sincopado' }
  const { fragment: result } = await generate({ fragment, target, options })
  validate(result)
  const bars = result.bars
  const midi = (n) => result.tuning[n.string - 1] + n.fret
  assert.equal(midi(bars[0].beats[0].notes[0]), 40)
  assert.equal(midi(bars.at(-1).beats.at(-1).notes[0]), 66)
  assert.equal(bars.at(-1).meter, '3/4')
  assert.deepEqual(
    bars.map((b) => b.bpm),
    [140, 120, 100],
  )
  assert.deepEqual(target, original)
  assert.notDeepEqual((await generate({ fragment, options })).fragment, result)
  target.bars[0].beats[1].notes = []
  await assert.rejects(generate({ fragment, target, options }), /ambos fragmentos/)
  target.bars[0].beats = []
  await assert.rejects(generate({ fragment, target, options }), /Compás/)
})
test('accompaniment follows the upper voice in time, including held notes and rests', async () => {
  const options = { kind: 'Acompañamiento', seed: 5, bars: 1 }
  const source = structuredClone(fragment)
  source.bars[0].beats = [
    { duration: 'quarter', notes: [] },
    {
      duration: 'quarter',
      notes: [
        { string: 7, fret: 0 },
        { string: 2, fret: 0 },
      ],
    },
    {
      duration: 'half',
      notes: [
        { string: 7, fret: 0 },
        { string: 2, fret: 3 },
      ],
    },
  ]
  const before = structuredClone(source)
  const idea = await generate({ fragment: source, options })
  const beats = idea.fragment.bars[0].beats
  assert.deepEqual(
    beats.map((b) => b.notes.length),
    [0, 0, 2, 2, 2, 2, 2, 2],
  )
  assert.deepEqual(beats[2], beats[3])
  assert.notDeepEqual(beats[2], beats[4])
  assert.deepEqual(source, before)
  source.bars[0].beats[2].notes[1].fret = 0
  assert.notDeepEqual((await generate({ fragment: source, options })).fragment, idea.fragment)
  source.bars[0].beats.forEach((b) => (b.notes = []))
  await assert.rejects(generate({ fragment: source, options }), /melodía/)
})

const arranged = async (prompt, options = {}, tuning = fragment.tuning) =>
  (
    await generate({
      fragment: {
        ...fragment,
        prompt,
        tuning,
        bars: fragment.bars.map((b) => ({
          ...b,
          beats: b.beats.map((beat) => ({ ...beat, notes: [] })),
        })),
      },
      options: { seed: 123, ...options },
    })
  ).fragment.bars

test('named power chords override the scale and preserve actual intervals, durations and articulation', async () => {
  for (const tuning of [fragment.tuning, fragment.tuning.slice(0, 6), [64, 59, 55, 50, 45, 38]]) {
    const bars = await arranged('B5, G5, D5 y A5, blancas y negras sin palm mute', {}, tuning)
    assert.equal(bars.length, 4)
    for (const [i, bar] of bars.entries()) {
      assert.deepEqual(
        bar.beats.map((b) => b.duration),
        ['half', 'quarter', 'quarter'],
      )
      for (const { notes } of bar.beats) {
        const midi = notes.map((n) => tuning[n.string - 1] + n.fret)
        assert.equal(midi.length, 2)
        assert.equal(midi[0] % 12, [11, 7, 2, 9][i])
        assert.equal(midi[1] - midi[0], 7)
        assert.ok(notes.every((n) => !n.palmMute))
      }
    }
  }
})

test('rests, alternate strings, explicit techniques and exact motif copies', async () => {
  const bars = await arranged(
    'Negras con silencios, varias cuerdas, staccato sin palm mute. Repetí el motivo cada dos compases.',
    { bars: 4 },
  )
  assert.deepEqual(bars.slice(0, 2), bars.slice(2))
  assert.notEqual(bars[0].beats, bars[2].beats)
  for (const { beats } of bars) {
    assert.deepEqual(
      beats.map((b) => b.notes.length),
      [1, 1, 1, 0],
    )
    assert.equal(new Set(beats.flatMap((b) => b.notes.map((n) => n.string))).size, 2)
    assert.ok(beats.flatMap((b) => b.notes).every((n) => n.staccato && !n.palmMute))
  }
  const [bar] = await arranged('una negra, silencio de negra y blanca con palm mute')
  assert.deepEqual(
    bar.beats.map((b) => b.notes.length),
    [1, 0, 1],
  )
  assert.ok(bar.beats.flatMap((b) => b.notes).every((n) => n.palmMute))
  for (const cue of [
    'sin palm mute',
    'no uses PM',
    'ausencia de palm mute',
    'palm mute desactivado',
  ]) {
    const [clean] = await arranged('corcheas ' + cue)
    assert.ok(
      clean.beats.every((b) => !b.notes[0].palmMute),
      cue,
    )
  }
})

test('triads follow the progression while the pattern repeats, invalid arrangements fail visibly', async () => {
  const bars = await arranged('Am F C G, repetí el motivo', { pattern: '4 -4 2' })
  assert.equal(bars.length, 4)
  for (const [i, b] of bars.entries()) {
    assert.deepEqual(
      b.beats.map((x) => x.notes.length),
      [3, 0, 3],
    )
    const pitches = b.beats[0].notes.map((n) => fragment.tuning[n.string - 1] + n.fret)
    assert.equal(pitches[0] % 12, [9, 5, 0, 7][i])
    assert.deepEqual(
      pitches.map((x) => x - pitches[0]),
      [0, i ? 4 : 3, 7],
    )
  }
  for (const options of [
    { pattern: '2 2 2' },
    { pattern: '-8' },
    { pattern: '3' },
    { repeat: 17 },
    { progression: 'H5' },
    { progression: 'B5 G5', bars: 1 },
  ])
    await assert.rejects(arranged('', options))
})

test('short prompts trigger low pedal and a chromatic answer without copying a fixed riff', async () => {
  const prompt = 'Generá un riff cromático con groove y pedal grave.'
  const bars = await arranged(prompt, { bars: 4 })
  for (const { beats } of bars) {
    assert.ok(beats.every((b) => b.notes.length === 1 && b.notes[0].string === 7))
    const frets = beats.map((b) => b.notes[0].fret)
    assert.ok(frets.filter((f) => !f).length >= 3)
    assert.equal(Math.abs(frets.at(-1) - frets.at(-2)), 1)
  }
  assert.notDeepEqual(bars[0], bars[1])
  assert.notDeepEqual(bars, await arranged(prompt, { bars: 4, seed: 917 }))
})

test('arpeggios keep changing harmony on repeated patterns, alternate texture and override auto effects', async () => {
  const [up, down] = await arranged('Generá una introducción atmosférica con arpegios.')
  assert.ok(up.beats.every((b) => b.notes.length === 1 && b.notes[0].letRing))
  assert.equal(new Set(up.beats.map((b) => b.notes[0].string)).size, 3)
  assert.notDeepEqual(up, down)
  const broken = await arranged('Arpegios B5 G5 D5 A5 sin efectos, repetí el motivo')
  for (const [i, bar] of broken.entries()) {
    const pitches = bar.beats.map(({ notes: [n] }) => (fragment.tuning[n.string - 1] + n.fret) % 12)
    assert.equal(pitches[0], [11, 7, 2, 9][i])
    assert.equal((pitches[1] - pitches[0] + 12) % 12, 7)
    assert.ok(bar.beats.every((b) => !b.notes[0].letRing))
  }
  const [mixed] = await arranged('Alterná melodía y acordes en negras')
  assert.deepEqual(
    mixed.beats.map((b) => b.notes.length),
    [2, 1, 2, 1],
  )
})

test('syncopated pauses, increasing attack density, variation and nearby melody notes', async () => {
  const [sync] = await arranged('Generá un riff pesado con silencios sincopados.')
  assert.equal(sync.beats[1].duration, 'quarter')
  assert.ok(sync.beats.slice(1, -1).some((b) => !b.notes.length))
  const [a, b] = await arranged('Riff en crescendo')
  assert.ok(a.beats.length < b.beats.length)
  const [c, d] = await arranged('Repetí el motivo con variaciones en corcheas')
  assert.deepEqual(c.beats.slice(0, 4), d.beats.slice(0, 4))
  assert.notDeepEqual(c, d)
  const melody = await arranged('Generá una melodía de death metal melódico.', { kind: 'Melodía' })
  for (const bar of melody) {
    const values = bar.beats.map(({ notes: [n] }) => fragment.tuning[n.string - 1] + n.fret)
    assert.ok(values.slice(1).every((v, i) => Math.abs(v - values[i]) <= 5))
  }
})

test('generation removes stacked Studio prefixes and preserves the edited title', async () => {
  const original = { ...fragment, title: 'Riff · Riff · Melodía · Ritmo · Bruma' }
  const first = await generate({ fragment: original })
  const second = await generate({ fragment: first.fragment })
  assert.equal(first.fragment.title, 'Bruma')
  assert.equal(second.fragment.title, 'Bruma')
})
