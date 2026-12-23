export const scale = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19]
export const schema = {
  type: 'object',
  properties: { bars: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 } },
  required: ['bars'],
  additionalProperties: false,
}
export const grammar = `Compose an original playable electric guitar miniature. Standard tuning. E natural minor. 4 bars 4/4, exactly 8 eighth-note cells per bar. Return four strings of EXACTLY EIGHT space-separated words each. Every word consumes ONE cell. Each digit 0..9 is one attack E F# G A B C D E F# G ascending. 'R' = one eighth rest. 'H' = sustain preceding attack one extra eighth, once only. Optional SINGLE lowercase prefix on a digit (uses ZERO time): p palm mute, v vibrato, l let ring, t tap, r tremolo picking, q add perfect fifth, d add diatonic third, a accent. Example of syntax for ONE bar: "p0 2 R q3 0 4 v2 H". Never use hyphens. Verify 8 words per string. Develop a recognizable motif with variation and cadence. Use only appropriate effects. Never quote a song.`
export function parse(bars, s) {
  if (bars.length !== 4) throw Error('bars')
  return bars.map((raw, i) => {
    const x = raw.replace(/\s+/g, '').replaceAll('R', '-').replaceAll('H', '_')
    const tokens = x.match(/[pvltrqda]?\d|[-_]/g) || []
    if (tokens.join('') !== x || tokens.length !== 8)
      throw Error('bar ' + (i + 1) + ' cells ' + tokens.length)
    const events = []
    for (const [time, k] of tokens.entries()) {
      if (k === '_') {
        const prev = events.at(-1)
        if (!prev?.pitches.length || prev.duration > 1) throw Error('invalid sustain')
        prev.duration++
        continue
      }
      const n = Number(k.at(-1)),
        fx = k.length === 2 ? k[0] : '',
        base = s.high ? 52 : 40
      const pitches = k === '-' ? [] : [base + scale[n]]
      if (fx === 'q') pitches.push(pitches[0] + 7)
      if (fx === 'd') pitches.push(base + scale[n + 2])
      events.push({ time, duration: 1, pitches, fx })
    }
    if (!events.some((e) => e.pitches.length)) throw Error('empty bar')
    return events
  })
}
