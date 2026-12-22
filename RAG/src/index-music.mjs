import { parentPort, workerData } from 'node:worker_threads'
import { database, scan, currentRoot, hash } from './inventory.mjs'
import { decode, chunks, metadata } from './features.mjs'
import { withVectors, vector } from './vectors.mjs'
import { setImmediate } from 'node:timers/promises'
const controller = new AbortController(),
  signal = controller.signal
parentPort?.on('message', () => controller.abort())
const progress = (x) => (parentPort ? parentPort.postMessage(x) : console.log(x))
const db = await database()
try {
  const root = workerData?.root ?? process.argv[2] ?? (await currentRoot())
  const count = await scan(db, root, signal, progress)
  progress({ files: count, stage: 'Análisis' })
  db.exec(`CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY,meta TEXT);
 CREATE TABLE IF NOT EXISTS chunks(key TEXT PRIMARY KEY,id TEXT,embedding TEXT,features TEXT);
 CREATE TABLE IF NOT EXISTS vectors(embedding TEXT PRIMARY KEY,v BLOB);
 DELETE FROM songs WHERE id NOT IN (SELECT id FROM scores);
 DELETE FROM chunks WHERE id NOT IN (SELECT id FROM scores);`)
  const insert = db.prepare('INSERT INTO chunks VALUES(?,?,?,?)')
  let analyzed = 0
  for (const { id } of db.prepare('SELECT id FROM scores EXCEPT SELECT id FROM songs').all()) {
    await setImmediate()
    signal.throwIfAborted()
    const song = decode(db.prepare('SELECT raw FROM scores WHERE id=?').get(id).raw)
    db.exec('BEGIN')
    for (const f of chunks(song))
      insert.run(
        hash([id, f.trackIndex, f.start, f.size].join('/')),
        id,
        f.embeddingText,
        JSON.stringify(f),
      )
    db.prepare('INSERT INTO songs VALUES(?,?)').run(id, JSON.stringify(metadata(song)))
    db.exec('COMMIT')
    if (++analyzed % 20 === 0) progress({ analyzed })
  }
  db.exec('DELETE FROM vectors WHERE embedding NOT IN (SELECT embedding FROM chunks)')
  const pending = db
    .prepare('SELECT DISTINCT embedding FROM chunks EXCEPT SELECT embedding FROM vectors')
    .all()
  progress({
    stage: 'Embeddings',
    pending: pending.length,
    chunks: db.prepare('SELECT count(*) n FROM chunks').get().n,
  })
  if (workerData?.action !== 'scan' && pending.length)
    await withVectors(signal, async () => {
      const save = db.prepare('INSERT OR REPLACE INTO vectors VALUES(?,?)')
      for (const [i, { embedding }] of pending.entries()) {
        save.run(embedding, await vector(embedding, signal))
        if (i % 100 === 0) progress({ pending: pending.length - i - 1 })
      }
      progress({ pending: 0 })
    })
} catch (e) {
  if (!parentPort) throw e
  progress({ error: signal.aborted ? 'Cancelado' : e.message })
} finally {
  db.close()
  parentPort?.close()
}
