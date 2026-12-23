export const units = { whole: 16, half: 8, quarter: 4, eighth: 2, sixteenth: 1 }
export type Duration = keyof typeof units
export type Note = {
  string: number
  fret: number
  palmMute?: boolean
  hammer?: boolean
  slide?: boolean
  staccato?: boolean
  ghostNote?: boolean
  deadNote?: boolean
  letRing?: boolean
  tremoloPicking?: boolean
  vibrato?: boolean
  tapping?: boolean
  accent?: boolean
}
export type Beat = { duration: Duration; notes: Note[] }
export type Bar = { bpm: number; meter: string; beats: Beat[] }
export type Fragment = { title: string; prompt: string; tuning: number[]; bars: Bar[] }

const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const pitch = (n: number) => names[n % 12] + (Math.floor(n / 12) - 1)
export const standard = [64, 59, 55, 50, 45, 40, 35]
export const tunings: Record<string, number[]> = {
  'B estándar': standard,
  'Drop A': [...standard.slice(0, 6), 33],
  'E estándar': standard.slice(0, 6),
  'Drop D': [...standard.slice(0, 5), 38],
}

type Legacy = Omit<Fragment, 'bars'> & { bpm: number; meter: string; frets: number[] }
export function migrate(f: Legacy | Fragment): Fragment {
  if ('bars' in f) return f
  const { title, tuning, prompt, bpm, meter, frets } = f
  const beats = frets.map((fret): Beat => ({
    duration: 'eighth',
    notes: [{ string: tuning.length, fret, palmMute: true }],
  }))
  return { title, tuning, prompt, bars: [{ bpm, meter, beats }] }
}
export const first = migrate({
  title: 'Duodecim - First Contact',
  tuning: standard,
  prompt: '',
  bpm: 160,
  meter: '4/4',
  frets: [0, 0, 3, 0, 5, 0, 6, 5],
})
export const lengthOf = (meter: string) => (meter === '4/4' ? 16 : 12)
export function rests(count: number): Beat[] {
  const beats: Beat[] = []
  while (count > 0) {
    beats.push({ duration: count === 1 ? 'sixteenth' : 'eighth', notes: [] })
    count -= 2
  }
  return beats
}

// Keep the grid aligned. Never move later attacks when a duration changes.
export function resize(bar: Bar, index: number, duration: Duration): Beat[] | null {
  const { beats } = bar
  let spare = units[beats[index].duration] - units[duration]
  let end = index + 1
  while (spare < 0 && end < beats.length) spare += units[beats[end++].duration]
  if (spare < 0) return null
  if (
    beats.slice(index + 1, end).some((b) => b.notes.length) &&
    !confirm('¿Reemplazar las notas que ocupa la nueva figura?')
  )
    return null
  return [...beats.slice(0, index), { ...beats[index], duration }, ...rests(spare), ...beats.slice(end)]
}
export function resizeMeter(bar: Bar, meter: string): Bar | null {
  let space = lengthOf(meter)
  const beats: Beat[] = []
  for (const beat of bar.beats) {
    if (space < units[beat.duration]) break
    beats.push(beat)
    space -= units[beat.duration]
  }
  if (
    bar.beats.slice(beats.length).some((b) => b.notes.length) &&
    !confirm('¿Descartar las notas que exceden el nuevo compás?')
  )
    return null
  return { ...bar, meter, beats: [...beats, ...rests(space)] }
}
