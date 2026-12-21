// Opt-in. Dedicated preview backend only. The open flag launches the installed TuxGuitar.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
if (process.env.STUDIO_ENGINE_TEST !== '1') throw Error('Requiere STUDIO_ENGINE_TEST=1')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(105000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  await page.goto('http://127.0.0.1:1421')
  await page.getByRole('button', { name: /Hybrid/ }).click()
  await page.getByText('Modelo listo', { exact: true }).waitFor()
  const title = 'Estudio ' + crypto.randomUUID().slice(0, 8)
  await page.getByLabel('Título', { exact: true }).fill('Riff · Melodía · ' + title)
  await page
    .getByLabel('Idea musical', { exact: true })
    .fill(
      'Generá un riff cromático con groove y pedal grave de cuatro compases a 147 BPM sin palm mute',
    )
  await button('Experimental').click()
  await page.locator('.gen-panel select').first().selectOption('C · Híbrida')
  await page.getByText('Investigación musical', { exact: true }).click()
  await page.getByLabel(/Clasificar con embeddings/).check()
  await page.getByLabel(/Interpretar y evaluar/).check()
  const pending = page.waitForResponse((r) => r.url().endsWith('/generate'))
  await button('Proponer').click()
  const { fragment, trace, error } = await (await pending).json()
  assert.ok(fragment, error)
  assert.equal(fragment.title, title)
  assert.equal(fragment.bars.length, 4)
  assert.ok(
    fragment.bars.every(
      (b) => b.bpm === 147 && b.beats.every((x) => x.notes.every((n) => !n.palmMute)),
    ),
  )
  assert.equal(trace.flow.ranking.routes.length, 7)
  assert.ok(trace.flow.intent && trace.flow.plan && trace.model)
  console.log(
    title,
    trace.flow.totalMs,
    trace.flow.semanticWithSwitchMs,
    trace.flow.ranking.suggestion,
    trace.flow.intent.data,
    trace.flow.plan.data,
  )
  page.once('dialog', (d) => d.accept())
  await button('Llevar al editor').click()
  await button('Exportar y abrir').waitFor()
  if (process.env.STUDIO_EXPORT_TEST === '1') {
    const opening = process.argv.includes('--open')
    await button(opening ? 'Exportar y abrir' : 'Exportar solamente').click()
    await page
      .getByText(opening ? /Solicitud de apertura enviada/ : /GP5 guardado en/)
      .waitFor({ timeout: 30000 })
    const file = await page.locator('.exported span').innerText()
    assert.ok(file.endsWith(title + '.gp5'))
    console.log(file)
    await button('Exportar GP5').click()
    await button('Exportar solamente').click()
    await button('Sobrescribir').waitFor()
  }
  await button('Seguir editando').click()
  assert.deepEqual(errors, [])
  console.log('OK')
} finally {
  await browser.close()
}
