import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const windows = process.platform === 'win32'
const dockerDesktopPaths = [
  [process.env.LOCALAPPDATA, 'Programs/DockerDesktop/resources/bin/docker.exe'],
  [process.env.ProgramFiles, 'Docker/Docker/resources/bin/docker.exe'],
].filter(([root]) => root).map(([root, suffix]) => join(root, suffix))
const cli = windows ? dockerDesktopPaths.find(path => existsSync(path)) : 'docker'
const ns = process.env.COMPUTER_NAMESPACE
if (!/^od-[a-f0-9]{16}$/.test(ns)) throw Error('Invalid Desktop namespace')
const cwd = fileURLToPath(new URL('.', import.meta.url))
const docker = (args, timeout = 15000) => execFileSync(cli, args, {
  cwd, encoding: 'utf8', windowsHide: true, timeout, stdio: ['ignore', 'pipe', 'ignore'],
}).trim()
const compose = (...args) => ['compose', '--env-file', 'desktop.env', '-p', ns,
  '-f', 'compose.computers.yml', '-f', 'desktop.yml', ...args]
const service = 'computer-supervisor'
const members = () => docker(['ps', '-q', '--filter', 'label=openbot.supervisor=true',
  '--filter', 'label=openbot.namespace=' + ns]).split(/\s+/).filter(Boolean)
function stop() {
  // Quiesce provisioning before enumerating the dynamic siblings.
  docker(compose('stop', '-t', '3', service), 12000)
  const ids = members()
  if (ids.length) docker(['stop', '-t', '8', ...ids], 20000)
  if (members().length) throw Error('Incomplete shutdown')
}
function up() {
  try { docker(['image', 'inspect', '--format', '{{.Id}}', 'opendots-computer:b6932d3', 'opendots-supervisor:b6932d3-dot-auth']) }
  catch {
    process.exitCode = 12
    docker(compose('build', 'computer-image', service), 1200000)
  }
  process.exitCode = 13
  docker(compose('up', '--no-build', '--pull', 'never', '-d', '--wait', '--wait-timeout', '50', service), 75000)
}
try {
  process.exitCode = 11
  if (!cli) throw Error('Docker Desktop executable not found')
  const socket = docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'])
  if (!(windows ? ['npipe:////./pipe/docker_engine', 'npipe:////./pipe/dockerDesktopLinuxEngine'].includes(socket)
    : socket.startsWith('unix:/'))) throw Error('Local engine required')
  const engine = () => docker(['info', '--format', '{{.OSType}}'])
  let os
  try { os = engine() }
  catch (error) {
    if (!windows || process.argv[2] !== 'up') throw error
    docker(['desktop', 'start', '--timeout', '90'], 95000)
    os = engine()
  }
  if (os !== 'linux') throw Error('Linux containers required')
  if (process.argv[2] === 'up') up()
  else if (process.argv[2] === 'stop') stop()
  else throw Error('Invalid operation')
  process.exitCode = 0
} catch {
  console.error('OpenBot Desktop operation failed', process.exitCode)
}
