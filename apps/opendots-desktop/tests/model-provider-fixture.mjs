import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

export function createProvider() {
  const requests = []
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1')
    requests.push({ path: pathname, authenticated: request.headers.authorization === 'Bearer local' })
    const reply = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(data))
    }

    if (pathname === '/redirect/v1/models' || pathname === '/redirect/v1/chat/completions') {
      const target = pathname.endsWith('models') ? 'models' : 'chat/completions'
      response.writeHead(307, { Location: '/target/v1/' + target })
      response.end()
      return
    }
    if (pathname === '/slow/v1/models') {
      const timer = setTimeout(() => reply(200, { data: [] }), 2_000)
      response.once('close', () => clearTimeout(timer))
      return
    }
    if (request.headers.authorization !== 'Bearer local') {
      reply(401, { error: { message: 'provider-body-must-not-be-returned' } })
      return
    }
    if (pathname === '/nocatalog/v1/models') {
      reply(404, {})
      return
    }
    if (pathname === '/unavailable/v1/models') {
      reply(503, {})
      return
    }
    if (pathname === '/empty/v1/models') {
      reply(200, { data: [{ id: null }] })
      return
    }
    if (pathname === '/v1/models') {
      reply(200, { data: [{ id: 'fixture-model-a' }, { id: 'fixture-model-b' }, { id: null }, { id: 'local' }] })
      return
    }
    if (pathname.endsWith('/v1/chat/completions') && request.method === 'POST') {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      const call = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!['fixture-model-a', 'fixture-model-b', 'manual-model'].includes(call.model)) {
        reply(404, { error: { code: 'model_not_found' } })
      } else if (call.stream !== false || call.max_tokens !== 16 || call.messages.length !== 1) {
        reply(422, { error: { code: 'unexpected_test_parameters' } })
      } else {
        reply(200, { choices: [{ message: { content: 'synthetic response' } }] })
      }
      return
    }
    reply(404, {})
  })
  return { server, requests }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 56941)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Error('Choose a loopback test port between 1024 and 65535.')
  }
  const { server } = createProvider()
  server.listen(port, '127.0.0.1', () => console.log('Synthetic model fixture on 127.0.0.1:' + port))
  process.on('SIGINT', () => server.close())
}
