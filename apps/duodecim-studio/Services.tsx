import { useState, useEffect } from 'react'
import { AudioLines, ChevronDown } from 'lucide-react'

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
export async function api<T>(path: string, body: object = {}): Promise<T> {
  const response = await fetch('/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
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
      if (model === 'remote') {
        if (embeddings) throw Error('SMTR requiere un modelo local.')
        const { remote } = await api<{ remote: { configured: boolean } }>('remote')
        if (!remote.configured) throw Error('Configurá Remoto en Conexiones externas.')
      }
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
  async function choose(model: string) {
    if (remember) localStorage.setItem(preference, model)
    else localStorage.removeItem(preference)
    set(model)
    show(false)
    await prepare(model)
  }
  useEffect(() => {
    const prior = localStorage.getItem(preference)
    if (prior && Object.hasOwn(names, prior)) void choose(prior)
    else {
      show(true)
      request('status').catch(problem)
    }
  }, [])
  async function perform<T>(job: () => Promise<T>, embeddings = false): Promise<T> {
    if (selected === 'offline') throw Error('Elegí un modelo para usar IA.')
    if (!(await prepare(selected, embeddings))) throw Error('Error de conexión')
    display('Generando')
    try {
      const result = await job()
      display('Modelo listo')
      return result
    } catch (e) {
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
    busy: pending || phase === 'Generando',
  }
}

type Engine = ReturnType<typeof useEngine>
export function ModelPicker({ engine: e }: { engine: Engine }) {
  return (
    <>
      <div className="row model-picker">
        {e.phase && <span aria-live="polite">{e.phase}</span>}
        {e.phase === 'Preparando modelo' && <progress aria-label="Cargando modelo" />}
        {e.phase === 'Error de conexión' && (
          <button onClick={() => e.prepare(e.selected)}>Reintentar</button>
        )}
        <button
          disabled={e.busy}
          aria-label="Cambiar modelo"
          onClick={() => {
            e.show(true)
            void e.manual('status')
          }}
        >
          {names[e.selected]} <ChevronDown />
        </button>
      </div>
      {e.selected === 'remote' && e.error && <p role="alert">{e.error}</p>}
      {e.welcome && (
        <dialog
          className="welcome"
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          onCancel={(ev) => {
            ev.preventDefault()
            e.show(false)
          }}
        >
          <AudioLines size={36} />
          <h2>Duodecim Studio</h2>
          <p>Elegí cómo querés componer. Podés cambiar de modelo en cualquier momento.</p>
          {['v10', 'hybrid', 'remote', 'offline'].map((m) => (
            <button
              className="choice"
              key={m}
              disabled={
                e.busy || (m !== 'offline' && m !== 'remote' && !e.info?.models.includes(m))
              }
              onClick={() => e.choose(m)}
            >
              <b>{names[m]}</b>
              <span>
                {m === 'remote'
                  ? 'Chat completions · requiere configuración'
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
          ))}
          <label>
            <input
              type="checkbox"
              checked={e.remember}
              onChange={(ev) => e.save(ev.target.checked)}
            />{' '}
            Recordar mi elección
          </label>
          {e.error && <button onClick={() => e.manual('status')}>Reintentar</button>}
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
