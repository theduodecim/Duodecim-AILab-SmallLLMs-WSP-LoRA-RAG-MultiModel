import { useState, useEffect } from 'react'

type Info = {
  models: string[]
  used: number | null
  total: number | null
  occupied: boolean
  owned: boolean
  mode: string
}
export default function Services({
  model,
  refresh,
  lab,
}: {
  model: string
  refresh: () => void
  lab: boolean
}) {
  const [info, set] = useState<Info>()
  const [busy, lock] = useState(false)
  const [error, tell] = useState('')
  async function update(action = 'status') {
    lock(true)
    tell('')
    try {
      const response = await fetch('/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, model }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      set(data)
      if (action !== 'status') refresh()
    } catch (e) {
      tell((e as Error).message)
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    void update()
  }, [])
  const unavailable = !info?.models.includes(model)
  return (
    <div className="service">
      <div className="row">
        <button disabled={busy || info?.occupied || unavailable} onClick={() => update('text')}>
          Iniciar texto
        </button>
        <button disabled={busy || info?.occupied || unavailable} onClick={() => update('embeddings')}>
          Iniciar SMTR
        </button>
        <button disabled={busy || !info?.owned} onClick={() => update('stop')}>
          Detener
        </button>
        <button disabled={busy} onClick={() => update('refresh')}>
          Revisar servicios
        </button>
      </div>
      <span>
        {busy
          ? 'Consultando servicios…'
          : error ||
            (info?.owned
              ? 'Activo · ' + info.mode
              : info?.occupied
                ? 'Puerto 8091 ocupado por otro proceso. Studio no puede detenerlo.'
                : unavailable
                  ? 'Modelo local no disponible'
                  : 'Motor detenido')}
        {info &&
          ' · VRAM ' + (info.used === null ? 'sin datos' : info.used + ' / ' + info.total + ' MiB')}
      </span>
      {lab && info && (
        <p>
          GGUF detectados · {info.models.join(', ') || 'ninguno'} · Se comprueban los hashes al iniciar.
        </p>
      )}
    </div>
  )
}
