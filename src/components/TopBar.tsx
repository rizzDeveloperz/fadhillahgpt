import { ChevronDown, PanelLeft } from 'lucide-react'
import type { ConnectionState } from '../types'
import { connectionLabel } from '../lib/utils'

interface TopBarProps {
  sidebarOpen: boolean
  onToggleSidebar: () => void
  title: string
  model: string
  configured: boolean
  connection: ConnectionState
  onOpenSettings: () => void
}

export function TopBar({
  sidebarOpen,
  onToggleSidebar,
  title,
  model,
  configured,
  connection,
  onOpenSettings,
}: TopBarProps) {
  const status = configured ? connection.status : 'idle'
  const statusLabel = connectionLabel(connection.status, configured)

  return (
    <header className="topbar">
      <button
        type="button"
        id="sidebar-toggle"
        className="icon-button"
        onClick={onToggleSidebar}
        aria-label={sidebarOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
        aria-controls="sidebar"
        aria-expanded={sidebarOpen}
        title={sidebarOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
      >
        <PanelLeft size={19} aria-hidden="true" />
      </button>

      <span className="topbar-title" title={title}>
        {title}
      </span>

      <button
        type="button"
        className="model-chip"
        onClick={onOpenSettings}
        aria-label={
          configured
            ? `Model aktif ${model}. Status API: ${statusLabel}. Buka pengaturan API.`
            : 'API belum diatur. Buka pengaturan API.'
        }
        title={configured ? `${model} · ${statusLabel}` : 'Atur endpoint, API key, dan model'}
      >
        <span className={`status-dot status-dot--${status}`} aria-hidden="true" />
        <span className="model-chip-label">{configured ? model : 'Atur API'}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
    </header>
  )
}
