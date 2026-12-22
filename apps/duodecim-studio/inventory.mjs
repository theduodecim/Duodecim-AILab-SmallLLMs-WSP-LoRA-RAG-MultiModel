import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, writeFile, readdir, lstat, realpath } from 'node:fs/promises'
import { join, delimiter, extname, relative, isAbsolute } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

export const dir = join(process.env.LOCALAPPDATA, 'Duodecim Studio', 'musical')
export const hash = (x) => createHash('sha256').update(x).digest('hex')
export async function database() {
  await mkdir(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'library.sqlite'))
  db.exec(
    'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS scores(id TEXT PRIMARY KEY,raw TEXT); CREATE TABLE IF NOT EXISTS files(path TEXT PRIMARY KEY,id TEXT,ext TEXT,state TEXT);',
  )
  return db
}
export async function scan(db, root, signal, progress, persist = true) {
  if (!/^[A-Za-z]:[\\/]/.test(root) || !isAbsolute(root))
    throw Error('Elegí una carpeta local absoluta')
  root = await realpath(root)
  if (!/^[a-z]:/i.test(root)) throw Error('Carpeta local requerida')
  const pending = [root],
    files = [],
    queue = new Map()
  while (pending.length) {
    const folder = pending.pop()
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      signal.throwIfAborted()
      const path = join(folder, entry.name)
      if (entry.isSymbolicLink() || /^(~|\.\~|\._)/.test(entry.name)) continue
      if (entry.isDirectory()) {
        pending.push(path)
        continue
      }
      if (!entry.isFile()) continue
      const ext = extname(path).slice(1).toLowerCase()
      let state = 'ignored',
        id = null
      if (/^(zip|rar|7z|gz|tar|bz2|xz)$/.test(ext)) state = 'archive'
      if (/^(gp[345x]?|gtp|tg|mid|midi|txt)$/.test(ext)) {
        const digest = createHash('sha256')
        for await (const chunk of createReadStream(path, { signal })) digest.update(chunk)
        id = digest.digest('hex')
        if (ext === 'txt')
          state =
            (await lstat(path)).size < 2000000 &&
            /[A-G]?[|:]-[-\d]|tablatur|acorde|guitarr|bpm|afinaci|(?:\b[A-G][#b]?m?7?\s+){3}/i.test(
              await readFile(path, 'utf8'),
            )
              ? 'possible text'
              : 'ignored'
        else {
          state = 'parsed'
          if (!db.prepare('SELECT 1 FROM scores WHERE id=?').get(id)) queue.set(id, path)
        }
      }
      files.push([relative(root, path), id, ext, state])
    }
    progress({ files: files.length })
  }
  if (queue.size) {
    const home = process.env.TUXGUITAR_HOME || join(process.env.ProgramFiles, 'tuxguitar')
    const cp = [join(home, 'lib', '*'), join(home, 'share/plugins', '*')].join(delimiter)
    const java = spawn(
      'java',
      [
        '-Xmx512m',
        '-Djavax.xml.accessExternalDTD=',
        '-Djavax.xml.accessExternalSchema=',
        '-cp',
        cp,
        fileURLToPath(new URL('./MusicalReader.java', import.meta.url)),
      ],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
    )
    const abort = () => java.kill()
    signal.addEventListener('abort', abort)
    java.on('error', () => java.stdout.destroy())
    java.stdin.on('error', () => {})
    const lines = createInterface({ input: java.stdout, crlfDelay: Infinity })[
      Symbol.asyncIterator
    ]()
    let done = 0
    try {
      for (const [id, path] of queue) {
        signal.throwIfAborted()
        progress({ parsed: done++, total: queue.size })
        java.stdin.write(path + '\n')
        const raw = []
        while (true) {
          const { value, done } = await lines.next()
          if (done) throw Error('Lector interrumpido. Revisá Java y TuxGuitar')
          if (value === 'OK') {
            db.prepare('INSERT OR REPLACE INTO scores VALUES(?,?)').run(id, raw.join('\n'))
            break
          }
          if (value.startsWith('ERR ')) {
            for (const row of files) if (row[1] === id) row[3] = value
            break
          }
          raw.push(value)
        }
      }
    } finally {
      signal.removeEventListener('abort', abort)
      java.kill()
    }
  }
  signal.throwIfAborted()
  db.exec('BEGIN; DELETE FROM files')
  const insert = db.prepare('INSERT INTO files VALUES(?,?,?,?)')
  for (const row of files) insert.run(...row)
  db.exec('DELETE FROM scores WHERE id NOT IN (SELECT id FROM files WHERE id IS NOT NULL); COMMIT')
  if (persist) await writeFile(join(dir, 'root.txt'), root)
  return files.length
}
export const currentRoot = () =>
  readFile(join(dir, 'root.txt'), 'utf8')
    .then((x) => x.trim())
    .catch(() => '')
