import { useMemo } from 'react'
import { ChevronRight, PanelLeftClose, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react'
import type { ConnectionState, Conversation } from '../types'
import { connectionLabel, groupConversationsByDate } from '../lib/utils'
import { BrandMark } from './BrandMark'

interface SidebarProps {
  open: boolean
  mobile: boolean
  conversations: Conversation[]
  activeId: string | null
  configured: boolean
  model: string
  connection: ConnectionState
  onNewConversation: () => void
  onSelectConversation: (id: string) => void
  onRequestDelete: (conversation: Conversation) => void
  onOpenSettings: () => void
  onClose: () => void
}

export function Sidebar({
  open,
  mobile,
  conversations,
  activeId,
  configured,
  model,
  connection,
  onNewConversation,
  onSelectConversation,
  onRequestDelete,
  onOpenSettings,
  onClose,
}: SidebarProps) {
  const groups = useMemo(() => groupConversationsByDate(conversations), [conversations])
  const statusLabel = connectionLabel(connection.status, configured)
  const closeLabel = mobile ? 'Tutup sidebar' : 'Sembunyikan sidebar'

  return (
    <aside id="sidebar" className="sidebar" aria-label="Navigasi percakapan" inert={!open} aria-hidden={!open}>
      <div className="sidebar-top">
        <button
          type="button"
          className="brand-button"
          onClick={onNewConversation}
          aria-label="FadhillahGPT — mulai percakapan baru"
        >
          <BrandMark size={30} tone="cream" />
          <span className="brand-word">
            Fadhillah<span className="brand-word-light">GPT</span>
          </span>
        </button>
        <button
          type="button"
          id="sidebar-close"
          className="sidebar-icon-button"
          onClick={onClose}
          aria-label={closeLabel}
          title={closeLabel}
        >
          {mobile ? <X size={19} aria-hidden="true" /> : <PanelLeftClose size={19} aria-hidden="true" />}
        </button>
      </div>

      <button type="button" className="new-chat" onClick={onNewConversation}>
        <Plus size={18} aria-hidden="true" />
        <span>Percakapan baru</span>
      </button>

      <nav className="history" aria-label="Riwayat percakapan">
        <div className="history-top">
          <span>Riwayat</span>
          {conversations.length > 0 && (
            <span className="history-count" aria-label={`${conversations.length} percakapan`}>
              {conversations.length}
            </span>
          )}
        </div>

        {groups.length === 0 ? (
          <p className="history-empty">Percakapan yang Anda mulai akan tersimpan di sini.</p>
        ) : (
          <div className="history-scroll">
            {groups.map((group) => (
              <section key={group.label} className="history-group" aria-label={group.label}>
                <p className="history-group-label">{group.label}</p>
                <ul className="history-list">
                  {group.items.map((conversation) => {
                    const active = conversation.id === activeId
                    return (
                      <li key={conversation.id} className={`history-item${active ? ' is-active' : ''}`}>
                        <button
                          type="button"
                          className="history-link"
                          onClick={() => onSelectConversation(conversation.id)}
                          aria-current={active ? 'page' : undefined}
                          title={conversation.title}
                        >
                          {conversation.title}
                        </button>
                        <button
                          type="button"
                          className="history-delete"
                          onClick={() => onRequestDelete(conversation)}
                          aria-label={`Hapus percakapan: ${conversation.title}`}
                          title="Hapus percakapan"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </nav>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-settings"
          onClick={onOpenSettings}
          aria-label={`Pengaturan API — ${statusLabel}${configured ? `, model ${model}` : ''}`}
        >
          <span className="sidebar-settings-icon" aria-hidden="true">
            <SlidersHorizontal size={17} />
          </span>
          <span className="sidebar-settings-copy">
            <span className="sidebar-settings-title">Pengaturan API</span>
            <span className="sidebar-settings-status">
              <span className={`status-dot status-dot--${configured ? connection.status : 'idle'}`} aria-hidden="true" />
              {statusLabel}
            </span>
          </span>
          <ChevronRight size={16} className="sidebar-settings-chevron" aria-hidden="true" />
        </button>
      </div>
    </aside>
  )
}
