import { useState, useEffect } from 'react'
import { AudioLines, ChevronDown, LoaderCircle, X } from 'lucide-react'
import ConnectionDialog, { Gear, type Config, type Section } from './Remote.tsx'

type Info = {
  models: string[]
  used: number | null
  total: number | null
  occupied: boolean
  owned: boolean
  mode: string
}
const preference = 'studio.start.model'
const names: Record<string, string> = {
  remote: 'Remoto',
  v10: 'WSP V10',
  hybrid: 'Hybrid',
  offline: 'Sin IA',
}
type Phase = 'Preparando modelo' | 'Modelo listo' | 'Generando' | 'Error de conexión' | ''
export async function api<T>(path: string, body: object = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/' + path, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw Object.assign(Error(data.error), { diagnostic: data.diagnostic })
  return data
}

export function useEngine() {
  const [selected, set] = useState('offline')
  const [info, inspect] = useState<Info>()
  const [phase, display] = useState<Phase>('')
  const [error, tell] = useState('')
  const [welcome, show] = useState(!localStorage.getItem(preference))
  const [remember, save] = useState(!!localStorage.getItem(preference))
  const [pending, mark] = useState(false)
  async function request(action: string, model = selected) {
    const data = await api<Info>('services', { action, model })
    inspect(data)
    return data
  }
  function problem(e: unknown) {
    tell((e as Error).message)
    display('Error de conexión')
  }
  async function prepare(model: string, embeddings = false) {
    display(model === 'offline' ? '' : 'Preparando modelo')
    tell('')
    mark(true)
    try {
      if (model === 'remote') await api('remote', { action: 'test', section: 'remote' })
      await request(
        model === 'remote' || model === 'offline'
          ? 'offline'
          : embeddings
            ? 'ensureEmbeddings'
            : 'ensureText',
        model,
      )
      display(model === 'offline' ? '' : 'Modelo listo')
      return true
    } catch (e) {
      problem(e)
      return false
    } finally {
      mark(false)
    }
  }
  const [config, configure] = useState<Config>()
  const [popup, open] = useState<Section>()
  const [enable, activate] = useState(false)
  const [connecting, spin] = useState<Section>()
  const [notice, warn] = useState('')
  async function settings(body: object = {}) {
    const profile = await api<Config>('remote', body)
    configure(profile)
    return profile
  }
  function edit(section: Section, enable = false) {
    warn('')
    activate(enable || (section === 'tavily' && !config?.tavily.configured))
    open(section)
  }
  function rememberChoice(model: string) {
    if (remember) localStorage.setItem(preference, model)
    else localStorage.removeItem(preference)
    set(model)
    show(false)
    warn('')
  }
  async function connected() {
    if (selected !== 'remote') await request('offline')
    rememberChoice('remote')
    display('Modelo listo')
    tell('')
  }
  async function submit(action: 'connect' | 'clear' | 'save', value?: object) {
    await settings({ section: popup, action, value })
    if (popup === 'remote') {
      if (action === 'connect') await connected()
      else if (selected === 'remote') await choose('offline')
    }
    open(undefined)
  }
  async function toggleSearch() {
    if (!config) return
    if (!config.tavily.configured) return edit('tavily', true)
    warn('')
    spin('tavily')
    const enabled = !config.tavily.enabled
    try {
      await settings({
        section: 'tavily',
        action: enabled ? 'connect' : 'save',
        value: { ...config.tavily, enabled },
      })
    } catch (err) {
      warn('Tavily · ' + (err as Error).message)
    } finally {
      spin(undefined)
    }
  }
  async function choose(model: string, profile = config) {
    warn('')
    if (model === 'remote') {
      if (!profile?.remote.configured) {
        show(true)
        edit('remote')
        return
      }
      spin('remote')
      try {
        await settings({ section: 'remote', action: 'test' })
        await connected()
      } catch (err) {
        warn('Remoto · ' + (err as Error).message)
        show(true)
      } finally {
        spin(undefined)
      }
      return
    }
    rememberChoice(model)
    await prepare(model)
  }
  useEffect(() => {
    const prior = localStorage.getItem(preference)
    void request('status').catch(problem)
    void settings()
      .then((profile) => {
        if (prior && Object.hasOwn(names, prior)) void choose(prior, profile)
      })
      .catch((err) => {
        warn(err.message)
        show(true)
      })
  }, [])
  async function perform<T>(job: () => Promise<T>, embeddings = false): Promise<T> {
    if (selected === 'offline') throw Error('Elegí un modelo para usar IA.')
    if (selected !== 'remote' && !(await prepare(selected, embeddings)))
      throw Error('Error de conexión')
    display('Generando')
    try {
      const result = await job()
      display('Modelo listo')
      return result
    } catch (e) {
      if (selected === 'remote') {
        const code = (e as { diagnostic?: { code: string } }).diagnostic?.code
        if (
          (e as Error).name === 'AbortError' ||
          ['schema', 'empty', 'truncated', 'json', 'parameters'].includes(code ?? '')
        )
          display('Modelo listo')
        else problem(e)
        throw e
      }
      const state = await api<{ model: string | null; embeddings: boolean }>('status').catch(
        () => null,
      )
      if (!state || state.model !== selected || state.embeddings !== embeddings) problem(e)
      else display('Modelo listo')
      throw e
    }
  }
  async function manual(action: string) {
    mark(true)
    tell('')
    try {
      const data = await request(action)
      display(data.owned ? 'Modelo listo' : '')
    } catch (e) {
      problem(e)
    } finally {
      mark(false)
    }
  }
  return {
    selected,
    info,
    phase,
    error,
    welcome,
    remember,
    save,
    show,
    choose,
    prepare,
    perform,
    manual,
    config,
    popup,
    enable,
    connecting,
    notice,
    submit,
    toggleSearch,
    edit,
    close: () => open(undefined),
    dismiss: () => {
      show(false)
      warn('')
    },
    refresh: () => {
      warn('')
      void settings().catch((err) => warn(err.message))
      void request('status').catch(problem)
    },
    busy: !!connecting || pending || phase === 'Generando',
  }
}

