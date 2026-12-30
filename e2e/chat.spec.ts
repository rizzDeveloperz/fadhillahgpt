import { expect, test, type Page } from '@playwright/test'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

let server: http.Server
let apiBase = ''
let attempts = 0
const requestLog: Array<{ path: string; model?: string; lastUser?: string }> = []

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type, accept',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { ...corsHeaders(), 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

function ssePiece(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

function buildReply(attempt: number): string {
  if (attempt % 2 === 1) {
    return [
      `## Jawaban ke-${attempt}`,
      '',
      'Ini **markdown** dengan blok kode dan daftar:',
      '',
      '```ts',
      `const percobaan: number = ${attempt}`,
      "console.log('Halo dari kode')",
      '```',
      '',
      '- Poin satu',
      '- Poin dua',
      '',
      '> Kutipan singkat untuk menguji blockquote.',
    ].join('\n')
  }

  return [
    `### Jawaban ke-${attempt}`,
    '',
    'Regenerasi berhasil. Berikut tabel singkat:',
    '',
    '| Fitur | Status |',
    '| --- | --- |',
    '| Streaming | Aktif |',
    '| Riwayat | Tersimpan |',
    '',
    'Baca [dokumentasi](https://example.com) untuk detail.',
  ].join('\n')
}

function startMockApi(): Promise<void> {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders())
        res.end()
        return
      }

      const url = new URL(req.url ?? '/', 'http://localhost')
      const auth = req.headers.authorization ?? ''

      if (req.method === 'GET' && url.pathname === '/v1/models') {
        if (auth === 'Bearer sk-bad') {
          sendJson(res, 401, { error: { message: `Invalid API key: ${auth.replace('Bearer ', '')}` } })
          return
        }
        sendJson(res, 200, {
          object: 'list',
          data: [{ id: 'mock-fast' }, { id: 'mock-chat' }, { id: 'mock-reasoner' }],
        })
        return
      }

      if (req.method === 'GET' && url.pathname === '/manual/models') {
        sendJson(res, 404, { error: { message: 'Not found' } })
        return
      }

      if (
        req.method === 'POST' &&
        (url.pathname === '/v1/chat/completions' || url.pathname === '/manual/chat/completions')
      ) {
        let raw = ''
        req.on('data', (chunk: Buffer) => {
          raw += chunk.toString()
        })
        req.on('end', () => {
          if (auth === 'Bearer sk-bad') {
            sendJson(res, 401, { error: { message: 'Invalid API key' } })
            return
          }

          let payload: { model?: string; messages?: Array<{ role: string; content: string }> } = {}
          try {
            payload = JSON.parse(raw) as typeof payload
          } catch {
            sendJson(res, 400, { error: { message: 'Body bukan JSON' } })
            return
          }

          const lastUser = [...(payload.messages ?? [])].reverse().find((message) => message.role === 'user')
          requestLog.push({ path: url.pathname, model: payload.model, lastUser: lastUser?.content })
          const prompt = lastUser?.content ?? ''

          if (url.pathname === '/manual/chat/completions') {
            sendJson(res, 200, {
              choices: [{ message: { role: 'assistant', content: 'Balasan non-streaming dari mode manual.' } }],
            })
            return
          }

          res.writeHead(200, {
            ...corsHeaders(),
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
          })
          res.flushHeaders()

          if (prompt.includes('lambat')) {
            res.write(ssePiece('Mulai '))
            let index = 0
            const timer = setInterval(() => {
              if (res.destroyed) {
                clearInterval(timer)
                return
              }
              index += 1
              res.write(ssePiece(`bagian-${index} `))
              if (index >= 40) {
                clearInterval(timer)
                res.end('data: [DONE]\n\n')
              }
            }, 110)
            res.on('close', () => clearInterval(timer))
            return
          }

          attempts += 1
          const reply = buildReply(attempts)
          const chunks = reply.match(/[\s\S]{1,14}/g) ?? [reply]
          let cursor = 0
          const timer = setInterval(() => {
            if (res.destroyed) {
              clearInterval(timer)
              return
            }
            if (cursor < chunks.length) {
              res.write(ssePiece(chunks[cursor]))
              cursor += 1
            } else {
              clearInterval(timer)
              res.end('data: [DONE]\n\n')
            }
          }, 8)
          res.on('close', () => clearInterval(timer))
        })
        return
      }

      sendJson(res, 404, { error: { message: 'Not found' } })
    })

    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      apiBase = `http://127.0.0.1:${address.port}`
      resolve()
    })
  })
}

