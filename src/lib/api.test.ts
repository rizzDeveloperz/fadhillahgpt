import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  buildChatUrl,
  describeError,
  fetchModels,
  normalizeEndpoint,
  proxyUrl,
  streamChatCompletion,
} from './api'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

function delta(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

describe('normalizeEndpoint', () => {
  it('membersihkan garis miring dan sufiks chat completions', () => {
    expect(normalizeEndpoint(' https://api.openai.com/v1/ ')).toBe('https://api.openai.com/v1')
    expect(normalizeEndpoint('https://api.openai.com/v1/chat/completions')).toBe('https://api.openai.com/v1')
    expect(normalizeEndpoint('https://api.openai.com/v1/models/')).toBe('https://api.openai.com/v1')
  })

  it('menolak URL kosong atau bukan http(s)', () => {
    expect(() => normalizeEndpoint('')).toThrow(ApiError)
    expect(() => normalizeEndpoint('ftp://example.com')).toThrow(/http/i)
    expect(() => normalizeEndpoint('bukan url')).toThrow(/tidak valid/i)
  })

  it('membangun URL chat dari base yang dinormalisasi', () => {
    expect(buildChatUrl('https://api.deepseek.com/v1/chat/completions')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    )
  })
})

describe('fetchModels', () => {
  it('mendeteksi model dan mencoba /v1 bila base hanya berupa origin', async () => {
    const authHeaders: Array<string | undefined> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      authHeaders.push((init?.headers as Record<string, string> | undefined)?.Authorization)
      if (url === 'https://example.test/models') {
        return jsonResponse({ error: { message: 'Not found' } }, 404)
      }
      if (url === 'https://example.test/v1/models') {
        return jsonResponse({ data: [{ id: 'z-model' }, { id: 'models/a-model' }, { id: 'a-model' }] })
      }
      return jsonResponse({}, 500)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchModels('https://example.test', 'sk-test-key')

    expect(result.baseUrl).toBe('https://example.test/v1')
    expect(result.models).toEqual(['a-model', 'z-model'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(authHeaders[1]).toBe('Bearer sk-test-key')
  })

  it('mengembalikan error auth tanpa membocorkan API key', async () => {
    const key = 'sk-rahasia-sekali'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ error: { message: `Invalid API key: ${key}` } }, 401),
      ),
    )

    const error = await fetchModels('https://example.test/v1', key).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('auth')
    expect((error as ApiError).message).not.toContain(key)
    expect((error as ApiError).message).toContain('••••')
  })

  it('menandai endpoint tanpa daftar model sebagai not-found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: { message: 'Not found' } }, 404)),
    )

    const error = await fetchModels('https://example.test/v1', 'sk-test').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('not-found')
  })

  it('menganggap daftar model kosong sebagai empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ data: [] })))
    const error = await fetchModels('https://example.test/v1', 'sk-test').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('empty')
  })

  it('memetakan kegagalan jaringan ke pesan yang dapat ditindaklanjuti', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const error = await fetchModels('https://example.test/v1', 'sk-test').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('network')
    expect((error as ApiError).message).toMatch(/CORS/i)
  })
})

