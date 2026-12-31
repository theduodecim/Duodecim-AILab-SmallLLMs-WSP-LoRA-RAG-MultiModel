import { isDeepStrictEqual } from 'node:util'
import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const tauri = join(app, 'src-tauri')
const patch = 'patches/opendots-2f2884d-local-threads.patch'
const gateway = ['gateway_managed', 'experiment', 'hybrid_backend', 'native_tools', 'semantic_context']
const expected = { ['../' + patch]: patch }
for (const module of gateway) {
  const file = 'duodecim-agent-lab/' + module + '.py'
  expected['../../' + file] = 'apps/' + file
}

function required(root, file, errors) {
  const stat = lstatSync(join(root, file), { throwIfNoEntry: false })
  if (stat?.isFile() && stat.size > 0) return true
  errors.push('Falta un archivo regular no vacío: ' + file)
  return false
}

function manifest(root, file, errors) {
  if (!required(root, file, errors)) return
  try {
    const value = JSON.parse(readFileSync(join(root, file), 'utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {
    // Never print file contents, even on malformed input.
  }
  errors.push('Manifiesto inválido: ' + file)
}

export function previewErrors(config) {
  const errors = []
  if (!isDeepStrictEqual(config.bundle?.resources, expected)) {
    errors.push('La lista de recursos de la Preview cambió. Revisar orígenes y destinos antes de empaquetar.')
  }
  for (const file of Object.keys(expected)) required(tauri, file, errors)
  return errors
}

// Read only the PE signature and machine field. Never execute a staged binary.
function isX64(file) {
  const fd = openSync(file, 'r')
  try {
    const header = Buffer.alloc(64)
    if (readSync(fd, header, 0, 64, 0) !== 64 || header.readUInt16LE() !== 0x5a4d) return false
    const offset = header.readUInt32LE(60)
    return offset >= 64 && readSync(fd, header, 0, 6, offset) === 6 &&
      header.readUInt32LE() === 0x4550 && header.readUInt16LE(4) === 0x8664
  } finally {
    closeSync(fd)
  }
}

function inspectTree(dir, errors) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) errors.push('Hay un enlace en los recursos.')
    else if (/^(?:\.env(?:\..*)?|\.npmrc|\.git|.*\.(?:sqlite3?|db)(?:-.*)?|.*\.(?:log|pem|key|gguf|safetensors))$/i.test(entry.name)) {
      errors.push('Hay datos locales, credenciales potenciales o pesos en los recursos.')
    } else if (entry.isDirectory()) inspectTree(join(dir, entry.name), errors)
  }
}

export function standaloneErrors(root) {
  const errors = []
  if (existsSync(root)) {
    if (!lstatSync(root).isDirectory()) return ['Se requiere un directorio local sin enlaces.']
    inspectTree(root, errors)
    if (errors.length) return [...new Set(errors)]
  }

  // Keep in sync with installation.rs, supervisor.rs and runtime.rs.
  for (const file of ['dist/client/index.html', 'dist/server/server/index.js',
    'dist/server/server/sqlite-agent-runner.js', 'dist/server/server/local-database.js']) {
    required(root, 'opendots/' + file, errors)
  }
  if (existsSync(join(root, 'opendots/dist/.opendots-desktop-incomplete'))) {
    errors.push('Compilación incompleta de OpenDots.')
  }
  if (!lstatSync(join(root, 'opendots/node_modules'), { throwIfNoEntry: false })?.isDirectory()) {
    errors.push('Falta el árbol de dependencias de producción opendots/node_modules.')
  }
  const pkg = manifest(root, 'opendots/package.json', errors)
  const lock = manifest(root, 'opendots/package-lock.json', errors)
  if (pkg) {
    if (typeof pkg.scripts?.start !== 'string' || pkg.name !== 'opendots' || typeof pkg.version !== 'string' || !pkg.version ||
        pkg.scripts.start.trim().replace(/\s+/g, ' ') !== 'node --env-file-if-exists=.env dist/server/server/index.js') {
      errors.push('El manifiesto de OpenDots no coincide con el inicio de producción.')
    }
    const deps = pkg.dependencies
    if (!deps || typeof deps !== 'object' || Array.isArray(deps) || !Object.hasOwn(deps, '@hono/node-server')) {
      errors.push('Faltan dependencias de producción de OpenDots, incluido @hono/node-server.')
    } else {
      if (lock && (lock.packages?.['']?.name !== pkg.name || lock.packages[''].version !== pkg.version ||
          !isDeepStrictEqual(lock.packages[''].dependencies, deps))) {
        errors.push('El lockfile no coincide con el manifiesto de producción.')
      }
      for (const name of Object.keys(deps)) {
        if (!/^(?:@[\w.-]+\/)?[\w.-]+$/.test(name) || name.split('/').some(part => /^\.+$/.test(part))) {
          errors.push('Nombre de dependencia inválido.')
          continue
        }
        const path = 'node_modules/' + name
        const installed = manifest(root, 'opendots/' + path + '/package.json', errors)
        const pinned = lock?.packages?.[path]
        if (installed && (installed.name !== name || typeof installed.version !== 'string' ||
            !installed.version || installed.version !== pinned?.version || pinned.dev || pinned.link)) {
          errors.push('Dependencia sin versión de producción coincidente: ' + name)
        }
      }
    }
  }
  const node = 'runtime/node.exe'
  if (required(root, node, errors) && !isX64(join(root, node))) errors.push('node.exe debe ser PE x64.')
  required(root, 'runtime/node_modules/npm/bin/npm-cli.js', errors)
  const npm = manifest(root, 'runtime/node_modules/npm/package.json', errors)
  if (npm && (npm.name !== 'npm' || !/^\d+\.\d+\.\d+$/.test(npm.version))) errors.push('Manifiesto de npm inválido.')
  return errors
}

if (import.meta.main ?? (process.argv[1] === fileURLToPath(import.meta.url))) {
  const mode = process.argv[2]
  if (!['preview', 'standalone'].includes(mode)) throw new Error('Usar preview o standalone.')
  const errors = previewErrors(JSON.parse(readFileSync(join(tauri, 'tauri.conf.json'), 'utf8')))
  if (mode === 'standalone') errors.push(...standaloneErrors(process.argv[3] ?? join(app, '.local/standalone')))
  if (errors.length) {
    for (const error of errors) console.error(error)
    process.exitCode = 1
  } else {
    console.log('Recursos verificados (' + mode + '). Sólo estructura, sin prueba de ejecución ni instalación.')
  }
}
