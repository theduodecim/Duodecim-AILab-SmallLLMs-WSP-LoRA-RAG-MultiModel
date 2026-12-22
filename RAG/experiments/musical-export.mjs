import { readFile, writeFile, realpath } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { dir } from '../src/inventory.mjs'
const folder = await realpath(process.argv[2])
if (dirname(folder) !== (await realpath(dir)) || !process.argv.includes('--confirm'))
  throw Error('Elegí un piloto y confirmá la exportación.')
process.env.STUDIO_EXPORT_TEST_DIR = folder
const { exportGp5 } = await import('../../apps/duodecim-studio/music.mjs')
const { runs } = JSON.parse(await readFile(join(folder, 'pilot.json')))
const files = []
for (const r of runs) {
  if (!r.fragment) continue
  try {
    const out = await exportGp5(r.fragment, true)
    if (out.conflict) throw Error('Archivo existente')
    files.push(out.file)
    console.log(r.fragment.title, 'OK')
  } catch (e) {
    console.log(r.fragment.title, e.message)
  }
}
await writeFile(join(folder, 'exports.json'), JSON.stringify(files))
