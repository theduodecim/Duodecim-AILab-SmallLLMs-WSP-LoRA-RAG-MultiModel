import { useEffect, useState } from 'react'
import { api } from './Services.tsx'
import type { Fragment } from './score'

type Props = {
  operation: 'export' | 'open'
  fragment: Fragment
  exported: string
  record: (path: string) => void
  tell: (message: string) => void
  close: () => void
}

type Result = { file: string; conflict?: boolean; overwrite?: string }

export default function Export({ operation, fragment, exported, record, tell, close }: Props) {
  const [folder, setFolder] = useState('')
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState<Result & { open: boolean }>()
  const opening = operation === 'open'
  async function run(task: () => Promise<void>) {
    setPending(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPending(false)
    }
  }
  function directory(action: string) {
    return run(async () => {
      const current = await api<{ folder: string }>('folder', {
        action,
        confirmed: action !== 'status',
      })
      setFolder(current.folder)
      setConflict(undefined)
    })
  }
  useEffect(() => {
    if (opening) setPending(false)
    else void directory('status')
  }, [])
  function submit(open: boolean) {
    return run(async () => {
      let file = exported
      if (!opening) {
        const result = await api<Result>('export', {
          fragment,
          confirmed: true,
          overwrite: conflict?.overwrite,
        })
        if (result.conflict) {
          setConflict({ ...result, open })
          return
        }
        file = result.file
        record(file)
        tell('GP5 guardado en ' + file)
      }
      if (open) {
        try {
          await api('open', { file, confirmed: true })
          tell(
            (opening ? '' : 'GP5 guardado en ' + file + ' · ') +
              'Solicitud de apertura enviada a TuxGuitar.',
          )
        } catch (e) {
          if (opening) throw e
          tell('GP5 guardado en ' + file + ' · ' + (e as Error).message)
        }
      }
      close()
    })
  }
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      aria-labelledby="gp5-dialog"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) close()
      }}
    >
      <strong id="gp5-dialog">
        {opening ? 'Abrir en TuxGuitar' : conflict ? '¿Sobrescribir el archivo?' : 'Exportar GP5'}
      </strong>
      {opening ? (
        <p>{exported}</p>
      ) : (
        <>
          <p>
            {fragment.title} · {fragment.bars.length}{' '}
            {fragment.bars.length === 1 ? 'compás' : 'compases'}
          </p>
          <p>{conflict?.file ?? folder}</p>
          <div className="row">
            <button disabled={pending} onClick={() => directory('choose')}>
              Elegir carpeta
            </button>
            <button disabled={pending || !folder} onClick={() => directory('open')}>
              Abrir carpeta
            </button>
          </div>
          <p>
            {conflict
              ? 'El archivo existente será reemplazado' +
                (conflict.open ? ' y se abrirá en TuxGuitar.' : '.')
              : 'Podés seguir editando sin crear archivos.'}
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {pending && <p role="status">Procesando…</p>}
      <div className="row">
        <button disabled={pending} onClick={close}>
          {opening ? 'Cancelar' : 'Seguir editando'}
        </button>
        {opening ? (
          <button disabled={pending} className="accent push" onClick={() => submit(true)}>
            Confirmar
          </button>
        ) : conflict ? (
          <button disabled={pending} className="accent push" onClick={() => submit(conflict.open)}>
            Sobrescribir
          </button>
        ) : (
          <>
            <button disabled={pending || !folder} className="push" onClick={() => submit(false)}>
              Exportar solamente
            </button>
            <button disabled={pending || !folder} className="accent" onClick={() => submit(true)}>
              Exportar y abrir
            </button>
          </>
        )}
      </div>
    </dialog>
  )
}
