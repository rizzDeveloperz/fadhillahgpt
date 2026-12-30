export type Role = 'user' | 'assistant'

export type MessageStatus = 'done' | 'streaming' | 'stopped' | 'error'

export interface ChatMessage {
  id: string
  role: Role
  content: string
  createdAt: number
  status: MessageStatus
  error?: string
  model?: string
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
}

export interface ApiConfig {
  endpoint: string
  apiKey: string
  model: string
  rememberKey: boolean
  /** Meneruskan permintaan lewat /api/proxy untuk endpoint yang tidak mengirim header CORS. */
  useProxy: boolean
}

export type ConnectionStatus = 'idle' | 'testing' | 'connected' | 'unsupported' | 'error'

export interface ConnectionState {
  status: ConnectionStatus
  message: string
}

export interface ApiMessage {
  role: Role
  content: string
}

export interface ToastMessage {
  id: number
  text: string
}
