import { useState } from 'react'
import { Cloud, Globe2, LoaderCircle, Settings, X } from 'lucide-react'
import './connections.css'

export type Config = {
  remote: {
    baseUrl: string
    modelId: string
    timeout: number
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
export type Section = keyof Config

export function Gear({
  name,
  open,
  disabled,
}: {
  name: string
  open: () => void
  disabled: boolean
}) {
  return (
    <button
      type="button"
      className="connection-gear"
      disabled={disabled}
      aria-label={'Configurar ' + name}
      title={'Configurar ' + name}
      onClick={open}
    >
      <Settings />
    </button>
  )
}

type Props = {
  data: Config
  section: Section
  enable: boolean
  close: () => void
  submit: (action: 'connect' | 'clear' | 'save', value?: object) => Promise<void>
}
export default function ConnectionDialog({ data, section, enable, close, submit }: Props) {
  const [pending, setPending] = useState('')
  const [error, fail] = useState('')
  const remote = section === 'remote'
  const configured = data[section].configured
  const name = remote ? 'Remoto' : 'Tavily'
  const [enabled, toggle] = useState(enable || data.tavily.enabled)
  const probe = remote || enabled
  const [base, setBase] = useState(data.remote.baseUrl)
  const keyNeeded =
    !configured || (remote && base.trim().replace(/\/+$/, '') !== data.remote.baseUrl)
  async function send(form?: HTMLFormElement) {
    if (!form && !confirm('¿Olvidar la configuración y la clave de ' + name + '?')) return
    fail('')
    setPending(!form ? 'Eliminando…' : probe ? 'Conectando…' : 'Guardando…')
    try {
      if (!form) return await submit('clear')
      const fields = new FormData(form)
      const key = String(fields.get('key') ?? '')
      await submit(
        probe ? 'connect' : 'save',
        remote
          ? {
              baseUrl: base.trim(),
              key,
              modelId: String(fields.get('modelId')).trim(),
              timeout: Number(fields.get('timeout')),
              maxTokens: Number(fields.get('maxTokens')),
              temperature: Number(fields.get('temperature')),
            }
          : {
              key,
              enabled,
              automatic: fields.get('mode') === 'auto',
              limit: Number(fields.get('limit')),
              timeout: Number(fields.get('timeout')),
            },
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setPending('')
    }
  }
  return (
    <dialog
      className="connection-dialog"
      aria-labelledby="connection-title"
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      onCancel={(ev) => {
        ev.preventDefault()
        if (!pending) close()
      }}
    >
      <form
        autoComplete="off"
        onSubmit={(ev) => {
          ev.preventDefault()
          void send(ev.currentTarget)
        }}
      >
        <fieldset disabled={!!pending}>
          <div className="row">
            <div className="connection-mark">{remote ? <Cloud /> : <Globe2 />}</div>
            <h2 id="connection-title">{remote ? 'Modelo remoto' : 'Búsqueda con Tavily'}</h2>
            <button
              className="connection-gear push"
              aria-label="Cerrar"
              type="button"
              onClick={close}
            >
              <X />
            </button>
          </div>
          <p>
            {remote
              ? 'Usá una URL base compatible con chat completions. HTTP se admite sólo en el equipo local.'
              : 'Tavily recibe parte de la consigna para buscar referencias musicales. Elegí cuándo consultarlo.'}
          </p>
          <div className="connection-fields">
            {remote ? (
              <label className="wide">
                URL base
                <input
                  type="url"
                  placeholder="https://servidor.com/v1"
                  required
                  value={base}
                  onChange={(ev) => setBase(ev.target.value)}
                />
              </label>
            ) : (
              <>
                <label>
                  Estado
                  <select
                    value={enabled ? 'on' : 'off'}
                    onChange={(ev) => toggle(ev.target.value === 'on')}
                  >
                    <option value="on">Activado</option>
                    <option value="off">Desactivado</option>
                  </select>
                </label>
                <label>
                  Búsqueda
                  <select name="mode" defaultValue={data.tavily.automatic ? 'auto' : 'manual'}>
                    <option value="manual">Manual</option>
                    <option value="auto">Automática</option>
                  </select>
                </label>
              </>
            )}
            <label className="wide">
              API Key
              <input
                type="password"
                name="key"
                autoComplete="new-password"
                required={keyNeeded}
                maxLength={2048}
                placeholder={
                  keyNeeded ? 'Ingresá tu clave' : 'Dejá en blanco para conservar la clave guardada'
                }
              />
            </label>
            {remote ? (
              <>
                <label className="wide">
                  Model ID
                  <input
                    name="modelId"
                    required
                    defaultValue={data.remote.modelId}
                    placeholder="Identificador del modelo"
                  />
                </label>
                <label>
                  Max Tokens
                  <input
                    type="number"
                    min="16"
                    max="4096"
                    name="maxTokens"
                    required
                    defaultValue={data.remote.maxTokens}
                  />
                </label>
                <label>
                  Temperature
                  <input
                    type="number"
                    min="0"
                    max="2"
                    step="0.01"
                    name="temperature"
                    required
                    defaultValue={data.remote.temperature}
                  />
                </label>
                <label className="wide">
                  Tiempo de espera por consulta (segundos)
                  <input
                    name="timeout"
                    type="number"
                    required
                    min="1"
                    max="240"
                    defaultValue={data.remote.timeout ?? 120}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Resultados
                  <input
                    type="number"
                    name="limit"
                    min="1"
                    max="8"
                    required
                    defaultValue={data.tavily.limit}
                  />
                </label>
                <label>
                  Espera (segundos)
                  <input
                    type="number"
                    name="timeout"
                    min="1"
                    max="30"
                    required
                    defaultValue={data.tavily.timeout}
                  />
                </label>
              </>
            )}
          </div>
          <p className="key-note">
            Windows protege tu clave.{probe ? ' La prueba de conexión puede consumir crédito.' : ''}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="row connection-actions">
            {configured && (
              <button type="button" className="forget" onClick={() => send()}>
                Olvidar clave
              </button>
            )}
            <button className="push" type="button" onClick={close}>
              Cancelar
            </button>
            <button type="submit" className="accent" aria-live="polite">
              {pending && <LoaderCircle className="spin" />}
              {pending || (probe ? 'Guardar y conectar' : 'Guardar')}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  )
}
