import './knowledge.css'
import { useState, useEffect } from 'react'
import { api } from '../../apps/duodecim-studio/Services.tsx'
type Retrieval = {
  ms: number
  semanticAvailable: boolean
  results: {
    key: string
    source: string
    description: string
    start: number
    size: number
    bpm: number
    semantic: number | null
    musical: number
    combined: number
    explicit: string[]
    inferred: string[]
  }[]
}
type FileInfo = {
  path: string
  title?: string
  artist?: string
  state: string
  category: string
  tracks?: unknown[]
  techniques?: string[]
}
type Info = {
  root: string
  running: boolean
  status: Record<string, string | number>
  summary?: Record<string, unknown>
  files?: FileInfo[]
}
export default function Knowledge() {
  const [info, set] = useState<Info>(),
    [root, folder] = useState(''),
    [query, search] = useState(''),
    [results, show] = useState<Retrieval>(),
    [error, warn] = useState(''),
    [waiting, wait] = useState(false)
  async function run(action: string) {
    wait(true)
    warn('')
    try {
      const body = { action, root, query }
      if (action === 'choose') folder((await api<{ root: string }>('knowledge', body)).root)
      else if (action === 'search') show(await api<Retrieval>('knowledge', body))
      else {
        const data = await api<Info>('knowledge', body)
        set(data)
        if (data.running) show(undefined)
        if (!root || (!data.running && !data.status.error && action !== 'report')) folder(data.root)
      }
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void run('report')
  }, [])
  useEffect(() => {
    if (!info?.running) return
    const id = setTimeout(() => void run('report'), 1000)
    return () => clearTimeout(id)
  }, [info])
  const files = info?.files ?? [],
    s = info?.summary
  const matches = files.filter((f) =>
    JSON.stringify([f.path, f.title, f.artist, f.category, f.tracks, f.techniques])
      .toLowerCase()
      .includes(query.toLowerCase()),
  )
  return (
    <main className="knowledge">
      <h2>Musical Knowledge</h2>
      <section>
        <div className="row">
          <input
            aria-label="Carpeta de tablaturas"
            placeholder="Ruta absoluta de la biblioteca"
            value={root}
            onChange={(e) => folder(e.target.value)}
          />
          <button disabled={waiting || info?.running} onClick={() => run('choose')}>
            Elegir carpeta
          </button>
          <button disabled={waiting || info?.running} onClick={() => run('scan')}>
            Escanear
          </button>
          <button
            className="accent"
            disabled={waiting || info?.running}
            onClick={() => run('index')}
          >
            Actualizar índice
          </button>
          {info?.running && <button onClick={() => run('cancel')}>Cancelar</button>}
        </div>
        <p>
          Lectura recursiva · El índice se guarda en este equipo. Actualizar libera el motor de
          Studio para usar Hybrid en 8092.
        </p>
        <p role="status">
          {error ||
            Object.entries(info?.status ?? {})
              .map(([k, v]) => k + ' ' + v)
              .join(' · ')}
        </p>
        {s && (
          <>
            <strong>
              {String(s.total)} archivos · {String(s.unique)} partituras únicas · {String(s.bars)}{' '}
              compases · {String(s.embedded)} de {String(s.fragments)} fragmentos con vector
            </strong>
            <details>
              <summary>Estadísticas, técnicas y duplicados</summary>
              <pre>{JSON.stringify(s, null, 2)}</pre>
            </details>
            <details>
              <summary>Incompatibles y pendientes</summary>
              {files
                .filter((f) => f.state !== 'parsed')
                .map((f) => (
                  <p key={f.path}>
                    {f.state} · {f.path}
                  </p>
                ))}
            </details>
          </>
        )}
      </section>
      <section>
        <div className="row">
          <input
            placeholder="Canción, artista, instrumento o consulta musical"
            aria-label="Buscar música"
            value={query}
            onChange={(e) => search(e.target.value)}
            maxLength={1000}
          />
          <button
            disabled={waiting || info?.running || !query.trim()}
            onClick={() => run('search')}
          >
            {waiting ? 'Procesando…' : 'Probar recuperación'}
          </button>
        </div>
        {results && (
          <>
            <p>
              {results.ms} ms ·{' '}
              {results.semanticAvailable
                ? 'Ranking híbrido'
                : 'Cobertura semántica parcial o ausente'}
            </p>
            {results.results.map((r) => (
              <article key={r.key}>
                <strong>{r.source}</strong>
                <p>
                  Compases {r.start}–{r.start + r.size - 1} · {r.bpm} BPM · {r.description}
                </p>
                <p>
                  Semántica {r.semantic?.toFixed(3) ?? '—'} · Musical {r.musical.toFixed(3)} ·
                  Combinada {r.combined.toFixed(3)}
                </p>
                <p>
                  Explícito · {r.explicit.join(', ') || '—'}
                  <br />
                  Inferido · {r.inferred.join(', ') || '—'}
                </p>
              </article>
            ))}
            <details>
              <summary>Ver datos de recuperación</summary>
              <pre>{JSON.stringify(results, null, 2)}</pre>
            </details>
          </>
        )}
        <p>{matches.length} coincidencias locales</p>
        {matches.map((f) => (
          <details key={f.path}>
            <summary>
              {f.artist} {f.title || f.path} · {f.category}
            </summary>
            <pre>{JSON.stringify(f, null, 2)}</pre>
          </details>
        ))}
      </section>
    </main>
  )
}
