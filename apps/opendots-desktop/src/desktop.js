(() => {
  const $ = id => document.getElementById(id)
  const panel = $('desktop-panel')
  const feedback = $('desktop-feedback')
  const toggle = $('toggle-autostart')
  const status = {
    stopped: 'Detenido',
    starting: 'Iniciando',
    ready: 'Disponible',
    external: 'Externo',
    failed: 'Error',
  }
  let autostart
  let timer
  let loaded = false

  const errorText = error => typeof error === 'string' ? error : 'No se pudo completar la operación.'

  function showAutostart(value) {
    autostart = value
    const text = {
      disabled: 'Desactivado',
      enabled: 'Configurado para esta copia',
      different_executable: 'Configurado para otra ubicación del ejecutable',
    }
    $('autostart-status').textContent = text[value] ?? 'No se pudo consultar Windows'
    toggle.disabled = !value
    toggle.textContent = value === 'disabled' ? 'Activar inicio automático' : 'Desactivar inicio automático'
  }

  async function loadPreferences() {
    try {
      const view = await invoke('desktop_preferences')
      $('minimize-to-tray').checked = view.preferences.minimizeToTray
      $('keep-running-on-close').checked = view.preferences.keepRunningOnClose
      $('desktop-notifications').checked = view.preferences.notifications
      showAutostart(view.autostart)
      $('save-desktop').disabled = false
      loaded = true
    } catch (error) {
      feedback.textContent = errorText(error)
    }
  }

  async function refreshServices() {
    clearTimeout(timer)
    if (panel.hidden || document.hidden) return
    try {
      const current = await invoke('server_status')
      for (const name of ['opendots', 'hybrid', 'gateway']) {
        const label = current.phase === 'stopping' && current.services[name] !== 'stopped'
          ? 'Deteniendo' : status[current.services[name]]
        const element = $('svc-' + name)
        if (element.textContent !== label) element.textContent = label
      }
      const detail = $('desktop-service-detail')
      if (detail.textContent !== current.detail) detail.textContent = current.detail
    } catch (error) {
      $('desktop-service-detail').textContent = errorText(error)
    } finally {
      timer = setTimeout(refreshServices, 1200)
    }
  }

  $('save-desktop').disabled = true
  $('save-desktop').addEventListener('click', async () => {
    const button = $('save-desktop')
    button.disabled = true
    try {
      await invoke('save_desktop_preferences', { preferences: {
        minimizeToTray: $('minimize-to-tray').checked,
        keepRunningOnClose: $('keep-running-on-close').checked,
        notifications: $('desktop-notifications').checked,
      } })
      feedback.textContent = 'Preferencias guardadas.'
    } catch (error) {
      feedback.textContent = errorText(error)
    } finally {
      button.disabled = false
    }
  })
  toggle.addEventListener('click', async () => {
    toggle.disabled = true
    try {
      showAutostart(await invoke('set_desktop_autostart', { enabled: autostart === 'disabled' }))
    } catch (error) {
      $('autostart-status').textContent = errorText(error)
      toggle.disabled = false
    }
  })
  $('open-desktop-logs').addEventListener('click', () => {
    invoke('open_desktop_logs').catch(error => { $('desktop-service-detail').textContent = errorText(error) })
  })
  document.addEventListener('settings-tab', event => {
    clearTimeout(timer)
    if (event.detail !== 'desktop') return
    if (!loaded) void loadPreferences()
    void refreshServices()
  })
  document.addEventListener('visibilitychange', refreshServices)
})()
