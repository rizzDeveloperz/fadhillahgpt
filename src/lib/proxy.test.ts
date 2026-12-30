import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import handler, { resolveProxyTarget } from '../../api/proxy'

let server: Server | null = null

function startProxy(): Promise<string> {
  return new Promise((resolve) => {
    const instance = createServer((req, res) => {
      void handler(req, res)
    })
    server = instance
    instance.listen(0, '127.0.0.1', () => {
      resolve(`http://127.0.0.1:${(instance.address() as AddressInfo).port}`)
    })
  })
}

afterEach(async () => {
  if (!server) return
  await new Promise<void>((resolve) => server?.close(() => resolve()))
  server = null
})

describe('resolveProxyTarget', () => {
  it('hanya menerima https dari host yang diizinkan', () => {
    const allowed = resolveProxyTarget('https://xrouter.rfnintern.biz.id/v1/models')
    expect(allowed?.hostname).toBe('xrouter.rfnintern.biz.id')
    expect(resolveProxyTarget('http://xrouter.rfnintern.biz.id/v1/models')).toBeNull()
    expect(resolveProxyTarget('https://evil.example/v1/models')).toBeNull()
    expect(resolveProxyTarget('https://user:pass@xrouter.rfnintern.biz.id/v1/models')).toBeNull()
    expect(resolveProxyTarget('bukan url')).toBeNull()
    expect(resolveProxyTarget(null)).toBeNull()
  })
})

describe('api/proxy handler', () => {
  it('menjawab preflight OPTIONS tanpa meneruskan ke upstream', async () => {
    const base = await startProxy()
    const response = await fetch(`${base}/api/proxy?url=${encodeURIComponent('https://xrouter.rfnintern.biz.id/v1')}`, {
      method: 'OPTIONS',
    })
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('access-control-allow-headers')).toContain('authorization')
  })

  it('menolak metode selain GET dan POST', async () => {
    const base = await startProxy()
    const response = await fetch(`${base}/api/proxy`, { method: 'PUT', body: 'x' })
    expect(response.status).toBe(405)
  })

  it('menolak host di luar daftar izin tanpa menyentuh jaringan', async () => {
    const base = await startProxy()
    const response = await fetch(
      `${base}/api/proxy?url=${encodeURIComponent('https://evil.example/v1/models')}`,
      { headers: { Authorization: 'Bearer sk-rahasia' } },
    )
    expect(response.status).toBe(400)
    const payload = (await response.json()) as { error: { message: string } }
    expect(payload.error.message).toContain('xrouter.rfnintern.biz.id')
    expect(payload.error.message).not.toContain('sk-rahasia')
  })

  it('menolak target http dan parameter url yang hilang', async () => {
    const base = await startProxy()
    const insecure = await fetch(
      `${base}/api/proxy?url=${encodeURIComponent('http://xrouter.rfnintern.biz.id/v1/models')}`,
    )
    expect(insecure.status).toBe(400)
    const missing = await fetch(`${base}/api/proxy`)
    expect(missing.status).toBe(400)
  })

  it('menolak body lebih dari 2 MB sebelum meneruskan', async () => {
    const base = await startProxy()
    const response = await fetch(
      `${base}/api/proxy?url=${encodeURIComponent('https://xrouter.rfnintern.biz.id/v1/chat/completions')}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'x'.repeat(2 * 1024 * 1024 + 1),
      },
    )
    expect(response.status).toBe(413)
  })
})
