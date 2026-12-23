import { interpret } from './intent.mjs'
import { createPortal } from 'react-dom'
import { useState, useEffect } from 'react'
import { Dices } from 'lucide-react'
import type { Fragment } from './score'
import choices from './generator-options.json'
import './generator.css'

import { api, type useEngine } from './Services.tsx'
import type { Version } from './Library'
type Props = {
  musicalRag: boolean
  fragment: Fragment
  onGenerate: (f: Fragment) => void
  onPrompt: (text: string) => void
  setGenerating: (pending: boolean) => void
  lab: boolean
  engine: ReturnType<typeof useEngine>
  history: Version[]
}
type Field = keyof typeof choices
type Result = {
  fragment: Fragment
  trace: {
    model: null | { id: string; ms: number; tokens: number | null; tps: number | null }
    options: { seed?: number; strategy: string }
    algorithm: string[]
    corrections: string[]
    validation: string[]
    flow?: {
      music?: unknown
      context: string
      totalMs: number
      warnings: string[]
      tools: string[]
      search: { ms: number; results: { title: string; url: string; content: string }[] }
      intent?: { data: { kind: string; reference: string }; response: { ms: number } }
      plan?: { data: { gesture: string; contour: string }; response: { ms: number } }
      semanticWithSwitchMs?: number
      ranking?: {
        routes: { name: string; score: number }[]
        suggestion: string | null
        chunks: { text: string; score: number }[]
        selected: string[]
        ms: number
      }
    }
  }
}
const labels: Record<Field, string> = {
  strategy: 'Motor',
  kind: 'Idea',
  key: 'Tonalidad',
  scale: 'Escala',
  style: 'Estilo',
  difficulty: 'Técnica',
  rhythm: 'Ritmo',
  creativity: 'Creatividad',
  intensity: 'Intensidad',
  technique: 'Articulación',
  strings: 'Cuerdas',
}
const numbers = Array.from({ length: 16 }, (_, i) => i + 1)
const fields = Object.keys(choices) as Field[]
const defaults = Object.fromEntries(fields.map((k) => [k, choices[k][0]])) as Record<Field, string>

// Render outside the disabled score fieldset so cancellation remains available.
function RemoteProgress({ controller }: { controller: AbortController }) {
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => tick(Math.floor((performance.now() - start) / 1000)), 500)
    return () => clearInterval(timer)
  }, [])
  return createPortal(
    <div className="remote-progress row">
      <span>Generando con Remoto · {elapsed} s</span>
      <button onClick={() => controller.abort()}>Cancelar generación</button>
    </div>,
    document.body,
  )
}

