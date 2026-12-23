import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { dir } from '../../src/inventory.mjs'
const run = process.env.RAG_RUN || 'v11b'
if (!/^v11[-a-z0-9]*$/.test(run)) throw Error('invalid run')
export const out = join(dir, run)
mkdirSync(out, { recursive: true })
export const has = (name) => existsSync(join(out, name + '.json'))
export const save = (name, data) =>
  writeFileSync(join(out, name + '.json'), JSON.stringify(data, null, 2))
export const load = (name) => JSON.parse(readFileSync(join(out, name + '.json')))
export const specs = [
  [
    'Metal: riff grave con pedal de Mi, palm mute y quintas.',
    150,
    ['palm mute', 'power chords'],
    ['p', 'q', 'pedal'],
  ],
  [
    'Death melódico: línea aguda de trémolo, pasos conjuntos y vibrato al cerrar.',
    172,
    ['tremolo', 'vibrato'],
    ['r', 'v', 'step'],
  ],
  [
    'Metal progresivo: acentos 3+3+2 en 4/4, silencios y quintas.',
    136,
    ['silencios', 'power chords'],
    ['group', 'rest', 'q'],
  ],
  [
    'Riff sincopado con contratiempos, silencios y palm mute.',
    128,
    ['síncopa', 'silencios', 'palm mute'],
    ['off', 'rest', 'p'],
  ],
  [
    'Solo cantabile agudo, vibrato, notas largas y arco ascendente-descendente.',
    96,
    ['vibrato', 'ligadura'],
    ['v', 'hold', 'arch'],
  ],
  [
    'Arpegios limpios con let ring, saltos y retorno al Mi.',
    104,
    ['posible arpegio', 'let ring'],
    ['l', 'leap', 'resolve'],
  ],
  [
    'Tapping agudo con saltos amplios y pedal recurrente de Mi.',
    144,
    ['tapping'],
    ['t', 'leap', 'pedal'],
  ],
  [
    'Melodía aguda armonizada en terceras, movimiento conjunto y final en Mi.',
    112,
    ['acordes'],
    ['d', 'step', 'resolve'],
  ],
  [
    'Metal con contraste A B A’ C, alterná palm mute, quintas y vibrato.',
    148,
    ['palm mute', 'power chords', 'vibrato'],
    ['p', 'q', 'v', 'return'],
  ],
  [
    'Frase de guitarra con acentos a contratiempo, silencios y respuesta en otro registro.',
    120,
    ['síncopa', 'silencios'],
    ['off', 'rest', 'range'],
  ],
].map(([prompt, bpm, tags, goals], i) => ({
  id: String(i + 1).padStart(2, '0'),
  prompt,
  bpm,
  tags,
  goals,
  high: [1, 4, 6, 7].includes(i),
}))
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0)
export const uniq = (a) => new Set(a).size
export const weights = {
  recovery: 5,
  adherence: 18,
  rhythm: 12,
  melody: 10,
  harmony: 8,
  technique: 10,
  style: 10,
  diversity: 7,
  fidelity: 10,
  originality: 10,
}
export { schema, grammar, parse } from '../../src/event-score.mjs'
