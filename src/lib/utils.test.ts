import { describe, expect, it } from 'vitest'
import type { ChatMessage, Conversation } from '../types'
import { groupConversationsByDate, makeConversationTitle, toApiMessages } from './utils'

function message(partial: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'm',
    role: 'user',
    content: 'Halo',
    createdAt: 1,
    status: 'done',
    ...partial,
  }
}

describe('toApiMessages', () => {
  it('mengabaikan placeholder kosong, error, dan streaming', () => {
    const result = toApiMessages([
      message({ id: '1', content: 'Pertanyaan' }),
      message({ id: '2', role: 'assistant', content: '', status: 'streaming' }),
      message({ id: '3', role: 'assistant', content: 'Gagal', status: 'error' }),
    ])
    expect(result).toEqual([{ role: 'user', content: 'Pertanyaan' }])
  })

  it('menggabungkan peran yang sama berurutan', () => {
    const result = toApiMessages([
      message({ id: '1', content: 'Satu' }),
      message({ id: '2', content: 'Dua' }),
      message({ id: '3', role: 'assistant', content: 'Jawaban' }),
    ])
    expect(result).toEqual([
      { role: 'user', content: 'Satu\n\nDua' },
      { role: 'assistant', content: 'Jawaban' },
    ])
  })
})

describe('groupConversationsByDate', () => {
  const now = new Date(2026, 11, 30, 12, 0, 0)
  const day = 86_400_000

  it('mengelompokkan dan mengurutkan percakapan terbaru lebih dulu', () => {
    const base = { createdAt: 1, messages: [], title: 'x' }
    const conversations: Conversation[] = [
      { ...base, id: 'old', title: 'Lama', updatedAt: now.getTime() - 20 * day },
      { ...base, id: 'today-old', title: 'Hari ini pagi', updatedAt: now.getTime() - 60_000 },
      { ...base, id: 'yesterday', title: 'Kemarin', updatedAt: now.getTime() - day },
      { ...base, id: 'week', title: 'Minggu ini', updatedAt: now.getTime() - 4 * day },
      { ...base, id: 'today-new', title: 'Hari ini baru', updatedAt: now.getTime() },
    ]

    const groups = groupConversationsByDate(conversations, now)
    expect(groups.map((group) => group.label)).toEqual(['Hari ini', 'Kemarin', '7 hari terakhir', 'Lebih lama'])
    expect(groups[0].items.map((item) => item.id)).toEqual(['today-new', 'today-old'])
    expect(groups[1].items.map((item) => item.id)).toEqual(['yesterday'])
    expect(groups[2].items.map((item) => item.id)).toEqual(['week'])
    expect(groups[3].items.map((item) => item.id)).toEqual(['old'])
  })
})

describe('makeConversationTitle', () => {
  it('merapikan spasi dan memotong judul yang terlalu panjang', () => {
    expect(makeConversationTitle('  Halo   dunia  ')).toBe('Halo dunia')
    expect(makeConversationTitle('a'.repeat(80))).toHaveLength(52)
  })
})
