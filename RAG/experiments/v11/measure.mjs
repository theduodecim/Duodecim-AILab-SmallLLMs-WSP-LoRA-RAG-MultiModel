import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { dir } from '../../src/inventory.mjs'
import { decode } from '../../src/features.mjs'
import { mean, uniq, parse } from './protocol.mjs'
const cap = (x) => Math.max(0, Math.min(1, x))
const windows = (a, n) => a.slice(n - 1).map((_, i) => a.slice(i, i + n))
const key = (w, relative) => w.map((x) => x - (relative ? w[0] : 0)).join(',')
let corpus
function overlap(notes) {
  if (!corpus) {
    corpus = []
    const db = new DatabaseSync(join(dir, 'library.sqlite'), { readOnly: true })
    for (const { id, raw } of db.prepare('SELECT * FROM scores').iterate()) {
      for (const [index, t] of decode(raw).tracks.entries()) {
        if (t.program === 128) continue
        const a = t.bars.flatMap((b) =>
          b.beats.filter((x) => x.notes.length).map((x) => Math.min(...x.notes.map((n) => n.midi))),
        )
        const grams = windows(a, 8)
        if (grams.length)
          corpus.push({
            id,
            index,
            sets: [false, true].map((rel) => new Set(grams.map((w) => key(w, rel)))),
          })
      }
    }
    db.close()
  }
  const matches = [false, true].map((rel, i) => {
    const target = windows(notes, 8).map((w) => key(w, rel))
    let best = { fraction: target.length ? 0 : 1 }
    for (const t of corpus) {
      const fraction = mean(target.map((x) => +t.sets[i].has(x)))
      if (fraction > best.fraction) best = { fraction, id: t.id, track: t.index }
    }
    return best
  })
  return { literal: matches[0], relative: matches[1] }
}
export function measure(raw, ref) {
  const { s, profile: p } = ref
  const bars = parse(raw, s),
    beats = bars.flat(),
    a = beats.filter((b) => b.pitches.length)
  const notes = a.map((b) => b.pitches[0]),
    roots = bars.map((b) => b.find((x) => x.pitches.length).pitches[0])
  const delta = notes.slice(1).map((x, i) => x - notes[i]),
    abs = delta.map(Math.abs)
  const masks = bars.map((b) =>
    b.map((e) => [e.time, e.duration, +!!e.pitches.length].join('')).join('.'),
  )
  const forms = bars.map((b) => JSON.stringify(b)),
    range = Math.max(...notes) - Math.min(...notes)
  const count = (fx) => a.filter((e) => e.fx === fx).length
  const metric = {
    density: a.length / 32,
    rests: 1 - a.length / beats.length,
    steps: mean(abs.map((x) => +(x > 0 && x <= 2))),
    leaps: mean(abs.map((x) => +(x >= 5))),
    chords: mean(a.map((e) => +(e.pitches.length > 1))),
    variation: uniq(masks) / 4,
    rootChanges: mean(roots.slice(1).map((r, i) => +(r % 12 !== roots[i] % 12))),
    diatonicFit: mean(
      a.flatMap((e) => e.pitches.map((x) => +[0, 2, 3, 5, 7, 8, 10].includes((x - 40) % 12))),
    ),
    offbeats: mean(a.map((e) => e.time % 2)),
    sustained: mean(a.map((e) => +(e.duration === 2))),
  }
  const peak = notes.indexOf(Math.max(...notes)),
    resolve = notes.at(-1) % 12 === 4
  const goals = {
    pedal: notes.filter((n) => n % 12 === 4).length >= 4,
    step: metric.steps >= 0.4,
    group: bars.some((b) =>
      [0, 3, 6].every((time) => b.some((e) => e.time === time && ['a', 'q'].includes(e.fx))),
    ),
    rest: beats.length - a.length >= 2,
    off:
      bars.flatMap((bar) =>
        bar.filter(
          (e) =>
            e.pitches.length &&
            e.time % 2 &&
            (e.fx === 'a' ||
              e.duration === 2 ||
              bar.some((y) => y.time === e.time - 1 && !y.pitches.length)),
        ),
      ).length >= 2,
    hold: metric.sustained >= 0.1,
    arch:
      peak > 0 && peak < notes.length - 1 && notes[0] < notes[peak] && notes.at(-1) < notes[peak],
    leap: abs.filter((x) => x >= 5).length >= 2,
    resolve,
    range: range >= 12,
    return: roots[0] === roots[2] && forms[0] !== forms[2] && roots[1] !== roots[0],
  }
  const fx = s.goals.filter((x) => x.length === 1)
  for (const k of fx) goals[k] = count(k) > 0
  const missed = s.goals.filter((x) => !goals[x])
  const match = overlap(notes)
  const style = 1 - mean(Object.keys(metric).map((k) => Math.abs(metric[k] - p[k])))
  const dimensions = {
    recovery: ref.retrieval,
    adherence: 1 - missed.length / s.goals.length,
    rhythm: mean([
      metric.variation,
      cap(metric.offbeats + count('a') / a.length),
      uniq(beats.map((b) => (b.pitches.length ? b.duration : 0))) / 3,
    ]),
    melody: mean([
      cap(range / 12),
      cap(
        (2 * Math.min(delta.filter((x) => x > 0).length, delta.filter((x) => x < 0).length)) /
          Math.max(1, delta.length),
      ),
      cap(uniq(notes) / 7),
    ]),
    harmony: mean([+resolve, metric.diatonicFit, metric.rootChanges]),
    technique: mean((fx.length ? fx : ['a']).map((k) => cap(count(k) / 2))),
    style,
    diversity: mean([
      uniq(forms) / 4,
      uniq(windows(notes, 2).map((x) => x.join(','))) / Math.max(1, delta.length),
    ]),
    originality: 1 - Math.max(match.literal.fraction, match.relative.fraction),
  }
  const selector =
    0.4 * dimensions.adherence +
    0.2 * (1 - mean(['density', 'rests'].map((k) => Math.abs(metric[k] - p[k])))) +
    (0.15 * uniq(forms)) / 4 +
    0.25 * (1 - match.literal.fraction)
  const hints = {
    p: 'more palm mute p',
    q: 'include power fifths q',
    r: 'tremolo r',
    v: 'vibrato v',
    t: 'tapping t',
    d: 'thirds d',
    l: 'let ring l',
    rest: 'two rests R',
    group: 'accent cells 1,4,7',
    off: 'accent offbeats',
    return: 'vary bar 1 in bar 3',
    step: 'more stepwise motion',
    hold: 'hold notes H',
    leap: 'more wide leaps',
    pedal: 'repeat low tonic',
    arch: 'rise then fall',
    range: 'span one octave',
    resolve: 'finish on E',
  }
  const feedback = missed.map((x) => hints[x])
  if (!feedback.length)
    feedback.push(
      uniq(masks) < 4 ? 'vary rhythmic placement' : 'develop motif contrast',
      resolve ? 'vary internal accents' : 'close on E',
    )
  return { bars, metric, dimensions, match, missed, selector, feedback: feedback.slice(0, 2) }
}
