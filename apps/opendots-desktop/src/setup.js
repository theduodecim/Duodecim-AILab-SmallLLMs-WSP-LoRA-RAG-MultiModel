const get = (id) => document.getElementById(id)
const choose = get('choose')
const refresh = get('refresh')
const chooseNode = get('choose-node')
const autoNode = get('auto-node')
const save = get('save')
const status = get('status')
const startServer = get('start-server')
const stopServer = get('stop-server')
const useModel = get('use-model')
const modelFields = get('model-fields')
const serverStatus = get('server-status')
const labels = { ready: 'Detectado', check: 'Revisar', missing: 'Falta' }

let view = { report: null, saved: false, warning: null }
let busy = false
let server = { phase: 'idle', busy: false, events: [] }
let updatingServer = false
let serverTimer

function buttons() {
  choose.disabled = busy || server.busy || updatingServer
  refresh.disabled = busy
  chooseNode.disabled = busy || server.busy || updatingServer
  autoNode.disabled = busy || server.busy || updatingServer
  save.disabled = busy || server.busy || updatingServer || !view.report?.recognized || view.saved
  startServer.disabled = busy || updatingServer || server.busy || !view.saved || !view.report?.recognized
  startServer.hidden = server.busy
  stopServer.hidden = !server.busy
  stopServer.disabled = updatingServer || server.phase === 'stopping'
  stopServer.textContent = server.phase === 'owned' ? 'Detener' : 'Cancelar'
  get('build-allowed').disabled = server.busy
  useModel.disabled = server.busy
  modelFields.disabled = server.busy || !useModel.checked
}

function render() {
  const report = view.report
  get('path').textContent = report?.path ?? 'Sin carpeta seleccionada'
  get('diagnostics').hidden = !report
  get('server').hidden = !view.saved && !server.busy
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

async function refreshServer() {
  clearTimeout(serverTimer)
  server = await invoke('server_status')
  serverStatus.textContent = server.detail
  get('server').hidden = !view.saved && !server.busy
  get('server-log').hidden = !server.events.length
  const events = server.events.slice().reverse().map((message) => {
    const item = document.createElement('li')
    const divider = message.indexOf(' · ')
    const date = new Date(Number(message.slice(0, divider)) * 1000)
    item.textContent = date.toLocaleTimeString() + message.slice(divider)
    return item
  })
  get('server-events').replaceChildren(...events)
  buttons()
  if (server.busy) serverTimer = setTimeout(() => refreshServer().catch(showServerError), 700)
}

function showServerError(error) {
  serverStatus.textContent = typeof error === 'string' ? error : 'No se pudo consultar el supervisor.'
}

async function serverAction(command, parameters) {
  updatingServer = true
  buttons()
  try {
    await invoke(command, parameters)
    await refreshServer()
  } catch (error) {
    showServerError(error)
  } finally {
    updatingServer = false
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
  await invoke('start_server', { buildAllowed: false, model: null })
  return true
}))
useModel.addEventListener('change', buttons)
startServer.addEventListener('click', () => {
  const key = get('model-key')
  const model = useModel.checked ? {
    baseUrl: get('model-url').value,
    apiKey: key.value,
    model: get('model-id').value,
  } : null
  key.value = ''
  serverAction('start_server', { buildAllowed: get('build-allowed').checked, model })
})
stopServer.addEventListener('click', () => serverAction('stop_server'))
update()
refreshServer().catch(showServerError)
