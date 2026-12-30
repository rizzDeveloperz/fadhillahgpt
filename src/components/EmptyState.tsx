import { ArrowRight, KeyRound, LockKeyhole, Settings2 } from 'lucide-react'
import type { ConnectionState } from '../types'
import { connectionLabel } from '../lib/utils'
import { BrandMark } from './BrandMark'

interface EmptyStateProps {
  configured: boolean
  model: string
  connection: ConnectionState
  onOpenSettings: () => void
  onPickPrompt: (prompt: string) => void
}

const PROMPTS: Array<{ category: string; text: string }> = [
  { category: 'Tulis', text: 'Tolong rapikan paragraf ini agar lebih jelas dan ringkas.' },
  { category: 'Kode', text: 'Buat fungsi TypeScript untuk memvalidasi alamat email.' },
  { category: 'Rencana', text: 'Susun rencana belajar 30 hari untuk public speaking.' },
  { category: 'Analisis', text: 'Bandingkan dua opsi dengan tabel keputusan.' },
]

export function EmptyState({ configured, model, connection, onOpenSettings, onPickPrompt }: EmptyStateProps) {
  const statusLabel = connectionLabel(connection.status, configured)

  return (
    <section className="empty-state" aria-labelledby="empty-title">
      <div className="empty-brand">
        <BrandMark size={42} tone="forest" />
      </div>
      <h1 id="empty-title" className="empty-title">
        Ada yang bisa <em>saya bantu?</em>
      </h1>
      <p className="empty-subtitle">
        Tanyakan apa saja, dari menulis hingga kode. Percakapan berjalan langsung dari browser Anda ke penyedia API
        pilihan Anda.
      </p>

      {configured ? (
        <div className="empty-status">
          <span className={`status-dot status-dot--${connection.status}`} aria-hidden="true" />
          <span className="empty-status-text">
            {statusLabel} <span aria-hidden="true">·</span> <span className="empty-status-model">{model}</span>
          </span>
          <button type="button" className="text-button" onClick={onOpenSettings}>
            <Settings2 size={14} aria-hidden="true" />
            Ubah
          </button>
        </div>
      ) : (
        <button type="button" className="setup-button" onClick={onOpenSettings}>
          <KeyRound size={15} aria-hidden="true" />
          <span>Atur endpoint &amp; API key</span>
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      )}

      <div className="prompt-grid" aria-label="Contoh pertanyaan">
        {PROMPTS.map((prompt) => (
          <button
            key={prompt.category}
            type="button"
            className="prompt-card"
            onClick={() => onPickPrompt(prompt.text)}
          >
            <span className="prompt-category">{prompt.category}</span>
            <span className="prompt-text">{prompt.text}</span>
          </button>
        ))}
      </div>

      <p className="empty-privacy">
        <LockKeyhole size={13} aria-hidden="true" />
        Tanpa akun. API key tetap di browser ini.
      </p>
    </section>
  )
}
