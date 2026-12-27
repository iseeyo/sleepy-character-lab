import assert from 'node:assert/strict'
import test from 'node:test'
import http from 'node:http'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  generateChatGptImage,
  resolveChatGptApiKey,
  runChatGptJsonCompletion,
} from '../openai-api.js'
import { resolveSettings } from '../settings.js'
import {
  buildApiImagePrompt,
  buildAssetCodexInstruction,
  buildReferenceCodexInstruction,
  buildRenderCodexInstruction,
} from '../prompts.js'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

async function withServer(handler, fn) {
  const requests = []
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const request = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: Buffer.concat(chunks),
    }
    requests.push(request)
    try {
      await handler(request, res)
    } catch (error) {
      if (!res.headersSent) res.writeHead(500)
      res.end(String(error?.stack || error))
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = 'http://127.0.0.1:' + server.address().port
  try {
    return await fn({ baseUrl, requests })
  } finally {
    await new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections?.()
    })
  }
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

function apiSettings(baseUrl, overrides = {}) {
  return resolveSettings({
    aiProvider: 'openai',
    chatgptBaseUrl: baseUrl + '/v1',
    chatgptApiKeyEnv: 'TEST_OPENAI_KEY',
    chatgptModel: 'test-chat-model',
    chatgptImageModel: 'test-image-model',
    ...overrides,
  })
}

test('settings accept the OpenAI provider and validate its connection fields', () => {
  const settings = resolveSettings({
    aiProvider: 'openai',
    chatgptBaseUrl: 'https://gateway.example/v1/',
    chatgptApiKeyEnv: 'MY_OPENAI_KEY',
    chatgptImageSize: '1536x1024',
    chatgptImageQuality: 'high',
    chatgptInputFidelity: 'low',
  })
  assert.equal(settings.aiProvider, 'openai')
  assert.equal(settings.chatgptBaseUrl, 'https://gateway.example/v1')
  assert.equal(settings.chatgptApiKeyEnv, 'MY_OPENAI_KEY')
  assert.equal(settings.chatgptImageSize, '1536x1024')
  assert.equal(settings.chatgptImageQuality, 'high')
  assert.equal(settings.chatgptInputFidelity, 'low')
  assert.equal(resolveSettings({}).aiProvider, 'codex')

  assert.throws(() => resolveSettings({ aiProvider: 'other' }), /aiProvider/)
  assert.throws(() => resolveSettings({ chatgptBaseUrl: 'ftp://example.test/v1' }), /chatgptBaseUrl/)
  assert.throws(() => resolveSettings({ chatgptApiKeyEnv: 'not a variable' }), /chatgptApiKeyEnv/)
  assert.throws(() => resolveSettings({ chatgptImageSize: '4x4' }), /chatgptImageSize/)
  assert.throws(() => resolveSettings({ chatgptImageQuality: 'ultra' }), /chatgptImageQuality/)
})

test('API image prompts keep the shared body but drop Codex worker-only lines', () => {
  const instructions = [
    buildAssetCodexInstruction('hair', 'hair prompt'),
    buildReferenceCodexInstruction('reference prompt'),
    buildRenderCodexInstruction('render prompt', { hasReference: true, assetTypes: ['outfit'] }),
  ]
  for (const instruction of instructions) {
    const prompt = buildApiImagePrompt(instruction)
    assert.doesNotMatch(prompt, /image generation tool|absolute path|shell commands/i)
    assert.match(prompt, /prompt/)
    assert.ok(prompt.length > 20)
  }
  const render = buildApiImagePrompt(instructions[2])
  assert.match(render, /character identity reference/)
  assert.match(render, /selected asset references/)
  const asset = buildApiImagePrompt(instructions[0])
  assert.match(asset, /Do not include badges/)
  assert.match(asset, /hair prompt/)
})

