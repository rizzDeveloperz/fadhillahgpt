import type { ApiMessage } from '../types'

export type ApiErrorKind =
  | 'invalid-url'
  | 'auth'
  | 'rate-limit'
  | 'not-found'
  | 'server'
  | 'network'
  | 'timeout'
  | 'empty'
  | 'aborted'
  | 'bad-response'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

const MODEL_TIMEOUT_MS = 15_000

function sanitize(text: string, apiKey: string, maxLength = 220): string {
  let clean = text.replace(/\s+/g, ' ').trim()
  if (apiKey) clean = clean.split(apiKey).join('••••')
  clean = clean.replace(/Bearer\s+\S+/gi, 'Bearer ••••')
  if (clean.length > maxLength) clean = `${clean.slice(0, maxLength - 1)}…`
  return clean
}

function appendPath(base: string, suffix: string): string {
  const url = new URL(base)
  url.pathname = `${url.pathname.replace(/\/+$/, '')}${suffix}`
  return url.toString()
}

/**
 * Mengubah input pengguna menjadi base URL OpenAI-compatible.
 * Contoh: "https://api.openai.com/v1/chat/completions" -> "https://api.openai.com/v1".
 */
export function normalizeEndpoint(input: string): string {
  const value = input.trim()
  if (!value) throw new ApiError('invalid-url', 'Endpoint API wajib diisi.')

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ApiError('invalid-url', 'Format URL tidak valid. Contoh: https://api.openai.com/v1')
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ApiError('invalid-url', 'Endpoint harus diawali dengan http:// atau https://.')
  }

  url.hash = ''
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/i, '')
  url.pathname = url.pathname.replace(/\/+$/, '')

  return url.toString().replace(/\/$/, '')
}

export function buildChatUrl(endpoint: string): string {
  return appendPath(normalizeEndpoint(endpoint), '/chat/completions')
}

/**
 * Alamat fungsi serverless yang meneruskan permintaan ke endpoint yang tidak mengirim header CORS.
 * Hanya host yang terdaftar di api/proxy.ts yang diterima.
 */
export function proxyUrl(target: string): string {
  return `/api/proxy?url=${encodeURIComponent(target)}`
}

function modelCandidates(base: string): string[] {
  const candidates = [base]
  const url = new URL(base)
  if (url.pathname === '/' || url.pathname === '') {
    const withV1 = new URL(base)
    withV1.pathname = '/v1'
    candidates.push(withV1.toString().replace(/\/$/, ''))
  }
  return candidates
}

function extractServerMessage(text: string): string {
  try {
    const payload = JSON.parse(text) as unknown
    if (payload && typeof payload === 'object') {
      const record = payload as Record<string, unknown>
      const error = record.error
      if (typeof error === 'string') return error
      if (error && typeof error === 'object') {
        const message = (error as Record<string, unknown>).message
        if (typeof message === 'string') return message
      }
      if (typeof record.message === 'string') return record.message
      if (typeof record.detail === 'string') return record.detail
    }
  } catch {
    // Bukan JSON — pakai teks mentah yang sudah dibatasi di pemanggil.
  }
  return text
}

function httpError(response: Response, bodyText: string, apiKey: string, scope: 'models' | 'chat'): ApiError {
  const status = response.status
  const serverMessage = sanitize(extractServerMessage(bodyText), apiKey)
  const hasUsefulDetail = serverMessage && !/^(not found|unauthorized|forbidden|bad request)$/i.test(serverMessage)
  const withDetail = (base: string) => (hasUsefulDetail ? `${base} ${serverMessage}` : base)

  if (status === 401 || status === 403) {
    return new ApiError('auth', withDetail(`API key ditolak oleh penyedia (HTTP ${status}). Periksa kembali kunci Anda.`), status)
  }
  if (status === 404) {
    if (scope === 'models') {
      return new ApiError('not-found', 'Daftar model tidak ditemukan di endpoint ini (HTTP 404).', status)
    }
    return new ApiError('not-found', 'Endpoint chat tidak ditemukan (HTTP 404). Periksa kembali URL endpoint.', status)
  }
  if (status === 429) {
    return new ApiError('rate-limit', withDetail('Batas permintaan atau kuota API tercapai (HTTP 429).'), status)
  }
  if (status >= 500) {
    return new ApiError('server', withDetail(`Penyedia API mengalami gangguan (HTTP ${status}).`), status)
  }
  return new ApiError('bad-response', withDetail(`Permintaan ditolak penyedia API (HTTP ${status}).`), status)
}

