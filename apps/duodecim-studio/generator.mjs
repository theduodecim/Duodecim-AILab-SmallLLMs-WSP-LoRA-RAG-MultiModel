import { randomInt } from 'node:crypto'
import { structured } from './inference.mjs'
import { validate } from './music.mjs'
import choices from './generator-options.json' with { type: 'json' }

const scales = {
  Menor: [0, 2, 3, 5, 7, 8, 10],
  Mayor: [0, 2, 4, 5, 7, 9, 11],
  'Pentatónica menor': [0, 3, 5, 7, 10],
  Frigia: [0, 1, 3, 5, 7, 8, 10],
}
const defaults = Object.fromEntries(Object.entries(choices).map(([k, v]) => [k, v[0]]))
const level = (x) => ['Baja', 'Media', 'Alta'].indexOf(x)
const mod = (n, m) => ((n % m) + m) % m
const range = (n) => Array.from({ length: n }, (_, i) => i)
const length = (meter) => (meter === '4/4' ? 8 : 6)
const durations = ['sixteenth', 'eighth', 'quarter', 'half', 'whole']

function readOptions(options) {
  const o = {
    ...defaults,
    bars: 2,
    chords: false,
    rests: false,
    seed: randomInt(1, 2147483647),
    ...options,
  }
  const integer = (v, n) => Number.isInteger(v) && v >= 1 && v <= n
  if (
    !integer(o.bars, 16) ||
    !integer(o.seed, 2147483646) ||
    typeof o.chords !== 'boolean' ||
    typeof o.rests !== 'boolean' ||
    Object.entries(choices).some(([k, values]) => !values.includes(o[k]))
  ) {
    throw Error('Revisá los parámetros musicales y la semilla.')
  }
  return o
}

function palette(tuning, o) {
  const root = mod(choices.key.indexOf(o.key) - 1, 12)
  const inKey = (pitch) => scales[o.scale].includes(mod(pitch - root, 12))
  const string = tuning.length - (o.kind === 'Melodía' ? 3 : o.kind === 'Estribillo' ? 1 : 0)
  const maxFret = [6, 12, 18][level(o.difficulty)]
  const frets = (s) => range(maxFret + 1).filter((f) => inKey(tuning[s - 1] + f))
  const pool = frets(string)
  const tonic = pool.findIndex((f) => mod(tuning[string - 1] + f, 12) === root)
  return { string, pool, frets, anchor: Math.max(0, tonic) }
}

const contours = ['rise', 'fall', 'arch', 'pedal']
async function propose(model, f, o, p) {
  const direct = o.strategy.startsWith('A')
  const assisted = o.strategy.startsWith('B')
  const bar = f.bars[0]
  const n = length(bar.meter)
  const field = assisted ? 'contour' : direct ? 'frets' : 'indices'
  const values = assisted ? contours : direct ? p.pool : range(p.pool.length)
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: [field],
    properties: {
      [field]: assisted
        ? { type: 'string', enum: values }
        : { type: 'array', minItems: n, maxItems: n, items: { type: 'integer', enum: values } },
    },
  }
  const task = assisted
    ? 'Pick one melodic contour'
    : direct
      ? 'Write ' + n + ' eighth-note frets on the lowest string'
      : 'Write a contour of ' + n + ' pitch indices into the ascending fret list ' + p.pool.join(',')
  const prompt = [
    o.kind,
    o.style,
    o.key,
    o.scale,
    bar.bpm + ' BPM',
    bar.meter,
    'intensity ' + o.intensity,
    'MIDI tuning ' + f.tuning.join(','),
    f.prompt,
    task + '. JSON field ' + field + '. Allowed values: ' + values.join(','),
  ].join('\n')
  const response = await structured(
    model,
    prompt,
    schema,
    o.seed,
    [0.25, 0.55, 0.85][level(o.creativity)],
  )
  const data = JSON.parse(response.text)
  const value = data?.[field]
  if (
    !data ||
    Object.keys(data).length !== 1 ||
    (assisted
      ? !values.includes(value)
      : !Array.isArray(value) || value.length !== n || value.some((x) => !values.includes(x)))
  ) {
    throw Error('Respuesta musical inválida. Se conservó la tablatura.')
  }
  return { response, value }
}

