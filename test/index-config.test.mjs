import assert from 'node:assert/strict'
import test from 'node:test'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'
import { configureSettings } from '../settings.js'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

function fakeResponse() {
  return {
    status: 0,
    headers: {},
    body: '',
    headersSent: false,
    writeHead(status, headers = {}) {
      this.status = status
      this.headers = headers
      this.headersSent = true
      return this
    },
    end(body = '') {
      this.body += Buffer.isBuffer(body) ? body.toString('utf8') : String(body)
    },
  }
}

test('index /config exposes ChatGPT provider fields without the API key', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scl-index-test-'))
  try {
    const routes = []
    const credentials = {
      async describe(ref) {
        return { configured: ref === 'TEST_OPENAI_KEY' }
      },
      async resolve() {
        return { value: 'should-not-appear-in-config' }
      },
    }
    const ctx = {
      get(name) {
        return name === 'credentials' ? credentials : undefined
      },
      inject(_names, callback) {
        callback({
          webServer: {
            register(route) {
              routes.push(route)
              return () => {}
            },
          },
          effect(fn) {
            return fn()
          },
        })
      },
    }
    apply(ctx, {
      libraryDir: tmp,
      aiProvider: 'openai',
      chatgptApiKeyEnv: 'TEST_OPENAI_KEY',
      chatgptModel: 'test-chat-model',
      chatgptImageModel: 'test-image-model',
    })
    assert.equal(routes.length, 1)
    assert.equal(routes[0].path, '/plugin/sleepy-character-lab/api')

    const res = fakeResponse()
    await routes[0].handler(
      { method: 'GET', url: '/plugin/sleepy-character-lab/api/config' },
      res,
      { principal: { kind: 'owner' } },
    )
    assert.equal(res.status, 200)
    const config = JSON.parse(res.body)
    assert.equal(config.aiProvider, 'openai')
    assert.equal(config.providerLabel, 'ChatGPT API')
    assert.equal(config.chatgptKeyConfigured, true)
    assert.equal(config.chatgptModel, 'test-chat-model')
    assert.equal(config.chatgptImageModel, 'test-image-model')
    assert.equal(config.chatgptApiKeyEnv, 'TEST_OPENAI_KEY')
    assert.ok(!Object.hasOwn(config, 'chatgptApiKey'))

    const forbidden = fakeResponse()
    await routes[0].handler(
      { method: 'GET', url: '/plugin/sleepy-character-lab/api/config' },
      forbidden,
      { principal: { kind: 'guest' } },
    )
    assert.equal(forbidden.status, 403)
  } finally {
    configureSettings({})
    await fs.rm(tmp, { recursive: true, force: true })
  }
})

test('reference/generate dispatches to the ChatGPT Images API', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scl-index-test-'))
  await fs.mkdir(path.join(tmp, 'images'), { recursive: true })
  const requests = []
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    requests.push({ url: req.url, headers: req.headers, body })
    if (req.url === '/v1/images/generations') {
      const payload = JSON.stringify({ data: [{ b64_json: PNG_1X1.toString('base64') }] })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(payload)
      return
    }
    res.writeHead(404)
    res.end('not found')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = 'http://127.0.0.1:' + server.address().port
  try {
    const routes = []
    let resolvedRef = ''
    const credentials = {
      async describe() {
        return { configured: true }
      },
      async resolve(ref) {
        resolvedRef = ref
        return { value: 'integration-key' }
      },
    }
    const ctx = {
      get(name) {
        return name === 'credentials' ? credentials : undefined
      },
      inject(_names, callback) {
        callback({
          webServer: {
            register(route) {
              routes.push(route)
              return () => {}
            },
          },
          effect(fn) {
            return fn()
          },
        })
      },
    }
    apply(ctx, {
      libraryDir: tmp,
      aiProvider: 'openai',
      chatgptBaseUrl: baseUrl + '/v1',
      chatgptApiKeyEnv: 'TEST_OPENAI_KEY',
      chatgptImageModel: 'test-image-model',
      chatgptImageSize: 'auto',
    })
    const requestBody = JSON.stringify({ prompt: 'a calm test character', lang: 'zh' })
    const req = Readable.from([Buffer.from(requestBody)])
    req.method = 'POST'
    req.url = '/plugin/sleepy-character-lab/api/reference/generate'
    req.headers = {}
    const res = fakeResponse()
    await routes[0].handler(req, res, { principal: { kind: 'owner' } })

    assert.equal(res.status, 200)
    const result = JSON.parse(res.body)
    assert.match(result.imageId, /^img_/)
    assert.equal(result.mime, 'image/png')
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, '/v1/images/generations')
    assert.equal(requests[0].headers.authorization, 'Bearer integration-key')
    const apiBody = JSON.parse(requests[0].body.toString('utf8'))
    assert.equal(apiBody.model, 'test-image-model')
    assert.match(apiBody.prompt, /身份参考图/)
    assert.doesNotMatch(apiBody.prompt, /image generation tool|absolute path/i)
    assert.equal(apiBody.size, undefined)
    assert.equal(resolvedRef, 'TEST_OPENAI_KEY')
    await fs.access(path.join(tmp, 'images', result.imageId + '.png'))
  } finally {
    await new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections?.()
    })
    configureSettings({})
    await fs.rm(tmp, { recursive: true, force: true })
  }
})
