import { beforeEach, describe, expect, it } from 'vitest'
import {
  EMPTY_CONFIG,
  loadApiConfig,
  loadConversations,
  loadModelCache,
  saveApiConfig,
  saveConversations,
  saveModelCache,
} from './storage'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('konfigurasi API', () => {
  it('menyimpan API key hanya di sessionStorage secara default', () => {
    saveApiConfig({
      endpoint: 'https://api.openai.com/v1',
      apiKey: 'sk-session-only',
      model: 'gpt-4o-mini',
      rememberKey: false,
      useProxy: false,
    })

    expect(sessionStorage.getItem('fadhillahgpt.session-secret.v1')).toBe('sk-session-only')
    expect(localStorage.getItem('fadhillahgpt.secret.v1')).toBeNull()
    expect(localStorage.getItem('fadhillahgpt.config.v1')).toContain('gpt-4o-mini')
    expect(localStorage.getItem('fadhillahgpt.config.v1')).not.toContain('sk-session-only')

    expect(loadApiConfig()).toEqual({
      endpoint: 'https://api.openai.com/v1',
      apiKey: 'sk-session-only',
      model: 'gpt-4o-mini',
      rememberKey: false,
      useProxy: false,
    })

    sessionStorage.clear()
    expect(loadApiConfig().apiKey).toBe('')
  })

  it('menyimpan API key di localStorage hanya bila pengguna mencentang', () => {
    saveApiConfig({
      endpoint: 'https://api.openai.com/v1',
      apiKey: 'sk-remembered',
      model: 'gpt-4o-mini',
      rememberKey: true,
      useProxy: true,
    })

    expect(localStorage.getItem('fadhillahgpt.secret.v1')).toBe('sk-remembered')
    expect(loadApiConfig().useProxy).toBe(true)
    expect(loadApiConfig().apiKey).toBe('sk-remembered')

    saveApiConfig({
      endpoint: 'https://api.openai.com/v1',
      apiKey: 'sk-remembered',
      model: 'gpt-4o-mini',
      rememberKey: false,
      useProxy: true,
    })

    expect(localStorage.getItem('fadhillahgpt.secret.v1')).toBeNull()
    expect(loadApiConfig().apiKey).toBe('sk-remembered')
  })

  it('mengembalikan konfigurasi kosong bila penyimpanan tidak valid', () => {
    localStorage.setItem('fadhillahgpt.config.v1', '{rusak')
    expect(loadApiConfig()).toEqual(EMPTY_CONFIG)
  })
})

describe('riwayat percakapan', () => {
  it('memulihkan pesan streaming yang terputus sebagai stopped', () => {
    saveConversations([
      {
        id: 'conv_1',
        title: 'Halo',
        createdAt: 1,
        updatedAt: 2,
        messages: [
          { id: 'm1', role: 'user', content: 'Halo', createdAt: 1, status: 'done' },
          { id: 'm2', role: 'assistant', content: 'Sebagian', createdAt: 2, status: 'streaming', model: 'm' },
        ],
      },
    ])

    const restored = loadConversations()
    expect(restored).toHaveLength(1)
    expect(restored[0].messages[1].status).toBe('stopped')
    expect(restored[0].messages[1].content).toBe('Sebagian')
  })

  it('mengabaikan data percakapan yang rusak', () => {
    localStorage.setItem('fadhillahgpt.conversations.v1', JSON.stringify([{ id: 'x' }, null, 'teks']))
    expect(loadConversations()).toEqual([])
  })
})

describe('cache model', () => {
  it('hanya berlaku untuk endpoint yang sama dan disimpan di sessionStorage', () => {
    saveModelCache('https://api.example.com/v1', ['a', 'b'])
    expect(loadModelCache('https://api.example.com/v1')).toEqual(['a', 'b'])
    expect(loadModelCache('https://other.example.com/v1')).toEqual([])
    expect(localStorage.getItem('fadhillahgpt.models.v1')).toBeNull()
  })
})
