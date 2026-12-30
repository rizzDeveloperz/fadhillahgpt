import type { ApiMessage, ChatMessage, ConnectionStatus, Conversation } from '../types'

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function makeConversationTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= 52) return clean
  return `${clean.slice(0, 51).trimEnd()}…`
}

export function toApiMessages(messages: ChatMessage[]): ApiMessage[] {
  const usable = messages.filter(
    (message) => message.content.trim().length > 0 && message.status !== 'error' && message.status !== 'streaming',
  )

  // Gabungkan peran yang sama berurutan agar kompatibel dengan penyedia yang strict.
  const result: ApiMessage[] = []
  for (const message of usable) {
    const last = result[result.length - 1]
    if (last && last.role === message.role) {
      last.content = `${last.content}\n\n${message.content}`
    } else {
      result.push({ role: message.role, content: message.content })
    }
  }
  return result
}

export function sortConversations(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)
}

export type HistoryGroupLabel = 'Hari ini' | 'Kemarin' | '7 hari terakhir' | 'Lebih lama'

export interface HistoryGroup {
  label: HistoryGroupLabel
  items: Conversation[]
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export function groupConversationsByDate(conversations: Conversation[], now = new Date()): HistoryGroup[] {
  const today = startOfDay(now)
  const day = 86_400_000
  const groups: Record<HistoryGroupLabel, Conversation[]> = {
    'Hari ini': [],
    Kemarin: [],
    '7 hari terakhir': [],
    'Lebih lama': [],
  }

  for (const conversation of sortConversations(conversations)) {
    const stamp = startOfDay(new Date(conversation.updatedAt))
    const diff = Math.round((today - stamp) / day)
    if (diff <= 0) groups['Hari ini'].push(conversation)
    else if (diff === 1) groups.Kemarin.push(conversation)
    else if (diff <= 6) groups['7 hari terakhir'].push(conversation)
    else groups['Lebih lama'].push(conversation)
  }

  return (Object.keys(groups) as HistoryGroupLabel[])
    .map((label) => ({ label, items: groups[label] }))
    .filter((group) => group.items.length > 0)
}

export function connectionLabel(status: ConnectionStatus, configured: boolean): string {
  if (!configured) return 'Belum diatur'
  switch (status) {
    case 'connected':
      return 'Terhubung'
    case 'testing':
      return 'Menghubungkan…'
    case 'unsupported':
      return 'Model manual'
    case 'error':
      return 'Koneksi gagal'
    default:
      return 'Belum diuji'
  }
}

export function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text))
  }
  return Promise.resolve(fallbackCopy(text))
}

function fallbackCopy(text: string): boolean {
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}