test.beforeAll(async () => {
  await startMockApi()
})

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

async function fillGoodCredentials(dialog: ReturnType<Page['getByRole']>, endpoint = `${apiBase}/v1`) {
  await dialog.getByLabel('API Endpoint').fill(endpoint)
  await dialog.getByLabel('API Key', { exact: true }).fill('sk-test-browser-only')
}

async function configureApi(page: Page, options: { manual?: boolean } = {}) {
  if (options.manual) {
    await page.getByRole('button', { name: /Atur endpoint & API key/i }).click()
  } else {
    await page.getByRole('button', { name: /Atur endpoint & API key/i }).click()
  }

  const dialog = page.getByRole('dialog', { name: 'Pengaturan API' })
  await expect(dialog).toBeVisible()

  if (options.manual) {
    await fillGoodCredentials(dialog, `${apiBase}/manual`)
    await dialog.getByRole('button', { name: /Uji koneksi & muat model/ }).click()
    await expect(dialog.getByText(/Daftar model tidak ditemukan/)).toBeVisible()
    const manualModel = dialog.getByPlaceholder('mis. gpt-4o-mini')
    await expect(manualModel).toBeVisible()
    await manualModel.fill('manual-chat-1')
  } else {
    // Uji jalur gagal terlebih dahulu: kunci salah harus menghasilkan status error tanpa membocorkan kunci.
    await fillGoodCredentials(dialog)
    await dialog.getByLabel('API Key', { exact: true }).fill('sk-bad')
    await dialog.getByRole('button', { name: /Uji koneksi & muat model/ }).click()
    await expect(dialog.getByText(/API key ditolak oleh penyedia/)).toBeVisible()
    await expect(dialog).not.toContainText('sk-bad')

    await dialog.getByLabel('API Key', { exact: true }).fill('sk-test-browser-only')
    await dialog.getByRole('button', { name: /Uji koneksi & muat model/ }).click()
    await expect(dialog.getByText('Terhubung. 3 model tersedia.')).toBeVisible()
    await dialog.getByLabel('Model', { exact: true }).selectOption('mock-fast')
  }

  await dialog.getByRole('button', { name: /Simpan & gunakan/ }).click()
  await expect(dialog).not.toBeVisible()
}

