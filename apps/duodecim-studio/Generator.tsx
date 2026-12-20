import { useState } from 'react'
import { Dices } from 'lucide-react'
import type { Fragment } from './score'
import choices from './generator-options.json'
import './generator.css'

type Props = { fragment: Fragment; onGenerate: (f: Fragment) => void; lab: boolean; model: string }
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
const fields = Object.keys(choices) as Field[]
const defaults = Object.fromEntries(fields.map((k) => [k, choices[k][0]])) as Record<Field, string>

export default function Generator({ fragment, onGenerate, lab, model }: Props) {
  const [params, update] = useState(defaults)
  const [bars, setBars] = useState('2')
  const [seed, setSeed] = useState('')
  const [chords, setChords] = useState(false)
  const [rests, setRests] = useState(false)
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)
  const [error, fail] = useState('')
  const direct = params.strategy.startsWith('A')
  const local = params.strategy === 'Local'
  const rhythm = params.kind === 'Cambiar ritmo'
  const forcesChords = ['Acompañamiento', 'Progresión'].includes(params.kind)
  const trace = result?.trace
  async function generate() {
    setPending(true)
    fail('')
    setResult(undefined)
    try {
      const options = {
        ...params,
        bars: direct ? 1 : rhythm ? fragment.bars.length : Number(bars),
        chords: !direct && (forcesChords || chords),
        rests: !direct && rests,
        seed: seed ? Number(seed) : undefined,
      }
      const response = await fetch('/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fragment, model, options }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      setResult(data)
    } catch (error) {
      fail((error as Error).message)
    } finally {
      setPending(false)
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
        <strong>Generar idea</strong>
        <button className="push" disabled={pending} onClick={generate}>
          {pending ? 'Generando…' : 'Proponer'}
        </button>
      </div>
      <div className="gen-grid">
        {control('strategy')}
        {control('kind')}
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
      {error && <p role="alert">{error}</p>}
      {result && trace && (
        <div className="gen-result">
          <div className="row">
            <strong>{result.fragment.title}</strong>
            <button className="push" onClick={() => onGenerate(result.fragment)}>
              Llevar al editor
            </button>
          </div>
          <p>
            {trace.options.strategy} · {result.fragment.bars.length} compases · semilla{' '}
            {trace.options.seed}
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
