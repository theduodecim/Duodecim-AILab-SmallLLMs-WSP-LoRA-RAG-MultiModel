const { createHash } = require('node:crypto')
const { readFileSync, writeFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { join } = require('node:path')

const host = '127.0.0.1'
const port = Number(process.env.PORT)
const externalPort = Number(process.env.PHASE3_TEST_EXTERNAL_PORT)
for (const value of [port, externalPort]) {
  if (!Number.isInteger(value) || value < 1024 || value > 65535) {
    throw new Error('Invalid synthetic port')
  }
}
if (port === externalPort) throw new Error('Synthetic ports must be distinct')
const origin = 'http://' + host + ':' + port
const project = join(__dirname, '..', '..', '..')
const client = join(project, 'dist', 'client')
const index = readFileSync(join(client, 'index.html'))
const script = readFileSync(join(client, 'fixture.js'))
const sockets = new Set()

function reply(response, status, body, type = 'text/plain; charset=utf-8', headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'Content-Type': type,
    ...headers,
  })
  response.end(body)
}

function json(response, status, body, headers) {
  reply(response, status, JSON.stringify(body), 'application/json', headers)
}

function stream(response) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
  response.flushHeaders()
  const first = setTimeout(() => response.write('data: primer fragmento\n\n'), 50)
  const last = setTimeout(() => response.end('data: segundo fragmento\n\n'), 400)
  response.on('close', () => {
    clearTimeout(first)
    clearTimeout(last)
  })
}

const server = createServer((request, response) => {
  if (request.method === 'POST' && request.headers.origin === origin) {
    switch (request.url) {
      case '/prepare':
        return json(response, 200, { ok: true }, {
          'Set-Cookie': [
            'phase3Persist=1; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax',
            'phase3Session=1; Path=/; HttpOnly; SameSite=Lax',
          ],
        })
      case '/crash':
        response.once('finish', () => process.exit(17))
        reply(response, 200, 'Simulación de salida del servidor')
        return
    }
  }
  if (request.method !== 'GET') return reply(response, 405, 'Método inválido')

  switch (request.url) {
    case '/':
    case '/second':
      return reply(response, 200, index, 'text/html; charset=utf-8')
    case '/fixture.js':
      return reply(response, 200, script, 'text/javascript; charset=utf-8')
    case '/owner': {
      const allowed = request.headers.authorization === 'Bearer phase3-fixture-owner'
      return json(response, allowed ? 200 : 401, { allowed })
    }
    case '/cookies': {
      const cookie = String(request.headers.cookie ?? '').split(/;\s*/)
      return json(response, 200, {
        persistent: cookie.includes('phase3Persist=1'),
        session: cookie.includes('phase3Session=1'),
      })
    }
    case '/sse':
      return stream(response)
    default:
      return reply(response, 404, 'Ruta inexistente')
  }
})

server.on('upgrade', (request, socket) => {
  const key = request.headers['sec-websocket-key']
  if (request.url !== '/ws' || request.headers.origin !== origin ||
      request.headers.upgrade?.toLowerCase() !== 'websocket' || typeof key !== 'string') {
    return socket.destroy()
  }
  const accept = createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\n' +
    'Upgrade: websocket\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  // A single server-to-client text frame and a normal close, under RFC 6455.
  const message = Buffer.from('phase3 loopback')
  socket.write(Buffer.concat([Buffer.from([0x81, message.length]), message]))
  socket.end(Buffer.from([0x88, 0x02, 0x03, 0xe8]))
  socket.on('error', () => socket.destroy())
})

const companion = createServer((request, response) => {
  if (request.method !== 'GET' || request.url !== '/external') {
    return reply(response, 404, 'Ruta inexistente')
  }
  writeFileSync(join(project, 'external-visited.txt'), 'Recibida la navegación HTTP local.\n')
  reply(response, 200, '<!doctype html><title>Destino de navegador del fixture</title>' +
    '<h1>Destino externo local del fixture</h1>', 'text/html; charset=utf-8')
})

for (const listener of [server, companion]) {
  listener.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
}
process.once('SIGINT', () => {
  server.close()
  companion.close()
  for (const socket of sockets) socket.destroy()
})

companion.listen(externalPort, host)
server.listen(port, host, () => {
  writeFileSync(join(project, 'backend-ready.json'), JSON.stringify({ pid: process.pid, port }))
})
