// Dedicated temporary profile, real UI + DPAPI. No real providers or local engines.
import { chromium } from 'playwright-core'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const profile = await mkdtemp(join(tmpdir(), 'studio-connections-'))
process.env.LOCALAPPDATA = profile
process.argv.push('--preview')
const { studio } = await import('./server.mjs')
let reject = true
let checks = 0
let aborted = false
let mode = ''
globalThis.fetch = async (url, { signal }) => {
  assert.ok(
    ['https://test.invalid/v1/chat/completions', 'https://api.tavily.com/search'].includes(url),
  )
  if (mode === 'cancel') {
    return new Promise((_, reject) =>
      signal.addEventListener(
        'abort',
        () => {
          aborted = true
          reject(signal.reason)
        },
        { once: true },
      ),
    )
  }
  if (mode === 'invalid')
    return Response.json({
      model: 'gateway-test',
      choices: [{ message: { content: '{"indices":[8]}' }, finish_reason: 'stop' }],
    })
  checks++
  await new Promise((resolve) => setTimeout(resolve, 400))
  if (reject) return new Response('', { status: 401 })
  return Response.json({ choices: [{ message: { content: 'OK' } }], results: [] })
}
const server = studio()
let browser
try {
  server.listen(1421, '127.0.0.1')
  await once(server, 'listening')
  browser = await chromium.launch({ channel: 'msedge' })
  const page = await browser.newPage({ viewport: { width: 1050, height: 700 } })
  page.setDefaultTimeout(12000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const remote = () => page.locator('.choice').filter({ hasText: 'Remoto' }).click()
  const active = () => page.getByText('Modelo listo', { exact: true }).waitFor()
  const dialogs = page.locator('dialog')
  const sw = page.getByRole('switch', { name: 'Tavily' })
  const errors = []
  page.on('pageerror', (err) => errors.push(err))
  await page.goto('http://127.0.0.1:1421')
  await page.getByLabel('Recordar mi elección').check()
  await remote()
  await button('Cancelar').click()
  await remote()
  assert.equal(await page.getByLabel(/Tiempo de espera/).inputValue(), '120')
  await page.getByLabel('URL base').fill('https://test.invalid/v1')
  await page.getByLabel('Model ID').fill('guitar-test')
  await page.getByLabel('API Key').fill(crypto.randomUUID())
  await button('Guardar y conectar').click()
  await button('Conectando…').waitFor()
  await page.getByRole('alert').waitFor()
  assert.equal(await dialogs.count(), 1)
  reject = false
  await button('Guardar y conectar').click()
  await active()
  assert.equal(await dialogs.count(), 0)
  assert.equal(await page.locator('input[type=password]').count(), 0)
  await button('Configurar Remoto').click()
  assert.equal(await page.getByLabel('Model ID').inputValue(), 'guitar-test')
  assert.equal(await page.getByLabel('API Key').inputValue(), '')
  await page.getByLabel('Model ID').fill('failed-edit')
  reject = true
  await button('Guardar y conectar').click()
  await page.getByRole('alert').waitFor()
  await button('Cancelar').click()
  await button('Cambiar modelo').click()
  await remote()
  await page.getByRole('alert').waitFor()
  await page.locator('dialog').getByLabel('Configurar Remoto').click()
  assert.equal(await page.getByLabel('Model ID').inputValue(), 'guitar-test')
  await button('Cancelar').click()
  reject = false
  await remote()
  await dialogs.waitFor({ state: 'detached' })
  await page.reload()
  await active()
  assert.equal(await dialogs.count(), 0)
  assert.equal(checks, 6)
  await page.getByLabel('Idea musical', { exact: true }).fill('riff')
  mode = 'cancel'
  await button('Generar fragmento').click()
  await page.getByText('Generando con Remoto · 1 s', { exact: true }).waitFor()
  await button('Cancelar generación').click()
  await page.getByText(/Generación cancelada/).waitFor()
  mode = 'invalid'
  await button('Generar fragmento').click()
  await page.getByText(/JSON musical incompatible/).waitFor()
  assert.equal(aborted, true)
  await button('Experimental').click()
  await page.getByText('Diagnóstico de la solicitud rechazada').click()
  assert.match(await page.locator('.gen-result pre').innerText(), /gateway-test/)
  await button('Creativo').click()
  mode = ''
  await sw.click()
  await page.getByLabel('API Key').fill(crypto.randomUUID())
  await button('Guardar y conectar').click()
  await dialogs.waitFor({ state: 'detached' })
  assert.equal(await sw.getAttribute('aria-checked'), 'true')
  await sw.click()
  await page.locator('[role=switch][aria-checked=false]').waitFor()
  await sw.click()
  await page.locator('[role=switch][aria-checked=true]').waitFor()
  assert.equal(await dialogs.count(), 0)
  await button('Configurar Tavily').click()
  assert.equal(await page.getByLabel('URL base').count(), 0)
  await page.keyboard.press('Escape')
  await button('Experimental').click()
  assert.equal(await page.locator('input[type=password]').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Connections OK', checks)
} finally {
  await browser?.close()
  server.close()
  await rm(profile, { recursive: true, force: true })
}
