import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decode, chunks } from '../src/features.mjs'
import { scan } from '../src/inventory.mjs'
import { mkdtemp, writeFile, mkdir, unlink, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

test('separates evidence from inference and excludes free text from model context', () => {
  const raw =
    'S\tPRIVATE\tPRIVATE\t4\nT\tPRIVATE\t25\t0\t[64,59,55,50,45,40]\n' +
    Array(4).fill('M\t120\t4/4\tfalse\t0\tfalse\nB\t0\t480\t0\t0\tPRIVATE\t6:0:p\t5:2:').join('\n')
  const song = decode(raw)
  const result = [...chunks(song)]
  assert.deepEqual(
    result.map((x) => x.size),
    [2, 2, 4],
  )
  assert.deepEqual(result[0].explicit, ['palm mute'])
  assert.deepEqual(result[0].inferred, ['power chords'])
  assert.doesNotMatch(result[0].description, /PRIVATE/)
  song.tracks[0].bars[2].marker = true
  assert.equal([...chunks(song)].length, 2)
})
test(
  'recursive inventory updates changes and deletions without touching source',
  { skip: process.platform !== 'win32' },
  async () => {
    const db = new DatabaseSync(':memory:')
    db.exec(
      'CREATE TABLE files(path TEXT PRIMARY KEY,id TEXT,ext TEXT,state TEXT);CREATE TABLE scores(id TEXT PRIMARY KEY,raw TEXT)',
    )
    const root = await mkdtemp(join(tmpdir(), 'studio-inventory-'))
    const folder = join(root, 'a', 'b', 'c')
    await mkdir(folder, { recursive: true })
    const path = join(folder, 'exercise.txt')
    const update = () => scan(db, root, new AbortController().signal, () => {}, false)
    await writeFile(path, 'BPM 100')
    await update()
    const before = db.prepare('SELECT * FROM files').get()
    assert.equal(before.state, 'possible text')
    assert.equal(await readFile(path, 'utf8'), 'BPM 100')
    await writeFile(path, 'BPM 120')
    await update()
    assert.notEqual(db.prepare('SELECT id FROM files').get().id, before.id)
    await unlink(path)
    await update()
    assert.equal(db.prepare('SELECT count(*) n FROM files').get().n, 0)
    db.close()
  },
)
