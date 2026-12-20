import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'
import Ajv2020 from 'ajv/dist/2020.js'
import { createManager } from '../../mcp_lab/manager.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const tools = ['set_song_info', 'add_measure', 'create_track', 'add_beats', 'save_song']
const slots = new Map([['4/4', 8], ['3/4', 6], ['6/8', 6]])
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max

export function validate(fragment) {
    const { title, bpm, meter, tuning, frets } = fragment ?? {}
    if (typeof title !== 'string' || !title.trim() || title.length > 80 ||
        /[\x00-\x1f]/.test(title)) throw new Error('Título inválido')
    if (!integer(bpm, 40, 240)) throw new Error('BPM fuera de rango')
    if (!Array.isArray(tuning) || !integer(tuning.length, 6, 7) ||
        ![...tuning].every((n, i) => integer(n, 0, 103) && (!i || n < tuning[i - 1])))
        throw new Error('Afinación inválida')
    if (!Array.isArray(frets) || frets.length !== slots.get(meter) ||
        ![...frets].every(n => integer(n, 0, 24))) throw new Error('Compás o trastes inválidos')
}

export async function inspect() {
    const manager = await createManager({ onlyServer: 'tuxguitar' })
    try {
        return manager.tools.map(tool => tool.originalName)
    } finally {
        await manager.close()
    }
}

async function writeSong(manager, { title, bpm, meter, tuning, frets }, path) {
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
    await call('add_measure', { time_signature: meter.split('/').map(Number), tempo: bpm })
    const track = await call('create_track', { name: 'Duodecim Guitar', tuning })
    const beats = frets.map(fret => ({
        duration: 'eighth', notes: [{ string: tuning.length, fret, palmMute: true }]
    }))
    const result = await call('add_beats', { track_id: track.id, measure_index: 0, beats })
    if (result.added !== beats.length) throw new Error('Compás incompleto')
    await call('save_song', { path })
}

export async function exportGp5(fragment, confirmed) {
    if (confirmed !== true) throw new Error('Se requiere confirmación')
    validate(fragment)
    const sandbox = join(root, 'mcp_lab', 'sandbox')
    if (relative(sandbox, await realpath(sandbox))) throw new Error('Sandbox redirigido')
    const folder = await mkdtemp(join(sandbox, 'studio-'))
    const path = join(folder, 'fragment.gp5')
    // The Java bridge writes a fixed song.json under os.tmpdir(). Isolate each request.
    const manager = await createManager({ onlyServer: 'tuxguitar', tempDir: folder })
    try {
        await writeSong(manager, fragment, path)
        const data = await readFile(path)
        if (data.length <= 31 || data.toString('ascii', 1, 22) !== 'FICHIER GUITAR PRO v5')
            throw new Error('Archivo GP5 inválido')
        return { file: relative(root, path).replaceAll('\\', '/') }
    } finally {
        await manager.close()
        await rm(join(folder, 'tuxguitar-mcp', 'song.json'), { force: true })
    }
}
