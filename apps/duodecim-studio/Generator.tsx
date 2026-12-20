import { useState } from 'react'
import { Dices } from 'lucide-react'
import type { Fragment } from './score'
import choices from './generator-options.json'
import './generator.css'

import { api, type useEngine } from './Services.tsx'
import type { Version } from './Library'
type Props = {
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
    options: { seed: number; strategy: string }
    algorithm: string[]
    corrections: string[]
    validation: string[]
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
}
const numbers = [
  'un',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
]
function requestedBars(prompt: string) {
  const match = prompt.toLowerCase().match(/\b(\d+|[a-zé]+)\s+(?:compases|compás|compas|bars?)\b/u)
  if (!match) return
  return /^\d+$/.test(match[1]) ? match[1] : numbers.indexOf(match[1]) + 1
}
const fields = Object.keys(choices) as Field[]
const defaults = Object.fromEntries(fields.map((k) => [k, choices[k][0]])) as Record<Field, string>

export default function Generator({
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
  const [params, update] = useState(defaults)
  const [bars, setBars] = useState(String(requestedBars(fragment.prompt) || 2))
  const [seed, setSeed] = useState('')
  const [chords, setChords] = useState(false)
  const [rests, setRests] = useState(false)
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)
  const [error, fail] = useState('')
  const compatible = ['Riff', 'Melodía', 'Estribillo'].includes(params.kind)
  const strategy = lab
    ? params.strategy
    : model !== 'offline' && compatible
      ? choices.strategy[3]
      : 'Local'
  const direct = strategy.startsWith('A')
  const local = strategy === 'Local'
  const rhythm = params.kind === 'Cambiar ritmo'
  const forcesChords = ['Acompañamiento', 'Progresión'].includes(params.kind)
  const trace = result?.trace
  async function generate() {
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
        seed: seed ? Number(seed) : undefined,
      }
      const target =
        params.kind === 'Transición' ? history.find((v) => v.id === targetId)?.fragment : undefined
      const tempo = !lab && fragment.prompt.match(/\b(\d+)\s*bpm\b/i)
      const input =
        tempo && !rhythm
          ? { ...fragment, bars: fragment.bars.map((b) => ({ ...b, bpm: Number(tempo[1]) })) }
          : fragment
      const request = () => api<Result>('generate', { fragment: input, model, options, target })
      const result = local ? await request() : await engine.perform(request)
      setResult(result)
      if (!lab) onGenerate(result.fragment)
    } catch (error) {
      fail((error as Error).message)
    } finally {
      setPending(false)
      setGenerating(false)
    }
  }
  function control(k: Field) {
    if (rhythm && !['strategy', 'kind'].includes(k)) return null
    if (direct && ['rhythm', 'technique'].includes(k)) return null
    return (
      <label key={k}>
        {labels[k]}
        <select
          value={params[k]}
          onChange={(e) => {
            const value = e.target.value
            update({ ...params, [k]: value, ...(k === 'strategy' ? { kind: 'Riff' } : {}) })
          }}
        >
          {choices[k]
            .filter(
              (v) =>
                k !== 'kind' ||
                !lab ||
                local ||
                v === 'Riff' ||
                (!direct && ['Melodía', 'Estribillo'].includes(v)),
            )
            .map((v) => (
              <option key={v}>{v}</option>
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
          disabled={pending || engine.busy || (!local && model === 'offline')}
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
            const requested = requestedBars(text)
            if (requested) setBars(String(requested))
            const words = text.toLowerCase().split(/[^a-z]+/)
            const style = choices.style.find((x) => words.includes(x.toLowerCase()))
            const kind = choices.kind.find((x) => text.toLowerCase().includes(x.toLowerCase()))
            if (style || kind)
              update({ ...params, style: style ?? params.style, kind: kind ?? params.kind })
          }}
        />
      )}
      <div className="gen-grid">
        {lab && control('strategy')}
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
              onChange={(e) => setBars(e.target.value)}
            />
          </label>
        )}
        {control('key')}
        {control('scale')}
      </div>
      {!rhythm && (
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
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={forcesChords || chords}
                  disabled={forcesChords}
                  onChange={(e) => setChords(e.target.checked)}
                />{' '}
                Acordes
              </label>
              <label>
                <input type="checkbox" checked={rests} onChange={(e) => setRests(e.target.checked)} />{' '}
                Silencios
              </label>
            </div>
          )}
        </details>
      )}
      {!lab ? (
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
      )}
      {error && <p role="alert">{error}</p>}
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
            {lab && ' · ' + trace.options.strategy + ' · semilla ' + trace.options.seed}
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
                  {trace.model.id} · {trace.model.ms} ms · {trace.model.tokens ?? '—'} tokens ·{' '}
                  {trace.model.tps?.toFixed(1) ?? '—'} tok/s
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
