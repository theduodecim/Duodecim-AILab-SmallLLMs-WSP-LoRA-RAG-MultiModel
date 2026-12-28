const detail = document.getElementById('startup-status')
const progress = document.getElementById('startup-progress')
const settings = document.getElementById('settings')
const retry = document.getElementById('retry')
let timer
let buildRequired = false

function showError(error) {
  detail.textContent = typeof error === 'string' ? error : 'No se pudo consultar el estado de OpenDots.'
  progress.hidden = true
  retry.hidden = false
}

async function update() {
  clearTimeout(timer)
  const current = await invoke('launch_status')
  const failed = current.view_error || ['error', 'needs_build', 'idle'].includes(current.phase)
  const opening = !current.view_error && ['owned', 'external'].includes(current.phase)
  const text = opening ? 'Abriendo la interfaz de OpenDots…' : current.detail
  if (detail.textContent !== text) detail.textContent = text
  progress.hidden = failed
  retry.hidden = !failed
  buildRequired = current.phase === 'needs_build'
  retry.textContent = buildRequired ? 'Compilar e iniciar' : 'Reintentar'
  if (!failed) timer = setTimeout(() => update().catch(showError), 500)
}

retry.addEventListener('click', async () => {
  retry.disabled = true
  try {
    await invoke('retry_server', { buildAllowed: buildRequired })
    await update()
  } catch (error) {
    showError(error)
  } finally {
    retry.disabled = false
  }
})
settings.addEventListener('click', () => invoke('show_settings').catch(showError))
update().catch(showError)
