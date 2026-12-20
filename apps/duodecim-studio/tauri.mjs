import { existsSync } from 'node:fs'
import { resolve, delimiter } from 'node:path'

// Prefer the isolated build kit when present. Nothing is written to the system PATH.
const tools = resolve('.local')
if (existsSync(resolve(tools, 'cargo/bin/rustup.exe'))) {
  process.env.CARGO_HOME = resolve(tools, 'cargo')
  process.env.RUSTUP_HOME = resolve(tools, 'rustup')
  process.env.PATH = [
    resolve(tools, 'cargo/bin'),
    resolve(process.env.LOCALAPPDATA, 'DuodecimBuildKit/mingw64/bin'),
    // llvm-windres accepts resource paths with spaces. Keep GNU dlltool first.
    resolve(tools, 'mingw64/bin'),
    process.env.PATH,
  ].join(delimiter)
  process.env.CARGO_BUILD_JOBS ??= '3'
}
await import('./node_modules/@tauri-apps/cli/tauri.js')