test('konfigurasi API, streaming, markdown, salin, regenerate, riwayat, dan keamanan penyimpanan', async ({
  page,
}) => {
  const consoleErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Ada yang bisa saya bantu/i })).toBeVisible()
  await expect(page.getByText('Tanpa akun. API key tetap di browser ini.')).toBeVisible()

  await configureApi(page)

  // Kunci tersimpan di sessionStorage; tidak ada salinan permanen tanpa persetujuan.
  const storage = await page.evaluate(() => ({
    sessionKey: sessionStorage.getItem('fadhillahgpt.session-secret.v1'),
    localKey: localStorage.getItem('fadhillahgpt.secret.v1'),
    localConfig: localStorage.getItem('fadhillahgpt.config.v1'),
  }))
  expect(storage.sessionKey).toBe('sk-test-browser-only')
  expect(storage.localKey).toBeNull()
  expect(storage.localConfig).not.toContain('sk-test-browser-only')

  await expect(page.getByRole('button', { name: /Model aktif mock-fast/ })).toBeVisible()
  await expect(page.locator('.sidebar-settings')).toContainText('Terhubung')

  const input = page.getByLabel('Tulis pesan')
  await input.fill('Tolong jelaskan streaming dengan contoh kode')
  await input.press('Enter')

  const assistant = page.locator('.message--assistant')
  await expect(assistant).toContainText('Jawaban ke-', { timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Hentikan pembuatan jawaban' })).toHaveCount(0)
  await expect(assistant.locator('h2')).toContainText('Jawaban ke-')
  await expect(assistant.locator('.code-block')).toBeVisible()
  await expect(assistant.locator('.code-block .hljs-keyword').first()).toBeVisible()
  await expect(assistant.getByRole('button', { name: /Salin kode TypeScript/ })).toBeVisible()

  // Salin kode dan salin jawaban.
  await assistant.getByRole('button', { name: /Salin kode TypeScript/ }).click()
  await expect(assistant.getByRole('button', { name: 'Kode tersalin' })).toBeVisible()
  await assistant.getByRole('button', { name: 'Salin jawaban' }).click()
  await expect(assistant.getByRole('button', { name: 'Jawaban tersalin' })).toBeVisible()

  // Judul percakapan muncul di sidebar dan model yang dipilih benar-benar dikirim.
  await expect(page.locator('.history-item')).toHaveCount(1)
  await expect(page.locator('.history-item.is-active')).toContainText('Tolong jelaskan streaming')
  expect(requestLog.at(-1)?.model).toBe('mock-fast')

  // Regenerate mengganti jawaban terakhir dengan jawaban baru.
  const firstAnswer = await assistant.innerText()
  await page.getByRole('button', { name: 'Buat ulang jawaban' }).click()
  await expect(assistant).not.toContainText('Jawaban ke-1')
  await expect(assistant.locator('table')).toBeVisible()
  await expect(assistant.locator('a[href="https://example.com"]')).toHaveAttribute('target', '_blank')
  const secondAnswer = await assistant.innerText()
  expect(secondAnswer).not.toBe(firstAnswer)
  expect(requestLog.at(-1)?.lastUser).toContain('Tolong jelaskan streaming')

  // Reload: riwayat dan sesi API tetap ada, kunci tetap tidak permanen.
  await page.reload()
  await expect(page.locator('.message--assistant')).toContainText('Regenerasi berhasil')
  await expect(page.locator('.history-item')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Model aktif mock-fast/ })).toBeVisible()
  const afterReload = await page.evaluate(() => localStorage.getItem('fadhillahgpt.secret.v1'))
  expect(afterReload).toBeNull()

  // Satu-satunya error resource yang diizinkan adalah 401 dari skenario kunci salah yang sengaja diuji.
  expect(consoleErrors.filter((message) => !message.includes('401 (Unauthorized)'))).toEqual([])
})

test('stop generating, percakapan baru, dan hapus riwayat', async ({ page }) => {
  await page.goto('/')
  await configureApi(page)

  // Percakapan pertama.
  const input = page.getByLabel('Tulis pesan')
  await input.fill('Pertanyaan pertama')
  await input.press('Enter')
  await expect(page.locator('.message--assistant')).toContainText('Jawaban ke-')
  await expect(page.getByRole('button', { name: 'Buat ulang jawaban' })).toBeVisible()

  // Percakapan baru.
  await page.getByRole('button', { name: 'Percakapan baru', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Ada yang bisa saya bantu/i })).toBeVisible()

  await input.fill('Tolong jawab dengan lambat')
  await page.keyboard.press('Enter')
  const stopButton = page.getByRole('button', { name: 'Hentikan pembuatan jawaban' })
  await expect(stopButton).toBeVisible()
  const streamingAssistant = page.locator('.message--assistant')
  await expect(streamingAssistant).toContainText('Mulai')
  await stopButton.click()

  await expect(page.getByText('Respons dihentikan.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Kirim pesan' })).toBeVisible()
  await expect(streamingAssistant).toContainText('Mulai')
  await expect(page.locator('.history-item')).toHaveCount(2)

  // Hapus percakapan aktif melalui dialog konfirmasi.
  await page.getByRole('button', { name: /Hapus percakapan: Tolong jawab dengan lambat/ }).click()
  const confirm = page.getByRole('dialog', { name: 'Hapus percakapan ini?' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Batal' }).click()
  await expect(confirm).not.toBeVisible()
  await expect(page.locator('.history-item')).toHaveCount(2)

  await page.getByRole('button', { name: /Hapus percakapan: Tolong jawab dengan lambat/ }).click()
  await confirm.getByRole('button', { name: 'Hapus percakapan', exact: true }).click()
  await expect(confirm).not.toBeVisible()
  await expect(page.locator('.history-item')).toHaveCount(1)
  await expect(page.locator('.history-item.is-active')).toContainText('Pertanyaan pertama')
  await expect(page.locator('.message--assistant')).toContainText('Jawaban ke-')

  // Setelah reload, penghapusan tetap tersimpan.
  await page.reload()
  await expect(page.locator('.history-item')).toHaveCount(1)
  await expect(page.locator('.history-item')).toContainText('Pertanyaan pertama')
})

