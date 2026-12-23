const roots = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

// Ascending adjacent strings, root in the bass. Keep only compact fingerings.
function shapes(symbol, tuning) {
  const match = /^([A-G])([#b]?)(5|m)?$/.exec(symbol)
  if (!match) throw Error('Acorde inválido. Usá símbolos como B5, G, D o Am.')
  const [, name, accidental, quality] = match
  const root = roots[name] + { '#': 1, b: -1, '': 0 }[accidental]
  const intervals = quality === '5' ? [0, 7] : [0, quality === 'm' ? 3 : 4, 7]
  const candidates = []
  for (let s = tuning.length; s >= intervals.length; s--) {
    const base = tuning[s - 1]
    const low = base + ((((root - base) % 12) + 12) % 12)
    const notes = intervals.map((step, i) => ({
      string: s - i,
      fret: low + step - tuning[s - i - 1],
    }))
    const frets = notes.map((n) => n.fret)
    if (
      Math.min(...frets) < 0 ||
      Math.max(...frets) > 24 ||
      Math.max(...frets) - Math.min(...frets) > 4
    )
      continue
    candidates.push({ notes, cost: Math.max(...frets) + (tuning.length - s) * 2 })
  }
  if (!candidates.length)
    throw Error('No encontré una posición cómoda para ' + symbol + ' en esta afinación.')
  return candidates.sort((a, b) => a.cost - b.cost).map((c) => c.notes)
}

export function arrangement(o, tuning, trace) {
  if (
    typeof o.progression !== 'string' ||
    o.progression.length > 160 ||
    typeof o.pattern !== 'string' ||
    o.pattern.length > 100 ||
    !Number.isInteger(o.repeat) ||
    o.repeat < 0 ||
    o.repeat > 16
  )
    throw Error('Revisá la progresión, el patrón y la repetición.')
  const names = o.progression
    .trim()
    .split(/[ ,|–—-]+/)
    .filter(Boolean)
  if (names.length > o.bars) throw Error('Usá al menos un compás por acorde.')
  if (o.repeat > o.bars) throw Error('El motivo supera la cantidad de compases.')
  const chords = names.map((name) => shapes(name, tuning))
  const pattern = o.pattern
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((x) => {
      if (!/^-?(1|2|4|8|16)$/.test(x))
        throw Error('Patrón inválido. Usá 1, 2, 4, 8 o 16 y un signo menos para silencios.')
      return 16 / Number(x)
    })
  if (pattern.length > 16) throw Error('Usá hasta 16 figuras por compás.')
  if (names.length)
    trace.algorithm.push(
      'Un acorde por compás · ' +
        names.join(' → ') +
        (o.strategy === 'Local'
          ? ' · posición cercana'
          : ' · el contorno guía la posición entre digitaciones disponibles'),
    )
  if (pattern.length) trace.algorithm.push('Patrón · ' + o.pattern)
  if (o.repeat) trace.algorithm.push('Repetición cada ' + o.repeat + ' compases')
  return {
    chords,
    arpeggio: (root) => shapes(root.replace('♯', '#') + (o.scale === 'Mayor' ? '' : 'm'), tuning),
    rhythm(total, i, pick, feel) {
      const fixed = { Simple: 4, Corcheas: 2, Blancas: 8, Redondas: 16, Semicorcheas: 1 }[o.rhythm]
      const sync = { Alta: [1, 1, 2, 4], Media: [1, 2, 2, 4], Baja: [2, 4, 4, 1] }[o.intensity]
      // An even attack followed by a tied-over accent shifts the pulse off the beat.
      const phrase = feel.crescendo
        ? i < o.bars / 2
          ? [4, 4, 4]
          : [2, 2, 1, 1, 2]
        : feel.sync
          ? i % 2
            ? [2, 4, 2, 2, 2]
            : [2, 4, 1, 1, 2, 2]
          : feel.arpeggio
            ? [2]
            : feel.groove || feel.pedal
              ? i % 2
                ? [2, 2, 2, 2, 1, 1, 2]
                : [2, 2, 2, 2, 2, 2]
              : feel.melodic
                ? i % 2
                  ? [2, 2, 4, 2, 2]
                  : [2, 2, 4, 4]
                : null
      const auto =
        phrase ??
        (o.kind === 'Acompañamiento'
          ? [2]
          : chords.length || o.kind === 'Progresión'
            ? [
                [8, 4, 4],
                [4, 4, 8],
              ][i % 2]
            : o.kind === 'Melodía' || o.style === 'Pop'
              ? pick([
                  [4, 2, 2, 4],
                  [2, 2, 4, 4],
                ])
              : pick([
                  [2, 2, 4, 2, 1, 1],
                  [4, 2, 2, 2, 2],
                  [2, 1, 1, 4, 2, 2],
                ]))
      const sizes = []
      let left = total
      while (left > 0) {
        const j = sizes.length
        let size = pattern.length
          ? pattern[j % pattern.length]
          : (fixed ?? (o.rhythm === 'Sincopado' ? pick(sync) : auto[j % auto.length]))
        if (Math.abs(size) > left && pattern.length) {
          if (j < pattern.length) throw Error('El patrón supera la duración del compás.')
          size = pattern.find((x) => Math.abs(x) <= left)
          if (!size) throw Error('El patrón no completa el compás.')
        }
        while (Math.abs(size) > left) size /= 2
        sizes.push(size)
        left -= Math.abs(size)
      }
      if (sizes.length < pattern.length) throw Error('El patrón supera la duración del compás.')
      if (o.rests && !sizes.some((x) => x < 0)) {
        const index =
          feel.sync && sizes.length >= 4
            ? i % 2
              ? 2
              : 3
            : sizes.length - (o.kind === 'Transición' && i === o.bars - 1 ? 2 : 1)
        if (index < 1) throw Error('Agregá más figuras para incluir silencios.')
        sizes[index] *= -1
      }
      if (sizes.every((x) => x < 0)) throw Error('Incluí al menos una nota en el patrón.')
      return sizes
    },
  }
}
