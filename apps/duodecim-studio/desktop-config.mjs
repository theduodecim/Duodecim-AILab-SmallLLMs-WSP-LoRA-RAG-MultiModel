// Configure this Windows user's desktop app without baking local paths into the binary.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(process.env.LOCALAPPDATA, 'Duodecim Studio')
await mkdir(dir, { recursive: true })
await writeFile(
  join(dir, 'workspace.txt'),
  [process.execPath, fileURLToPath(new URL('.', import.meta.url))].join('\n'),
)
