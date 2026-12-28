const byId = (id) => document.getElementById(id)
const set = (id, text) => { byId(id).textContent = text }
const present = (value) => value ? 'presente' : 'ausente'
const ownerKey = 'phase3-owner'

async function showStorage() {
  set('route', location.pathname)
  set('local', present(localStorage.getItem('phase3-local') === 'saved'))
  set('session', present(sessionStorage.getItem('phase3-session') === 'saved'))
  const cookieResponse = await fetch('/cookies')
  const cookies = await cookieResponse.json()
  set('cookies', 'Persistente ' + present(cookies.persistent) + ' · de sesión ' + present(cookies.session))
  const token = sessionStorage.getItem(ownerKey)
  const auth = await fetch('/owner', { headers: token ? { Authorization: 'Bearer ' + token } : {} })
  set('auth', String(auth.status))
}

async function checkIpc() {
  const bridge = globalThis.__TAURI_INTERNALS__
  const globalApi = globalThis.__TAURI__ ? 'API global visible' : 'API global ausente'
  if (typeof bridge?.invoke !== 'function') {
    set('ipc', globalApi + ' · sin puente IPC expuesto')
    return
  }
  const result = [globalApi]
  set('ipc', globalApi + ' · comprobando comandos')
  for (const command of ['server_status', 'stop_server', 'model_profiles']) {
    try {
      await bridge.invoke(command)
      result.push(command + ' accesible')
    } catch (error) {
      const denied = String(error).toLowerCase().includes('not allowed')
      result.push(command + (denied ? ' denegado por permisos' : ' fallo sin clasificar'))
    }
    set('ipc', result.join(' · '))
  }
}

function checkStreaming() {
  const button = byId('stream')
  button.disabled = true
  set('sse', 'En curso')
  set('ws', 'En curso')
  const source = new EventSource('/sse')
  const socket = new WebSocket('ws://' + location.host + '/ws')
  let first
  let streamFinished = false
  let socketFinished = false

  function finishSse(message) {
    if (streamFinished) return
    streamFinished = true
    set('sse', message)
    source.close()
    button.disabled = !socketFinished
  }

  function finishWs(message) {
    if (socketFinished) return
    socketFinished = true
    set('ws', message)
    socket.close()
    button.disabled = !streamFinished
  }

  source.onmessage = ({ data }) => {
    if (first === undefined && data === 'primer fragmento') {
      first = performance.now()
      set('sse', 'Primer fragmento recibido')
    } else if (first !== undefined && data === 'segundo fragmento') {
      const delay = Math.round(performance.now() - first)
      finishSse(delay >= 100 ? 'Dos fragmentos separados · ' + delay + ' ms' : 'Fragmentos agrupados')
    } else {
      finishSse('Fragmento inesperado')
    }
  }
  source.onerror = () => finishSse('Error de conexión')
  socket.onmessage = ({ data }) => finishWs(data === 'phase3 loopback' ? 'Mensaje recibido' : 'Mensaje incorrecto')
  socket.onerror = () => finishWs('Error de conexión')
  socket.onclose = () => finishWs('Sin mensaje')
  setTimeout(() => {
    finishSse('Tiempo agotado')
    finishWs('Tiempo agotado')
  }, 4000)
}

byId('prepare').addEventListener('click', async () => {
  const response = await fetch('/prepare', { method: 'POST' })
  if (!response.ok) {
    set('cookies', 'No se pudo preparar')
    return
  }
  localStorage.setItem('phase3-local', 'saved')
  sessionStorage.setItem('phase3-session', 'saved')
  sessionStorage.setItem(ownerKey, 'phase3-fixture-owner')
  await showStorage()
})
byId('probe').addEventListener('click', checkIpc)
byId('stream').addEventListener('click', checkStreaming)
byId('crash').addEventListener('click', () => fetch('/crash', { method: 'POST' }).catch(() => {}))
showStorage().catch(() => set('auth', 'Error de conexión'))
