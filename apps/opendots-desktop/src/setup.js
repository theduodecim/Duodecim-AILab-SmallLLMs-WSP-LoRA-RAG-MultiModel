const { invoke } = window.__TAURI__.core
const get = (id) => document.getElementById(id)
const choose = get('choose')
const refresh = get('refresh')
const chooseNode = get('choose-node')
const autoNode = get('auto-node')
const save = get('save')
const status = get('status')
const labels = { ready: 'Detectado', check: 'Revisar', missing: 'Falta' }

let view = { report: null, saved: false, warning: null }
let busy = false

function buttons() {
  choose.disabled = busy
  refresh.disabled = busy
  chooseNode.disabled = busy
  autoNode.disabled = busy
  save.disabled = busy || !view.report?.recognized || view.saved
}

function render() {
  const report = view.report
  get('path').textContent = report?.path ?? 'Sin carpeta seleccionada'
  get('diagnostics').hidden = !report
  get('node-options').hidden = !report?.recognized
  autoNode.hidden = !report?.nodeOverride
  const checks = (report?.checks ?? []).map((check) => {
    const row = document.createElement('li')
    const title = document.createElement('strong')
    title.textContent = check.label
    const label = document.createElement('span')
    label.classList.add('tag', check.status)
    label.textContent = labels[check.status]
    const detail = document.createElement('p')
    detail.textContent = check.detail
    row.append(title, label, detail)
    return row
  })
  get('checks').replaceChildren(...checks)
  status.textContent = view.warning ?? (view.saved ? 'Instalación guardada.' : '')
  buttons()
}

async function update(action) {
  busy = true
  status.textContent = 'Comprobando la instalación…'
  buttons()
  try {
    if (!action || await action()) view = await invoke('inspect_setup')
    render()
  } catch (error) {
    status.textContent = typeof error === 'string' ? error : 'No se pudo completar la operación.'
  } finally {
    busy = false
    buttons()
  }
}

choose.addEventListener('click', () => update(() => invoke('choose_installation')))
refresh.addEventListener('click', () => update())
chooseNode.addEventListener('click', () => update(() => invoke('choose_node')))
autoNode.addEventListener('click', () => update(async () => {
  await invoke('use_automatic_node')
  return true
}))
save.addEventListener('click', () => update(async () => {
  await invoke('save_setup')
  return true
}))
update()
