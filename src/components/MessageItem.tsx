import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Copy, RotateCcw } from 'lucide-react'
import type { ChatMessage } from '../types'
import { copyToClipboard } from '../lib/utils'
import { BrandMark } from './BrandMark'

// Renderer markdown + syntax highlighter dimuat terpisah agar tampilan awal tetap ringan.
const MarkdownContent = lazy(() =>
  import('./MarkdownContent').then((module) => ({ default: module.MarkdownContent })),
)

interface MessageItemProps {
  message: ChatMessage
  isLast: boolean
  isStreaming: boolean
  onRegenerate: () => void
}

type CopyState = 'idle' | 'copied' | 'failed'

/** Pratinjau teks polos selama modul markdown (lazy) belum selesai dimuat. */
function previewMarkdownText(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^>\s?/, '')
        .replace(/^```[\w+#.-]*\s*$/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
    )
    .join('\n')
    .trimStart()
}

export function MessageItem({ message, isLast, isStreaming, onRegenerate }: MessageItemProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  if (message.role === 'user') {
    return (
      <article className="message message--user" aria-label="Pesan Anda">
        <div className="user-bubble">{message.content}</div>
      </article>
    )
  }

  const handleCopy = async () => {
    const ok = await copyToClipboard(message.content)
    setCopyState(ok ? 'copied' : 'failed')
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopyState('idle'), 1800)
  }

  const hasContent = message.content.trim().length > 0
  const showActions = !isStreaming && (hasContent || isLast)
  const showRegenerate = isLast && !isStreaming

  return (
    <article className="message message--assistant" aria-label="Jawaban FadhillahGPT">
      <BrandMark size={28} tone="forest" className="assistant-avatar" />
      <div className="assistant-main">
        <div className="assistant-meta">
          <span className="assistant-name">FadhillahGPT</span>
          {message.model && (
            <span className="assistant-model" title={`Model: ${message.model}`}>
              {message.model}
            </span>
          )}
          {message.status === 'streaming' && hasContent && <span className="assistant-writing">Menulis…</span>}
        </div>

        {hasContent && (
          <div className="assistant-content">
            <Suspense fallback={<p className="markdown-fallback">{previewMarkdownText(message.content)}</p>}>
              <MarkdownContent content={message.content} />
            </Suspense>
          </div>
        )}

        {message.status === 'streaming' && !hasContent && (
          <div className="typing" role="status" aria-label="FadhillahGPT sedang menyiapkan jawaban">
            <span />
            <span />
            <span />
          </div>
        )}

        {message.status === 'stopped' && !hasContent && (
          <p className="message-note">Respons dihentikan sebelum dimulai.</p>
        )}
        {message.status === 'stopped' && hasContent && <p className="message-note">Respons dihentikan.</p>}

        {message.status === 'error' && (
          <div className="message-error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              <p className="message-error-title">Respons gagal</p>
              <p className="message-error-text">{message.error ?? 'Terjadi kesalahan saat menghubungi penyedia API.'}</p>
            </div>
          </div>
        )}

        {showActions && (
          <div className="message-actions">
            {hasContent && (
              <button
                type="button"
                className="message-action"
                onClick={handleCopy}
                aria-label={copyState === 'copied' ? 'Jawaban tersalin' : 'Salin jawaban'}
              >
                {copyState === 'copied' ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  <Copy size={15} aria-hidden="true" />
                )}
                <span>
                  {copyState === 'copied' ? 'Tersalin' : copyState === 'failed' ? 'Gagal menyalin' : 'Salin jawaban'}
                </span>
              </button>
            )}
            {showRegenerate && (
              <button type="button" className="message-action" onClick={onRegenerate} aria-label="Buat ulang jawaban">
                <RotateCcw size={15} aria-hidden="true" />
                <span>Buat ulang</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
