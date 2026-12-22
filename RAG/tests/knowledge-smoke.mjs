// Run with --preview and a prebuilt index. Uses a fresh browser profile.
import { createRequire } from 'node:module'
const { chromium } = createRequire(new URL('../../apps/duodecim-studio/package.json', import.meta.url))('playwright-core')
import { studio } from '../../apps/duodecim-studio/server.mjs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
if (!process.argv.includes('--preview')) throw Error('Se requiere --preview')
const server = studio().listen(1421, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  const button = (name) => page.getByRole('button', { name, exact: true })
  page.on('pageerror',e=>console.log(e.name))
  page.on('response',r=>{if(!r.ok())console.log(r.status(),r.url())})
  await page.goto('http://127.0.0.1:1421')
  await page.getByRole('button', { name: /Sin IA/ }).click()
  await button('Musical RAG').click()
  await button('Musical Knowledge').click()
  await page.getByText(/fragmentos con vector/).waitFor({timeout:60000})
  await page.getByLabel('Buscar música').fill('palm mute')
  await page
    .getByText(/coincidencias locales/)
    .filter({ hasText: /^[1-9]/ })
    .waitFor()
  await button('Probar recuperación').click()
  await page.getByText('Ver datos de recuperación').click({ timeout: 60000 })
  await page
    .locator('.knowledge pre')
    .filter({ hasText: /"semanticAvailable": true/ })
    .waitFor({ timeout: 60000 })
  await button('Home').click()
  assert.equal(await button('Musical RAG').getAttribute('aria-pressed'), 'true')
  console.log('Home, catálogo, recuperación, estado OK')
} finally {
  await browser.close()
  server.close()
}
