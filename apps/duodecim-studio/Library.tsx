import { useState } from 'react'
import { Library, AudioLines, Plus, Copy, Star, Trash2, GitCompare, PenLine } from 'lucide-react'
import { first, pitch, rests, migrate, type Fragment, type Bar, units } from './score'

export type Version = { id: string; fragment: Fragment; favorite: boolean; tags: string; notes: string }
export const storageKey = 'studio.music.v2'
export function readLibrary(): Version[] {
  const raw = localStorage.getItem(storageKey)
  if (raw) return JSON.parse(raw)
  const previous = JSON.parse(localStorage.getItem('studio.music.v1') || '[]')
  return previous.map((f: Fragment & { id: string }) => ({
    id: f.id,
    fragment: migrate(f),
    favorite: false,
    tags: '',
    notes: '',
  }))
}

function notation(b?: Bar) {
  return b
    ? b.beats
        .map((x) => x.notes.map((n) => n.string + '·' + n.fret).join('+') || '–')
        .map((n, i) => n + '/' + 16 / units[b.beats[i].duration])
        .join('  ')
    : '—'
}
function describe(f: Fragment, i: number) {
  const b = f.bars[i]
  return b ? b.bpm + ' bpm · ' + b.meter + ' | ' + notation(b) : '—'
}

export default function Browser({
  history,
  load,
  store,
  f,
  validate,
}: {
  history: Version[]
  load: (f: Fragment, tags?: string, notes?: string, dirty?: boolean) => void
  store: (entries: Version[]) => void
  f: Fragment
  validate: (f: Fragment) => Promise<unknown>
}) {
  const [search, find] = useState('')
  const [favorites, filter] = useState(false)
  const [compare, choose] = useState<Version>()
  const [json, setJson] = useState('')
  const [error, report] = useState('')
  function update(changed: Version) {
    store(history.map((x) => (x.id === changed.id ? changed : x)))
  }
  function duplicate(v: Version) {
    store([
      {
        ...v,
        id: crypto.randomUUID(),
        fragment: { ...v.fragment, title: v.fragment.title.slice(0, 72) + ' · copia' },
      },
      ...history,
    ])
  }
  const results = history.filter(
    ({ fragment, tags, notes, favorite }) =>
      (!favorites || favorite) &&
      [fragment.title, tags, notes].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  async function importScore() {
    try {
      const data = JSON.parse(json)
      if (typeof data?.prompt !== 'string' || data.prompt.length > 1000 || !Array.isArray(data.bars))
        throw Error('Se requiere un fragmento de Studio v2.')
      await validate(data)
      load(
        { title: data.title, prompt: data.prompt, bars: data.bars, tuning: data.tuning },
        '',
        '',
        true,
      )
      report('')
    } catch (e) {
      report((e as Error).message)
    }
  }
  return (
    <aside>
      <div className="row">
        <Library />
        Biblioteca
        <button
          aria-label="Nuevo"
          className="push"
          onClick={() =>
            load({ ...first, title: 'Nuevo fragmento', bars: [{ ...first.bars[0], beats: rests(16) }] })
          }
        >
          <Plus />
        </button>
      </div>
      <h4>REFERENCIA</h4>
      <button className="item" onClick={() => load(first)}>
        <AudioLines />
        First Contact
      </button>
      <h4>VERSIONES · {history.length}</h4>
      <div className="row search">
        <input
          aria-label="Buscar"
          placeholder="Buscar título o etiqueta"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <button
          aria-label="Solo favoritos"
          title="Solo favoritos"
          aria-pressed={favorites}
          onClick={() => filter(!favorites)}
        >
          <Star />
        </button>
      </div>
      {!results.length && (
        <p>{history.length ? 'Sin coincidencias.' : 'Guardá una versión para volver a editarla acá.'}</p>
      )}
      {results.map((v) => {
        const { id, fragment, tags, notes, favorite } = v
        return (
          <div className="entry" key={id}>
            <button className="item" onClick={() => load(fragment, tags, notes)}>
              <div>
                {fragment.title}
                <br />
                <span>
                  {fragment.bars.length} comp. · {fragment.bars[0].bpm} BPM · {fragment.bars[0].meter}
                  <br />
                  {tags}
                </span>
              </div>
            </button>
            <div className="row">
              <button
                title="Favorito"
                aria-label="Favorito"
                aria-pressed={favorite}
                onClick={() => update({ ...v, favorite: !favorite })}
              >
                <Star />
              </button>
              <button
                title="Renombrar"
                aria-label="Renombrar"
                onClick={() => {
                  const title = prompt('Nombre de la versión', fragment.title)?.trim()
                  if (title && title.length <= 80) update({ ...v, fragment: { ...fragment, title } })
                }}
              >
                <PenLine />
              </button>
              <button title="Duplicar" aria-label="Duplicar" onClick={() => duplicate(v)}>
                <Copy />
              </button>
              <button title="Comparar con el editor" aria-label="Comparar" onClick={() => choose(v)}>
                <GitCompare />
              </button>
              <button
                title="Eliminar"
                aria-label={'Eliminar ' + fragment.title}
                onClick={() => {
                  if (confirm('¿Eliminar esta versión de ' + fragment.title + '?'))
                    store(history.filter((x) => x.id !== id))
                }}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        )
      })}
      {compare && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal()
          }}
          onCancel={() => choose(undefined)}
        >
          <div className="row">
            <strong>Comparar versiones</strong>
            <button className="push" onClick={() => choose(undefined)}>
              Cerrar
            </button>
          </div>
          <p>Notación · cuerda·traste / figura · + acorde · – silencio</p>
          <div className="versions">
            {[f, compare.fragment].map((version, j) => (
              <div key={j}>
                <b>
                  {j ? 'Biblioteca' : 'Editor'} · {version.title}
                </b>
                <p>{version.tuning.map(pitch).join(' ')}</p>
                {Array.from(
                  { length: Math.max(f.bars.length, compare.fragment.bars.length) },
                  (_, i) => (
                    <p
                      key={i}
                      className={
                        JSON.stringify(f.bars[i]) !== JSON.stringify(compare.fragment.bars[i])
                          ? 'changed'
                          : ''
                      }
                    >
                      {i + 1}. {describe(version, i)}
                    </p>
                  ),
                )}
              </div>
            ))}
          </div>
        </dialog>
      )}
      <details>
        <summary>Intercambiar JSON</summary>
        <p>Copiá el fragmento o pegá otro en formato Studio v2.</p>
        <button onClick={() => setJson(JSON.stringify(f))}>Mostrar actual</button>
        <textarea
          aria-label="JSON"
          maxLength={200000}
          value={json}
          onChange={(e) => setJson(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <button onClick={importScore}>Importar al editor</button>
        {error && <p role="alert">{error}</p>}
      </details>
    </aside>
  )
}
