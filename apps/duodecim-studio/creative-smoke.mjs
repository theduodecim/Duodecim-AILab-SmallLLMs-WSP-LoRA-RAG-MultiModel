// Opt-in, isolated Edge profile. Use an idle Studio instance and a free inference port.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

if (process.env.STUDIO_ENGINE_TEST !== '1') throw Error('Requiere STUDIO_ENGINE_TEST=1')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(60000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const ready = () => page.getByText('Modelo listo', { exact: true }).waitFor()
  await page.goto('http://127.0.0.1:1420')
  await page.getByLabel('Recordar mi elección').check()
  await page.getByRole('button', { name: /WSP V10/ }).click()
  await ready()
  await page.reload()
  await ready()
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(await page.getByText('Iniciar texto').count(), 0)
  await page
    .getByPlaceholder('Describí una idea para guitarra…')
    .fill('Proponé un riff en Si menor')
  await button('Generar fragmento').click()
  await button('Seguir editando').click()
  await page.getByText('COMPÁS 1 / 2', { exact: true }).waitFor()
  await button('Cambiar modelo').click()
  await page.getByRole('button', { name: /Hybrid/ }).click()
  await ready()
  await button('Experimental').click()
  await page.getByPlaceholder('Describí una idea para guitarra…').fill('Cambiar tempo a 160 bpm')
  await button('Consultar SMTR').click()
  await page.getByText('set_tempo', { exact: true }).waitFor()
  await button('Consultar modelo').click()
  await page.getByText(/hybrid · .* tok\/s/).waitFor()
  await button('Creativo').click()
  await button('Cambiar modelo').click()
  await page.getByRole('button', { name: /Sin IA/ }).click()
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Cambiar modelo"]').disabled,
  )
  assert.equal(await button('Consultar modelo').count(), 0)
  console.log('V10 → reload → applied C → Hybrid → SMTR → text → offline OK')
} finally {
  await browser.close()
}