test('chat completion sends schema, auth and ordered image data URLs', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scl-openai-test-'))
  const reference = path.join(tmp, 'ref.png')
  await fs.writeFile(reference, PNG_1X1)
  try {
    await withServer(async (request, res) => {
      assert.equal(request.url, '/v1/chat/completions')
      const body = JSON.parse(request.body.toString('utf8'))
      sendJson(res, 200, {
        choices: [{
          finish_reason: 'stop',
          message: { content: [{ type: 'text', text: '{"name":"Test"}' }] },
        }],
      })
    }, async ({ baseUrl, requests }) => {
      let resolvedRef = ''
      const credentials = {
        async resolve(ref) {
          resolvedRef = ref
          return { value: 'Bearer secret-token' }
        },
      }
      const settings = apiSettings(baseUrl)
      const result = await runChatGptJsonCompletion({
        prompt: 'fill the profile',
        schemaName: 'profile.schema.json',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: { name: { type: 'string' } },
        },
        referenceFiles: [{ file: reference, mime: 'image/png' }],
        timeoutMs: 15_000,
        settings,
        credentials,
        env: {},
      })
      assert.equal(result, '{"name":"Test"}')
      assert.equal(resolvedRef, 'TEST_OPENAI_KEY')
      assert.equal(requests.length, 1)
      const request = requests[0]
      assert.equal(request.headers.authorization, 'Bearer secret-token')
      const body = JSON.parse(request.body.toString('utf8'))
      assert.equal(body.model, 'test-chat-model')
      assert.equal(body.response_format.type, 'json_schema')
      assert.equal(body.response_format.json_schema.strict, true)
      assert.match(body.response_format.json_schema.name, /^[A-Za-z0-9_-]+$/)
      assert.equal(body.messages[0].role, 'user')
      assert.equal(body.messages[0].content[0].type, 'text')
      assert.equal(body.messages[0].content[0].text, 'fill the profile')
      assert.equal(body.messages[0].content[1].type, 'image_url')
      assert.equal(
        body.messages[0].content[1].image_url.url,
        'data:image/png;base64,' + PNG_1X1.toString('base64'),
      )
    })
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
})

test('chat completion retries once without structured output when a relay rejects response_format', async () => {
  await withServer(async (request, res) => {
    const body = JSON.parse(request.body.toString('utf8'))
    if (body.response_format) {
      sendJson(res, 400, { error: { message: 'Unsupported parameter: response_format' } })
      return
    }
    sendJson(res, 200, { choices: [{ message: { content: '{"name":"Fallback"}' } }] })
  }, async ({ baseUrl, requests }) => {
    const result = await runChatGptJsonCompletion({
      prompt: 'fill',
      schemaName: 'profile.schema.json',
      schema: { type: 'object', properties: { name: { type: 'string' } } },
      settings: apiSettings(baseUrl),
      env: { TEST_OPENAI_KEY: 'key' },
    })
    assert.equal(result, '{"name":"Fallback"}')
    assert.equal(requests.length, 2)
    assert.ok(JSON.parse(requests[0].body.toString('utf8')).response_format)
    assert.equal(JSON.parse(requests[1].body.toString('utf8')).response_format, undefined)
  })
})

test('API key resolution reads credentials first and reports a useful missing-key error', async () => {
  const settings = resolveSettings({ chatgptApiKeyEnv: 'TEST_OPENAI_KEY' })
  const key = await resolveChatGptApiKey(
    settings,
    { async resolve(ref) { return ref === 'TEST_OPENAI_KEY' ? { value: '  Bearer abc  ' } : undefined } },
    {},
  )
  assert.equal(key, 'abc')
  assert.equal(
    await resolveChatGptApiKey(settings, undefined, { TEST_OPENAI_KEY: 'from-env' }),
    'from-env',
  )
  await assert.rejects(
    resolveChatGptApiKey(settings, undefined, {}),
    (error) => error.status === 400 && /未配置 ChatGPT API Key/.test(error.message),
  )
})

test('image generation posts JSON, sends explicit size/quality, and decodes b64_json', async () => {
  await withServer(async (request, res) => {
    assert.equal(request.url, '/v1/images/generations')
    assert.equal(request.headers.authorization, 'Bearer image-key')
    const body = JSON.parse(request.body.toString('utf8'))
    assert.equal(body.model, 'test-image-model')
    assert.equal(body.prompt, 'draw a character')
    assert.equal(body.size, '1536x1024')
    assert.equal(body.quality, 'high')
    sendJson(res, 200, { data: [{ b64_json: PNG_1X1.toString('base64') }] })
  }, async ({ baseUrl }) => {
    const settings = apiSettings(baseUrl, {
      chatgptImageSize: '1536x1024',
      chatgptImageQuality: 'high',
    })
    const image = await generateChatGptImage({
      prompt: 'draw a character',
      referenceFiles: [],
      settings,
      env: { TEST_OPENAI_KEY: 'image-key' },
    })
    assert.equal(image.mime, 'image/png')
    assert.deepEqual(image.bytes, PNG_1X1)
  })
})

