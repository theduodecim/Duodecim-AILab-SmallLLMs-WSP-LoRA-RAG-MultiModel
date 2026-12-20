import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, ArrowUpRight, Save, Download, SlidersHorizontal, FlaskConical } from 'lucide-react'
import './style.css'
import Editor from './Editor'
import Browser, { storageKey, readLibrary, type Version } from './Library'
import { first, type Fragment } from './score'
import Generator from './Generator.tsx'
import Services, { api, ModelPicker, useEngine } from './Services.tsx'
type Answer = {
  text: string
  ms: number
  tool: string | null
  score: number | null
  tokens?: number | null
  tps?: number | null
}
function App() {
  const [f, set] = useState(first)
  const [history, list] = useState(readLibrary)
  const [tags, tag] = useState('')
  const [notes, annotate] = useState('')
  const [exported, record] = useState('')
  const [revision, reset] = useState(0)
  const [operation, confirmWrite] = useState<'export' | 'open'>()
  const engine = useEngine()
  const model = engine.selected
  const [comparison, compare] = useState<Record<string, Answer>>({})
  const [answer, reply] = useState<Answer>()
  const [lab, mode] = useState(false)
  const [tools, show] = useState<string[]>()
  const [busy, lock] = useState(false)
  const [message, tell] = useState('')
  const [dirty, mark] = useState(false)
  const [previous, remember] = useState<{
    fragment: Fragment
    dirty: boolean
    tags: string
    notes: string
  }>()
  const [generating, block] = useState(false)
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
  useEffect(() => {
    reply(undefined)
  }, [model])
  function consult(route: boolean) {
    run(async () => {
      const result = await engine.perform(
        () => api<Answer>('analyze', { prompt: f.prompt, model }),
        route,
      )
      reply(result)
      if (!route) compare((prev) => ({ ...prev, [model]: result }))
    })
  }
  function edit(change: Partial<Fragment>) {
    if (change.prompt !== undefined) compare({})
    set({ ...f, ...change })
    mark(true)
    reply(undefined)
    tell('')
  }
  function load(entry: Fragment, labels = '', memo = '', changed = false) {
    if (dirty && !confirm('¿Descartar los cambios sin guardar?')) return
    compare({})
    remember(undefined)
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
  function applyCreative(fragment: Fragment) {
    remember({ fragment: f, dirty, tags, notes })
    edit(fragment)
    reset((x) => x + 1)
    record('')
    requestAnimationFrame(() => document.querySelector('main')?.scrollIntoView({ block: 'start' }))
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
      remember(undefined)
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
  return (
    <fieldset disabled={busy || generating}>
      <header className="row">
        <AudioLines size={28} />
        <b>Duodecim Studio</b>
        <span>/</span> Music Lab
        <ModelPicker engine={engine} />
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
          {previous && (
            <div className="row undo">
              <span>
                Fragmento de {f.bars.length} {f.bars.length === 1 ? 'compás' : 'compases'}
              </span>
              <button
                onClick={() => {
                  if (
                    !confirm(
                      '¿Recuperar la tablatura anterior y descartar los cambios actuales sin guardar?',
                    )
                  )
                    return
                  set(previous.fragment)
                  mark(previous.dirty)
                  tag(previous.tags)
                  annotate(previous.notes)
                  remember(undefined)
                  reset((x) => x + 1)
                  tell('')
                  reply(undefined)
                  record('')
                }}
              >
                Recuperar anterior
              </button>
            </div>
          )}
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
                  ? '¿Guardar un nuevo archivo GP5? ' +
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
          {lab && model !== 'offline' && (
            <section>
              <strong>Idea musical</strong>
              <textarea
                placeholder="Describí una idea para guitarra…"
                maxLength={1000}
                value={f.prompt}
                onChange={(e) => edit({ prompt: e.target.value })}
              />
              <div className="row">
                <span>Estas consultas de diagnóstico no modifican la tablatura.</span>
                <button
                  className="push"
                  disabled={engine.busy || !f.prompt.trim()}
                  onClick={() => consult(false)}
                >
                  Consultar modelo <ArrowUpRight />
                </button>
                {lab && (
                  <button disabled={engine.busy || !f.prompt.trim()} onClick={() => consult(true)}>
                    Consultar SMTR
                  </button>
                )}
              </div>
              {answer && (lab || answer.score === null) && (
                <p>
                  {answer.text}{' '}
                  {lab && (
                    <>
                      <b>{answer.tool}</b> · {answer.ms} ms{' '}
                      {answer.score !== null && ' · score ' + answer.score.toFixed(3)}
                    </>
                  )}
                </p>
              )}
            </section>
          )}
          <Generator
            fragment={f}
            onGenerate={lab ? apply : applyCreative}
            onPrompt={(prompt) => edit({ prompt })}
            setGenerating={block}
            lab={lab}
            engine={engine}
            history={history}
          />
          {lab && (
            <section>
              <strong>Diagnóstico</strong>
              <Services engine={engine} />
              {Object.entries(comparison).map(([id, a]) => (
                <p key={id}>
                  {id} · {a.ms} ms · {a.tokens} tokens · {a.tps?.toFixed(1)} tok/s · {a.text}
                </p>
              ))}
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
