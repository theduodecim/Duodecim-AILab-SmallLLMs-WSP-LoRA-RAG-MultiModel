// Shared by the editor and the local service. Only explicit cues override defaults.
export function interpret(prompt) {
  const text = prompt.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const result = {}
  const names = prompt.replaceAll('♯', '#').replaceAll('♭', 'b')
  const progression =
    names
      .replace(/\bA\s+\d+\s*bpm\b/gi, '')
      .match(/\b[A-Ga-g][#b]?(?:5|m)(?!\w)|\b[A-G][#b]?(?!\w|#)/g) ?? []
  if (progression.length > 1 || /[5m]$/.test(progression[0] ?? '')) {
    result.progression = progression.map((s) => s[0].toUpperCase() + s.slice(1)).join(' ')
    result.chords = true
    result.bars = progression.length
  }
  if (/\b(acordes?|quintas?|power chords?|notas simultaneas|dobles cuerdas)\b/.test(text))
    result.chords = true
  if (/\b(sin acordes|notas individuales|monofonic\w*)\b/.test(text)) result.chords = false
  if (/\b(varias|multiples|distintas|dos|tres|2|3)\s+cuerdas\b/.test(text))
    result.strings = 'Alternar'
  if (/\b(una|sola|misma) cuerda\b/.test(text)) result.strings = 'Una'
  const disabled =
    '(?:sin|ni|ausencia de|evitar?|desactivar?|nada de|no)(?: usar?| uses?| utilizar?| utilices?| quiero| con| aplicar?| apliques?)? (?:el |la |los |las )?'
  const negative = (term) => new RegExp('\\b' + disabled + '(?:' + term + ')\\b').test(text)
  if (/\b(silencios?|pausas?|rests?)\b/.test(text))
    result.rests = !negative('silencios?|pausas?|rests?')
  const effects = {
    'Palm mute': 'palm[ -]?mut(?:e|ing)|pm',
    Staccato: 'staccato',
    'Let ring': 'let ring|dejar sonar',
    Tremolo: 'tremolo(?: picking)?',
  }
  for (const [label, term] of Object.entries(effects)) {
    if (!new RegExp('\\b(?:' + term + ')\\b').test(text)) continue
    if (negative(term) || new RegExp('(?:' + term + ') (?:off|desactivado)').test(text))
      result.technique ??= 'Natural'
    else result.technique = label
  }
  if (/\bsin (?:tecnicas|efectos)\b/.test(text)) result.technique = 'Natural'
  const values = { redonda: 1, blanca: 2, negra: 4, corchea: 8, semicorchea: 16 }
  const counts = { una: 1, dos: 2, tres: 3, cuatro: 4, ocho: 8 }
  const pattern = []
  for (const m of text.matchAll(
    /\b(?:(silencio de) )?(?:(una|dos|tres|cuatro|ocho|\d+) )?(redonda|blanca|negra|corchea|semicorchea)s?\b/g,
  )) {
    if (negative(m[3] + 's?') || (m[1] && result.rests === false)) continue
    const count = Math.min(17, counts[m[2]] ?? Number(m[2] ?? 1))
    pattern.push(...Array(count).fill((m[1] ? '-' : '') + values[m[3]]))
  }
  if (pattern.length === 1 && pattern[0].startsWith('-')) {
    const value = pattern[0].slice(1)
    pattern.unshift(value)
  }
  if (pattern.length) result.pattern = pattern.join(' ')
  if (
    /\b(repet\w*|repite\w*|repeticion|ostinato|motivo recurrente)\b/.test(text) &&
    !/\b(variaciones|variando|con variacion)\b/.test(text) &&
    !negative('repet\\w*')
  ) {
    const unit = text.match(/(?:cada|motivo de|primeros?) (un|dos|tres|cuatro|ocho|\d+) comp/)
    result.repeat = unit ? (unit[1] === 'un' ? 1 : (counts[unit[1]] ?? Number(unit[1]))) : 1
  }
  const requested = text.match(/\b(\d+|[a-z]+)\s+(?:compases|compas|bars?)\b/)
  if (requested) {
    const count =
      Number(requested[1]) ||
      'un dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis'
        .split(' ')
        .indexOf(requested[1]) + 1
    if (count || requested[1] === '0') result.bars = count
  }
  return result
}

// Independent from model output. Explicit controls retain priority over automatic phrasing.
export function phrasing(prompt) {
  const text = prompt
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\b(?:sin|evita|no uses|ni) (?:el |la )?\w+/g, '')
  return {
    pedal: /\bpedal(?:es)?\b|chug|djent/.test(text),
    chromatic: /cromati/.test(text),
    groove: /groove|pesado|progresiv/.test(text),
    sync: /sincop|contratiempo|progresiv/.test(text),
    arpeggio: /arpeg/.test(text),
    alternate: /altern|intercal|combin|mezcl/.test(text) && /acorde/.test(text),
    variation: /variaci|variand|variad|diferentes|distintos/.test(text),
    melodic: /melodi|atmosfer/.test(text),
    crescendo: /crescendo|creciente|aument\w* (?:la )?intensidad|cada vez mas intenso/.test(text),
  }
}