type Engine = ReturnType<typeof useEngine>
export function ModelPicker({ engine: e }: { engine: Engine }) {
  return (
    <>
      <div className="row model-picker">
        <div className="search-toggle">
          <button
            type="button"
            role="switch"
            aria-label="Tavily"
            aria-checked={!!e.config?.tavily.enabled}
            title={e.config?.tavily.enabled ? 'Desactivar Tavily' : 'Activar Tavily'}
            disabled={!e.config || e.busy}
            onClick={e.toggleSearch}
          >
            {e.connecting === 'tavily' ? <LoaderCircle className="spin" /> : <i />} Tavily
          </button>
          <Gear name="Tavily" disabled={!e.config || e.busy} open={() => e.edit('tavily')} />
        </div>
        {e.connecting === 'remote' && <span role="status">Conectando…</span>}
        {!e.connecting && e.phase && <span aria-live="polite">{e.phase}</span>}
        {e.phase === 'Preparando modelo' && <progress aria-label="Cargando modelo" />}
        {e.phase === 'Error de conexión' && (
          <button onClick={() => e.prepare(e.selected)}>Reintentar</button>
        )}
        <button
          disabled={e.busy}
          aria-label="Cambiar modelo"
          onClick={() => {
            e.show(true)
            void e.refresh()
          }}
        >
          {names[e.selected]} <ChevronDown />
        </button>
        {e.selected === 'remote' && e.config?.remote.configured && (
          <Gear name="Remoto" disabled={e.busy} open={() => e.edit('remote')} />
        )}
      </div>
      {e.popup && e.config && (
        <ConnectionDialog
          data={e.config}
          section={e.popup}
          enable={e.enable}
          close={e.close}
          submit={e.submit}
        />
      )}
      {!e.welcome && e.notice && (
        <p className="connection-error" role="alert">
          {e.notice}
        </p>
      )}
      {!e.welcome && e.selected === 'remote' && e.error && (
        <p className="connection-error" role="alert">
          {e.error}
        </p>
      )}
      {e.welcome && !e.popup && (
        <dialog
          className="welcome"
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          onCancel={(ev) => {
            ev.preventDefault()
            if (!e.busy) e.dismiss()
          }}
        >
          <div className="row">
            <AudioLines size={36} />
            <button
              aria-label="Cerrar"
              className="connection-gear push"
              disabled={e.busy}
              onClick={e.dismiss}
            >
              <X />
            </button>
          </div>
          <h2>Duodecim Studio</h2>
          <p>Elegí cómo querés componer. Podés cambiar de modelo en cualquier momento.</p>
          {['v10', 'hybrid', 'remote', 'offline'].map((m) => (
            <div className="choice-row" key={m}>
              <button
                className="choice"
                disabled={
                  e.busy ||
                  (m === 'remote' && !e.config) ||
                  (m !== 'offline' && m !== 'remote' && !e.info?.models.includes(m))
                }
                onClick={() => e.choose(m)}
              >
                <b>{names[m]}</b>
                <span>
                  {m === 'remote'
                    ? e.connecting === 'remote'
                      ? 'Conectando…'
                      : e.config?.remote.modelId || 'Configurar conexión'
                    : m === 'offline'
                      ? 'Editor, reproducción y generación por reglas'
                      : !e.info
                        ? 'Buscando modelos…'
                        : !e.info.models.includes(m)
                          ? 'No disponible'
                          : m === 'v10'
                            ? 'Modelo de referencia'
                            : 'Modelo experimental'}
                </span>
              </button>
              {m === 'remote' && e.config?.remote.configured && (
                <Gear name="Remoto" disabled={e.busy} open={() => e.edit('remote')} />
              )}
            </div>
          ))}
          {e.notice && (
            <p className="connection-error" role="alert">
              {e.notice}
            </p>
          )}
          {e.connecting === 'remote' && <progress aria-label="Conectando con Remoto" />}
          {!e.config && e.notice && <button onClick={e.refresh}>Reintentar</button>}
          <label>
            <input
              type="checkbox"
              checked={e.remember}
              onChange={(ev) => e.save(ev.target.checked)}
            />{' '}
            Recordar mi elección
          </label>
          {e.error && !e.notice && (
            <p className="connection-error" role="alert">
              {e.error}
            </p>
          )}
        </dialog>
      )}
    </>
  )
}