function networkError(apiKey: string, useProxy = false): ApiError {
  void apiKey
  return new ApiError(
    'network',
    useProxy
      ? 'Tidak dapat menjangkau server proxy. Periksa koneksi internet lalu coba lagi.'
      : 'Tidak dapat menjangkau endpoint. Periksa URL, koneksi internet, dan izin CORS penyedia API. Bila penyedia tidak mengirim header CORS, aktifkan opsi proxy di pengaturan.',
  )
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  apiKey: string,
  signal?: AbortSignal,
  useProxy = false,
): Promise<Response> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, MODEL_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  if (signal?.aborted) controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    if (signal?.aborted) throw new ApiError('aborted', 'Permintaan dibatalkan.')
    if (timedOut) {
      throw new ApiError('timeout', 'Endpoint tidak merespons dalam 15 detik. Periksa URL atau coba lagi.')
    }
    if (error instanceof ApiError) throw error
    void apiKey
    throw networkError(apiKey, useProxy)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

function parseModelIds(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  const rawList = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : []
  const ids = rawList
    .map((item) => {
      if (typeof item === 'string') return item
      if (!item || typeof item !== 'object') return ''
      const entry = item as Record<string, unknown>
      const value = entry.id ?? entry.name ?? entry.model
      return typeof value === 'string' ? value : ''
    })
    .map((id) => id.replace(/^models\//, '').trim())
    .filter(Boolean)

  return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }))
}

export interface ModelDetectionResult {
  baseUrl: string
  models: string[]
}

