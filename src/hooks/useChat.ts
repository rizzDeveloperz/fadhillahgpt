import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ApiConfig, ChatMessage, Conversation } from '../types'
import { describeError, streamChatCompletion } from '../lib/api'
import {
  loadActiveConversationId,
  loadConversations,
  saveActiveConversationId,
  saveConversations,
} from '../lib/storage'
import { createId, makeConversationTitle, sortConversations, toApiMessages } from '../lib/utils'

interface StreamInfo {
  runId: string
  conversationId: string
  messageId: string
}

interface StreamHandle extends StreamInfo {
  controller: AbortController
}

interface InitialState {
  conversations: Conversation[]
  activeId: string | null
}

function loadInitialState(): InitialState {
  const conversations = loadConversations()
  const storedId = loadActiveConversationId()
  const activeId = conversations.some((conversation) => conversation.id === storedId)
    ? storedId
    : (sortConversations(conversations)[0]?.id ?? null)
  return { conversations, activeId }
}

interface RunGenerationArgs {
  runId: string
  controller: AbortController
  conversationId: string
  assistantId: string
  config: ApiConfig
  history: ReturnType<typeof toApiMessages>
}

const EMPTY_MESSAGES: ChatMessage[] = []

export function useChat() {
  const [initial] = useState<InitialState>(loadInitialState)
  const [conversations, setConversations] = useState<Conversation[]>(initial.conversations)
  const [activeId, setActiveId] = useState<string | null>(initial.activeId)
  const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null)

  const conversationsRef = useRef(conversations)
  const activeIdRef = useRef(activeId)
  const streamRef = useRef<StreamHandle | null>(null)

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])

  // Jangan menulis ke localStorage di setiap token; simpan setelah streaming selesai.
  useEffect(() => {
    if (streamInfo) return
    saveConversations(conversations)
  }, [conversations, streamInfo])

  useEffect(() => {
    saveActiveConversationId(activeId)
  }, [activeId])

  const updateMessage = useCallback(
    (conversationId: string, messageId: string, updater: (message: ChatMessage) => ChatMessage) => {
      setConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== conversationId) return conversation
          let changed = false
          const messages = conversation.messages.map((message) => {
            if (message.id !== messageId) return message
            changed = true
            return updater(message)
          })
          if (!changed) return conversation
          return { ...conversation, messages, updatedAt: Date.now() }
        }),
      )
    },
    [],
  )

  const runGeneration = useCallback(
    async ({ runId, controller, conversationId, assistantId, config, history }: RunGenerationArgs) => {
      try {
        await streamChatCompletion({
          endpoint: config.endpoint,
          apiKey: config.apiKey,
          model: config.model,
          messages: history,
          signal: controller.signal,
          useProxy: config.useProxy,
          onDelta: (chunk) => {
            updateMessage(conversationId, assistantId, (message) => ({
              ...message,
              content: message.content + chunk,
              status: 'streaming',
            }))
          },
        })

        updateMessage(conversationId, assistantId, (message) => ({
          ...message,
          status: 'done',
          error: undefined,
        }))
      } catch (error) {
        if (controller.signal.aborted) {
          updateMessage(conversationId, assistantId, (message) => ({
            ...message,
            status: 'stopped',
            error: undefined,
          }))
        } else {
          updateMessage(conversationId, assistantId, (message) => ({
            ...message,
            status: 'error',
            error: describeError(error, config.apiKey),
          }))
        }
      } finally {
        if (streamRef.current?.runId === runId) {
          streamRef.current = null
          setStreamInfo(null)
        }
      }
    },
    [updateMessage],
  )

  const beginGeneration = useCallback(
    (conversationId: string, assistantId: string, config: ApiConfig, history: ReturnType<typeof toApiMessages>) => {
      const controller = new AbortController()
      const runId = createId('run')
      streamRef.current = { runId, controller, conversationId, messageId: assistantId }
      setStreamInfo({ runId, conversationId, messageId: assistantId })
      void runGeneration({ runId, controller, conversationId, assistantId, config, history })
    },
    [runGeneration],
  )

  const abortCurrentStream = useCallback(() => {
    streamRef.current?.controller.abort()
  }, [])

  const stopGenerating = useCallback(() => {
    abortCurrentStream()
  }, [abortCurrentStream])

  const newConversation = useCallback(() => {
    abortCurrentStream()
    activeIdRef.current = null
    setActiveId(null)
  }, [abortCurrentStream])

  const selectConversation = useCallback(
    (id: string) => {
      if (id === activeIdRef.current) return
      abortCurrentStream()
      activeIdRef.current = id
      setActiveId(id)
    },
    [abortCurrentStream],
  )

  const deleteConversation = useCallback(
    (id: string) => {
      if (streamRef.current?.conversationId === id) abortCurrentStream()
      const next = conversationsRef.current.filter((conversation) => conversation.id !== id)
      conversationsRef.current = next
      setConversations(next)

      if (activeIdRef.current === id) {
        const nextActive = sortConversations(next)[0]?.id ?? null
        activeIdRef.current = nextActive
        setActiveId(nextActive)
      }
    },
    [abortCurrentStream],
  )

  const sendMessage = useCallback(
    (rawText: string, config: ApiConfig) => {
      const text = rawText.trim()
      if (!text) return
      // Bila masih ada streaming dari percakapan lain, hentikan dulu agar pesan baru tidak hilang.
      if (streamRef.current) streamRef.current.controller.abort()

      const now = Date.now()
      const existing = conversationsRef.current.find((conversation) => conversation.id === activeIdRef.current)
      const history = toApiMessages(existing?.messages ?? [])
      history.push({ role: 'user', content: text })

      const userMessage: ChatMessage = {
        id: createId('msg'),
        role: 'user',
        content: text,
        createdAt: now,
        status: 'done',
      }
      const assistantMessage: ChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: '',
        createdAt: now,
        status: 'streaming',
        model: config.model,
      }

      let conversationId: string
      if (existing) {
        conversationId = existing.id
        const next = conversationsRef.current.map((conversation) =>
          conversation.id === existing.id
            ? {
                ...conversation,
                messages: [...conversation.messages, userMessage, assistantMessage],
                updatedAt: now,
              }
            : conversation,
        )
        conversationsRef.current = next
        setConversations(next)
      } else {
        conversationId = createId('conv')
        const conversation: Conversation = {
          id: conversationId,
          title: makeConversationTitle(text),
          createdAt: now,
          updatedAt: now,
          messages: [userMessage, assistantMessage],
        }
        const next = [conversation, ...conversationsRef.current]
        conversationsRef.current = next
        setConversations(next)
        activeIdRef.current = conversationId
        setActiveId(conversationId)
      }

      beginGeneration(conversationId, assistantMessage.id, config, history)
    },
    [beginGeneration],
  )

  const regenerate = useCallback(
    (config: ApiConfig) => {
      if (streamRef.current) streamRef.current.controller.abort()
      const conversation = conversationsRef.current.find((item) => item.id === activeIdRef.current)
      if (!conversation) return

      const last = conversation.messages[conversation.messages.length - 1]
      if (!last) return

      const baseMessages = last.role === 'assistant' ? conversation.messages.slice(0, -1) : conversation.messages
      const history = toApiMessages(baseMessages)
      if (history.length === 0 || history[history.length - 1].role !== 'user') return

      const now = Date.now()
      const assistantMessage: ChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: '',
        createdAt: now,
        status: 'streaming',
        model: config.model,
      }
      const next = conversationsRef.current.map((item) =>
        item.id === conversation.id
          ? { ...item, messages: [...baseMessages, assistantMessage], updatedAt: now }
          : item,
      )
      conversationsRef.current = next
      setConversations(next)
      beginGeneration(conversation.id, assistantMessage.id, config, history)
    },
    [beginGeneration],
  )

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [conversations, activeId],
  )

  return {
    conversations,
    activeId,
    activeConversation,
    activeMessages: activeConversation?.messages ?? EMPTY_MESSAGES,
    streamInfo,
    isStreamingActive: Boolean(streamInfo && activeId && streamInfo.conversationId === activeId),
    sendMessage,
    regenerate,
    stopGenerating,
    newConversation,
    selectConversation,
    deleteConversation,
  }
}
