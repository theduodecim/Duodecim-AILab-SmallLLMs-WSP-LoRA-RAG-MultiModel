// Run only with Studio already serving Hybrid in text mode. No engine replacement.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { status } from './inference.mjs'
import { validate } from './music.mjs'

if (process.env.STUDIO_ENGINE_TEST !== '1') throw Error('Requiere STUDIO_ENGINE_TEST=1')
const active = await status()
assert.ok(active.model === 'hybrid' && !active.embeddings, 'Elegí Hybrid en modo texto.')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(30000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err))
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (target === this.context.destination) {
        window.monitor = this.context.createAnalyser()
        connect.call(this, window.monitor)
      }
      return connect.call(this, target, ...args)
    }
  })
  await page.goto(process.argv.includes('--preview') ? 'http://127.0.0.1:1421' : 'http://127.0.0.1:1420')
  await page.getByRole('button', { name: /Hybrid/ }).click()
  await page.getByText('Modelo listo', { exact: true }).waitFor()
  const frets = () =>
    page.locator('td input').evaluateAll((nodes) =>
      nodes
        .map((x) => x.value)
        .filter(Boolean)
        .map(Number),
    )
  const before = await frets()
  assert.deepEqual(before, [0, 0, 3, 0, 5, 0, 6, 5])
  const prompt =
    'Generá un riff de metal moderno de cuatro compases para guitarra de siete cuerdas en Si menor a 150 BPM.'
  await page.getByLabel('Idea musical', { exact: true }).fill(prompt)
  assert.equal(await button('Consultar modelo').count(), 0)
  const reply = page.waitForResponse((r) => r.url().endsWith('/generate'))
  await button('Generar fragmento').click()
  const result = await (await reply).json()
  assert.ok(result.fragment, result.error)
  const { fragment, trace } = result
  validate(fragment)
  assert.equal(trace.model.id, active.id)
  assert.ok(trace.model.prompt.includes(prompt))
  assert.equal(trace.options.strategy, 'C · Híbrida')
  assert.equal(fragment.bars.length, 4)
  await page.getByText('COMPÁS 1 / 4', { exact: true }).waitFor()
  assert.equal(await button('Llevar al editor').count(), 0)
  const notes = []
  for (const [index, bar] of fragment.bars.entries()) {
    assert.equal(bar.bpm, 150)
    await page.locator('.measures button').nth(index).click()
    const actual = await frets()
    assert.deepEqual(
      actual,
      bar.beats.flatMap((b) => b.notes.map((n) => n.fret)),
    )
    notes.push(actual)
  }
  assert.notDeepEqual(notes[0], before)
  await page.locator('.measures button').first().click()
  await button('Reproducir').click()
  const peaks = []
  for (let i = 1; i <= 4; i++) {
    await page.getByText('COMPÁS ' + i + ' / 4', { exact: true }).waitFor()
    await page.locator('th.sounding').waitFor()
    const signal = await page.waitForFunction(
      () => {
        const a = new Float32Array(2048)
        window.monitor?.getFloatTimeDomainData(a)
        const peak = Math.max(...a.map(Math.abs))
        return peak > 0.001 ? peak : false
      },
      undefined,
      { timeout: 1250 },
    )
    peaks.push(await signal.jsonValue())
  }
  await button('Reproducir').waitFor()
  console.log(
    JSON.stringify({
      prompt,
      model: trace.model.id,
      strategy: trace.options.strategy,
      seed: trace.options.seed,
      before,
      notes,
      peaks,
    }),
  )
  if (process.env.STUDIO_EXPORT_TEST === '1') {
    await button('Exportar GP5').click()
    await button('Confirmar').click()
    await page.getByText(/GP5 guardado/).waitFor()
    console.log(await page.getByText(/GP5 guardado/).textContent())
  }
  const cell = page.getByLabel('Cuerda 7 · Traste 1', { exact: true })
  await cell.fill('14')
  assert.equal(await cell.inputValue(), '14')
  page.once('dialog', (d) => d.accept())
  await button('Recuperar anterior').click()
  await page.getByText('COMPÁS 1 / 1', { exact: true }).waitFor()
  assert.deepEqual(await frets(), before)
  await button('Experimental').click()
  await button('Consultar modelo').waitFor()
  await button('Creativo').click()
  assert.equal(await button('Consultar modelo').count(), 0)
  // An invalid request must preserve the recovered original without another inference.
  await page.getByLabel('Idea musical', { exact: true }).fill('Generá un riff de 17 compases')
  await button('Generar fragmento').click()
  await page.getByRole('alert').waitFor()
  assert.deepEqual(await frets(), before)
  assert.deepEqual(errors, [])
  console.log('Hybrid → 4 bars → audio → edit → restore OK')
} finally {
  await browser.close()
}