// Three equal attacks occupy the same span after shortening two and doubling one.
function rerhythm(bars) {
  const copy = structuredClone(bars)
  let changes = 0
  for (const { beats } of copy) {
    for (let i = 0; i + 2 < beats.length; i++) {
      const group = beats.slice(i, i + 3)
      const d = durations.indexOf(group[0].duration)
      if (d > 0 && d < 4 && group.every((b) => b.duration === durations[d])) {
        group.forEach((b, j) => {
          b.duration = durations[d + (j === 0 ? 1 : -1)]
        })
        i += 2
        changes++
      }
    }
  }
  if (!changes) throw Error('Necesitás tres figuras iguales seguidas entre corchea y blanca.')
  return copy
}

// Expand each bar to sixteenth-note slots so the melody and the generated
// accompaniment can use different rhythmic subdivisions.
function melody(f) {
  return f.bars.map((bar) =>
    bar.beats.flatMap((beat) => {
      const pitches = beat.notes.filter((n) => !n.deadNote).map((n) => f.tuning[n.string - 1] + n.fret)
      return Array(2 ** durations.indexOf(beat.duration)).fill(
        pitches.length ? Math.max(...pitches) : null,
      )
    }),
  )
}

function bridge(f, target, p, trace) {
  validate(target)
  if (!Array.isArray(target.bars)) throw Error('El destino debe incluir compases.')
  const start = melody(f)
    .flat()
    .findLast((x) => x !== null)
  const end = melody(target)
    .flat()
    .find((x) => x !== null)
  if (start === undefined || end === undefined)
    throw Error('La transición necesita notas en ambos fragmentos.')
  const positions = f.tuning.flatMap((open, i) =>
    p.frets(i + 1).map((fret) => ({ string: i + 1, fret, pitch: open + fret })),
  )
  // Even when both phrases meet on the same pitch, add a small passing arch.
  const height = level(trace.options.creativity) * 2 + (start === end ? 3 : 0)
  const direction = start + height > Math.max(...positions.map((n) => n.pitch)) ? -1 : 1
  trace.algorithm.push(
    'Transición a ' +
      target.title +
      ' · voz superior MIDI ' +
      start +
      ' → ' +
      end +
      ' sobre la afinación de origen',
  )
  let previous
  return {
    bar(i, count) {
      const a = f.bars.at(-1),
        b = target.bars[0]
      return {
        meter: i === count - 1 ? b.meter : a.meter,
        bpm: Math.round(a.bpm + ((b.bpm - a.bpm) * (i + 1)) / count),
      }
    },
    position(progress) {
      // Preserve contour while preferring nearby fingerings for equivalent pitches.
      const arch = progress === 1 ? 0 : direction * height * Math.sin(Math.PI * progress)
      const midi = start + (end - start) * progress + arch
      const cost = (n) =>
        Math.abs(n.pitch - midi) * 100 +
        (previous ? Math.abs(n.string - previous.string) * 3 + Math.abs(n.fret - previous.fret) : n.fret)
      previous = positions.reduce((a, b) => (cost(a) <= cost(b) ? a : b))
      if ((progress === 0 || progress === 1) && previous.pitch !== midi)
        trace.corrections.push(
          'Extremo MIDI ' + midi + ' ajustado a ' + previous.pitch + ' por escala o alcance.',
        )
      return previous
    },
  }
}