/** Mendeteksi model lewat GET {base}/models. Mencoba {base}/v1 bila base berupa origin saja. */
export async function fetchModels(
  endpoint: string,
  apiKey: string,
  signal?: AbortSignal,
  useProxy = false,
): Promise<ModelDetectionResult> {
  const base = normalizeEndpoint(endpoint)
  const key = apiKey.trim()
  if (!key) throw new ApiError('auth', 'API key wajib diisi untuk mendeteksi model.')

  const candidates = modelCandidates(base)
  let lastNotFound: ApiError | null = null

  for (const candidate of candidates) {
    try {
      const target = appendPath(candidate, '/models')
      const response = await fetchWithTimeout(
        useProxy ? proxyUrl(target) : target,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${key}`,
            Accept: 'application/json',
          },
        },
        key,
        signal,
        useProxy,
      )

      if (!response.ok) {
        const error = httpError(response, await response.text(), key, 'models')
        if (error.kind === 'not-found') {
          lastNotFound = error
          continue
        }
        throw error
      }

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new ApiError('bad-response', 'Respons daftar model bukan JSON yang valid.')
      }

      const models = parseModelIds(payload)
      if (models.length === 0) {
        throw new ApiError('empty', 'Endpoint merespons, tetapi tidak mengembalikan model apa pun.')
      }
      return { baseUrl: candidate, models }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.kind === 'not-found') {
          lastNotFound = error
          continue
        }
        throw error
      }
      throw networkError(key, useProxy)
    }
  }

  throw lastNotFound ?? new ApiError('not-found', 'Daftar model tidak ditemukan di endpoint ini (HTTP 404).')
}

function extractContent(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object') {
          const text = (part as Record<string, unknown>).text
          if (typeof text === 'string') return text
        }
        return ''
      })
      .join('')
  }
  return ''
}

function extractNonStreamingContent(payload: unknown, apiKey: string): string {
  if (!payload || typeof payload !== 'object') {
    throw new ApiError('bad-response', 'Respons API tidak dapat dibaca.')
  }
  const record = payload as Record<string, unknown>
  const choices = record.choices
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new ApiError('bad-response', 'Respons API tidak berisi pilihan jawaban.')
  }
  const first = choices[0] as Record<string, unknown>
  const message = (first.message ?? first.delta) as Record<string, unknown> | undefined
  const content = extractContent(message?.content)
  if (!content) {
    const providerError = record.error
    if (providerError) {
      const messageText =
        typeof providerError === 'string'
          ? providerError
          : typeof (providerError as Record<string, unknown>).message === 'string'
            ? String((providerError as Record<string, unknown>).message)
            : ''
      throw new ApiError('server', sanitize(messageText || 'Penyedia API mengembalikan error.', apiKey))
    }
    throw new ApiError('empty', 'Penyedia API tidak mengembalikan teks jawaban.')
  }
  return content
}

async function readEventStream(
  response: Response,
  apiKey: string,
  onDelta: (chunk: string) => void,
): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) {
    const text = await response.text()
    return parseEventStreamText(text, apiKey, onDelta)
  }

  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  let finished = false

  const handleLine = (rawLine: string): boolean => {
    const line = rawLine.replace(/\r$/, '')
    if (!line.startsWith('data:')) return false
    const data = line.slice(5).trim()
    if (!data) return false
    if (data === '[DONE]') return true

    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      return false
    }

    const record = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
    if (record.error) {
      const providerError = record.error
      const message =
        typeof providerError === 'string'
          ? providerError
          : typeof (providerError as Record<string, unknown>).message === 'string'
            ? String((providerError as Record<string, unknown>).message)
            : 'Penyedia API mengembalikan error saat streaming.'
      throw new ApiError('server', sanitize(message, apiKey))
    }

    const choices = record.choices
    if (!Array.isArray(choices) || choices.length === 0) return false
    const first = choices[0] as Record<string, unknown>
    const delta = first.delta as Record<string, unknown> | undefined
    const piece = extractContent(delta?.content)
    if (piece) {
      content += piece
      onDelta(piece)
    }
    return false
  }

  try {
    while (!finished) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let newlineIndex = buffer.indexOf('\n')
      while (newlineIndex >= 0) {
        const line = buffer.slice(0, newlineIndex)
        buffer = buffer.slice(newlineIndex + 1)
        if (handleLine(line)) {
          finished = true
          break
        }
        newlineIndex = buffer.indexOf('\n')
      }
    }

    buffer += decoder.decode()
    if (!finished && buffer.trim()) handleLine(buffer)
  } finally {
    if (finished) {
      void reader.cancel().catch(() => undefined)
    } else {
      reader.releaseLock()
    }
  }

  if (!content.trim()) {
    throw new ApiError('empty', 'Penyedia API tidak mengembalikan teks jawaban.')
  }
  return content
}

function parseEventStreamText(
  text: string,
  apiKey: string,
  onDelta: (chunk: string) => void,
): string {
  let content = ''
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue
    const data = line.slice(5).trim()
    if (!data || data === '[DONE]') continue
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      continue
    }
    const record = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
    const choices = record.choices
    if (!Array.isArray(choices) || choices.length === 0) continue
    const first = choices[0] as Record<string, unknown>
    const delta = first.delta as Record<string, unknown> | undefined
    const piece = extractContent(delta?.content)
    if (piece) {
      content += piece
      onDelta(piece)
    }
  }
  if (!content.trim()) {
    void apiKey
    throw new ApiError('empty', 'Penyedia API tidak mengembalikan teks jawaban.')
  }
  return content
}

export interface ChatCompletionOptions {
  endpoint: string
  apiKey: string
  model: string
  messages: ApiMessage[]
  signal?: AbortSignal
  useProxy?: boolean
  onDelta: (chunk: string) => void
}

/**
 * Mengirim riwayat percakapan ke endpoint OpenAI-compatible dan membaca balasan streaming (SSE).
 * Bila penyedia membalas JSON biasa, isi jawaban tetap dikembalikan sebagai satu potongan.
 */
export async function streamChatCompletion(options: ChatCompletionOptions): Promise<string> {
  const { endpoint, apiKey, model, messages, signal, useProxy = false, onDelta } = options
  const key = apiKey.trim()
  const target = buildChatUrl(endpoint)

  let response: Response
  try {
    response = await fetch(useProxy ? proxyUrl(target) : target, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
      }),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    void error
    throw networkError(key, useProxy)
  }

  if (!response.ok) {
    throw httpError(response, await response.text(), key, 'chat')
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.toLowerCase().includes('text/event-stream')) {
    return readEventStream(response, key, onDelta)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError('bad-response', 'Respons API bukan JSON yang valid.')
  }

  // Sebagian penyedia mengirim SSE tanpa content-type yang tepat.
  if (payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).choices) === false) {
    const error = (payload as Record<string, unknown>).error
    if (error) {
      const message =
        typeof error === 'string'
          ? error
          : typeof (error as Record<string, unknown>).message === 'string'
            ? String((error as Record<string, unknown>).message)
            : 'Penyedia API mengembalikan error.'
      throw new ApiError('server', sanitize(message, key))
    }
  }

  const content = extractNonStreamingContent(payload, key)
  onDelta(content)
  return content
}

/** Mengubah error apa pun menjadi pesan yang aman ditampilkan (tanpa API key). */
export function describeError(error: unknown, apiKey = ''): string {
  if (error instanceof ApiError) return sanitize(error.message, apiKey, 320)
  if (error instanceof DOMException && error.name === 'AbortError') return 'Permintaan dihentikan.'
  const raw = error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.'
  return sanitize(raw || 'Terjadi kesalahan yang tidak diketahui.', apiKey, 320)
}
