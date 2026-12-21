import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { homedir, tmpdir } from 'node:os'
import { join, relative, isAbsolute, resolve } from 'node:path'
import {
  mkdir,
  mkdtemp,
  lstat,
  readFile,
  writeFile,
  realpath,
  rename,
  readdir,
  unlink,
  rmdir,
  link,
} from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'

const preview = process.argv.includes('--preview')
const base = join(
  process.env.LOCALAPPDATA || homedir(),
  'Duodecim Studio',
  preview ? 'Preview' : '',
)
const settings = join(base, 'export-folder.txt')
const sandbox = join(tmpdir(), 'Duodecim Studio', 'GP5')
const chosen = process.env.STUDIO_EXPORT_TEST_DIR
const fallback = preview ? join(base, 'Exports') : join(homedir(), 'Music', 'Duodecim Studio')
const missing = (err) => {
  if (err.code !== 'ENOENT') throw err
}
async function checked(path) {
  if (
    !isAbsolute(path) ||
    relative(path, await realpath(path)) ||
    !(await lstat(path)).isDirectory()
  )
    throw Error('Elegí una carpeta local sin redirecciones.')
  return path
}
async function destination() {
  if (chosen) return checked(chosen)
  const saved = await readFile(settings, 'utf8').catch(missing)
  if (saved) return checked(saved)
  await mkdir(fallback, { recursive: true })
  return checked(fallback)
}
const picker = [
  'Add-Type -AssemblyName System.Windows.Forms',
  '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
  '$dialog=New-Object Windows.Forms.FolderBrowserDialog',
  "$dialog.Description='Duodecim Studio - GP5'",
  '$dialog.SelectedPath=$env:DUODECIM_FOLDER',
  "if ($dialog.ShowDialog() -eq 'OK') { [Console]::Write($dialog.SelectedPath) }",
  '$dialog.Dispose()',
].join(';')
export async function exportFolder({ action = 'status', confirmed }, run = promisify(execFile)) {
  if (action === 'status') return { folder: await destination() }
  if (confirmed !== true) throw Error('Se requiere confirmación')
  if (action === 'choose' && !chosen) {
    const { stdout } = await run(
      join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-STA', '-Command', picker],
      {
        windowsHide: true,
        timeout: 180000,
        env: {
          SystemRoot: process.env.SystemRoot,
          USERPROFILE: homedir(),
          TEMP: tmpdir(),
          TMP: tmpdir(),
          DUODECIM_FOLDER: await destination().catch(() => homedir()),
        },
      },
    ).catch(() => {
      throw Error('No se pudo abrir el selector de carpetas.')
    })
    if (stdout) {
      if (!/^[a-z]:\\/i.test(stdout)) throw Error('Elegí una carpeta en una unidad local.')
      const folder = await checked(stdout)
      await mkdir(base, { recursive: true })
      await checked(base)
      const temp = settings + '.' + randomUUID()
      try {
        await writeFile(temp, folder, { flag: 'wx' })
        await rename(temp, settings)
      } finally {
        await unlink(temp).catch(missing)
      }
    }
  } else if (action === 'open') {
    const child = spawn(join(process.env.SystemRoot, 'explorer.exe'), [await destination()], {
      detached: true,
      stdio: 'ignore',
    })
    await once(child, 'spawn')
    child.unref()
  } else throw Error('Acción no disponible')
  return { folder: await destination() }
}

export function gp5Name(title) {
  const safe = title
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .trim()
    .replace(/[. ]+$/g, '')
  const reserved = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i
  return (reserved.test(safe) ? '_' : '') + (safe || 'Duodecim') + '.gp5'
}

async function release(path) {
  // Only known files in our private sandbox. Never follow a redirected subfolder.
  await checked(path)
  const sub = join(path, 'tuxguitar-mcp')
  if (await lstat(sub).catch(missing)) {
    await checked(sub)
    await unlink(join(sub, 'song.json')).catch(missing)
    await rmdir(sub).catch(missing)
  }
  for (const file of ['bridge.gp5', 'rests.gp5']) await unlink(join(path, file)).catch(missing)
  // The bridge JVM sometimes creates a per-user performance directory on Windows.
  for (const name of await readdir(path)) {
    if (!name.startsWith('hsperfdata_')) continue
    const performance = await checked(join(path, name))
    await rmdir(performance).catch(missing)
  }
  await rmdir(path)
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code !== 'ESRCH'
  }
}
export async function cleanExports() {
  await mkdir(sandbox, { recursive: true })
  await checked(sandbox)
  const dir = await destination().catch(() => null)
  if (dir)
    for (const name of await readdir(dir).catch(() => [])) {
      const part = /^\.duodecim-(\d{1,9})-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.part$/.exec(
        name,
      )
      if (part && !alive(Number(part[1]))) await unlink(join(dir, name)).catch(() => {})
    }
  for (const name of await readdir(sandbox)) {
    const id = /^studio-(\d{1,9})-[a-z0-9]{6}$/i.exec(name)
    if (id && !alive(Number(id[1]))) await release(join(sandbox, name)).catch(() => {})
  }
}
export async function temporaryGp5(task) {
  await cleanExports()
  const path = await mkdtemp(join(sandbox, 'studio-' + process.pid + '-'))
  try {
    return await task(path)
  } finally {
    await release(path)
  }
}

let pending
let recent
async function identity(file) {
  const stat = await lstat(file, { bigint: true }).catch(missing)
  if (!stat) return null
  if (!stat.isFile() || stat.nlink !== 1n) throw Error('Destino GP5 no válido.')
  return [stat.dev, stat.ino, stat.size, stat.ctimeNs].join('/')
}
function conflict(file, id) {
  pending = { file, id, overwrite: randomUUID() }
  return { file, conflict: true, overwrite: pending.overwrite }
}
export async function publishGp5(title, overwrite, render) {
  const dir = await destination()
  const file = resolve(dir, gp5Name(title))
  const id = await identity(file)
  if (id && !(pending?.file === file && pending.id === id && pending.overwrite === overwrite))
    return conflict(file, id)
  pending = undefined
  const data = await render()
  if (dir !== (await destination())) throw Error('La carpeta cambió. Volvé a exportar.')
  const part = join(dir, '.duodecim-' + process.pid + '-' + randomUUID() + '.part')
  try {
    await writeFile(part, data, { flag: 'wx' })
    if (id) {
      const current = await identity(file)
      if (current !== id) return conflict(file, current)
      await rename(part, file)
    } else {
      // Hard-link publication is atomic and fails if another writer got here first.
      try {
        await link(part, file)
      } catch (error) {
        if (error.code === 'EEXIST') return conflict(file, await identity(file))
        throw Error('No se pudo publicar el GP5. Elegí una carpeta local NTFS.')
      }
    }
  } finally {
    await unlink(part).catch(missing)
  }
  recent = { file, id: await identity(file) }
  return { file }
}
export async function recentGp5(file) {
  if (
    !recent ||
    recent.file !== file ||
    !recent.id ||
    relative(file, await realpath(file)) ||
    (await identity(file)) !== recent.id
  )
    throw Error('Elegí el último GP5 exportado desde Studio.')
  return file
}