test('mode model manual saat /models tidak didukung dan fallback JSON non-streaming', async ({ page }) => {
  await page.goto('/')
  await configureApi(page, { manual: true })
  await expect(page.getByRole('button', { name: /Model aktif manual-chat-1/ })).toBeVisible()

  const input = page.getByLabel('Tulis pesan')
  await input.fill('Halo tanpa streaming')
  await input.press('Enter')
  await expect(page.locator('.message--assistant')).toContainText('Balasan non-streaming dari mode manual.')
  expect(requestLog.at(-1)).toMatchObject({ path: '/manual/chat/completions', model: 'manual-chat-1' })
})

test('pengaturan dapat ditutup dengan Escape dan fokus kembali ke pemicu', async ({ page }) => {
  await page.goto('/')
  const trigger = page.getByRole('button', { name: /Atur endpoint & API key/i })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Pengaturan API' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(trigger).toBeFocused()
})

test('keyboard: skip link, fokus terlihat, dan kartu contoh dapat diaktifkan dengan Enter', async ({ page }) => {
  await page.goto('/')

  // Tab pertama menjangkau skip link dan menampilkannya.
  await page.keyboard.press('Tab')
  const skipLink = page.getByRole('link', { name: 'Lewati ke percakapan' })
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toBeVisible()
  const skipOutline = await skipLink.evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(skipOutline).not.toBe('none')

  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()

  // Fokus keyboard mencapai kartu prompt dan Enter mengisinya ke composer.
  const promptCard = page.locator('.prompt-card').first()
  await promptCard.focus()
  await expect(promptCard).toBeFocused()
  const cardOutline = await promptCard.evaluate((element) => getComputedStyle(element).outlineStyle)
  expect(cardOutline).not.toBe('none')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Tulis pesan')).toHaveValue(/rapikan paragraf/)
})

