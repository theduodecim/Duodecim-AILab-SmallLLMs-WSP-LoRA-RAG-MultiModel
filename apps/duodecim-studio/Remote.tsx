import { useState, useEffect } from 'react'
import { api } from './Services.tsx'

type Config = {
  remote: {
    baseUrl: string
    modelId: string
    maxTokens: number
    temperature: number
    configured: boolean
  }
  tavily: {
    enabled: boolean
    automatic: boolean
    limit: number
    timeout: number
    configured: boolean
  }
}
type Section = keyof Config

export default function Remote({ onChange }: { onChange?: (data: Config) => void } = {}) {
  const [data, set] = useState<Config>()
  const [message, notify] = useState('')
  const [pending, wait] = useState(false)
  useEffect(() => {
    api<Config>('remote')
      .then(set)
      .catch((e) => notify(e.message))
  }, [])
  async function request(section: Section, action: string, form?: HTMLFormElement) {
    const value: Record<string, string | boolean | number> = {}
    if (form) {
      const fields = new FormData(form)
      for (const [name, item] of fields)
        value[name] = ['maxTokens', 'temperature', 'timeout', 'limit'].includes(name)
          ? Number(item)
          : String(item)
      if (section === 'tavily') {
        value.enabled = fields.has('enabled')
        value.automatic = fields.has('automatic')
      }
      const secret = form.querySelector<HTMLInputElement>('input[type=password]')
      if (secret) secret.value = ''
    }
    if (action === 'clear' && !confirm('¿Quitar esta clave y su configuración?')) return
    wait(true)
    notify('')
    try {
      const saved = await api<Config>('remote', { action, section, value })
      set(saved)
      onChange?.(saved)
      notify(
        action === 'test'
          ? 'Conexión verificada.'
          : action === 'clear'
            ? 'Configuración eliminada.'
            : 'Configuración guardada.',
      )
    } catch (e) {
      notify((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details>
      <summary>Conexiones externas</summary>
      <p>
        Las claves se protegen con tu cuenta de Windows. Dejá el campo en blanco para conservar la
        clave. Guardá antes de probar. Las pruebas hacen consultas reales y pueden consumir crédito.
      </p>
      {data &&
        (['remote', 'tavily'] as const).map((section) => {
          const remote = section === 'remote'
          const config = data[section]
          return (
            <form
              key={JSON.stringify(config) + section}
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault()
                void request(section, 'save', e.currentTarget)
              }}
            >
              <fieldset disabled={pending}>
                <legend>
                  {remote ? 'Remoto' : 'Tavily'} ·{' '}
                  {config.configured ? 'Clave guardada' : 'Sin clave'}
                </legend>
                {remote ? (
                  <p>
                    La consigna y el contexto musical se envían al servidor elegido. Usá una URL de
                    confianza compatible con chat completions.
                  </p>
                ) : (
                  <p>
                    Al buscar se envía parte de la consigna a Tavily. La prueba usa una consulta
                    genérica incluso si la búsqueda está desactivada.
                  </p>
                )}
                <div className="gen-grid">
                  {remote ? (
                    <>
                      <label>
                        Base URL
                        <input
                          name="baseUrl"
                          type="url"
                          required
                          placeholder="https://…/v1"
                          defaultValue={data.remote.baseUrl}
                        />
                      </label>
                      <label>
                        Model ID
                        <input name="modelId" required defaultValue={data.remote.modelId} />
                      </label>
                      <label>
                        Max Tokens
                        <input
                          type="number"
                          min={16}
                          max={4096}
                          required
                          name="maxTokens"
                          defaultValue={data.remote.maxTokens}
                        />
                      </label>
                      <label>
                        Temperature
                        <input
                          type="number"
                          min={0}
                          max={2}
                          step="0.01"
                          required
                          name="temperature"
                          defaultValue={data.remote.temperature}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label>
                        <input
                          style={{ width: 'auto', display: 'inline' }}
                          type="checkbox"
                          name="enabled"
                          defaultChecked={data.tavily.enabled}
                        />{' '}
                        Activar Tavily
                      </label>
                      <label>
                        <input
                          style={{ width: 'auto', display: 'inline' }}
                          type="checkbox"
                          name="automatic"
                          defaultChecked={data.tavily.automatic}
                        />{' '}
                        Búsqueda automática
                      </label>
                      <label>
                        Resultados
                        <input
                          type="number"
                          name="limit"
                          min={1}
                          max={8}
                          required
                          defaultValue={data.tavily.limit}
                        />
                      </label>
                      <label>
                        Espera (segundos)
                        <input
                          type="number"
                          name="timeout"
                          min={1}
                          max={30}
                          required
                          defaultValue={data.tavily.timeout}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    API Key · {remote ? 'Remoto' : 'Tavily'}
                    <input
                      type="password"
                      name="key"
                      autoComplete="new-password"
                      maxLength={2048}
                    />
                  </label>
                </div>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <button type="submit">Guardar {remote ? 'Remoto' : 'Tavily'}</button>
                  <button
                    type="button"
                    disabled={!config.configured}
                    onClick={() => request(section, 'test')}
                  >
                    Probar conexión
                  </button>
                  <button type="button" onClick={() => request(section, 'clear')}>
                    Olvidar configuración
                  </button>
                </div>
              </fieldset>
            </form>
          )
        })}
      <p role="status">{pending ? 'Procesando…' : message}</p>
    </details>
  )
}