describe('streamChatCompletion', () => {
  it('merakit potongan SSE yang terpecah di tengah baris', async () => {
    const body = [
      ': komentar\n\n',
      delta('Halo, ').slice(0, 22),
      delta('Halo, ').slice(22) + delta('dunia!'),
      'data: {"choices":[{"delta":{"content":" **siap**"}}]}\n\n',
      'data: [DONE]\n\n',
    ]
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(body)))

    const pieces: string[] = []
    const result = await streamChatCompletion({
      endpoint: 'https://example.test/v1',
      apiKey: 'sk-test',
      model: 'test-model',
      messages: [{ role: 'user', content: 'Halo' }],
      onDelta: (chunk) => pieces.push(chunk),
    })

    expect(result).toBe('Halo, dunia! **siap**')
    expect(pieces).toEqual(['Halo, ', 'dunia!', ' **siap**'])
  })

  it('tetap mendukung balasan JSON non-streaming', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          choices: [{ message: { role: 'assistant', content: 'Jawaban biasa' } }],
        }),
      ),
    )

    const onDelta = vi.fn()
    const result = await streamChatCompletion({
      endpoint: 'https://example.test/v1',
      apiKey: 'sk-test',
      model: 'test-model',
      messages: [{ role: 'user', content: 'Halo' }],
      onDelta,
    })

    expect(result).toBe('Jawaban biasa')
    expect(onDelta).toHaveBeenCalledWith('Jawaban biasa')
  })

  it('mengirim body OpenAI-compatible dengan stream: true', async () => {
    const fetchMock = vi.fn(async () => sseResponse([delta('ok'), 'data: [DONE]\n\n']))
    vi.stubGlobal('fetch', fetchMock)

    await streamChatCompletion({
      endpoint: 'https://example.test/v1/chat/completions',
      apiKey: 'sk-test',
      model: 'test-model',
      messages: [{ role: 'user', content: 'Halo' }],
      onDelta: () => undefined,
    })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://example.test/v1/chat/completions')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      model: 'test-model',
      messages: [{ role: 'user', content: 'Halo' }],
      stream: true,
    })
  })

  it('mengubah 429 menjadi pesan batas permintaan', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: { message: 'Rate limit exceeded' } }, 429)),
    )

    const error = await streamChatCompletion({
      endpoint: 'https://example.test/v1',
      apiKey: 'sk-test',
      model: 'test-model',
      messages: [{ role: 'user', content: 'Halo' }],
      onDelta: () => undefined,
    }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('rate-limit')
    expect((error as ApiError).message).toMatch(/429/)
  })

  it('menghasilkan error empty bila stream tidak berisi teks', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse(['data: [DONE]\n\n'])))
    const error = await streamChatCompletion({
      endpoint: 'https://example.test/v1',
      apiKey: 'sk-test',
      model: 'test-model',
      messages: [{ role: 'user', content: 'Halo' }],
      onDelta: () => undefined,
    }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('empty')
  })
})

describe('mode proxy', () => {
  it('membentuk URL /api/proxy dengan target ter-encode', () => {
    expect(proxyUrl('https://xrouter.rfnintern.biz.id/v1/models')).toBe(
      `/api/proxy?url=${encodeURIComponent('https://xrouter.rfnintern.biz.id/v1/models')}`,
    )
  })

  it('fetchModels memanggil proxy dan tetap mengirim Authorization', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: [{ id: 'mock-chat' }] }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchModels('https://xrouter.rfnintern.biz.id/v1', 'sk-test', undefined, true)

    expect(result.models).toEqual(['mock-chat'])
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`/api/proxy?url=${encodeURIComponent('https://xrouter.rfnintern.biz.id/v1/models')}`)
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk-test' })
  })

  it('streamChatCompletion memanggil proxy untuk endpoint chat', async () => {
    const fetchMock = vi.fn(async () => sseResponse([delta('halo'), 'data: [DONE]\n\n']))
    vi.stubGlobal('fetch', fetchMock)

    const pieces: string[] = []
    const result = await streamChatCompletion({
      endpoint: 'https://xrouter.rfnintern.biz.id/v1',
      apiKey: 'sk-test',
      model: 'mock-chat',
      messages: [{ role: 'user', content: 'Halo' }],
      useProxy: true,
      onDelta: (chunk) => pieces.push(chunk),
    })

    expect(result).toBe('halo')
    expect(pieces).toEqual(['halo'])
    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(
      `/api/proxy?url=${encodeURIComponent('https://xrouter.rfnintern.biz.id/v1/chat/completions')}`,
    )
  })

  it('error 400 dari proxy (host ditolak) tidak membocorkan API key', async () => {
    const key = 'sk-rahasia-proxy'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ error: { message: 'Proxy hanya meneruskan ke host yang diizinkan.' } }, 400),
      ),
    )

    const error = await fetchModels('https://xrouter.rfnintern.biz.id/v1', key, undefined, true).catch(
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).kind).toBe('bad-response')
    expect((error as ApiError).message).toContain('host yang diizinkan')
    expect((error as ApiError).message).not.toContain(key)
  })
})

describe('describeError', () => {
  it('menyensor API key pada pesan error umum', () => {
    const message = describeError(new Error('Kunci sk-rahasia ditolak'), 'sk-rahasia')
    expect(message).not.toContain('sk-rahasia')
    expect(message).toContain('••••')
  })
})
