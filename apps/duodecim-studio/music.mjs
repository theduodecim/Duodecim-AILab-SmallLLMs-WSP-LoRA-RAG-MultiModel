import { constants, copyFile, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { join, relative, isAbsolute, delimiter } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'
import Ajv2020 from 'ajv/dist/2020.js'
import { createManager } from '../../mcp_lab/manager.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const tools = ['set_song_info', 'add_measure', 'create_track', 'add_beats', 'save_song']
const sandbox = join(root, 'mcp_lab', 'sandbox')
const ticks = new Map([['4/4', 16], ['3/4', 12], ['6/8', 12]])
const durations = new Map([['whole', 16], ['half', 8], ['quarter', 4], ['eighth', 2], ['sixteenth', 1]])
const effects = new Map(Object.entries({
    palmMute: 'p', hammer: 'h', slide: 's', staccato: 'a', ghostNote: 'g',
    deadNote: 'd', tremoloPicking: 't', letRing: 'l'
}))
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max

function normalizeBars({ bars, meter, bpm, tuning, frets }) {
    if (bars !== undefined) return bars
    if (!Array.isArray(frets) || frets.length > 8) throw new Error('Trastes inválidos')
    return [{ meter, bpm, beats: frets.map(fret => ({
        duration: 'eighth', notes: [{ string: tuning.length, fret, palmMute: true }]
    })) }]
}

function validateBar(bar, strings) {
    const { meter, bpm, beats } = bar ?? {}
    if (!integer(bpm, 40, 240)) throw new Error('BPM fuera de rango')
    if (!ticks.has(meter) || !Array.isArray(beats) || !integer(beats.length, 1, 16))
        throw new Error('Compás inválido')
    let total = 0
    for (const beat of beats) {
        const { duration, notes } = beat ?? {}
        if (!durations.has(duration) || !Array.isArray(notes) || notes.length > strings)
            throw new Error('Figura inválida')
        total += durations.get(duration)
        const used = new Set()
        for (const note of notes) {
            if (!integer(note?.string, 1, strings) || !integer(note.fret, 0, 24) || used.has(note.string))
                throw new Error('Cuerda repetida o nota fuera de rango')
            used.add(note.string)
            for (const [key, value] of Object.entries(note)) {
                if (key === 'string' || key === 'fret') continue
                if (!effects.has(key) || typeof value !== 'boolean') throw new Error('Efecto inválido')
            }
        }
    }
    if (total !== ticks.get(meter)) throw new Error('La duración no coincide con el compás')
}

export function validate(fragment) {
    const { title, tuning } = fragment ?? {}
    if (typeof title !== 'string' || !title.trim() || title.length > 80 ||
        /[\x00-\x1f]/.test(title)) throw new Error('Título inválido')
    if (!Array.isArray(tuning) || !integer(tuning.length, 6, 7) ||
        ![...tuning].every((n, i) => integer(n, 0, 103) && (!i || n < tuning[i - 1])))
        throw new Error('Afinación inválida')
    const bars = normalizeBars(fragment)
    if (!Array.isArray(bars) || !integer(bars.length, 1, 16)) throw new Error('Usá entre 1 y 16 compases')
    for (const bar of bars) validateBar(bar, tuning.length)
}

export async function inspect() {
    const manager = await createManager({ onlyServer: 'tuxguitar' })
    try {
        return manager.tools.map(tool => tool.originalName)
    } finally {
        await manager.close()
    }
}

async function writeSong(manager, { title, tuning, bars }, path) {
    const validators = new Map()
    for (const name of tools) {
        const tool = manager.tools.find(t => t.name === 'tuxguitar__' + name)
        if (!tool) throw new Error('Falta herramienta MCP: ' + name)
        const schema = tool.inputSchema
        const Validator = schema.$schema?.includes('2020-12') ? Ajv2020 : Ajv
        validators.set(name, new Validator().compile(schema))
    }
    async function call(name, args) {
        if (!validators.get(name)?.(args)) throw new Error('Argumentos MCP inválidos: ' + name)
        const result = await manager.execute('tuxguitar__' + name, args)
        if (result.isError) throw new Error('Error MCP: ' + name)
        return JSON.parse(result.content[0].text)
    }

    await call('set_song_info', { title })
    for (const { meter, bpm } of bars) {
        await call('add_measure', { time_signature: meter.split('/').map(Number), tempo: bpm })
    }
    const track = await call('create_track', { name: 'Duodecim Guitar', tuning })
    for (const [index, bar] of bars.entries()) {
        const beats = bar.beats.map(({ duration, notes }) => ({
            duration: duration === 'sixteenth' ? '16th' : duration, notes
        }))
        const result = await call('add_beats', { track_id: track.id, measure_index: index, beats })
        if (result.added !== beats.length) throw new Error('Compás incompleto')
    }
    await call('save_song', { path })
}

function tuxHome() {
    const home = process.env.TUXGUITAR_HOME || join(process.env.ProgramFiles ?? '', 'tuxguitar')
    if (!isAbsolute(home)) throw new Error('Configurá TUXGUITAR_HOME con una ruta absoluta')
    return home
}

function denominator(beat) {
    return 16 / durations.get(beat.duration)
}

function scoreLines({ tuning, bars }) {
    const lines = [tuning.join(' ')]
    for (const { meter, bpm, beats } of bars) {
        lines.push(meter + ' ' + bpm)
        for (const beat of beats) {
            const notes = [...beat.notes].sort((a, b) => a.string - b.string)
            lines.push([denominator(beat), ...notes.map(note => {
                let token = note.string + ':' + note.fret
                for (const [field, flag] of effects) if (note[field]) token += flag
                return token
            })].join(' '))
        }
    }
    return lines
}

async function verifyGp5(score, source, repaired) {
    const home = tuxHome()
    const libs = ['lib/tuxguitar-lib.jar', 'lib/tuxguitar-gm-utils.jar', 'share/plugins/tuxguitar-gtp.jar']
    const helper = fileURLToPath(new URL('./StudioRests.java', import.meta.url))
    const args = ['-cp', libs.map(lib => join(home, lib)).join(delimiter), helper, source]
    const layout = score.bars.map(bar => bar.beats.map(beat =>
        beat.notes.length ? denominator(beat) : -denominator(beat)
    ).join(',')).join(';')
    const hasRests = layout.includes('-')
    if (hasRests) args.push(repaired, layout)
    const { stdout } = await promisify(execFile)('java', args, {
        timeout: 20000, windowsHide: true
    }).catch(() => { throw new Error('No se pudo verificar el GP5. Revisá JDK 17+ y TUXGUITAR_HOME.') })
    const expected = scoreLines(score)
    const actual = stdout.trim().split(/\r?\n/).map(line => line.trim())
    if (actual.length !== expected.length || expected.some((line, i) => actual[i] !== line))
        throw new Error('TuxGuitar no conservó la partitura o sus efectos. Revisá las técnicas combinadas.')
    return hasRests ? repaired : source
}

export async function exportGp5(fragment, confirmed) {
    if (confirmed !== true) throw new Error('Se requiere confirmación')
    validate(fragment)
    if (relative(sandbox, await realpath(sandbox))) throw new Error('Sandbox redirigido')
    const folder = await mkdtemp(join(sandbox, 'studio-'))
    const path = join(folder, 'fragment.gp5')
    const source = join(folder, 'bridge.gp5')
    const repaired = join(folder, 'rests.gp5')
    const score = { ...fragment, bars: normalizeBars(fragment) }
    // The Java bridge writes a fixed song.json under os.tmpdir(). Isolate each request.
    const manager = await createManager({ onlyServer: 'tuxguitar', tempDir: folder })
    try {
        await writeSong(manager, score, source)
        const verified = await verifyGp5(score, source, repaired)
        const data = await readFile(verified)
        if (data.length <= 31 || data.toString('ascii', 1, 22) !== 'FICHIER GUITAR PRO v5')
            throw new Error('Archivo GP5 inválido')
        await copyFile(verified, path, constants.COPYFILE_EXCL)
        return { file: relative(root, path).replaceAll('\\', '/') }
    } finally {
        await manager.close()
        await rm(source, { force: true })
        await rm(repaired, { force: true })
        await rm(join(folder, 'tuxguitar-mcp', 'song.json'), { force: true })
    }
}

export async function openGp5(file, confirmed) {
    if (confirmed !== true) throw new Error('Se requiere confirmación')
    if (typeof file !== 'string' || !/^mcp_lab\/sandbox\/studio-[A-Za-z0-9]{6}\/fragment\.gp5$/.test(file))
        throw new Error('Elegí un GP5 exportado desde Studio')
    const path = join(root, file)
    if (relative(path, await realpath(path))) throw new Error('Archivo redirigido')
    const executable = join(tuxHome(), 'tuxguitar.exe')
    const child = spawn(executable, [path], { detached: true, stdio: 'ignore' })
    await once(child, 'spawn').catch(() => { throw new Error('No se pudo iniciar TuxGuitar. Revisá TUXGUITAR_HOME.') })
    child.unref()
    return { opened: true }
}