test('image edits use multipart and image[] for multiple references', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scl-openai-test-'))
  const first = path.join(tmp, 'first.png')
  const second = path.join(tmp, 'second.png')
  await fs.writeFile(first, PNG_1X1)
  await fs.writeFile(second, PNG_1X1)
  try {
    await withServer(async (request, res) => {
      assert.equal(request.url, '/v1/images/edits')
      assert.match(request.headers['content-type'], /^multipart\/form-data; boundary=/)
      const body = request.body.toString('utf8')
      assert.match(body, /name="model"\r\n\r\ntest-image-model/)
      assert.match(body, /name="prompt"\r\n\r\nturn two references into one card/)
      assert.match(body, /name="input_fidelity"\r\n\r\nhigh/)
      assert.equal((body.match(/name="image\[\]"/g) || []).length, 2)
      assert.equal((body.match(/name="image"(?!\[\])/g) || []).length, 0)
      sendJson(res, 200, { data: [{ b64_json: PNG_1X1.toString('base64') }] })
    }, async ({ baseUrl }) => {
      const settings = apiSettings(baseUrl, { chatgptInputFidelity: 'high' })
      const image = await generateChatGptImage({
        prompt: 'turn two references into one card',
        referenceFiles: [
          { file: first, mime: 'image/png' },
          { file: second, mime: 'image/png' },
        ],
        settings,
        env: { TEST_OPENAI_KEY: 'image-key' },
      })
      assert.equal(image.mime, 'image/png')
      assert.deepEqual(image.bytes, PNG_1X1)
    })
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
})

test('image edits use the singular image field for one reference', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scl-openai-test-'))
  const reference = path.join(tmp, 'only.png')
  await fs.writeFile(reference, PNG_1X1)
  try {
    await withServer(async (request, res) => {
      const body = request.body.toString('utf8')
      assert.equal((body.match(/name="image"/g) || []).length, 1)
      assert.equal((body.match(/name="image\[\]"/g) || []).length, 0)
      sendJson(res, 200, { data: [{ b64_json: PNG_1X1.toString('base64') }] })
    }, async ({ baseUrl }) => {
      const image = await generateChatGptImage({
        prompt: 'edit one reference',
        referenceFiles: [{ file: reference, mime: 'image/png' }],
        settings: apiSettings(baseUrl),
        env: { TEST_OPENAI_KEY: 'image-key' },
      })
      assert.equal(image.mime, 'image/png')
    })
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
})

test('image generation can download a returned image URL', async () => {
  await withServer(async (request, res) => {
    if (request.url === '/v1/images/generations') {
      sendJson(res, 200, { data: [{ url: '/files/result.png' }] })
      return
    }
    assert.equal(request.url, '/files/result.png')
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': PNG_1X1.length })
    res.end(PNG_1X1)
  }, async ({ baseUrl }) => {
    const image = await generateChatGptImage({
      prompt: 'draw',
      referenceFiles: [],
      settings: apiSettings(baseUrl),
      env: { TEST_OPENAI_KEY: 'image-key' },
    })
    assert.equal(image.mime, 'image/png')
    assert.deepEqual(image.bytes, PNG_1X1)
  })
})

test('an empty image response reports its HTTP status instead of a bare error', async () => {
  await withServer(async (request, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('')
  }, async ({ baseUrl }) => {
    await assert.rejects(
      generateChatGptImage({
        prompt: 'draw',
        referenceFiles: [],
        settings: apiSettings(baseUrl),
        env: { TEST_OPENAI_KEY: 'image-key' },
      }),
      (error) => error.status === 502 && /空响应（HTTP 200）/.test(error.message),
    )
  })
})

test('a timeout while reading an image response is reported as a timeout, not an empty response', async () => {
  await withServer(async (request, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.write('{"data":[')
  }, async ({ baseUrl }) => {
    const settings = { ...apiSettings(baseUrl), imageTimeoutMs: 200 }
    await assert.rejects(
      generateChatGptImage({
        prompt: 'draw',
        referenceFiles: [],
        settings,
        env: { TEST_OPENAI_KEY: 'image-key' },
      }),
      (error) => error.status === 504 && /超时/.test(error.message) && !/空响应/.test(error.message),
    )
  })
})

test('a failed response body read is surfaced with its reason', async () => {
  const fakeResponse = {
    ok: true,
    status: 200,
    headers: new Headers(),
    async text() {
      throw new Error('socket reset')
    },
  }
  await assert.rejects(
    generateChatGptImage({
      prompt: 'draw',
      referenceFiles: [],
      settings: apiSettings('http://127.0.0.1:1'),
      env: { TEST_OPENAI_KEY: 'image-key' },
      fetchImpl: async () => fakeResponse,
    }),
    (error) => error.status === 502 && /读取响应失败：socket reset/.test(error.message),
  )
})
