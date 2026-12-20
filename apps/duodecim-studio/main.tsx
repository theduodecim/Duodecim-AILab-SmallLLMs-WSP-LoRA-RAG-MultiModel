import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  ArrowUpRight,
  Library,
  Plus,
  RefreshCw,
  Save,
  Download,
  SlidersHorizontal,
  FlaskConical,
  Guitar,
  Trash2,
} from 'lucide-react'
import './style.css'

const first = {
  title: 'Duodecim - First Contact',
  tuning: [64, 59, 55, 50, 45, 40, 35],
  bpm: 160,
  meter: '4/4',
  frets: [0, 0, 3, 0, 5, 0, 6, 5],
  prompt: '',
}
type Fragment = typeof first
type Entry = Fragment & { id: string }
type Status = { model: string | null; id: string; embeddings: boolean }
type Answer = { text: string; ms: number; tool: string | null; score: number | null }
const key = 'studio.music.v1'
const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const note = (n: number) => names[n % 12] + (Math.floor(n / 12) - 1)
const standard = first.tuning
const tunings: Record<string, number[]> = {
  'B estándar': standard,
  'Drop A': [...standard.slice(0, 6), 33],
  'E estándar': standard.slice(0, 6),
  'Drop D': [...standard.slice(0, 5), 38],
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

function Tab({ f, edit }: { f: Fragment; edit: (change: Partial<Fragment>) => void }) {
  return (
    <section className="tab">
      <div className="row">
        <Guitar /> <strong>Tablatura</strong>
        <small className="push">01 COMPÁS　 /　 ⅛　 /　 PALM MUTE</small>
      </div>
      <table>
        <thead>
          <tr>
            <th />{' '}
            {f.frets.map((_, i) => (
              <th key={i}>{f.meter === '6/8' ? i + 1 : i % 2 ? '+' : 1 + i / 2}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {f.tuning.map((m, s) => (
            <tr key={s}>
              <th>{note(m)}</th>
              {f.frets.map((n, i) => (
                <td key={i}>
                  {s === f.tuning.length - 1 && (
                    <input
                      type="number"
                      min={0}
                      max={24}
                      aria-label={'Traste ' + (i + 1)}
                      value={Number.isNaN(n) ? '' : n}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) =>
                        edit({ frets: f.frets.map((v, j) => (i === j ? e.target.valueAsNumber : v)) })
                      }
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <span>Editá los trastes de la cuerda grave · 0 a 24</span>
    </section>
  )
}

function App() {
  const [f, set] = useState(first)
  const [history, list] = useState<Entry[]>(() => JSON.parse(localStorage.getItem(key) || '[]'))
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
  function load(entry: Fragment) {
    if (dirty && !window.confirm('¿Descartar los cambios sin guardar?')) return
    set(entry)
    mark(false)
    reply(undefined)
    tell('')
  }
  function store(next: Entry[]) {
    localStorage.setItem(key, JSON.stringify(next))
    list(next)
  }
  function save() {
    run(async () => {
      await api('validate', { fragment: f })
      store([{ ...f, id: crypto.randomUUID() }, ...history])
      mark(false)
      tell('Versión guardada en este dispositivo.')
    })
  }
  function download() {
    run(async () => {
      await api('validate', { fragment: f })
      if (
        window.confirm(
          '¿Crear una canción nueva con MCP y guardar un GP5 en el sandbox?\n' +
            f.title +
            ' · ' +
            f.bpm +
            ' BPM · ' +
            f.meter +
            '\nTrastes: ' +
            f.frets.join(' '),
        )
      ) {
        const data = await api<{ file: string }>('export', { fragment: f, confirmed: true })
        tell('GP5 guardado en ' + data.file)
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
        <aside>
          <div className="row">
            <Library /> Fragmentos
            <button
              aria-label="Nuevo"
              className="push"
              onClick={() => load({ ...first, title: 'Nuevo fragmento', frets: Array(8).fill(0) })}
            >
              <Plus />
            </button>
          </div>
          <h4>REFERENCIA</h4>
          <button className="item" onClick={() => load(first)}>
            <AudioLines />
            First Contact
          </button>
          <h4>HISTORIAL LOCAL · {history.length}</h4>
          {!history.length && <p>Guardá una versión para volver a editarla acá.</p>}
          {history.map((e, i) => (
            <div className="row entry" key={e.id}>
              <button className="item" onClick={() => load(e)}>
                <div>
                  {e.title}
                  <br />
                  <span>
                    {history.length - i} · {e.bpm} BPM · {e.meter}
                  </span>
                </div>
              </button>
              <button
                aria-label={'Eliminar ' + e.title}
                onClick={() => {
                  if (confirm('¿Eliminar esta versión de ' + e.title + '?'))
                    run(async () => store(history.filter((x) => x.id !== e.id)))
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </aside>
        <main>
          <div className="row">
            <input
              aria-label="Título"
              className="title"
              maxLength={80}
              value={f.title}
              onChange={(e) => edit({ title: e.target.value })}
            />
            <button onClick={save}>
              <Save />
              Guardar{dirty ? ' *' : ''}
            </button>
            <button className="accent" onClick={download}>
              <Download />
              Exportar GP5
            </button>
          </div>
          <div role="status">{busy ? 'Procesando…' : message}</div>
          <div className="params">
            <label>
              Cuerdas
              <select
                value={f.tuning.length}
                onChange={(e) => edit({ tuning: standard.slice(0, +e.target.value) })}
              >
                <option>7</option>
                <option>6</option>
              </select>
            </label>
            <label>
              Afinación
              <select
                value={Object.keys(tunings).find((k) => String(tunings[k]) === String(f.tuning))}
                onChange={(e) => edit({ tuning: tunings[e.target.value] })}
              >
                {Object.keys(tunings)
                  .filter((k) => tunings[k].length === f.tuning.length)
                  .map((k) => (
                    <option key={k}>{k}</option>
                  ))}
              </select>
            </label>
            <label>
              Tempo · BPM
              <input
                type="number"
                min={40}
                max={240}
                value={f.bpm || ''}
                onChange={(e) => edit({ bpm: +e.target.value })}
              />
            </label>
            <label>
              Compás
              <select
                value={f.meter}
                onChange={(e) => {
                  const meter = e.target.value
                  edit({ meter, frets: f.frets.concat(0, 0).slice(0, meter === '4/4' ? 8 : 6) })
                }}
              >
                <option>4/4</option>
                <option>3/4</option>
                <option>6/8</option>
              </select>
            </label>
          </div>
          <Tab f={f} edit={edit} />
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
            <textarea
              placeholder="Describí una idea para guitarra…"
              maxLength={1000}
              value={f.prompt}
              onChange={(e) => edit({ prompt: e.target.value })}
            />
            <div className="row">
              <span>
                {online
                  ? 'Solo sugerencias · la tablatura se edita a mano'
                  : state?.id
                    ? 'Detené el servidor actual antes de iniciar npm run dev:' + model
                    : 'Iniciá npm run dev:' + model + ' desde la raíz y actualizá el estado.'}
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
                {answer.score !== null && ' · score ' + answer.score.toFixed(3)}
              </p>
            )}
          </section>
          {lab && (
            <section>
              <strong>llama.cpp · 127.0.0.1:8091</strong>
              <p>
                {state?.id || 'Sin modelo'} · {state?.model ? label : '—'}
              </p>
              <p>Para SMTR, detené el servidor de texto y ejecutá npm run dev:embeddings con Hybrid.</p>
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
