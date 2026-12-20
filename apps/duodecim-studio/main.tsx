import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  ArrowUpRight,
  RefreshCw,
  Save,
  Download,
  SlidersHorizontal,
  FlaskConical,
} from 'lucide-react'
import './style.css'
import Editor from './Editor'
import Browser, { storageKey, readLibrary, type Version } from './Library'
import { first, type Fragment } from './score'
import Generator from './Generator.tsx'
import Services from './Services.tsx'
type Status = { model: string | null; id: string; embeddings: boolean }
type Answer = {
  text: string
  ms: number
  tool: string | null
  score: number | null
  tokens?: number | null
  tps?: number | null
}
async function api<T>(path: string, body: object = {}): Promise<T> {
  const response = await fetch('/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data
}

function App() {
  const [f, set] = useState(first)
  const [history, list] = useState(readLibrary)
  const [tags, tag] = useState('')
  const [notes, annotate] = useState('')
  const [exported, record] = useState('')
  const [revision, reset] = useState(0)
  const [operation, confirmWrite] = useState<'export' | 'open'>()
  const [model, select] = useState('v10')
  const [state, status] = useState<Status>()
  const [answer, reply] = useState<Answer>()
  const [lab, mode] = useState(false)
  const [tools, show] = useState<string[]>()
  const [busy, lock] = useState(false)
  const [message, tell] = useState('')
  const [dirty, mark] = useState(false)
  async function run(task: () => Promise<void>) {
    lock(true)
    tell('')
    try {
      await task()
    } catch (e) {
      tell((e as Error).message)
    } finally {
      lock(false)
    }
  }
  function refresh() {
    run(async () => {
      const active = await api<Status>('status')
      status(active)
      if (!state && active.model) select(active.model)
      reply(undefined)
    })
  }
  useEffect(refresh, [])
  function edit(change: Partial<Fragment>) {
    set({ ...f, ...change })
    mark(true)
    reply(undefined)
    tell('')
  }
  function load(entry: Fragment, labels = '', memo = '', changed = false) {
    if (dirty && !confirm('¿Descartar los cambios sin guardar?')) return
    set(entry)
    tag(labels)
    annotate(memo)
    mark(changed)
    reply(undefined)
    tell('')
    reset((x) => x + 1)
  }
  function store(next: Version[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      list(next)
      return true
    } catch {
      tell('No hay espacio en la biblioteca local. Conservá tu fragmento en JSON.')
      return false
    }
  }
  function validate(fragment: Fragment) {
    return api('validate', { fragment })
  }
  async function snapshot() {
    await validate(f)
    if (!store([{ id: crypto.randomUUID(), fragment: f, favorite: false, tags, notes }, ...history]))
      return false
    mark(false)
    tell('Versión guardada en este dispositivo.')
    return true
  }
  function apply(fragment: Fragment) {
    run(async () => {
      if (
        dirty &&
        (!confirm('¿Guardar el original en la biblioteca antes de aplicar esta idea?') ||
          !(await snapshot()))
      )
        return
      await validate(fragment)
      edit(fragment)
      reset((x) => x + 1)
    })
  }
  function write() {
    confirmWrite(undefined)
    run(async () => {
      if (operation === 'export') {
        const data = await api<{ file: string }>('export', { fragment: f, confirmed: true })
        record(data.file)
        tell('GP5 guardado en ' + data.file)
      } else if (operation === 'open') {
        await api('open', { file: exported, confirmed: true })
        tell('Solicitud de apertura enviada a TuxGuitar.')
      }
    })
  }
  const online = state?.model === model
  const label = state?.embeddings ? 'SMTR · embeddings' : 'Texto'
  return (
    <fieldset disabled={busy}>
      <header className="row">
        <AudioLines size={28} />
        <b>Duodecim Studio</b>
        <span>/</span> Music Lab
        <div className="switch push">
          {['Creativo', 'Experimental'].map((name, i) => (
            <button key={i} className={lab === !!i ? 'selected' : ''} onClick={() => mode(!!i)}>
              {i ? <FlaskConical /> : <SlidersHorizontal />}
              {name}
            </button>
          ))}
        </div>
      </header>
      <div className="layout">
        <Browser f={f} history={history} store={store} load={load} validate={validate} />{' '}
        <main>
          <div className="row">
            <input
              aria-label="Título"
              className="title"
              maxLength={80}
              value={f.title}
              onChange={(e) => edit({ title: e.target.value })}
            />
            <button
              onClick={() =>
                run(async () => {
                  await snapshot()
                })
              }
            >
              <Save />
              Guardar{dirty ? ' *' : ''}
            </button>
            <button
              className="accent"
              onClick={() =>
                run(async () => {
                  await validate(f)
                  confirmWrite('export')
                })
              }
            >
              <Download />
              Exportar GP5
            </button>
          </div>
          <div role="status">{busy ? 'Procesando…' : message}</div>
          {operation && (
            <dialog
              ref={(el) => {
                if (el && !el.open) el.showModal()
              }}
              onCancel={() => confirmWrite(undefined)}
            >
              <strong>{operation === 'export' ? 'Exportar GP5' : 'Abrir en TuxGuitar'}</strong>
              <p>
                {operation === 'export'
                  ? '¿Crear una canción nueva con MCP en el sandbox? ' +
                    f.title +
                    ' · ' +
                    f.bars.length +
                    ' comp. · ' +
                    f.tuning.length +
                    ' cuerdas'
                  : '¿Abrir ' + exported + '?'}
              </p>
              <div className="row">
                <button onClick={() => confirmWrite(undefined)}>Cancelar</button>
                <button onClick={write} className="accent">
                  Confirmar
                </button>
              </div>
            </dialog>
          )}
          {exported && (
            <div className="row exported">
              <span>{exported}</span>
              <button onClick={() => confirmWrite('open')}>Abrir último GP5</button>
            </div>
          )}
          <Editor key={revision} f={f} edit={edit} />
          <details>
            <summary>Etiquetas y notas</summary>
            <input
              aria-label="Etiquetas"
              value={tags}
              placeholder="Riff, metal, ejercicio…"
              maxLength={150}
              onChange={(e) => {
                tag(e.target.value)
                mark(true)
              }}
            />
            <textarea
              aria-label="Notas"
              placeholder="Notas de composición"
              maxLength={2000}
              value={notes}
              onChange={(e) => {
                annotate(e.target.value)
                mark(true)
              }}
            />
          </details>{' '}
          <section>
            <div className="row">
              <strong>Idea musical</strong>
              <select
                aria-label="Modelo"
                className="push"
                value={model}
                onChange={(e) => {
                  select(e.target.value)
                  reply(undefined)
                }}
              >
                <option value="v10">WSP V10 · referencia</option>
                <option value="hybrid">Hybrid · experimental</option>
              </select>
              <span>
                {state?.model
                  ? state.model + ' · ' + label
                  : state?.id
                    ? 'Modelo desconocido'
                    : 'Sin conexión'}
              </span>
              <button onClick={refresh} aria-label="Actualizar estado">
                <RefreshCw />
              </button>
            </div>
            <Services model={model} refresh={refresh} lab={lab} />
            <textarea
              placeholder="Describí una idea para guitarra…"
              maxLength={1000}
              value={f.prompt}
              onChange={(e) => edit({ prompt: e.target.value })}
            />
            <div className="row">
              <span>
                {online
                  ? 'La consulta no modifica tu partitura'
                  : 'Seleccioná el modelo activo o iniciá el servidor.'}{' '}
              </span>
              <button
                className="push"
                disabled={!online || !f.prompt.trim()}
                onClick={() =>
                  run(async () => reply(await api<Answer>('analyze', { prompt: f.prompt, model })))
                }
              >
                {online && state?.embeddings ? 'Consultar SMTR' : 'Consultar modelo'}
                <ArrowUpRight />
              </button>
            </div>
            {answer && (
              <p>
                {answer.text} <b>{answer.tool}</b> · {answer.ms} ms{' '}
                {lab && answer.tps != null && (
                  <span>
                    · {answer.tokens} tokens · {answer.tps.toFixed(1)} tok/s
                  </span>
                )}{' '}
                {answer.score !== null && ' · score ' + answer.score.toFixed(3)}
              </p>
            )}
          </section>
          <Generator fragment={f} onGenerate={apply} lab={lab} model={model} />
          {lab && (
            <section>
              <strong>llama.cpp · 127.0.0.1:8091</strong>
              <p>
                {state?.id || 'Sin modelo'} · {state?.model ? label : '—'}
              </p>

              <button onClick={() => run(async () => show(await api<string[]>('inspect')))}>
                Inspeccionar TuxGuitar MCP
              </button>
              {tools && (
                <p>
                  {tools.length} descubiertas · {tools.join(' / ')}
                </p>
              )}
              <p>
                Exportación autorizada con confirmación · set_song_info → add_measure → create_track →
                add_beats → save_song
              </p>
            </section>
          )}
        </main>
      </div>
    </fieldset>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
