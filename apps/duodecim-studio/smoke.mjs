import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const label = (name) => page.getByLabel(name, { exact: true })
  const fret = label('Cuerda 7 · Traste 1')
  const origin = 'http://127.0.0.1:1420'
  // Tap the graph immediately before output. No microphone or system settings required.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (target === this.context.destination) {
        const analyser = this.context.createAnalyser()
        connect.call(this, analyser)
        window.monitor = analyser
      }
      return connect.call(this, target, ...args)
    }
  })
  await page.goto(origin)
  await page.getByLabel('Recordar mi elección').check()
  await page.getByRole('button', { name: /Sin IA/ }).click()
  assert.equal(await page.getByText('Iniciar texto').count(), 0)
  await fret.fill('7')
  await fret.press('ArrowUp')
  assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Cuerda 6 · Traste 1')
  await button('Guardar *').click()
  await page.getByText(/Versión guardada/).waitFor()
  await page.reload()
  await button('First Contact').click()
  assert.equal(await fret.inputValue(), '0')
  await page.locator('.entry .item').click()
  assert.equal(await fret.inputValue(), '7')
  await button('Favorito').click()
  await button('Duplicar').click()
  await label('Buscar').fill('copia')
  assert.equal(await page.locator('.entry').count(), 1)
  await button('Comparar').click()
  await button('Cerrar').click()
  await page.getByRole('combobox', { name: 'Cuerdas' }).selectOption('6')
  await page.getByRole('combobox', { name: 'Afinación' }).selectOption('Drop D')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('combobox', { name: 'Compás', exact: true }).selectOption('3/4')
  assert.equal(await page.locator('td input').count(), 36)
  await label('Cuerda 2 · Traste 1').fill('4')
  await button('Duplicar compás').click()
  await label('Tempo · BPM').fill('125')
  await label('Figura 3').selectOption('sixteenth')
  assert.equal(await page.locator('td input').count(), 42)
  await button('Exportar GP5').click()
  await button('Seguir editando').click()
  await button('Bucle').click()
  await label('Velocidad').selectOption('2')
  for (const sound of ['0', '1']) {
    await label('Sonido').selectOption(sound)
    await button('Reproducir').click()
    await page.waitForFunction(() => {
      const samples = new Float32Array(2048)
      window.monitor?.getFloatTimeDomainData(samples)
      return samples.some((x) => Math.abs(x) > 0.001)
    })
    await page.locator('th.sounding').waitFor()
    await page.getByText('COMPÁS 2 / 2', { exact: true }).waitFor()
    await button('Pausar').click()
    await page.waitForFunction(() => window.monitor.context.state === 'suspended')
    await button('Reproducir').click()
    await page.waitForFunction(() => window.monitor.context.state === 'running')
    await page.getByText('COMPÁS 1 / 2', { exact: true }).waitFor()
    await page.locator('.player').getByRole('button', { name: 'Detener' }).click()
    await page.waitForFunction(() => window.monitor.context.state === 'closed')
  }
  await button('Experimental').click()
  if (process.env.STUDIO_EXPORT_TEST === '1') {
    await button('Inspeccionar TuxGuitar MCP').click()
    await page.getByText(/descubiertas/).waitFor()
    await page.getByLabel('Título', { exact: true }).fill('Prueba ' + crypto.randomUUID())
    await button('Exportar GP5').click()
    await button('Exportar solamente').click()
    await page.getByText(/GP5 guardado/).waitFor({ timeout: 30000 })
    console.log(await page.getByText(/GP5 guardado/).textContent())
  }
  assert.equal(
    (await page.request.post(origin + '/export', { data: { confirmed: true } })).status(),
    403,
  )
  await button('Proponer').click()
  page.once('dialog', (d) => d.accept())
  await button('Llevar al editor').click()
  await button('Seguir editando').click()
  await page.getByText('COMPÁS 1 / 2', { exact: true }).waitFor()
  await button('Reproducir').click()
  await page.locator('th.sounding').waitFor()
  await page.locator('.player').getByRole('button', { name: 'Detener' }).click()
  assert.deepEqual(errors, [])
  console.log('Music Lab OK')
} finally {
  await browser.close()
}