export default function Services({ engine: e }: { engine: Engine }) {
  const info = e.info
  const unavailable = !info?.models.includes(e.selected)
  return (
    <div className="service">
      <div className="row">
        <button disabled={e.busy || info?.occupied || unavailable} onClick={() => e.manual('text')}>
          Iniciar texto
        </button>
        <button
          disabled={e.busy || info?.occupied || unavailable}
          onClick={() => e.manual('embeddings')}
        >
          Iniciar SMTR
        </button>
        <button disabled={e.busy || !info?.owned} onClick={() => e.manual('stop')}>
          Detener
        </button>
        <button disabled={e.busy} onClick={() => e.manual('refresh')}>
          Revisar servicios
        </button>
      </div>
      <p>
        llama.cpp · 127.0.0.1:8091 ·{' '}
        {e.error ||
          (info?.owned
            ? 'Activo · ' + info.mode
            : info?.occupied
              ? 'Puerto ocupado por un proceso externo'
              : 'Motor detenido')}
        {info &&
          ' · VRAM ' + (info.used === null ? 'sin datos' : info.used + ' / ' + info.total + ' MiB')}
      </p>
      <p>
        GGUF detectados · {info?.models.join(', ') || 'ninguno'} · Se comprueban los hashes al
        iniciar.
      </p>
    </div>
  )
}
