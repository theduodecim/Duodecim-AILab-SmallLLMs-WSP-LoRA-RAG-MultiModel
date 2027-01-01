(() => {
  const ORIGINAL = 'Configuración original de OpenDots'
  const $ = (id) => document.getElementById(id)
  const panel = $('models-panel')
  const status = $('profile-status')
  const probeStatus = $('model-probe')
  const templates = {
    nvidia: ['NVIDIA NIM', 'https://integrate.api.nvidia.com/v1', '', ''],
    remote: ['Proveedor remoto', '', '', ''],
    local: ['Servidor local', '', 'local', ''],
    llama: ['llama.cpp', 'http://127.0.0.1:8080/v1', 'local', ''],
    hybrid: ['Duodecim Hybrid', 'http://127.0.0.1:8093/v1', '', ''],
    laya: ['Hybrid + Laya Open', 'http://127.0.0.1:8092/v1', '', 'duodecim-hybrid-laya'],
  }
  const messages = {
    available: 'Disponible. Catálogo recibido.',
    inference_ok: 'Disponible. El modelo devolvió una respuesta de chat.',
    no_catalog: 'El proveedor respondió. El catálogo no está disponible. Podés ingresar el Model ID manualmente.',
    empty_catalog: 'El proveedor respondió con un catálogo vacío. Podés ingresar el Model ID manualmente.',
    model_missing: 'Modelo no disponible en la respuesta del proveedor. Revisá el Model ID.',
    redirect: 'Redirección rechazada. Configurá directamente la URL final del proveedor.',
    auth: 'Error de autenticación. Revisá la clave y los permisos.',
    timeout: 'Timeout. Se agotó el tiempo de espera.',
    http: 'Error HTTP del proveedor.',
    connection: 'No se pudo conectar. Revisá la URL, el certificado y el estado del servidor.',
    invalid: 'La respuesta no incluyó una finalización de chat válida.',
    too_large: 'La respuesta del proveedor supera el tamaño admitido.',
  }

  let state
  let selected = null
  let initialized = false
  let dirty = false
  let busy = false
  let loading
  let profileButtons = new Map()
  let launchOptions

  const draft = () => ({
    id: selected,
    name: $('model-name').value,
    baseUrl: $('model-url').value,
    apiKey: $('model-key').value,
    model: $('model-id').value,
  })

  function description(choice) {
    if (!choice) return 'Ningún perfil confirmado'
    return choice.kind === 'original' ? ORIGINAL : choice.profile.name + ' · ' + choice.profile.model
  }

  function controls() {
    const disabled = busy || !state || state.changing
    const canApply = !disabled && !launchOptions?.services && view.saved && !['checking', 'building', 'starting', 'recovering', 'stopping', 'external'].includes(state.phase)
    const fields = draft()
    $('model-fields').disabled = disabled
    $('profile-new').disabled = disabled
    $('profile-delete').disabled = disabled || state?.startup.profile?.id === selected
    $('profile-delete').hidden = selected === null
    $('profile-save').disabled = disabled || !fields.name.trim() || !fields.baseUrl.trim() ||
      !fields.model.trim() || (selected === null && !fields.apiKey)
    $('profile-apply').disabled = !canApply || selected === null || dirty
    $('profile-original').disabled = !canApply || (state.startup.kind === 'original' && state.applied?.kind === 'original')
    $('profile-previous').disabled = !canApply
    $('profile-previous').hidden = !state?.previous
    $('model-list').disabled = disabled || !fields.baseUrl.trim() || (selected === null && !fields.apiKey)
    $('model-test').disabled = $('model-list').disabled || !fields.model.trim()
    for (const [id, button] of profileButtons) {
      button.disabled = disabled
      button.setAttribute('aria-pressed', String(id === selected))
    }
    if (busy) return
    if (dirty && selected !== null) {
      status.textContent = 'Guardá los cambios antes de aplicar.'
      status.dataset.state = 'pending'
    }
  }

  function clearProbe() {
    $('catalog-label').hidden = true
    $('model-catalog').replaceChildren()
    probeStatus.textContent = 'Sin comprobar.'
    delete probeStatus.dataset.state
  }

  function edit(id) {
    const profile = state?.profiles.find((entry) => entry.id === id)
    selected = profile?.id ?? null
    const labels = { 'model-name': profile?.name, 'model-url': profile?.baseUrl, 'model-id': profile?.model }
    for (const [field, value] of Object.entries(labels)) $(field).value = value ?? ''
    $('model-key').value = ''
    $('model-key').placeholder = profile ? 'Clave guardada' : ''
    $('profile-title').textContent = profile ? 'Editar perfil' : 'Nuevo perfil'
    $('model-template').value = ''
    $('template-label').hidden = Boolean(profile)
    status.textContent = ''
    delete status.dataset.state
    dirty = false
    clearProbe()
    controls()
  }

  function renderProfiles() {
    profileButtons = new Map()
    const items = state.profiles.map((profile) => {
      const item = document.createElement('li')
      const button = document.createElement('button')
      const name = document.createElement('strong')
      const model = document.createElement('small')
      button.type = 'button'
      name.textContent = profile.name
      model.textContent = profile.model
      button.append(name, model)
      if (state.applied?.profile?.id === profile.id) {
        const mark = document.createElement('span')
        mark.textContent = state.applied.profile.revision === profile.revision ? 'Activo' : 'Reinicio necesario'
        mark.className = 'profile-mark'
        button.append(mark)
      }
      button.addEventListener('click', () => edit(profile.id))
      profileButtons.set(profile.id, button)
      item.append(button)
      return item
    })
    if (!items.length) {
      const empty = document.createElement('li')
      empty.className = 'model-empty'
      empty.textContent = 'Todavía no hay perfiles.'
      items.push(empty)
    }
    $('profiles-list').replaceChildren(...items)
  }

  async function refreshProfiles(force = false) {
    if ((busy && !force) || panel.hidden) return
    if (loading) {
      if (force) {
        await loading.catch(() => {})
        return refreshProfiles(true)
      }
      return
    }
    loading = invoke('model_profiles')
    try {
      const next = await loading
      const listChanged = !state || JSON.stringify([state.profiles, state.applied])
        !== JSON.stringify([next.profiles, next.applied])
      state = next
      $('model-startup').textContent = launchOptions?.services
        ? 'Hybrid + Laya Open · administrado' : description(state.startup)
      $('model-applied').textContent = state.managedInference ? 'Hybrid + Laya Open · disponible'
        : state.applied ? description(state.applied)
        : state.phase === 'external' ? 'Instancia externa · perfil sin verificar' : 'Ningún perfil confirmado'
      if (listChanged) renderProfiles()
      if (!initialized) {
        initialized = true
        edit(state.startup.profile?.id ?? null)
      }
      controls()
    } catch (error) {
      state = null
      status.textContent = errorText(error)
      status.dataset.state = 'error'
      controls()
    } finally {
      loading = undefined
    }
  }

  function errorText(error) {
    return typeof error === 'string' ? error : 'No se pudo completar la operación.'
  }

  async function action(work) {
    busy = true
    status.textContent = ''
    delete status.dataset.state
    controls()
    if (loading) await loading.catch(() => {})
    try {
      await work()
    } catch (error) {
      status.textContent = errorText(error)
      status.dataset.state = 'error'
    } finally {
      busy = false
      await refreshProfiles(true)
      controls()
    }
  }

  function confirm(title, detail, button, work) {
    const dialog = $('model-confirm')
    $('confirm-title').textContent = title
    $('confirm-detail').textContent = detail
    $('confirm-proceed').textContent = button
    $('confirm-cancel').onclick = () => dialog.close()
    $('confirm-proceed').onclick = () => {
      dialog.close()
      action(work)
    }
    dialog.showModal()
    $('confirm-cancel').focus()
  }

  function apply(destination) {
    const owned = state.phase === 'owned'
    const work = async () => {
      status.textContent = owned ? 'Reiniciando el servidor propio…' : 'Iniciando OpenDots…'
      await invoke('apply_model_profile', {
        destination, confirmed: owned, buildAllowed: $('build-allowed').checked,
      })
      status.textContent = 'Perfil aplicado. OpenDots está disponible.'
      status.dataset.state = 'ok'
    }
    if (owned) {
      confirm('Reiniciar OpenDots', 'El reinicio puede interrumpir conversaciones o tareas en curso. Guardá tu trabajo antes de continuar.', 'Reiniciar y aplicar', work)
    } else {
      action(work)
    }
  }

  async function probe(inference) {
    const input = draft()
    probeStatus.textContent = 'Comprobando conexión…'
    probeStatus.dataset.state = 'pending'
    try {
      const result = await invoke('probe_model_profile', { draft: input, inference })
      const details = [
        result.httpStatus ? 'HTTP ' + result.httpStatus : '',
        result.latencyMs + ' ms',
      ].filter(Boolean)
      probeStatus.textContent = messages[result.state] + ' ' + details.join(' · ')
      if (!inference && result.models.length) probeStatus.textContent += ' · ' + result.models.length + ' en el selector'
      probeStatus.dataset.state = ['available', 'inference_ok'].includes(result.state) ? 'ok'
        : ['no_catalog', 'empty_catalog', 'model_missing'].includes(result.state) ? 'pending' : 'error'
      if (!inference) {
        const name = new Option('Elegí un modelo del catálogo', '')
        $('model-catalog').replaceChildren(name, ...result.models.map((id) => new Option(id, id)))
        $('catalog-label').hidden = !result.models.length
      }
    } catch (error) {
      probeStatus.textContent = errorText(error)
      probeStatus.dataset.state = 'error'
    }
  }

  function switchPanel(selectedPanel) {
    const showModels = selectedPanel === 'models'
    panel.hidden = !showModels
    $('setup-panel').hidden = selectedPanel !== 'setup'
    $('desktop-panel').hidden = selectedPanel !== 'desktop'
    for (const id of ['setup', 'models', 'desktop']) {
      const current = id === selectedPanel
      if (current) $('tab-' + id).setAttribute('aria-current', 'page')
      else $('tab-' + id).removeAttribute('aria-current')
    }
    if (showModels) {
      if (!launchOptions) void loadLaunchOptions()
      void refreshProfiles()
    }
    document.dispatchEvent(new CustomEvent('settings-tab', { detail: selectedPanel }))
  }

  async function loadLaunchOptions() {
    try {
      launchOptions = await invoke('launch_preferences')
      $('conversation-mode').value = $('conversation-mode').disabled || launchOptions.localThreads ? 'local' : 'intelligence'
      $('openbot-mode').value = launchOptions.localOpenbot ? 'local' : 'external'
      $('managed-inference').checked = Boolean(launchOptions.services)
      $('service-paths').hidden = !launchOptions.services
      $('artifact-root').value = launchOptions.services?.artifactRoot ?? ''
      $('gateway-root').value = launchOptions.services?.gatewayRoot ?? ''
      await refreshProfiles(true)
    } catch (error) {
      $('launch-options-status').textContent = errorText(error)
    }
  }

  $('managed-inference').addEventListener('change', () => {
    $('service-paths').hidden = !$('managed-inference').checked
  })
  $('save-launch-options').addEventListener('click', async () => {
    const button = $('save-launch-options')
    const feedback = $('launch-options-status')
    button.disabled = true
    try {
      const services = $('managed-inference').checked ? {
        artifactRoot: $('artifact-root').value.trim(),
        gatewayRoot: $('gateway-root').value.trim() || null,
      } : null
      await invoke('save_launch_preferences', {
        preferences: { localOpenbot: $('openbot-mode').value === 'local', localThreads: $('conversation-mode').disabled ? launchOptions.localThreads : $('conversation-mode').value === 'local', services },
      })
      await loadLaunchOptions()
      feedback.textContent = 'Guardado. Se aplica al próximo arranque de OpenDots.'
    } catch (error) {
      feedback.textContent = errorText(error)
    } finally {
      button.disabled = false
    }
  })

  for (const id of ['setup', 'models', 'desktop']) {
    $('tab-' + id).addEventListener('click', () => switchPanel(id))
  }
  $('profile-new').addEventListener('click', () => edit(null))
  $('profile-save').addEventListener('click', () => action(async () => {
    const id = await invoke('save_model_profile', { draft: draft() })
    await refreshProfiles(true)
    edit(id)
    status.textContent = state?.applied?.profile?.id === id
      && state.applied.profile.revision !== state.profiles.find((entry) => entry.id === id)?.revision
      ? 'Perfil guardado. Reinicio necesario para aplicar los cambios.' : 'Perfil guardado.'
  }))
  $('profile-delete').addEventListener('click', () => {
    const id = selected
    confirm('Eliminar perfil', 'Se eliminarán el perfil guardado y su clave protegida.', 'Eliminar perfil', async () => {
      await invoke('delete_model_profile', { id })
      await refreshProfiles(true)
      edit(null)
      status.textContent = 'Perfil eliminado.'
    })
  })
  $('profile-apply').addEventListener('click', () => apply({ kind: 'profile', id: selected }))
  $('profile-original').addEventListener('click', () => apply({ kind: 'original' }))
  $('profile-previous').addEventListener('click', () => apply({ kind: 'previous' }))
  $('model-list').addEventListener('click', () => action(() => probe(false)))
  $('model-test').addEventListener('click', () => action(() => probe(true)))
  $('model-template').addEventListener('change', () => {
    const template = templates[$('model-template').value]
    if (template) {
      for (const [index, id] of ['model-name', 'model-url', 'model-key', 'model-id'].entries()) {
        $(id).value = template[index]
      }
    }
    dirty = true
    clearProbe()
    controls()
  })
  $('model-catalog').addEventListener('change', () => {
    if (!$('model-catalog').value) return
    $('model-id').value = $('model-catalog').value
    dirty = true
    controls()
  })
  for (const id of ['model-name', 'model-url', 'model-key', 'model-id']) {
    $(id).addEventListener('input', () => {
      dirty = true
      if (id !== 'model-name') clearProbe()
      controls()
    })
  }
  document.addEventListener('installation-state', () => { if (!panel.hidden) controls() })
  setInterval(() => refreshProfiles(), 1200)
})()
