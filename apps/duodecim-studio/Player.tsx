import { useEffect, useRef, useState } from 'react'
import { Play, Pause, Square, Repeat, Timer, Volume2 } from 'lucide-react'
import { units, type Fragment, type Note } from './score'

type Cursor = { bar: number; beat: number }
type Frame = Cursor & { at: number; click?: number; notes: Note[]; duration: number }

function sequence({ bars }: Fragment, speed: number) {
  const frames: Frame[] = []
  let time = 0
  bars.forEach(({ beats, bpm, meter }, bar) => {
    const tick = 15 / bpm / speed
    let offset = 0
    beats.forEach(({ duration, notes }, beat) => {
      for (let i = 0; i < units[duration]; i++, offset++) {
        const pulse = offset % (meter === '6/8' ? 6 : 4) === 0
        if (!i || pulse)
          frames.push({
            at: time + i * tick,
            bar,
            beat,
            click: pulse ? (offset ? 950 : 1420) : undefined,
            notes: i ? [] : notes,
            duration: units[duration] * tick,
          })
      }
      time += units[duration] * tick
    })
  })
  return { frames, length: time }
}

// Schedule against the audio clock, including clicks inside sustained notes.
function engine(
  f: Fragment,
  speed: number,
  drive: boolean,
  controls: { volume: number; loop: boolean; click: boolean },
  move: (cursor: Cursor | null) => void,
  ended: () => void,
) {
  const ctx = new AudioContext()
  const output = ctx.createGain()
  output.connect(ctx.destination)
  const guitar = ctx.createGain()
  guitar.gain.value = drive ? 0.25 : 0.7
  guitar.connect(output)
  const amp = ctx.createWaveShaper()
  amp.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 11))
  if (drive) amp.connect(guitar)
  const partials = new Float32Array([0, 1, 0.47, 0.26, 0.13, 0.1, 0.07, 0.025, 0.03, 0.01])
  const wave = ctx.createPeriodicWave(new Float32Array(partials.length), partials)
  const { frames, length } = sequence(f, speed)
  let base = ctx.currentTime + 0.045,
    pos = 0,
    done = false
  const pending: { at: number; frame: Frame }[] = []
  function tone(at: number, hz: number, duration: number, note?: Note, target?: number) {
    const oscillator = ctx.createOscillator()
    const env = ctx.createGain()
    const end =
      at +
      Math.min(
        duration,
        note?.deadNote ? 0.04 : note?.palmMute ? 0.095 : note?.staccato ? 0.125 : duration,
      )
    if (note) oscillator.setPeriodicWave(wave)
    oscillator.frequency.setValueAtTime(hz, at)
    if (target) oscillator.frequency.exponentialRampToValueAtTime(target, end)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(note?.ghostNote ? 0.055 : 0.2, at + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    oscillator.connect(env).connect(note ? (drive ? amp : guitar) : output)
    oscillator.start(at)
    oscillator.stop(end + 0.01)
  }
  let lastVolume = -1
  function schedule() {
    if (done || ctx.state === 'suspended') return
    const now = ctx.currentTime
    if (lastVolume !== controls.volume) {
      output.gain.setTargetAtTime(controls.volume, now, 0.01)
      lastVolume = controls.volume
    }
    while (pos < frames.length && base + frames[pos].at < now + 0.13) {
      const frame = frames[pos++]
      const at = base + frame.at
      pending.push({ at, frame })
      if (controls.click && frame.click) tone(at, frame.click, 0.038)
      for (const note of frame.notes) {
        const midi = f.tuning[note.string - 1]
        const hz = (fret: number) => 440 * 2 ** ((midi + fret - 69) / 12)
        const next = f.bars[frame.bar].beats[frame.beat + 1]?.notes.find((n) => n.string === note.string)
        tone(
          at,
          hz(note.fret),
          frame.duration * (note.letRing ? 1.5 : 1),
          note,
          note.slide && next ? hz(next.fret) : undefined,
        )
      }
      if (pos === frames.length && controls.loop) {
        pos = 0
        base += length
      }
    }
    while (pending.length && pending[0].at <= now) move(pending.shift()!.frame)
    if (now >= base + length) {
      stop()
      ended()
    }
  }
  const timer = setInterval(schedule, 25)
  function stop() {
    if (done) return
    done = true
    clearInterval(timer)
    move(null)
    void ctx.close()
  }
  schedule()
  return { ctx, stop }
}

export default function Player({ f, move }: { f: Fragment; move: (c: Cursor | null) => void }) {
  const [state, change] = useState<'idle' | 'playing' | 'paused'>('idle')
  const [speed, rate] = useState(1)
  const [drive, distort] = useState(false)
  const [settings, update] = useState({ loop: false, click: false, volume: 0.65 })
  const [error, report] = useState('')
  const controls = useRef({ ...settings })
  Object.assign(controls.current, settings)
  const player = useRef<ReturnType<typeof engine> | null>(null)
  function done() {
    player.current = null
    change('idle')
  }
  function stop() {
    player.current?.stop()
    done()
  }
  useEffect(() => stop, [f.bars, f.tuning])
  async function toggle() {
    if (f.bars.some((b) => !Number.isInteger(b.bpm) || b.bpm < 40 || b.bpm > 240)) {
      report('Revisá el tempo de cada compás (40–240 BPM).')
      return
    }
    if (f.tuning.some((m, i) => i > 0 && m >= f.tuning[i - 1])) {
      report('Ordená las cuerdas de la más aguda a la más grave.')
      return
    }
    report('')
    try {
      if (!player.current) player.current = engine(f, speed, drive, controls.current, move, done)
      const active = player.current
      if (state === 'playing') await active.ctx.suspend()
      else await active.ctx.resume()
      if (player.current === active) change(state === 'playing' ? 'paused' : 'playing')
    } catch {
      stop()
      report('No se pudo iniciar el audio. Revisá la salida del equipo.')
    }
  }
  const playing = state === 'playing'
  return (
    <div className="row player">
      <button
        className="accent"
        aria-label={playing ? 'Pausar' : 'Reproducir'}
        title={playing ? 'Pausar' : 'Reproducir'}
        onClick={toggle}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <button aria-label="Detener" title="Detener" onClick={stop}>
        <Square />
      </button>
      <button
        aria-label="Bucle"
        title="Bucle"
        aria-pressed={settings.loop}
        onClick={() => update({ ...settings, loop: !settings.loop })}
      >
        <Repeat />
      </button>
      <button
        aria-label="Metrónomo"
        title="Metrónomo"
        aria-pressed={settings.click}
        onClick={() => update({ ...settings, click: !settings.click })}
      >
        <Timer />
      </button>
      <select
        aria-label="Velocidad"
        value={speed}
        onChange={(e) => {
          stop()
          rate(+e.target.value)
        }}
      >
        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
          <option key={n} value={n}>
            {n}×
          </option>
        ))}
      </select>
      <select
        aria-label="Sonido"
        value={Number(drive)}
        onChange={(e) => {
          stop()
          distort(!!+e.target.value)
        }}
      >
        <option value="0">Limpia</option>
        <option value="1">Distorsión</option>
      </select>
      <Volume2 />
      <input
        type="range"
        aria-label="Volumen"
        min="0"
        max="1"
        step=".01"
        value={settings.volume}
        onChange={(e) => update({ ...settings, volume: +e.target.value })}
      />
      {error && <span role="alert">{error}</span>}
    </div>
  )
}
