import { decode } from './features.mjs'

const mean = (values) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
const uniq = (values) => new Set(values).size
const round = (value) => Math.round(value * 100) / 100

export function styleProfile(db, hits) {
  if (!hits.length) throw Error('El índice no devolvió referencias musicales.')
  const profiles = hits.map(({ id, f }) => {
    const bars = decode(db.prepare('SELECT raw FROM scores WHERE id=?').get(id).raw).tracks[
      f.trackIndex
    ].bars.slice(f.start - 1, f.start - 1 + f.size)
    const beats = bars.flatMap((b) => b.beats),
      a = beats.filter((b) => b.notes.length)
    const roots = bars
      .map((b) => b.beats.find((x) => x.notes.length)?.notes[0].midi)
      .filter(Number.isFinite)
    const distances = f.intervals.map(Math.abs)
    const rhythm = f.pattern.map((b) => JSON.stringify(b))
    const pcs = a.flatMap((b) => b.notes.map((n) => n.midi % 12))
    const fit = (mode) =>
      Math.max(
        ...Array.from({ length: 12 }, (_, i) =>
          mean(pcs.map((p) => +mode.includes((12 + p - i) % 12))),
        ),
      )
    return {
      density: Math.min(1, a.length / bars.length / 8),
      rests: 1 - a.length / beats.length,
      steps: mean(distances.map((x) => +(x > 0 && x <= 2))),
      leaps: mean(distances.map((x) => +(x >= 5))),
      chords: mean(a.map((b) => +(b.notes.length > 1))),
      variation: uniq(rhythm) / bars.length,
      rootChanges: mean(roots.slice(1).map((r, i) => +(r % 12 !== roots[i] % 12))),
      diatonicFit: fit([0, 2, 3, 5, 7, 8, 10]),
      offbeats: mean(a.map((b) => +(b.start % 960 !== 0))),
      sustained: mean(a.map((b) => +(b.duration >= 960))),
    }
  })
  const profile = Object.fromEntries(
    Object.keys(profiles[0]).map((k) => [k, round(mean(profiles.map((p) => p[k])))]),
  )
  const tags = [...new Set(hits.flatMap((h) => h.f.explicit))].filter(
    (t) => hits.filter((h) => h.f.explicit.includes(t)).length >= 2,
  )
  const context = [...new Set(hits.map((h) => h.f.description))].join(' / ')
  return { profiles, profile, tags, context }
}
