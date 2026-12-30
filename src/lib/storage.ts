import type { ApiConfig, ChatMessage, ConnectionState, Conversation } from '../types'

const CONFIG_KEY = 'fadhillahgpt.config.v1'
const LOCAL_SECRET_KEY = 'fadhillahgpt.secret.v1'
const SESSION_SECRET_KEY = 'fadhillahgpt.session-secret.v1'
const CONVERSATIONS_KEY = 'fadhillahgpt.conversations.v1'
const ACTIVE_ID_KEY = 'fadhillahgpt.active-id.v1'
const UI_KEY = 'fadhillahgpt.ui.v1'
const MODELS_KEY = 'fadhillahgpt.models.v1'

interface StoredConfig {
  endpoint: string
  model: string
  rememberKey: boolean
  useProxy: boolean
}

interface StoredUi {
  sidebarOpen: boolean
}

interface ModelCache {
  endpoint: string
  models: string[]
}

function readJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(storage: Storage, key: string, value: unknown): boolean {
  try {
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function removeItem(storage: Storage, key: string): void {
  try {
    storage.removeItem(key)
  } catch {
    // Penyimpanan browser bisa dinonaktifkan; aplikasi tetap berjalan tanpa persistensi.
  }
}

export const EMPTY_CONFIG: ApiConfig = {
  endpoint: '',
  apiKey: '',
  model: '',
  rememberKey: false,
  useProxy: false,
}

export const IDLE_CONNECTION: ConnectionState = {
  status: 'idle',
  message: 'Belum diuji.',
}

export function loadApiConfig(): ApiConfig {
  const stored = readJson<Partial<StoredConfig>>(localStorage, CONFIG_KEY, {})
  const rememberKey = stored.rememberKey === true
  let apiKey = ''

  try {
    apiKey = (rememberKey ? localStorage.getItem(LOCAL_SECRET_KEY) : sessionStorage.getItem(SESSION_SECRET_KEY)) ?? ''
  } catch {
    apiKey = ''
  }

  return {
    endpoint: typeof stored.endpoint === 'string' ? stored.endpoint : '',
    model: typeof stored.model === 'string' ? stored.model : '',
    rememberKey,
    useProxy: stored.useProxy === true,
    apiKey,
  }
}

export function saveApiConfig(config: ApiConfig): void {
  const stored: StoredConfig = {
    endpoint: config.endpoint,
    model: config.model,
    rememberKey: config.rememberKey,
    useProxy: config.useProxy,
  }
  writeJson(localStorage, CONFIG_KEY, stored)

  try {
    if (config.apiKey) {
      sessionStorage.setItem(SESSION_SECRET_KEY, config.apiKey)
    } else {
      sessionStorage.removeItem(SESSION_SECRET_KEY)
    }

    if (config.rememberKey && config.apiKey) {
      localStorage.setItem(LOCAL_SECRET_KEY, config.apiKey)
    } else {
      localStorage.removeItem(LOCAL_SECRET_KEY)
    }
  } catch {
    // Abaikan kegagalan penyimpanan rahasia; sesi tetap berjalan di memori.
  }
}

export function clearStoredApiKey(): void {
  removeItem(localStorage, LOCAL_SECRET_KEY)
  removeItem(sessionStorage, SESSION_SECRET_KEY)
}

export function loadConversations(): Conversation[] {
  const raw = readJson<unknown>(localStorage, CONVERSATIONS_KEY, [])
  if (!Array.isArray(raw)) return []

  return raw.flatMap((item): Conversation[] => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string' || !Array.isArray(record.messages)) return []

    const messages = record.messages.flatMap((entry): ChatMessage[] => {
      if (!entry || typeof entry !== 'object') return []
      const msg = entry as Record<string, unknown>
      if (typeof msg.id !== 'string' || (msg.role !== 'user' && msg.role !== 'assistant')) return []
      if (typeof msg.content !== 'string') return []

      const validStatus =
        msg.status === 'done' || msg.status === 'stopped' || msg.status === 'error' ? msg.status : 'done'
      const restoredStatus = validStatus === 'done' && msg.status === 'streaming' ? 'stopped' : validStatus
      return [
        {
          id: msg.id,
          role: msg.role,
          content: msg.content,
          createdAt: typeof msg.createdAt === 'number' ? msg.createdAt : Date.now(),
          status: restoredStatus,
          error: typeof msg.error === 'string' ? msg.error : undefined,
          model: typeof msg.model === 'string' ? msg.model : undefined,
        },
      ]
    })

    if (messages.length === 0) return []
    const firstUser = messages.find((message) => message.role === 'user')
    const fallbackTitle = firstUser ? firstUser.content.slice(0, 60) : 'Percakapan'
    const createdAt = typeof record.createdAt === 'number' ? record.createdAt : messages[0].createdAt
    const updatedAt = typeof record.updatedAt === 'number' ? record.updatedAt : createdAt

    return [
      {
        id: record.id,
        title: typeof record.title === 'string' && record.title.trim() ? record.title : fallbackTitle,
        createdAt,
        updatedAt,
        messages,
      },
    ]
  })
}

export function saveConversations(conversations: Conversation[]): boolean {
  return writeJson(localStorage, CONVERSATIONS_KEY, conversations)
}

export function loadActiveConversationId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY)
  } catch {
    return null
  }
}

export function saveActiveConversationId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_ID_KEY, id)
    else localStorage.removeItem(ACTIVE_ID_KEY)
  } catch {
    // Abaikan.
  }
}

export function loadSidebarPreference(): boolean {
  const stored = readJson<Partial<StoredUi>>(localStorage, UI_KEY, {})
  return stored.sidebarOpen !== false
}

export function saveSidebarPreference(open: boolean): void {
  writeJson(localStorage, UI_KEY, { sidebarOpen: open } satisfies StoredUi)
}

export function loadModelCache(endpoint: string): string[] {
  const cached = readJson<Partial<ModelCache>>(sessionStorage, MODELS_KEY, {})
  if (cached.endpoint !== endpoint || !Array.isArray(cached.models)) return []
  return cached.models.filter((model): model is string => typeof model === 'string')
}

export function saveModelCache(endpoint: string, models: string[]): void {
  writeJson(sessionStorage, MODELS_KEY, { endpoint, models } satisfies ModelCache)
}

export function clearModelCache(): void {
  removeItem(sessionStorage, MODELS_KEY)
}
