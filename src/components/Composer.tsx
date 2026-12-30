import { useEffect, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { ArrowUp, Square } from 'lucide-react'

interface ComposerProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onStop: () => void
  isStreaming: boolean
  configured: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
}

export function Composer({ value, onChange, onSubmit, onStop, isStreaming, configured, inputRef }: ComposerProps) {
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, 200)}px`
  }, [value, inputRef])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isStreaming) return
    if (!value.trim()) return
    onSubmit()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (isStreaming || !value.trim()) return
    onSubmit()
  }

  const canSend = value.trim().length > 0

  return (
    <div className="composer-wrap">
      <form className="composer" onSubmit={handleSubmit}>
        <div className={`composer-box${isStreaming ? ' is-streaming' : ''}`}>
          <label htmlFor="composer-input" className="sr-only">
            Tulis pesan
          </label>
          <textarea
            id="composer-input"
            ref={inputRef}
            className="composer-input"
            rows={1}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={configured ? 'Tanyakan apa saja…' : 'Atur API lalu mulai bertanya…'}
            enterKeyHint="send"
            autoComplete="off"
          />
          {isStreaming ? (
            <button
              type="button"
              className="send-button send-button--stop"
              onClick={onStop}
              aria-label="Hentikan pembuatan jawaban"
              title="Hentikan pembuatan jawaban"
            >
              <Square size={14} fill="currentColor" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              className="send-button"
              disabled={!canSend}
              aria-label="Kirim pesan"
              title="Kirim pesan"
            >
              <ArrowUp size={19} aria-hidden="true" />
            </button>
          )}
        </div>
        <p className="composer-hint">
          <span className="composer-hint-desktop">Enter untuk mengirim · Shift + Enter untuk baris baru</span>
          <span className="composer-hint-touch">FadhillahGPT dapat membuat kesalahan. Periksa kembali jawaban penting.</span>
        </p>
      </form>
    </div>
  )
}
