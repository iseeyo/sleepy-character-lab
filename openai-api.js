/**
 * Direct ChatGPT / OpenAI API provider.
 *
 * Codex CLI is still the default executor. When `aiProvider` is set to
 * `openai`, the same prompts and image reference files are sent through the
 * OpenAI-compatible HTTP API instead:
 *
 *   POST <baseUrl>/chat/completions   — profile completion and asset analysis
 *   POST <baseUrl>/images/generations — image generation without references
 *   POST <baseUrl>/images/edits       — image generation with references
 *
 * The API key is never stored in plugin config: callers pass a resolver backed
 * by the DSH credentials service (or, when that service is unavailable, the
 * environment variable named by `chatgptApiKeyEnv`).
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

const API_LABEL = 'ChatGPT API'
const MAX_IMAGE_BYTES = 100 * 1024 * 1024

function apiError(status, message) {
  return Object.assign(new Error(message), { status })
}

export function chatGptEndpoint(baseUrl, suffix) {
  return String(baseUrl || '').trim().replace(/\/+$/, '') + suffix
}

function normalizeApiKey(value) {
  let key = typeof value === 'string' ? value.trim() : ''
  if (/^Bearer\s+/i.test(key)) key = key.replace(/^Bearer\s+/i, '').trim()
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1).trim()
  }
  return key
}

/**
 * Resolve the configured key per operation. A mounted DSH credentials service
 * is authoritative (it also owns the environment/.env fallback layers). The
 * direct environment read only applies when that service is not available.
 */
export async function resolveChatGptApiKey(settings, credentials, env = process.env) {
  const ref = settings.chatgptApiKeyEnv
  let value = ''
  if (credentials && typeof credentials.resolve === 'function') {
    let resolved
    try {
      resolved = await credentials.resolve(ref)
    } catch (error) {
      throw apiError(502, '读取 DSH 凭据失败：' + (error?.message || '未知错误'))
    }
    value = typeof resolved?.value === 'string' ? resolved.value : ''
  } else {
    value = typeof env?.[ref] === 'string' ? env[ref] : ''
  }
  const key = normalizeApiKey(value)
  if (!key) {
    throw apiError(
      400,
      '未配置 ChatGPT API Key。请在 DSH 的模型设置中为 OpenAI 配置密钥（凭据 ' + ref +
        '），或设置同名环境变量后重试。',
    )
  }
  if (/[\r\n]/.test(key)) throw apiError(400, 'ChatGPT API Key 格式不正确')
  return key
}

export async function chatGptKeyStatus(settings, credentials, env = process.env) {
  const ref = settings.chatgptApiKeyEnv
  if (credentials && typeof credentials.describe === 'function') {
    try {
      const info = await credentials.describe(ref)
      return Boolean(info?.configured)
    } catch {
      // Fall through to the direct environment check.
    }
  }
  if (credentials && typeof credentials.resolve === 'function') {
    try {
      return Boolean(normalizeApiKey((await credentials.resolve(ref))?.value))
    } catch {
      return false
    }
  }
  return Boolean(normalizeApiKey(env?.[ref]))
}

function timeoutError(message) {
  return apiError(504, message)
}

function isTimeoutError(error) {
  let current = error
  for (let depth = 0; current && depth < 4; depth += 1) {
    if (current.name === 'TimeoutError' || current.name === 'AbortError') return true
    current = current.cause
  }
  return false
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs, timeoutMessage) {
  try {
    return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    if (isTimeoutError(error)) throw timeoutError(timeoutMessage)
    const reason = error?.cause?.message || error?.message || '网络错误'
    throw apiError(502, API_LABEL + ' 请求失败：' + reason)
  }
}

function cleanErrorDetail(text) {
  const raw = String(text || '').trim()
  if (!raw) return ''
  let message = raw
  try {
    const parsed = JSON.parse(raw)
    message = parsed?.error?.message || parsed?.message || raw
  } catch {
    // Not JSON: keep the response text.
  }
  return String(message).replace(/\s+/g, ' ').trim().slice(0, 800)
}

function apiFailure(response, detailText, action = 'ChatGPT API 请求失败') {
  const detail = cleanErrorDetail(detailText)
  return apiError(
    502,
    action + '（HTTP ' + response.status + '）' + (detail ? '：' + detail : ''),
  )
}

async function readApiJson(response, action) {
  let text
  try {
    text = await response.text()
  } catch (error) {
    if (isTimeoutError(error)) throw timeoutError(action + '：等待响应超时')
    const reason = error?.cause?.message || error?.message || '网络错误'
    throw apiError(502, action + '：读取响应失败：' + reason)
  }
  if (!text.trim()) {
    throw apiError(502, action + '：ChatGPT API 返回了空响应（HTTP ' + response.status + '）')
  }
  try {
    return JSON.parse(text)
  } catch {
    throw apiError(502, action + '：ChatGPT API 返回了无效的 JSON')
  }
}