test('mode proxy: uji koneksi, streaming, dan persistensi pengaturan lewat /api/proxy', async ({ page }) => {
  const proxied: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/proxy')) proxied.push(request.url())
  })

  await page.goto('/')
  await page.getByRole('button', { name: /Atur endpoint & API key/i }).click()
  const dialog = page.getByRole('dialog', { name: 'Pengaturan API' })
  await fillGoodCredentials(dialog)
  await dialog.getByLabel('API Key', { exact: true }).fill('sk-proxy-test')
  await dialog.getByRole('checkbox', { name: /Gunakan proxy untuk endpoint tanpa CORS/ }).check()
  await expect(dialog.getByText(/Diteruskan lewat fungsi \/api\/proxy/)).toBeVisible()
  await expect(dialog.getByText('API key diteruskan lewat proxy situs ini ke endpoint tujuan.')).toBeVisible()

  await dialog.getByRole('button', { name: /Uji koneksi & muat model/ }).click()
  await expect(dialog.getByText('Terhubung. 3 model tersedia.')).toBeVisible()
  await dialog.getByLabel('Model', { exact: true }).selectOption('mock-fast')
  await dialog.getByRole('button', { name: /Simpan & gunakan/ }).click()
  await expect(dialog).not.toBeVisible()

  const input = page.getByLabel('Tulis pesan')
  await input.fill('Halo lewat proxy')
  await input.press('Enter')
  await expect(page.locator('.message--assistant')).toContainText('Jawaban ke-', { timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Buat ulang jawaban' })).toBeVisible()

  // Endpoint asli tidak pernah dipanggil langsung dari halaman; semua lewat /api/proxy.
  expect(proxied.some((url) => decodeURIComponent(url).includes(`${apiBase}/v1/models`))).toBe(true)
  expect(proxied.some((url) => decodeURIComponent(url).includes(`${apiBase}/v1/chat/completions`))).toBe(true)
  expect(requestLog.at(-1)).toMatchObject({ path: '/v1/chat/completions', model: 'mock-fast' })

  // Setelah reload, opsi proxy tetap aktif dan verifikasi otomatis juga melewati proxy.
  proxied.length = 0
  await page.reload()
  await expect(page.getByRole('button', { name: /Model aktif mock-fast/ })).toBeVisible()
  await expect(page.locator('.sidebar-settings')).toContainText('Terhubung')
  expect(proxied.some((url) => url.includes('/api/proxy'))).toBe(true)

  await page.getByRole('button', { name: /Model aktif mock-fast/ }).click()
  await expect(
    page.getByRole('dialog', { name: 'Pengaturan API' }).getByRole('checkbox', {
      name: /Gunakan proxy untuk endpoint tanpa CORS/,
    }),
  ).toBeChecked()
})

test.describe('tampilan mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('drawer sidebar, dialog pengaturan, dan chat tetap dapat digunakan tanpa overflow horizontal', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Ada yang bisa saya bantu/i })).toBeVisible()

    const initialOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(initialOverflow).toBeLessThanOrEqual(0)

    await page.getByRole('button', { name: 'Tampilkan sidebar' }).click()
    await expect(page.locator('#sidebar')).toHaveAttribute('aria-hidden', 'false')
    await expect(page.locator('.sidebar-backdrop')).toBeVisible()

    await page.locator('.sidebar-settings').click()
    const dialog = page.getByRole('dialog', { name: 'Pengaturan API' })
    await expect(dialog).toBeVisible()
    const dialogBox = await dialog.boundingBox()
    expect(dialogBox).not.toBeNull()
    expect(dialogBox!.x).toBeGreaterThanOrEqual(0)
    expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(390)

    await dialog.getByLabel('API Endpoint').fill(`${apiBase}/v1`)
    await dialog.getByLabel('API Key', { exact: true }).fill('sk-mobile-session')
    await dialog.getByRole('button', { name: /Uji koneksi & muat model/ }).click()
    await expect(dialog.getByText('Terhubung. 3 model tersedia.')).toBeVisible()
    await dialog.getByRole('button', { name: /Simpan & gunakan/ }).click()
    await expect(dialog).not.toBeVisible()

    // Kartu contoh mengisi composer; pengguna dapat mengirim lewat tombol.
    await page.locator('.prompt-card').first().click()
    await expect(page.getByLabel('Tulis pesan')).toHaveValue(/rapikan paragraf/)
    await page.getByRole('button', { name: 'Kirim pesan' }).click()
    await expect(page.locator('.message--assistant')).toContainText('Jawaban ke-', { timeout: 15_000 })
    await expect(page.getByRole('button', { name: 'Buat ulang jawaban' })).toBeVisible()

    // Sidebar dapat dibuka lagi dan ditutup lewat tombol tutup.
    await page.getByRole('button', { name: 'Tampilkan sidebar' }).click()
    await expect(page.locator('.history-item')).toHaveCount(1)
    await page.locator('#sidebar-close').click()
    await expect(page.locator('.sidebar-backdrop')).toHaveCount(0)

    const finalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(finalOverflow).toBeLessThanOrEqual(0)
  })
})
