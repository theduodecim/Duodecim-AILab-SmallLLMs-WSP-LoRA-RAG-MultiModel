// Second importer. Never pass the persistent connection to scan().
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { scan } from '../../src/inventory.mjs'
import { decode } from '../../src/features.mjs'
import { save, load, out } from './protocol.mjs'
const db = new DatabaseSync(':memory:')
db.exec(
  'CREATE TABLE files(path TEXT PRIMARY KEY,id TEXT,ext TEXT,state TEXT);CREATE TABLE scores(id TEXT PRIMARY KEY,raw TEXT)',
)
await scan(db, join(out, 'listen'), AbortSignal.timeout(90000), () => {}, false)
const results = []
for (const { path, state, raw } of db
  .prepare('select path,state,raw from files left join scores using(id) where ext=?')
  .all('gp5')) {
  const name = path.slice(0, -4)
  if (!/^\d\d[ABCDEFGHX]$/.test(name)) continue
  const g = load(name + '-gp5')
  const changes = [],
    effects = []
  if (!raw || !g.actual) {
    results.push({ name, state, error: true })
    continue
  }
  const t = decode(raw).tracks[0]
  for (const [i, bar] of t.bars.entries()) {
    const beats = bar.beats.filter((x) => x.voice === 0)
    if (bar.bpm !== g.bpm || bar.meter !== '4/4' || beats.length !== g.actual[i].length)
      changes.push({ bar: i + 1, beats: beats.length, bpm: bar.bpm })
    for (const [j, b] of beats.entries()) {
      const target = g.actual[i][j]
      if (!target) continue
      if (
        target.time !== b.start / 480 ||
        target.duration !== b.duration / 480 ||
        String(target.pitches) !== String(b.notes.map((x) => x.midi).sort((a, b) => a - b))
      )
        changes.push({ bar: i + 1, beat: j + 1 })
      if (
        ['p', 'l', 'r', 'v', 't'].includes(target.fx) &&
        !b.notes.some((n) => n.flags.includes(target.fx))
      )
        effects.push({ bar: i + 1, beat: j + 1, fx: target.fx })
    }
  }
  if (t.bars.length !== 4) changes.push({ count: t.bars.length })
  results.push({ name, state, changes, effects })
}
db.close()
save('tux', results)
console.log(
  results.length,
  'read',
  results.filter((x) => x.error || x.changes.length).length,
  'differences',
  results.filter((x) => x.effects?.length).length,
  'effect differences',
)