async function readReferenceImage(reference) {
  let bytes
  try {
    bytes = await fs.readFile(reference.file)
  } catch (error) {
    throw apiError(400, '读取参考图失败：' + (error?.message || reference.file))
  }
  const mime = typeof reference.mime === 'string' && /^image\/(png|jpeg|webp)$/i.test(reference.mime)
    ? reference.mime
    : 'image/jpeg'
  return { bytes, mime }
}

async function buildChatContent(prompt, referenceFiles) {
  const parts = [{ type: 'text', text: String(prompt || '') }]
  for (const reference of Array.isArray(referenceFiles) ? referenceFiles : []) {
    if (!reference || typeof reference.file !== 'string') continue
    const { bytes, mime } = await readReferenceImage(reference)
    parts.push({
      type: 'image_url',
      image_url: { url: 'data:' + mime + ';base64,' + bytes.toString('base64') },
    })
  }
  return parts
}

function chatContentText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((part) => {
    if (typeof part === 'string') return part
    if (typeof part?.text === 'string') return part.text
    if (typeof part?.content === 'string') return part.content
    return ''
  }).join('')
}

function schemaFormatName(schemaName) {
  const name = String(schemaName || 'result').replace(/\.json$/i, '').replace(/[^A-Za-z0-9_-]/g, '_')
  return (name || 'result').slice(0, 64)
}

async function chatCompletionRequest(fetchImpl, settings, apiKey, content, schemaName, schema, timeoutMs) {
  const url = chatGptEndpoint(settings.chatgptBaseUrl, '/chat/completions')
  const baseBody = { model: settings.chatgptModel, messages: [{ role: 'user', content }] }
  const schemaBody = {
    ...baseBody,
    response_format: {
      type: 'json_schema',
      json_schema: { name: schemaFormatName(schemaName), strict: true, schema },
    },
  }
  const headers = {
    authorization: 'Bearer ' + apiKey,
    'content-type': 'application/json',
    accept: 'application/json',
  }

  const execute = async (body) => fetchWithTimeout(
    fetchImpl,
    url,
    { method: 'POST', headers, body: JSON.stringify(body) },
    timeoutMs,
    'ChatGPT API 请求超时',
  )

  let response = await execute(schemaBody)
  if (!response.ok) {
    const detailText = await response.text().catch(() => '')
    // Some OpenAI-compatible relays have not implemented Structured Outputs.
    // Retry once without response_format; the prompt still asks for JSON.
    if ((response.status === 400 || response.status === 422) &&
      /(response_format|json_schema|json schema|structured output)/i.test(detailText)) {
      response = await execute(baseBody)
      if (!response.ok) {
        const retryDetail = await response.text().catch(() => '')
        throw apiFailure(response, retryDetail)
      }
    } else {
      throw apiFailure(response, detailText)
    }
  }

  const payload = await readApiJson(response, 'ChatGPT API 调用失败')
  if (payload?.error) {
    const message = payload.error?.message || JSON.stringify(payload.error)
    throw apiError(502, 'ChatGPT API 调用失败：' + cleanErrorDetail(JSON.stringify({ message })))
  }
  const choice = payload?.choices?.[0]
  if (!choice) throw apiError(502, 'ChatGPT API 没有返回结果')
  if (choice.finish_reason === 'content_filter') {
    throw apiError(502, 'ChatGPT API 拒绝了请求（内容过滤）')
  }
  if (typeof choice.message?.refusal === 'string' && choice.message.refusal.trim()) {
    throw apiError(502, 'ChatGPT API 拒绝了请求：' + choice.message.refusal.trim().slice(0, 500))
  }
  const text = chatContentText(choice.message?.content).trim()
  if (!text) throw apiError(502, 'ChatGPT API 没有返回结果')
  return text
}

/**
 * Send one prompt plus optional reference images and ask for JSON matching
 * `schema` through Chat Completions Structured Outputs.
 */
export async function runChatGptJsonCompletion(options) {
  const {
    prompt,
    schemaName,
    schema,
    referenceFiles = [],
    settings,
    credentials,
    fetchImpl = fetch,
    env = process.env,
    timeoutMs,
  } = options || {}
  if (!settings) throw new Error('runChatGptJsonCompletion requires settings')
  if (!schema || typeof schema !== 'object') throw new Error('runChatGptJsonCompletion requires a schema')
  const apiKey = await resolveChatGptApiKey(settings, credentials, env)
  const content = await buildChatContent(prompt, referenceFiles)
  return chatCompletionRequest(
    fetchImpl,
    settings,
    apiKey,
    content,
    schemaName,
    schema,
    timeoutMs ?? settings.analysisTimeoutMs,
  )
}

