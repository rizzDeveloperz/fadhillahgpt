import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'
import type { ChatMessage } from '../types'
import { MessageItem } from './MessageItem'

interface ChatViewProps {
  activeId: string | null
  messages: ChatMessage[]
  isStreaming: boolean
  emptyState: ReactNode
  onRegenerate: () => void
}

export function ChatView({ activeId, messages, isStreaming, emptyState, onRegenerate }: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const nearBottomRef = useRef(true)
  const prevCountRef = useRef(0)
  const prevActiveRef = useRef<string | null>(null)
  const [nearBottom, setNearBottom] = useState(true)

  const hasMessages = messages.length > 0

  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element) return

    const conversationChanged = prevActiveRef.current !== activeId
    const grew = messages.length > prevCountRef.current
    prevActiveRef.current = activeId
    prevCountRef.current = messages.length

    // Empty state dimulai dari atas; menggulir ke bawah akan memotong judul dan logo di layar pendek.
    if (!hasMessages) {
      element.scrollTop = 0
      return
    }

    if (conversationChanged) {
      nearBottomRef.current = true
      setNearBottom(true)
      element.scrollTop = element.scrollHeight
      return
    }

    if (grew) {
      nearBottomRef.current = true
      setNearBottom(true)
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (typeof element.scrollTo === 'function') {
        element.scrollTo({ top: element.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' })
      } else {
        element.scrollTop = element.scrollHeight
      }
      return
    }

    if (nearBottomRef.current) element.scrollTop = element.scrollHeight
  }, [messages, activeId, hasMessages])

  const handleScroll = () => {
    const element = scrollRef.current
    if (!element) return
    const near = element.scrollHeight - element.scrollTop - element.clientHeight < 96
    nearBottomRef.current = near
    setNearBottom((previous) => (previous === near ? previous : near))
  }

  const scrollToBottom = () => {
    const element = scrollRef.current
    if (!element) return
    nearBottomRef.current = true
    setNearBottom(true)
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({ top: element.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  const lastMessage = messages[messages.length - 1]
  let announcement = ''
  if (lastMessage?.role === 'assistant') {
    if (lastMessage.status === 'streaming') announcement = 'FadhillahGPT sedang menjawab.'
    else if (lastMessage.status === 'error') announcement = 'Jawaban gagal dibuat.'
    else if (lastMessage.status === 'stopped') announcement = 'Jawaban dihentikan.'
    else announcement = 'Jawaban selesai.'
  }

  return (
    <div className="chat-stage">
      <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
        {hasMessages ? (
          <div className="message-list">
            {messages.map((message, index) => (
              <MessageItem
                key={message.id}
                message={message}
                isLast={index === messages.length - 1}
                isStreaming={isStreaming}
                onRegenerate={onRegenerate}
              />
            ))}
          </div>
        ) : (
          <div className="empty-wrap">{emptyState}</div>
        )}
      </div>

      {!nearBottom && hasMessages && (
        <button type="button" className="scroll-bottom" onClick={scrollToBottom} aria-label="Gulir ke pesan terbaru">
          <ArrowDown size={16} aria-hidden="true" />
          <span>Ke bawah</span>
        </button>
      )}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  )
}
