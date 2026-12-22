import { hash } from './inventory.mjs'
const effects = {
  p: 'palm mute',
  h: 'hammer/pull-off',
  s: 'slide',
  t: 'tapping',
  b: 'bend',
  v: 'vibrato',
  l: 'let ring',
  r: 'tremolo',
  i: 'ligadura',
  d: 'nota muerta',
}
const instrument = (p) =>
  p === 128
    ? 'batería'
    : p >= 24 && p < 32
      ? 'guitarra'
      : p >= 32 && p < 40
        ? 'bajo'
        : (p >= 0 && p < 8) || (p >= 16 && p < 24)
          ? 'teclado'
          : 'otro'
export function decode(raw) {
  let song, track, bar
  for (const line of raw.split('\n')) {
    const [type, a, b, c, d, e, ...notes] = line.split('\t')
    if (type === 'S') song = { title: a, artist: b, bars: +c, tracks: [] }
    if (type === 'T') {
      track = {
        name: a,
        program: +b,
        instrument: instrument(+b),
        capo: +c,
        tuning: JSON.parse(d),
        bars: [],
      }
      song.tracks.push(track)
    }
    if (type === 'M') {
      bar = { bpm: +a, meter: b, repeat: c === 'true' || +d > 0, marker: e === 'true', beats: [] }
      track.bars.push(bar)
    }
    if (type === 'B') {
      bar.beats.push({
        start: +a,
        duration: +b,
        voice: +c,
        pick: +d,
        chord: e,
        notes: notes.map((n) => {
          const [s, f, flags] = n.split(':')
          return { string: +s, fret: +f, midi: track.tuning[s - 1] + Number(f) + track.capo, flags }
        }),
      })
    }
  }
  return song
}
const uniq = (x) => [...new Set(x)]
export function signature(bars, tuning) {
  return bars.map((b) =>
    b.beats
      .filter((x) => x.notes.length)
      .map((x) =>
        x.notes
          .map((n) => n.midi ?? tuning[n.string - 1] + n.fret)
          .sort((a, b) => a - b)
          .join('.'),
      )
      .join(','),
  )
}
function describe(track, bars) {
  const beats = bars.flatMap((b) => b.beats),
    attacks = beats.filter((b) => b.notes.length)
  if (!attacks.length) return
  const explicit = new Set(),
    inferred = new Set(),
    pitches = [],
    strings = []
  const drums = track.program === 128
  let power = 0,
    off = 0,
    alternating = 0
  for (const [i, b] of attacks.entries()) {
    for (const n of b.notes) for (const f of n.flags) explicit.add(effects[f])
    if (b.start % 960 !== 0 && (b.start % 960) + b.duration > 960) off++
    if (i && b.pick && attacks[i - 1].pick && b.pick !== attacks[i - 1].pick) alternating++
    if (!drums) {
      const midi = b.notes
        .map((n) => n.midi)
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
      if (midi.length) {
        pitches.push(midi[0])
        strings.push(b.notes[0].string)
        const pcs = uniq(midi.map((x) => (x - midi[0]) % 12))
        if (pcs.length === 2 && pcs.includes(7)) power++
      }
    }
  }
  const intervals = pitches.slice(1).map((n, i) => n - pitches[i])
  if (alternating >= 4 && alternating >= attacks.length * 0.7) inferred.add('alternate picking')
  if (power) inferred.add('power chords')
  if (off) inferred.add('síncopa')
  if (intervals.some((n) => Math.abs(n) === 1)) inferred.add('semitono')
  if (
    strings.some(
      (s, i) =>
        Math.abs(s - strings[i + 1]) === 1 &&
        s - strings[i + 1] === strings[i + 1] - strings[i + 2] &&
        Math.abs(intervals[i]) > 1 &&
        Math.abs(intervals[i + 1]) > 1,
    )
  )
    inferred.add('posible arpegio')
  if (bars.some((b) => b.repeat)) explicit.add('repetición')
  if (beats.length > attacks.length) explicit.add('silencios')
  const rhythm = attacks.length / bars.length >= 8 ? 'denso' : 'espaciado'
  const harmony = drums
    ? 'percusión'
    : power
      ? 'quintas'
      : attacks.some((b) => b.notes.length > 1)
        ? 'acordes'
        : 'monofónico'
  const difficulty =
    (attacks.length / bars.length) * bars[0].bpm > 1200 ||
    intervals.filter((n) => Math.abs(n) > 7).length > bars.length
      ? 'avanzado'
      : 'moderado'
  const description = [
    track.instrument,
    rhythm,
    harmony,
    ...explicit,
    ...inferred,
    difficulty,
  ].join(', ')
  const embeddingText = [
    track.instrument,
    rhythm,
    harmony,
    ...[...explicit, ...inferred].slice(0, 2),
  ].join(' ')
  const pattern = bars.map((b) => b.beats.map((x) => [x.start, x.duration, x.notes.length > 0]))
  return {
    instrument: track.instrument,
    tuning: track.tuning,
    bpm: bars[0].bpm,
    meter: bars[0].meter,
    explicit: [...explicit],
    inferred: [...inferred],
    difficulty,
    rhythm,
    harmony,
    description,
    embeddingText,
    pattern,
    intervals,
    fingerprint: hash(JSON.stringify([signature(bars), pattern])),
  }
}
export function* chunks(song) {
  for (const [trackIndex, t] of song.tracks.entries()) {
    const bounds = [0]
    for (let i = 1; i < t.bars.length; i++) {
      const prev = t.bars[i - 1],
        b = t.bars[i]
      if (
        b.marker ||
        prev.meter !== b.meter ||
        prev.bpm !== b.bpm ||
        (!prev.beats.some((x) => x.notes.length) && b.beats.some((x) => x.notes.length))
      )
        bounds.push(i)
    }
    bounds.push(t.bars.length)
    for (const size of [2, 4, 8, 16])
      for (let j = 1; j < bounds.length; j++) {
        for (let start = bounds[j - 1]; start + size <= bounds[j]; start += size) {
          const f = describe(t, t.bars.slice(start, start + size))
          if (f)
            yield {
              ...f,
              trackIndex,
              start: start + 1,
              size,
              ensemble: song.tracks.flatMap((other, k) =>
                k !== trackIndex &&
                other.bars
                  .slice(start, start + size)
                  .some((b) => b.beats.some((x) => x.notes.length))
                  ? [k]
                  : [],
              ),
            }
        }
      }
  }
}
export function metadata(song) {
  const { tracks, ...base } = song
  return {
    ...base,
    tracks: tracks.map((t) => ({
      name: t.name,
      program: t.program,
      instrument: t.instrument,
      tuning: t.tuning,
      capo: t.capo,
    })),
    tempos: tracks[0]?.bars.map((b) => b.bpm) ?? [],
    fingerprint: hash(JSON.stringify(tracks.map((t) => signature(t.bars).join('|')).sort())),
  }
}