export default function Generator({
  musicalRag,
  fragment,
  onGenerate,
  onPrompt,
  setGenerating,
  lab,
  engine,
  history,
}: Props) {
  const model = engine.selected
  const [targetId, selectTarget] = useState('')
  const [chain, setChain] = useState(false)
  const [semantic, setSemantic] = useState(false)
  const [manualSearch, setSearch] = useState(false)
  const [settings, update] = useState(defaults)
  const [manual, setManual] = useState<ReturnType<typeof interpret> & { count?: string }>({})
  const [seed, setSeed] = useState('')
  const specialized = ['Transición', 'Variación', 'Cambiar ritmo', 'Acompañamiento'].includes(
    settings.kind,
  )
  const cues = interpret(fragment.prompt)
  const values = { ...cues, ...manual }
  const params = {
    ...settings,
    technique: values.technique ?? settings.technique,
    strings: values.strings ?? settings.strings,
  }
  const bars = manual.count ?? String(values.bars ?? 2)
  const progression = specialized ? '' : (values.progression ?? '')
  const pattern = values.pattern ?? ''
  const repeat = specialized ? 0 : (values.repeat ?? 0)
  const chords = Boolean(progression || values.chords)
  const rests = Boolean(values.rests)
  const [result, setResult] = useState<Result>()
  const [controller, track] = useState<AbortController>()
  const [rejection, diagnose] = useState<object>()
  const [pending, setPending] = useState(false)
  const [error, fail] = useState('')
  const compatible = ['Riff', 'Melodía', 'Estribillo'].includes(params.kind)
  const strategy = lab
    ? params.strategy
    : model !== 'offline' && compatible
      ? choices.strategy[3]
      : 'Local'
  const experimentalG = strategy === 'G · Prompt Chaining'
  const direct = strategy.startsWith('A')
  const local = strategy === 'Local'
  const rhythm = params.kind === 'Cambiar ritmo'
  const forcesChords = ['Acompañamiento', 'Progresión'].includes(params.kind)
  const trace = result?.trace
  async function generate() {
    const cancel = model === 'remote' && !local ? new AbortController() : undefined
    track(cancel)
    diagnose(undefined)
    setPending(true)
    setGenerating(true)
    fail('')
    setResult(undefined)
    try {
      const options = {
        ...params,
        strategy,
        bars: direct ? 1 : rhythm ? fragment.bars.length : Number(bars),
        chords: !direct && (forcesChords || chords),
        rests: !direct && rests,
        progression: direct ? '' : progression,
        pattern: direct ? '' : pattern,
        repeat: direct ? 0 : repeat,
        seed: seed ? Number(seed) : undefined,
      }
      const target =
        params.kind === 'Transición' ? history.find((v) => v.id === targetId)?.fragment : undefined
      const tempo = fragment.prompt.match(/\b(\d+)\s*bpm\b/i)
      const input =
        tempo && !rhythm
          ? { ...fragment, bars: fragment.bars.map((b) => ({ ...b, bpm: Number(tempo[1]) })) }
          : fragment
      const request = () =>
        api<Result>(
          'generate',
          {
            fragment: input,
            model,
            options,
            target,
            musicalRag,
            chain: lab && chain,
            semantic: lab && model !== 'remote' && semantic,
            manualSearch: lab && manualSearch,
          },
          cancel?.signal,
        )
      const result = local ? await request() : await engine.perform(request)
      cancel?.signal.throwIfAborted()
      setResult(result)
      if (!lab) onGenerate(result.fragment)
    } catch (error) {
      diagnose((error as { diagnostic?: object }).diagnostic)
      fail(
        cancel?.signal.aborted
          ? 'Generación cancelada. Se conservó la tablatura.'
          : (error as Error).message,
      )
    } finally {
      track(undefined)
      setPending(false)
      setGenerating(false)
    }
  }
  function control(k: Field) {
    if (rhythm && !['strategy', 'kind'].includes(k)) return null
    if (direct && ['rhythm', 'technique', 'strings'].includes(k)) return null
    return (
      <label key={k}>
        {labels[k]}
        <select
          value={params[k]}
          onChange={(e) => {
            const value = e.target.value
            if (k === 'technique' || k === 'strings') return setManual({ ...manual, [k]: value })
            if (k === 'rhythm') setManual({ ...manual, pattern: '' })
            update({ ...settings, [k]: value, ...(k === 'strategy' ? { kind: 'Riff' } : {}) })
          }}
        >
          {(k === 'strategy' ? [...choices[k], 'G · Prompt Chaining'] : choices[k])
            .filter(
              (v) =>
                k !== 'kind' ||
                !lab ||
                local ||
                v === 'Riff' ||
                (!direct && ['Melodía', 'Estribillo'].includes(v)),
            )
            .map((v) => (
              <option key={v} value={v}>
                {v === 'Simple' ? 'Negras' : v}
              </option>
            ))}
        </select>
      </label>
    )
  }
  return (
    <section className="gen-panel">
      <div className="row">
        <Dices />
        <strong>{lab ? 'Generar propuesta' : 'Idea musical'}</strong>
        <button
          className={lab ? 'push' : 'push accent'}
          disabled={
            pending ||
            engine.busy ||
            (!local && model === 'offline') ||
            (experimentalG && (model !== 'remote' || !musicalRag || !fragment.prompt.trim()))
          }
          onClick={generate}
        >
          {pending ? 'Generando…' : lab ? 'Proponer' : 'Generar fragmento'}
        </button>
      </div>
      {!lab && (
        <textarea
          aria-label="Idea musical"
          placeholder="Describí una idea para guitarra…"
          maxLength={1000}
          value={fragment.prompt}
          onChange={(e) => {
            const text = e.target.value
            onPrompt(text)
            setManual({})
            const words = text.toLowerCase().split(/[^a-z]+/)
            const style = choices.style.find((x) => words.includes(x.toLowerCase()))
            const kind =
              choices.kind.find((x) =>
                text
                  .normalize('NFD')
                  .replace(/\p{M}/gu, '')
                  .toLowerCase()
                  .includes(x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()),
              ) ?? (text ? 'Riff' : undefined)
            if (style || kind)
              update({ ...settings, style: style ?? settings.style, kind: kind ?? settings.kind })
          }}
        />
      )}
      <div className="gen-grid">
        {lab && control('strategy')}
        {experimentalG ? (
          <p>
            Requiere Remoto y Musical RAG. Cuatro compases en Mi menor, afinación estándar de seis
            cuerdas y 4/4. Usa el tempo de la consigna o del primer compás.
          </p>
        ) : (
          <>
            {control('kind')}
            {params.kind === 'Transición' && (
              <label>
                Destino
                <select value={targetId} onChange={(e) => selectTarget(e.target.value)}>
                  <option value="">Inicio del fragmento</option>
                  {history.map((v, i) => (
                    <option key={v.id} value={v.id}>
                      {history.length - i} · {v.fragment.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!direct && !rhythm && (
              <label>
                Compases
                <input
                  type="number"
                  value={bars}
                  min="1"
                  max="16"
                  onChange={(e) => setManual({ ...manual, count: e.target.value })}
                />
              </label>
            )}
            {control('key')}
            {control('scale')}
          </>
        )}
      </div>
      {!experimentalG && !rhythm && (
        <details>
          <summary>Parámetros creativos</summary>
          <div className="gen-grid">
            {fields.slice(4).map(control)}
            <label>
              Semilla
              <input
                type="number"
                min="1"
                max="2147483646"
                placeholder="Aleatoria"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
              />
            </label>
          </div>
          {!direct && (
            <>
              <div className="gen-grid">
                {!specialized && (
                  <label>
                    Acordes por compás
                    <input
                      placeholder="B5 G5 D5 A5"
                      value={progression}
                      maxLength={160}
                      onChange={(e) =>
                        setManual({
                          ...manual,
                          progression: e.target.value,
                          chords: Boolean(e.target.value),
                          bars:
                            e.target.value
                              .trim()
                              .split(/[ ,|–—-]+/)
                              .filter(Boolean).length || 2,
                        })
                      }
                    />
                  </label>
                )}
                <label>
                  Patrón rítmico
                  <input
                    placeholder="2 4 4"
                    value={pattern}
                    maxLength={100}
                    onChange={(e) =>
                      setManual({
                        ...manual,
                        pattern: e.target.value,
                        rests: e.target.value.includes('-') || rests,
                      })
                    }
                  />
                </label>
                {!specialized && (
                  <label>
                    Repetir cada
                    <select
                      value={repeat}
                      onChange={(e) => setManual({ ...manual, repeat: Number(e.target.value) })}
                    >
                      <option value={0}>Sin repetición</option>
                      {numbers.map((_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1} {i ? 'compases' : 'compás'}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <p>
                El patrón tiene prioridad sobre Ritmo. 2 = blanca · 4 = negra · 8 = corchea · -4 =
                silencio de negra.
              </p>
              <div className="row">
                <label>
                  <input
                    type="checkbox"
                    checked={forcesChords || chords}
                    disabled={forcesChords}
                    onChange={(e) =>
                      setManual({ ...manual, chords: e.target.checked, progression: '' })
                    }
                  />{' '}
                  Acordes
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={rests}
                    onChange={(e) =>
                      setManual({
                        ...manual,
                        rests: e.target.checked,
                        pattern: e.target.checked ? pattern : pattern.replaceAll('-', ''),
                      })
                    }
                  />{' '}
                  Silencios
                </label>
              </div>
            </>
          )}
        </details>
      )}
      {!experimentalG && !direct && !rhythm && (
        <p>
          {[
            progression || (forcesChords || chords ? 'Acordes' : ''),
            pattern && 'Patrón ' + pattern,
            rests && 'Silencios',
            params.technique !== 'Auto' && params.technique,
            repeat > 0 && 'Motivo de ' + repeat + (repeat === 1 ? ' compás' : ' compases'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {!experimentalG &&
        (!lab ? (
          <p>
            {local
              ? 'Generación por reglas · revisá los ajustes antes de generar.'
              : 'La idea se aplicará directamente a la tablatura.'}
          </p>
        ) : (
          <p>
            {local
              ? 'Reglas locales sin IA. Usa la afinación, el tempo y el compás del editor.'
              : 'Usa la consigna y el modelo de texto seleccionado. ' +
                (direct
                  ? 'El modelo elige los trastes de un compás de corcheas en la cuerda grave.'
                  : params.strategy.startsWith('B')
                    ? 'El modelo elige un contorno y las reglas crean las notas.'
                    : 'El modelo propone alturas que las reglas adaptan al estilo y ritmo.')}
          </p>
        ))}
      {lab && !local && !experimentalG && (
        <details>
          <summary>Investigación musical</summary>
          <p>
            Configurá Tavily desde el engranaje de la cabecera. La búsqueda manual se aplica al
            proponer.
          </p>
          <label>
            <input
              type="checkbox"
              checked={manualSearch}
              onChange={(e) => setSearch(e.target.checked)}
            />{' '}
            Consultar Tavily al proponer
          </label>
          {model !== 'remote' && (
            <label>
              <input
                type="checkbox"
                checked={semantic}
                onChange={(e) => setSemantic(e.target.checked)}
              />{' '}
              Clasificar con embeddings (recarga el motor local)
            </label>
          )}
          <label>
            <input type="checkbox" checked={chain} onChange={(e) => setChain(e.target.checked)} />{' '}
            Interpretar y evaluar antes de generar (tres inferencias)
          </label>
        </details>
      )}
      {trace?.flow &&
        (lab ||
          !!trace.flow.music ||
          trace.flow.search.results.length > 0 ||
          trace.flow.warnings.length > 0) && (
          <details>
            <summary>Contexto de la generación</summary>
            {lab && trace.flow.intent && (
              <p>
                Intención · {trace.flow.intent.data.kind} · referencia{' '}
                {trace.flow.intent.data.reference} · {trace.flow.intent.response.ms} ms
              </p>
            )}
            {lab && trace.flow.search.results.length > 0 && (
              <p>Fuentes · {trace.flow.search.ms} ms</p>
            )}
            {lab &&
              trace.flow.search.results.map((r, i) => (
                <p key={i}>
                  <b>{r.title}</b> · {r.url}
                  <br />
                  {r.content}
                </p>
              ))}
            {lab && trace.flow.ranking && (
              <>
                <p>
                  Embeddings · {trace.flow.ranking.ms} ms · con recarga{' '}
                  {trace.flow.semanticWithSwitchMs} ms
                </p>
                <p>Sugerencia · {trace.flow.ranking.suggestion ?? 'Ambigua'} · sin ejecución</p>
                <p>
                  {trace.flow.ranking.routes
                    .map((x) => x.name + ' ' + x.score.toFixed(3))
                    .join(' · ')}
                </p>
                {trace.flow.ranking.chunks.map((x, i) => (
                  <p key={i}>
                    {trace.flow?.ranking?.selected.includes(x.text) ? 'Seleccionado' : 'Descartado'}{' '}
                    · {x.score.toFixed(3)} · {x.text}
                  </p>
                ))}
              </>
            )}
            {lab && trace.flow.plan && <p>Plan · {trace.flow.plan.response.ms} ms</p>}
            {!!trace.flow.music && (
              <details>
                <summary>Diagnóstico musical</summary>
                <pre>{JSON.stringify(trace, null, 2)}</pre>
              </details>
            )}
            <p>{trace.flow.context || 'Sin contexto adicional'}</p>
            {trace.flow.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {lab && (
              <p>
                {trace.flow.totalMs} ms ·{' '}
                {trace.flow.tools.join(' · ') || 'Sin herramientas adicionales'}
              </p>
            )}
          </details>
        )}
      {controller && <RemoteProgress controller={controller} />}
      {error && <p role="alert">{error}</p>}
      {lab && rejection && (
        <details className="gen-result">
          <summary>Diagnóstico de la solicitud rechazada</summary>
          <pre>{JSON.stringify(rejection, null, 2)}</pre>
        </details>
      )}
      {lab && result && trace && (
        <div className="gen-result">
          <div className="row">
            <strong>{result.fragment.title}</strong>
            <button className="push" onClick={() => onGenerate(result.fragment)}>
              Llevar al editor
            </button>
          </div>
          <p>
            {result.fragment.bars.length} compases{' '}
            {lab &&
              ' · ' +
                trace.options.strategy +
                (trace.options.seed ? ' · semilla ' + trace.options.seed : '')}
          </p>
          <code>
            {result.fragment.bars[0].beats
              .map((b) => b.notes.map((n) => n.fret).join('+') || '—')
              .join('　')}
          </code>
          {lab && (
            <div>
              {trace.model && (
                <p>
                  {trace.model.id ?? 'Modelo no informado'} · {trace.model.ms} ms ·{' '}
                  {trace.model.tokens ?? '—'} tokens · {trace.model.tps?.toFixed(1) ?? '—'} tok/s
                </p>
              )}
              <p>Reglas · {trace.algorithm.join(' / ')}</p>
              <p>Correcciones · {trace.corrections.join(' / ') || 'Ninguna'}</p>
              <p>Validación · {trace.validation.join(' / ')}</p>
              <details>
                <summary>Solicitud, respuesta y parámetros</summary>
                <pre>{JSON.stringify(trace, null, 2)}</pre>
              </details>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
