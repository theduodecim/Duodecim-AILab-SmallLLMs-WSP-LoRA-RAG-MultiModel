import { spawnSync } from 'node:child_process'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [tool, ...args] = process.argv.slice(2)
const app = fileURLToPath(new URL('..', import.meta.url))
const env = { ...process.env }

// The existing Studio Windows kit can be selected explicitly without changing the system PATH.
if (env.OPENDOTS_BUILD_KIT) {
  const kit = resolve(env.OPENDOTS_BUILD_KIT)
  const cargo = join(kit, 'cargo')
  env.CARGO_HOME ??= cargo
  env.RUSTUP_HOME ??= join(kit, 'rustup')
  env.CARGO_BUILD_JOBS ??= '3'
  env.PATH = [
    join(cargo, 'bin'),
    env.OPENDOTS_GNU_BIN,
    join(kit, 'mingw64', 'bin'),
    env.PATH,
  ].filter(Boolean).join(delimiter)
}

let command
let cwd
if (tool === 'cargo') {
  command = 'cargo.exe'
  cwd = join(app, 'src-tauri')
  if (args[0] === 'test') env.OPENDOTS_TEST_NODE ??= process.execPath
} else if (tool === 'tauri' && env.OPENDOTS_TAURI_CLI) {
  cwd = app
  command = process.execPath
  args.unshift(resolve(env.OPENDOTS_TAURI_CLI))
} else {
  throw new Error('Set OPENDOTS_TAURI_CLI to the existing Tauri 2 CLI tauri.js.')
}

const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
