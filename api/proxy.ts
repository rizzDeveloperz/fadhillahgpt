import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * Proxy serverless sekunder untuk penyedia API yang tidak mengirim header CORS.
 * Hanya meneruskan permintaan ke host di allowedHosts; tidak menyimpan atau mencatat apa pun.
 * API key tetap berada di header Authorization dari klien dan diteruskan apa adanya.
 */
const ALLOWED_HOSTS = ['xrouter.rfnintern.biz.id']
const MAX_BODY_BYTES = 2 * 1024 * 1024

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept',
  'Access-Control-Max-Age': '86400',
}

export interface ProxyOptions {
  allowedHosts?: string[]
  /** Hanya untuk server pengembangan lokal: host yang boleh memakai http. */
  allowInsecureHosts?: string[]
}

/** Mengembalikan URL tujuan hanya bila lolos daftar host dan protokolnya diizinkan. */
export function resolveProxyTarget(
  raw: string | null,
  allowedHosts: string[] = ALLOWED_HOSTS,
  allowInsecureHosts: string[] = [],
): URL | null {
  if (!raw) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  if (!allowedHosts.includes(host)) return null
  if (url.username || url.password) return null
  const insecure = allowInsecureHosts.includes(host)
  if (url.protocol !== 'https:' && !(insecure && url.protocol === 'http:')) return null
  return url
}

function sendJson(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify({ error: { message } }))
}

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    size += buffer.length
    if (size > limit) throw new Error('body-too-large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks)
}

export function createProxyHandler(options: ProxyOptions = {}) {
  const allowedHosts = options.allowedHosts ?? ALLOWED_HOSTS
  const allowInsecureHosts = options.allowInsecureHosts ?? []

  return async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS)
      res.end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
      sendJson(res, 405, 'Proxy hanya menerima GET dan POST.')
      return
    }

    const requestUrl = new URL(req.url ?? '/', 'http://localhost')
    const target = resolveProxyTarget(
      requestUrl.searchParams.get('url'),
      allowedHosts,
      allowInsecureHosts,
    )
    if (!target) {
      sendJson(
        res,
        400,
        `Proxy hanya meneruskan permintaan ke host yang diizinkan (${allowedHosts.join(', ')}).`,
      )
      return
    }

    const headers: Record<string, string> = {
      Accept: typeof req.headers.accept === 'string' ? req.headers.accept : 'application/json',
    }
    if (typeof req.headers.authorization === 'string') headers.Authorization = req.headers.authorization
    if (typeof req.headers['content-type'] === 'string') headers['Content-Type'] = req.headers['content-type']

    let body: Buffer | undefined
    if (req.method === 'POST') {
      try {
        body = await readBody(req, MAX_BODY_BYTES)
      } catch {
        sendJson(res, 413, 'Isi permintaan melebihi batas 2 MB.')
        return
      }
    }

    const controller = new AbortController()
    const onClientClose = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', onClientClose)

    let upstream: Response
    try {
      upstream = await fetch(target, {
        method: req.method,
        headers,
        body: body ? new Uint8Array(body) : undefined,
        signal: controller.signal,
        redirect: 'manual',
      })
    } catch {
      res.off('close', onClientClose)
      if (controller.signal.aborted) {
        if (!res.writableEnded) res.end()
        return
      }
      sendJson(res, 502, 'Proxy tidak dapat menjangkau endpoint tujuan. Periksa apakah host merespons.')
      return
    }

    if (upstream.status >= 300 && upstream.status < 400) {
      res.off('close', onClientClose)
      sendJson(res, 502, 'Endpoint tujuan mengalihkan permintaan (redirect), yang tidak didukung proxy.')
      return
    }

    res.writeHead(upstream.status, {
      ...CORS_HEADERS,
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    })
    res.flushHeaders()

    if (!upstream.body) {
      res.end()
      res.off('close', onClientClose)
      return
    }

    const reader = upstream.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(Buffer.from(value))
      }
    } catch {
      // Klien memutus koneksi atau upstream terputus di tengah streaming.
    } finally {
      res.off('close', onClientClose)
      if (!res.writableEnded) res.end()
    }
  }
}

export default createProxyHandler()