function sniffImage(bytes) {
  if (!bytes || bytes.length < 12) return null
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

async function downloadGeneratedImage(fetchImpl, rawUrl, baseUrl, timeoutMs) {
  let url
  try {
    url = new URL(rawUrl, baseUrl.replace(/\/?$/, '/'))
  } catch {
    throw apiError(502, 'ChatGPT API 返回的图片链接不合法')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw apiError(502, 'ChatGPT API 返回的图片链接不是 http/https')
  }
  let response
  try {
    response = await fetchImpl(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(Math.min(timeoutMs, 60_000)),
      headers: { accept: 'image/png,image/jpeg,image/webp,image/*;q=0.8' },
    })
  } catch (error) {
    if (isTimeoutError(error)) {
      throw timeoutError('下载 ChatGPT API 生成的图片超时')
    }
    throw apiError(502, '下载 ChatGPT API 生成的图片失败：' + (error?.message || '网络错误'))
  }
  if (!response.ok) throw apiError(502, '下载 ChatGPT API 生成的图片失败（HTTP ' + response.status + '）')
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (contentLength > MAX_IMAGE_BYTES) throw apiError(502, 'ChatGPT API 生成的图片过大')
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length) throw apiError(502, 'ChatGPT API 返回了空图片')
  if (bytes.length > MAX_IMAGE_BYTES) throw apiError(502, 'ChatGPT API 生成的图片过大')
  return bytes
}

/**
 * Generate or edit an image through the OpenAI Images API.
 * Reference images select `/images/edits` (multipart); no references select
 * `/images/generations` (JSON).
 */
export async function generateChatGptImage(options) {
  const {
    prompt,
    referenceFiles = [],
    settings,
    credentials,
    fetchImpl = fetch,
    env = process.env,
  } = options || {}
  if (!settings) throw new Error('generateChatGptImage requires settings')
  const apiKey = await resolveChatGptApiKey(settings, credentials, env)
  const references = (Array.isArray(referenceFiles) ? referenceFiles : [])
    .filter((reference) => reference && typeof reference.file === 'string')
  const size = settings.chatgptImageSize
  const quality = settings.chatgptImageQuality
  const endpoint = references.length ? '/images/edits' : '/images/generations'
  const url = chatGptEndpoint(settings.chatgptBaseUrl, endpoint)
  const headers = { authorization: 'Bearer ' + apiKey, accept: 'application/json' }
  let init
  if (references.length) {
    const form = new FormData()
    form.append('model', settings.chatgptImageModel)
    form.append('prompt', String(prompt || ''))
    if (size && size !== 'auto') form.append('size', size)
    if (quality && quality !== 'auto') form.append('quality', quality)
    if (settings.chatgptInputFidelity && settings.chatgptInputFidelity !== 'auto') {
      form.append('input_fidelity', settings.chatgptInputFidelity)
    }
    const field = references.length > 1 ? 'image[]' : 'image'
    for (const reference of references) {
      const { bytes, mime } = await readReferenceImage(reference)
      const filename = path.basename(reference.file) || 'reference.png'
      form.append(field, new Blob([bytes], { type: mime }), filename)
    }
    init = { method: 'POST', headers, body: form }
  } else {
    const body = { model: settings.chatgptImageModel, prompt: String(prompt || '') }
    if (size && size !== 'auto') body.size = size
    if (quality && quality !== 'auto') body.quality = quality
    init = {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }
  }

  const response = await fetchWithTimeout(
    fetchImpl,
    url,
    init,
    settings.imageTimeoutMs,
    'ChatGPT API 图片生成超时',
  )
  if (!response.ok) throw apiFailure(response, await response.text().catch(() => ''), 'ChatGPT API 图片生成失败')

  const payload = await readApiJson(response, 'ChatGPT API 图片生成失败')
  if (payload?.error) {
    throw apiError(502, 'ChatGPT API 图片生成失败：' + cleanErrorDetail(JSON.stringify(payload.error)))
  }
  const item = Array.isArray(payload?.data)
    ? payload.data.find((entry) => typeof entry?.b64_json === 'string' || typeof entry?.url === 'string')
    : null
  if (!item) throw apiError(502, 'ChatGPT API 没有返回图片')

  let bytes = null
  if (typeof item.b64_json === 'string' && item.b64_json.trim()) {
    const encoded = item.b64_json.trim().replace(/^data:[^;]+;base64,/i, '')
    bytes = Buffer.from(encoded, 'base64')
    if (!bytes.length) bytes = null
  }
  if (!bytes && typeof item.url === 'string' && item.url.trim()) {
    bytes = await downloadGeneratedImage(fetchImpl, item.url.trim(), settings.chatgptBaseUrl, settings.imageTimeoutMs)
  }
  if (!bytes?.length) throw apiError(502, 'ChatGPT API 没有返回图片')
  if (bytes.length > MAX_IMAGE_BYTES) throw apiError(502, 'ChatGPT API 生成的图片过大')
  const mime = sniffImage(bytes)
  if (!mime) throw apiError(502, 'ChatGPT API 返回的图片不是支持的 PNG / JPG / WebP')
  return { bytes, mime }
}
