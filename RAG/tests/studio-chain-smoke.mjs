import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

if (!process.argv.includes('--preview') || !process.argv.includes('--remote'))
  throw Error('Requiere --preview --remote y un perfil real.')
const require = createRequire(new URL('../../apps/duodecim-studio/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const out = await mkdtemp(join(tmpdir(), 'studio-chain-'))
process.env.STUDIO_EXPORT_TEST_DIR = out
// Import the server after the export destination is set.
const { studio } = await import('../../apps/duodecim-studio/server.mjs')
const server = studio().listen(1421, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.addInitScript(() => localStorage.setItem('studio.start.model', 'remote'))
  page.on('dialog', (dialog) => dialog.accept())
  const connected = page.waitForResponse((r) => r.url().endsWith('/remote') && r.request().postDataJSON()?.action === 'test', { timeout: 250000 })
  await page.goto('http://127.0.0.1:1421')
  const connection = await connected
  if (!connection.ok()) throw Error((await connection.json()).error)
  console.log('Remoto conectado')
  await page.getByText('Modelo listo', { exact: true }).waitFor({ timeout: 150000 })
  await button('Experimental').click()
  await button('Musical RAG').click()
  await page
    .locator('select')
    .filter({ has: page.locator('option[value="G · Prompt Chaining"]') })
    .selectOption('G · Prompt Chaining')
  await page
    .getByPlaceholder('Describí una idea para guitarra…')
    .fill('Riff de metal grave con pedal de Mi, palm mute y quintas. 150 BPM.')
  const reply = page.waitForResponse((r) => r.url().endsWith('/generate'), { timeout: 300000 })
  await button('Proponer').click()
  const response = await reply
  const result = await response.json()
  await writeFile(join(out, 'generacion.json'), JSON.stringify(result, null, 2))
  assert.ok(response.ok(), result.error)
  assert.equal(result.fragment.bars.length, 4)
  await button('Llevar al editor').click()
  await page.getByText('COMPÁS 1 / 4').waitFor()
  const saved = page.waitForResponse((r) => r.url().endsWith('/export'), { timeout: 45000 })
  await button('Exportar solamente').click()
  const res = await saved
  assert.ok(res.ok(), (await res.json()).error)
  const files = await readdir(out)
  assert.ok(files.some((f) => f.endsWith('.gp5')))
  console.log(
    result.trace.flow.plan.response.id,
    result.trace.model.id,
    result.trace.flow.totalMs,
    result.trace.flow.music.semanticAvailable,
    out,
  )
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
}
