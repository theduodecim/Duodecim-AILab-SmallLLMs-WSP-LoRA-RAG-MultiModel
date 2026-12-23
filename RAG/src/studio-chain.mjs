import { remoteChat } from '../../apps/duodecim-studio/remote.mjs'
import { database } from './inventory.mjs'
import { retrieve, similarity } from './knowledge.mjs'
import { context, planPrompt, planSchema } from './chain-prompts.mjs'
import { parse, schema } from './event-score.mjs'
import { styleProfile } from './style-profile.mjs'

const tuning = [64, 59, 55, 50, 45, 40]
const effects = {
  p: 'palmMute',
  v: 'vibrato',
  l: 'letRing',
  t: 'tapping',
  r: 'tremoloPicking',
  a: 'accent',
}

function finger(pitches, previous) {
  let positions = [[]]
  for (const pitch of pitches) {
    positions = positions.flatMap((notes) =>
      tuning.flatMap((open, i) => {
        const fret = pitch - open,
          string = i + 1
        if (fret < 0 || fret > 24 || notes.some((note) => note.string === string)) return []
        return [[...notes, { string, fret }]]
      }),
    )
  }
  function cost(notes) {
    const frets = notes.map((note) => note.fret)
    return (
      4 * (Math.max(...frets) - Math.min(...frets)) +
      frets.reduce((a, b) => a + b, 0) * 0.4 +
      Math.abs(previous - frets[0])
    )
  }
  positions.sort((a, b) => cost(a) - cost(b))
  if (!positions.length) throw Error('No se encontró una digitación para el evento.')
  return positions[0]
}

export function arrange(events, bpm) {
  let previous = 0
  return events.map((bar) => ({
    bpm,
    meter: '4/4',
    beats: bar.map((event) => {
      const notes = event.pitches.length ? finger(event.pitches, previous) : []
      if (notes.length) previous = notes.at(-1).fret
      const effect = effects[event.fx]
      if (effect) for (const note of notes) note[effect] = true
      return { duration: event.duration === 2 ? 'quarter' : 'eighth', notes }
    }),
  }))
}

export async function composeChain(fragment) {
  const started = performance.now()
  const bpm = Number(fragment.prompt.match(/\b(\d+)\s*bpm\b/i)?.[1] ?? fragment.bars[0].bpm)
  if (!Number.isInteger(bpm) || bpm < 40 || bpm > 240) throw Error('BPM fuera de rango (40–240).')
  const s = {
    prompt: fragment.prompt,
    bpm,
    high: /\b(solo|agud[oa]s?|tapping|reg[íi]stro alto)\b/i.test(fragment.prompt),
  }
  const music = await retrieve(fragment.prompt, { tuning, bpm, meter: '4/4', size: 4 })
  const db = await database()
  let profile
  try {
    const source = db.prepare('SELECT id FROM chunks WHERE key=?')
    profile = styleProfile(
      db,
      music.results.map((f) => ({ id: source.get(f.key)?.id, f })),
    )
  } finally {
    db.close()
  }
  const planning = await remoteChat(planPrompt(s, profile.profile), planSchema)
  const plan = JSON.parse(planning.text)
  const prompt = context({ s, ...profile }, 'G') + '\nFollow this plan: ' + JSON.stringify(plan)
  const response = await remoteChat(prompt, schema)
  let events
  try {
    events = parse(JSON.parse(response.text).bars, s)
  } catch (error) {
    throw Object.assign(Error('El modelo devolvió compases inválidos (' + error.message + ').'), {
      diagnostic: { planning, response },
    })
  }
  const score = { ...fragment, tuning, bars: arrange(events, bpm) }
  music.similarity = await similarity(score).catch(() => null)
  const warnings = []
  if (!music.semanticAvailable) warnings.push('Ranking con cobertura semántica parcial o ausente.')
  if (music.similarity?.fraction >= 0.75)
    warnings.push('Alta coincidencia de alturas con el catálogo.')
  return {
    fragment: score,
    trace: {
      options: { strategy: 'G · Prompt Chaining' },
      model: response,
      algorithm: ['Plan estructurado, eventos v1.1 y digitación local'],
      corrections: [],
      validation: ['Cuatro compases completos y eventos válidos'],
      flow: {
        music,
        profile,
        plan: { data: plan, response: planning },
        events,
        tools: ['Musical RAG', 'Prompt Chaining'],
        warnings,
        search: { results: [], ms: 0 },
        context: prompt,
        totalMs: Math.round(performance.now() - started),
      },
    },
  }
}