function harmonizer(f, p, o, trace) {
  const timeline = melody(f)
  if (!timeline.flat().some((x) => x !== null)) throw Error('El acompañamiento necesita una melodía.')
  trace.algorithm.push(
    'Voz superior por semicorcheas · consonancia y mínimo desplazamiento de las voces graves',
  )
  const s = p.string
  const candidates = p.pool.flatMap((fret) => {
    const low = f.tuning[s - 1] + fret
    return p
      .frets(s - 1)
      .filter((x) => Math.abs(x - fret) <= 3)
      .map((x) => ({
        low,
        high: f.tuning[s - 2] + x,
        notes: [
          { string: s, fret },
          { string: s - 1, fret: x },
        ],
      }))
      .filter((c) => [3, 4, 5, 7].includes(c.high - low))
  })
  if (!candidates.length) throw Error('No hay dos voces alcanzables en esta afinación y escala.')
  // Harmonic distances relative to the sounding melody, in semitones modulo 12.
  const penalty = [0, 12, 7, 1, 1, 2, 10, 1, 2, 2, 6, 12]
  let previous
  return (bar, tick) => {
    const midi = timeline[bar % timeline.length][tick]
    if (midi === null) return []
    const score = ({ low, high }) => {
      const motion = previous ? Math.abs(low - previous.low) + Math.abs(high - previous.high) : 0
      const style = o.style === 'Metal' ? high - low === 7 : high - low <= 4
      return (
        penalty[mod(midi - low, 12)] +
        penalty[mod(midi - high, 12)] +
        Math.max(0, high - midi) * 0.2 +
        motion * 0.12 -
        (style ? 0.45 : 0)
      )
    }
    previous = candidates.reduce((a, b) => (score(a) <= score(b) ? a : b))
    return previous.notes
  }
}

function compose(f, o, p, proposal, trace, target) {
  let seed = o.seed
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (arr) => arr[Math.floor(random() * arr.length)]
  const { string, pool, anchor } = p
  const contour = typeof proposal === 'string' ? proposal : pick(contours)
  const melodic = ['Riff', 'Melodía', 'Estribillo'].includes(o.kind)
  if (melodic)
    trace.algorithm.push(
      Array.isArray(proposal) ? 'Índices del modelo sobre la escala' : 'Contorno base ' + contour,
    )
  const path = o.kind === 'Transición' ? bridge(f, target === undefined ? f : target, p, trace) : null
  const harmony = o.kind === 'Acompañamiento' ? harmonizer(f, p, o, trace) : null
  if (!path) trace.algorithm.push('Cuerda ' + string + ' · trastes ' + pool.join(', '))
  let cursor = 0,
    adjusted = 0,
    omitted = 0
  const jump = level(o.difficulty) + 1
  const intent = level(o.intensity)
  const novelty = level(o.creativity)
  const chord = o.chords || ['Progresión', 'Acompañamiento'].includes(o.kind)
  const technique =
    o.technique === 'Palm mute'
      ? { palmMute: true }
      : o.technique === 'Staccato'
        ? { staccato: true }
        : {}
  function voice(index, position) {
    const { string, fret } = position ?? { string: p.string, fret: pool[mod(index, pool.length)] }
    const notes = [{ string, fret, ...technique }]
    if (chord && string > 1) {
      const candidates = p.frets(string - 1).filter((x) => Math.abs(x - fret) <= 3)
      const preferred = o.style === 'Metal' ? [7, 5, 4, 3] : [4, 3, 7, 5]
      const interval = (x) => f.tuning[string - 2] + x - f.tuning[string - 1] - fret
      const target = preferred
        .map((i) => candidates.find((x) => interval(x) === i))
        .find((x) => x !== undefined)
      if (target !== undefined) notes.push({ string: string - 1, fret: target, ...technique })
      else omitted++
    }
    return notes
  }
  const motif = range(8).map((i) => {
    if (Array.isArray(proposal)) return proposal[i % proposal.length]
    const move = { rise: i, fall: -i, arch: Math.min(i, 8 - i), pedal: i % 2 ? 1 : 0 }[contour]
    const offset = i && random() < (novelty + 1) / 4 ? pick([-jump, jump]) : 0
    return anchor + move + offset
  })
  const source = f.bars
    .flatMap((b) => b.beats)
    .flatMap((b) => b.notes.slice(0, 1))
    .map((n) => f.tuning[n.string - 1] + n.fret)
  if (o.kind === 'Variación' && !source.length) throw Error('La variación necesita al menos una nota.')
  const variation = source.map((midi) =>
    pool.reduce(
      (best, x, i) =>
        Math.abs(f.tuning[string - 1] + x - midi) < Math.abs(f.tuning[string - 1] + pool[best] - midi)
          ? i
          : best,
      0,
    ),
  )
  const bars = range(o.bars).map((i) => {
    const { meter, bpm } = path?.bar(i, o.bars) ?? f.bars[i % f.bars.length]
    let left = length(meter) * 2
    const beats = []
    const shift = i === 0 ? 0 : pick([-jump, -1, 1, jump])
    while (left > 0) {
      const j = beats.length
      const sync = intent === 2 ? [1, 1, 2, 4] : intent === 1 ? [1, 2, 2, 4] : [2, 4, 4, 1]
      let size = o.rhythm === 'Simple' ? 4 : o.rhythm === 'Corcheas' ? 2 : pick(sync)
      while (size > left) size /= 2
      left -= size
      const k = j % motif.length
      let index = motif[k] + shift
      if (o.kind === 'Ritmo') index = anchor
      if (o.kind === 'Progresión') index = anchor + shift + i
      if (o.kind === 'Variación')
        index = variation[cursor++ % variation.length] + (j % 3 === 1 ? jump : 0) + shift
      if (o.kind === 'Estribillo' && i % 2 === 0) index = motif[k]
      if (melodic && o.style === 'Metal' && j % 4 === 0) index = anchor + shift
      if (melodic && o.style === 'Pop' && j % 2 === 1) index = motif[0] + shift
      if (j && random() < intent * 0.15) index += jump
      const last = i === o.bars - 1 && left === 0
      const rest = o.rests && j > 0 && !(path && last) && random() < (3 - intent) * 0.18
      if (Array.isArray(proposal) && (rest || mod(index, pool.length) !== motif[k])) adjusted++
      const tick = length(meter) * 2 - left - size
      const progress = last ? 1 : (i + tick / (length(meter) * 2)) / o.bars
      const notes = rest
        ? []
        : harmony
          ? harmony(i, tick).map((n) => ({ ...n, ...technique }))
          : voice(index, path?.position(progress))
      beats.push({ duration: durations[Math.log2(size)], notes })
    }
    return { meter, bpm, beats }
  })
  if (harmony && !bars.some((b) => b.beats.some((beat) => beat.notes.length)))
    throw Error('Los ataques coinciden con silencios. Probá otro ritmo.')
  if (adjusted)
    trace.corrections.push(
      adjusted + ' posiciones adaptadas por estilo, intensidad, silencios o transposición.',
    )
  if (omitted) trace.corrections.push(omitted + ' segundas voces omitidas por alcance.')
  return bars
}

