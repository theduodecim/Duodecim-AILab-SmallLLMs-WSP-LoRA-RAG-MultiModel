import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const fret = page.getByLabel('Traste 1')
  const origin = 'http://127.0.0.1:1420'
  await page.goto(origin)
  await fret.fill('7')
  await button('Guardar *').click()
  await page.getByText(/Versión guardada/).waitFor()
  await page.reload()
  await button('First Contact').click()
  assert.equal(await fret.inputValue(), '0')
  await page.locator('.entry .item').click()
  assert.equal(await fret.inputValue(), '7')
  await page.getByLabel('Cuerdas').selectOption('6')
  await page.getByLabel('Afinación').selectOption('Drop D')
  await page.getByLabel('Compás').selectOption('3/4')
  assert.equal(await page.locator('td input').count(), 6)
  page.once('dialog', (dialog) => dialog.dismiss())
  await button('Exportar GP5').click()
  await button('Experimental').click()
  if (process.env.STUDIO_EXPORT_TEST === '1') {
    await button('Inspeccionar TuxGuitar MCP').click()
    await page.getByText(/descubiertas/).waitFor()
    page.once('dialog', (dialog) => dialog.accept())
    await button('Exportar GP5').click()
    await page.getByText(/GP5 guardado/).waitFor()
    console.log(await page.getByRole('status').textContent())
  }
  assert.equal(
    (await page.request.post(origin + '/export', { data: { confirmed: true } })).status(),
    403,
  )
  assert.deepEqual(errors, [])
  console.log('Music Lab OK')
} finally {
  await browser.close()
}
