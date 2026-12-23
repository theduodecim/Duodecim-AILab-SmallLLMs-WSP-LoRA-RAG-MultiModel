import { grammar } from './event-score.mjs'

const examples = [
  {
    aim: 'offbeats, contrast',
    rhythm: 'weak accents then space',
    melody: 'pedal then leap',
    harmony: 'open fifth',
    cells: '0 a2 R q4',
  },
  {
    aim: 'answer',
    rhythm: 'long then short',
    melody: 'descend by step',
    harmony: 'third into tonic',
    cells: 'v4 H d3 2',
  },
]
export function context(ref, arm) {
  const { profile: p } = ref
  const compact = JSON.stringify({ ...p, articulations: ref.tags })
  const base =
    grammar +
    '\n' +
    ref.s.prompt +
    ' ' +
    ref.s.bpm +
    ' BPM. ' +
    (ref.s.high ? 'Upper' : 'Lower') +
    ' register.'
  const rag = '\nLocal abstract resources (optional, prioritize request): ' + ref.context
  const style =
    '\nStyle targets, approximate ratios. Density per 8 cells. Vary rather than copy. ' + compact
  const shots =
    '\nTwo invented half-bar examples of form and syntax. Generalize, do not repeat: ' +
    JSON.stringify([
      p.offbeats > 0.35
        ? examples[0]
        : {
            aim: 'resonance',
            rhythm: 'two pairs',
            melody: 'skip then turn',
            harmony: 'broken triad',
            cells: 'l0 l2 l4 l2',
          },
      p.chords > 0.25
        ? {
            aim: 'cadence',
            rhythm: 'short short long',
            melody: 'descending',
            harmony: 'fifths',
            cells: 'q4 q2 q0 H',
          }
        : examples[1],
    ])
  return (
    base +
    (arm === 'A' ? '' : rag) +
    ('AB'.includes(arm) ? '' : style) +
    ('ABC'.includes(arm) ? '' : shots)
  )
}
export const planSchema = {
  type: 'object',
  properties: {
    form: { type: 'string', enum: ['AABA', 'ABAC', 'ABCA'] },
    motion: { type: 'string', enum: ['rise', 'fall', 'arch', 'pedal'] },
    contrast: { type: 'string', enum: ['rhythm', 'register', 'harmony'] },
  },
  required: ['form', 'motion', 'contrast'],
  additionalProperties: false,
}

export function planPrompt(spec, profile) {
  return (
    'Interpret intent and plan form, melodic motion and contrast. ' +
    spec.prompt +
    ' ' +
    JSON.stringify(profile)
  )
}