export async function generate({ fragment: f, model, options, target }) {
  validate(f)
  if (!Array.isArray(f.bars) || typeof f.prompt !== 'string' || f.prompt.length > 1000)
    throw Error('Consigna inválida.')
  const o = readOptions(options)
  const trace = { options: o, model: null, algorithm: [], corrections: [], validation: [] }
  const p = palette(f.tuning, o)
  let proposal, bars
  if (o.strategy !== 'Local') {
    if (o.strategy.startsWith('A') && (o.kind !== 'Riff' || o.bars !== 1))
      throw Error('A requiere un riff de un compás.')
    if (!['Riff', 'Melodía', 'Estribillo'].includes(o.kind))
      throw Error('Usá el motor local para este tipo de idea.')
    const { response, value } = await propose(model, f, o, p)
    trace.model = response
    proposal = value
  }
  if (o.strategy.startsWith('A')) {
    trace.algorithm.push(
      'Formato fijo de corcheas sobre la cuerda grave. Trastes permitidos ' + p.pool.join(', '),
    )
    bars = [
      {
        meter: f.bars[0].meter,
        bpm: f.bars[0].bpm,
        beats: proposal.map((fret) => ({ duration: 'eighth', notes: [{ string: p.string, fret }] })),
      },
    ]
  } else if (o.kind === 'Cambiar ritmo') {
    trace.algorithm.push('Redistribución temporal sin cambiar las notas.')
    bars = rerhythm(f.bars)
  } else {
    trace.algorithm.push('Motivo, registro, distribución rítmica y digitación por reglas.')
    bars = compose(f, o, p, proposal, trace, target)
  }
  const fragment = {
    title: (o.kind + ' · ' + f.title).slice(0, 80),
    prompt: f.prompt,
    tuning: [...f.tuning],
    bars,
  }
  validate(fragment)
  trace.validation.push('Duraciones y compases completos', 'Cuerdas, trastes y tempo válidos')
  return { fragment, trace }
}
