import { useEffect, useRef, useState } from 'react'
import { Plus, Copy, Trash2, Guitar } from 'lucide-react'
import {
  pitch,
  standard,
  tunings,
  lengthOf,
  rests,
  resize,
  resizeMeter,
  units,
  type Bar,
  type Fragment,
  type Note,
  type Duration,
} from './score'
import Player from './Player'

const durations = Object.keys(units) as Duration[]
const effects = {
  palmMute: 'PM',
  hammer: 'H/P',
  slide: 'Slide',
  staccato: 'Staccato',
  ghostNote: 'Fantasma',
  deadNote: 'Apagada',
  letRing: 'Let ring',
  tremoloPicking: 'Trémolo',
  vibrato: 'Vibrato',
  tapping: 'Tapping',
  accent: 'Acento',
}
const techniques = Object.keys(effects) as (keyof typeof effects)[]
const labels = (note?: Note) =>
  techniques
    .filter((k) => note?.[k])
    .map((k) => effects[k])
    .join(' ')

export default function Editor({
  f,
  edit,
}: {
  f: Fragment
  edit: (changes: Partial<Fragment>) => void
}) {
  const [cursor, move] = useState<{ bar: number; beat: number } | null>(null)
  const [page, go] = useState(0)
  const [selected, choose] = useState({ beat: 0, string: f.tuning.length })
  const index = cursor?.bar ?? Math.min(page, f.bars.length - 1)
  const bar = f.bars[index]
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const cell = grid.current?.querySelector('th.sounding')
    if (!cell || !grid.current) return
    const bounds = grid.current.getBoundingClientRect()
    const target = cell.getBoundingClientRect()
    if (target.left < bounds.left || target.right > bounds.right) {
      grid.current.scrollLeft += target.left - bounds.left - bounds.width / 2
    }
  }, [cursor])
  const beat = bar.beats[selected.beat]
  const active = beat?.notes.find((n) => n.string === selected.string)
  const [custom, customize] = useState(false)
  const tuning = Object.keys(tunings).find((k) => String(tunings[k]) === String(f.tuning))
  function replace(changes: Partial<Bar>) {
    go(index)
    edit({ bars: f.bars.map((b, i) => (i === index ? { ...bar, ...changes } : b)) })
  }
  function editNotes(i: number, notes: Note[]) {
    replace({
      beats: bar.beats.map((b, j) =>
        i === j ? { ...b, notes: notes.sort((a, b) => a.string - b.string) } : b,
      ),
    })
  }
  function setNote(i: number, string: number, n?: Note) {
    const notes = bar.beats[i].notes.filter((x) => x.string !== string)
    if (n) notes.push(n)
    editNotes(i, notes)
  }
  function add(copy = false) {
    const next = copy ? bar : { ...bar, beats: rests(lengthOf(bar.meter)) }
    edit({ bars: [...f.bars.slice(0, index + 1), next, ...f.bars.slice(index + 1)] })
    go(index + 1)
  }
  function strings(count: number) {
    // Keep bass riffs on the lowest string, including when changing 7 → 6.
    const collision = f.bars.some((b) =>
      b.beats.some((x) => x.notes.some((n) => n.string === 6) && x.notes.some((n) => n.string === 7)),
    )
    if (
      collision &&
      !confirm(
        'Al pasar a seis cuerdas se perderá la nota de la séptima cuando coincida con la sexta. ¿Continuar?',
      )
    )
      return
    edit({
      tuning: standard.slice(0, count),
      bars: f.bars.map((b) => ({
        ...b,
        beats: b.beats.map((x) => ({
          ...x,
          notes: x.notes
            .filter((n) => n.string <= count || !x.notes.some((other) => other.string === count))
            .map((n) => ({ ...n, string: n.string === f.tuning.length ? count : n.string })),
        })),
      })),
    })
    choose({ beat: 0, string: count })
  }
  return (
    <>
      <div className="params">
        <label>
          Cuerdas
          <select value={f.tuning.length} onChange={(e) => strings(+e.target.value)}>
            <option>7</option>
            <option>6</option>
          </select>
        </label>
        <label>
          Afinación
          <select
            value={!custom && tuning ? tuning : 'Personalizada'}
            onChange={(e) => {
              const values = tunings[e.target.value]
              customize(!values)
              if (values) edit({ tuning: values })
            }}
          >
            {Object.keys(tunings)
              .filter((k) => tunings[k].length === f.tuning.length)
              .map((k) => (
                <option key={k}>{k}</option>
              ))}
            <option>Personalizada</option>
          </select>
        </label>
        <label>
          Tempo · BPM
          <input
            type="number"
            min={40}
            max={240}
            value={bar.bpm || ''}
            onChange={(e) => replace({ bpm: +e.target.value })}
          />
        </label>
        <label>
          Compás
          <select
            value={bar.meter}
            onChange={(e) => {
              const next = resizeMeter(bar, e.target.value)
              if (next) replace(next)
            }}
          >
            <option>4/4</option>
            <option>3/4</option>
            <option>6/8</option>
          </select>
        </label>
      </div>
      {(custom || !tuning) && (
        <div className="row tuners">
          {f.tuning.map((v, i) => (
            <label key={i}>
              {i + 1} · {pitch(v)}
              <select
                value={v}
                onChange={(e) =>
                  edit({ tuning: f.tuning.map((n, j) => (i === j ? +e.target.value : n)) })
                }
              >
                {Array.from({ length: 104 }, (_, n) => (
                  <option key={n} value={n}>
                    {pitch(n)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <section className="tab">
        <div className="row">
          <Guitar />
          <strong>Tablatura</strong>
          <small>
            COMPÁS {index + 1} / {f.bars.length}
          </small>
          <div className="push row">
            <button disabled={f.bars.length >= 16} onClick={() => add()}>
              <Plus />
              Compás
            </button>
            <button
              title="Duplicar compás"
              aria-label="Duplicar compás"
              disabled={f.bars.length >= 16}
              onClick={() => add(true)}
            >
              <Copy />
            </button>
            <button
              title="Eliminar compás"
              aria-label="Eliminar compás"
              disabled={f.bars.length === 1}
              onClick={() => {
                if (confirm('¿Eliminar compás ' + (index + 1) + '?')) {
                  go(Math.max(0, index - 1))
                  edit({ bars: f.bars.filter((_, i) => i !== index) })
                }
              }}
            >
              <Trash2 />
            </button>
          </div>
        </div>
        {f.bars.length > 1 && (
          <div className="row measures">
            {f.bars.map((b, i) => (
              <button key={i} disabled={!!cursor} aria-pressed={index === i} onClick={() => go(i)}>
                {i + 1} · {b.meter} · {b.bpm}
              </button>
            ))}
          </div>
        )}
        <div ref={grid} className="grid-wrap">
          <table>
            <thead>
              <tr>
                <th>FIG.</th>
                {bar.beats.map((b, i) => (
                  <th key={i} className={cursor?.beat === i ? 'sounding' : ''}>
                    <select
                      aria-label={'Figura ' + (i + 1)}
                      value={b.duration}
                      onChange={(e) => {
                        const beats = resize(bar, i, e.target.value as Duration)
                        if (beats) replace({ beats })
                      }}
                    >
                      {durations.map((d) => (
                        <option
                          key={d}
                          value={d}
                          disabled={
                            units[d] > bar.beats.slice(i).reduce((n, b) => n + units[b.duration], 0)
                          }
                        >
                          1/{16 / units[d]}
                        </option>
                      ))}
                    </select>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {f.tuning.map((n, s) => (
                <tr key={s}>
                  <th>{pitch(n)}</th>
                  {bar.beats.map((b, i) => {
                    const note = b.notes.find((n) => n.string === s + 1)
                    return (
                      <td
                        key={i}
                        className={
                          cursor?.beat === i
                            ? 'sounding'
                            : selected.beat === i && selected.string === s + 1
                              ? 'focus'
                              : ''
                        }
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          title={labels(note) || 'Traste 0–24 · Flechas para moverte'}
                          onKeyDown={(e) => {
                            const direction: Record<string, [number, number]> = {
                              ArrowUp: [-1, 0],
                              ArrowDown: [1, 0],
                              ArrowLeft: [0, -1],
                              ArrowRight: [0, 1],
                            }
                            const delta = direction[e.key]
                            if (!delta || e.ctrlKey || e.altKey || e.shiftKey) return
                            const [ds, di] = delta
                            const target = grid.current?.querySelector<HTMLInputElement>(
                              'tbody tr:nth-child(' +
                                (s + 1 + ds) +
                                ') td:nth-child(' +
                                (i + 2 + di) +
                                ') input',
                            )
                            if (target) {
                              e.preventDefault()
                              target.focus()
                            }
                          }}
                          aria-label={'Cuerda ' + (s + 1) + ' · Traste ' + (i + 1)}
                          className={note ? '' : 'empty'}
                          value={note?.fret ?? ''}
                          onFocus={(e) => {
                            choose({ beat: i, string: s + 1 })
                            e.target.select()
                          }}
                          onChange={(e) => {
                            const value = e.target.value
                            if (!value) setNote(i, s + 1)
                            else if (/^\d{1,2}$/.test(value) && Number(value) <= 24)
                              setNote(i, s + 1, { ...note, string: s + 1, fret: +value })
                          }}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th />
                {bar.beats.map((b, i) => (
                  <th key={i}>
                    {!b.notes.length ? 'Sil.' : Array.from(new Set(b.notes.map(labels))).join(' ')}
                  </th>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="row effects">
          <span>
            {active ? 'Cuerda ' + active.string + ' · ' + (selected.beat + 1) : 'Trastes 0–24'}
          </span>
          {techniques.map((k) => (
            <button
              key={k}
              disabled={!active}
              aria-pressed={!!active?.[k]}
              onClick={() =>
                active &&
                setNote(selected.beat, active.string, { ...active, [k]: !active[k] || undefined })
              }
            >
              {effects[k]}
            </button>
          ))}
          <button disabled={!beat?.notes.length} onClick={() => editNotes(selected.beat, [])}>
            Silencio
          </button>
        </div>
        <Player f={f} move={move} />
      </section>
    </>
  )
}
