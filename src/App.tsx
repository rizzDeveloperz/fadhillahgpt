import { useCallback, useEffect, useRef, useState } from 'react'
import type { Conversation, ToastMessage } from './types'
import { useApiConfig } from './hooks/useApiConfig'
import { useChat } from './hooks/useChat'
import { useMediaQuery } from './hooks/useMediaQuery'
import { loadSidebarPreference, saveSidebarPreference } from './lib/storage'
import { ChatView } from './components/ChatView'
import { Composer } from './components/Composer'
import { ConfirmDialog } from './components/ConfirmDialog'
import { EmptyState } from './components/EmptyState'
import { SettingsDialog } from './components/SettingsDialog'
import { Sidebar } from './components/Sidebar'
import { Toast } from './components/Toast'
import { TopBar } from './components/TopBar'

function focusElement(id: string) {
  window.requestAnimationFrame(() => {
    document.getElementById(id)?.focus()
  })
}

export default function App() {
  const { config, connection, saveConfig } = useApiConfig()
  const chat = useChat()
  const isMobile = useMediaQuery('(max-width: 900px)')

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() => loadSidebarPreference())
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null)
  const [draft, setDraft] = useState('')
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)

  const sidebarOpen = isMobile ? mobileSidebarOpen : desktopSidebarOpen
  const configured = Boolean(config.endpoint && config.apiKey && config.model)

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text })
  }, [])

  const dismissToast = useCallback(() => setToast(null), [])

  const closeMobileSidebar = useCallback(
    (restoreFocus: boolean) => {
      setMobileSidebarOpen(false)
      if (restoreFocus) focusElement('sidebar-toggle')
    },
    [],
  )

  useEffect(() => {
    // Drawer mobile tidak boleh tertinggal terbuka saat viewport melebar ke desktop.
    // oxlint-disable-next-line react/set-state-in-effect
    if (!isMobile) setMobileSidebarOpen(false)
  }, [isMobile])

  // Esc menutup drawer sidebar di perangkat kecil.
  useEffect(() => {
    if (!isMobile || !sidebarOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMobileSidebar(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMobile, sidebarOpen, closeMobileSidebar])

  const handleToggleSidebar = useCallback(() => {
    if (isMobile) {
      setMobileSidebarOpen((previous) => {
        const next = !previous
        if (next) focusElement('sidebar-close')
        return next
      })
      return
    }
    setDesktopSidebarOpen((previous) => {
      const next = !previous
      saveSidebarPreference(next)
      return next
    })
  }, [isMobile])

  const handleCloseSidebar = useCallback(() => {
    if (isMobile) {
      closeMobileSidebar(true)
      return
    }
    setDesktopSidebarOpen(false)
    saveSidebarPreference(false)
  }, [isMobile, closeMobileSidebar])

  const handleNewConversation = useCallback(() => {
    chat.newConversation()
    setDraft('')
    if (isMobile) closeMobileSidebar(false)
    else focusElement('composer-input')
  }, [chat, isMobile, closeMobileSidebar])

  const handleSelectConversation = useCallback(
    (id: string) => {
      chat.selectConversation(id)
      if (isMobile) closeMobileSidebar(false)
    },
    [chat, isMobile, closeMobileSidebar],
  )

  const handleOpenSettings = useCallback(() => {
    if (isMobile) closeMobileSidebar(false)
    setSettingsOpen(true)
  }, [isMobile, closeMobileSidebar])

  const handlePickPrompt = useCallback(
    (prompt: string) => {
      setDraft(prompt)
      if (!configured) {
        setSettingsOpen(true)
        showToast('Lengkapi pengaturan API, lalu kirim pesan Anda.')
        return
      }
      if (!isMobile) focusElement('composer-input')
    },
    [configured, isMobile, showToast],
  )

  const handleSubmit = useCallback(() => {
    const text = draft.trim()
    if (!text || chat.isStreamingActive) return
    if (!configured) {
      setSettingsOpen(true)
      showToast('Atur endpoint, API key, dan model terlebih dahulu.')
      return
    }
    // Panaskan chunk markdown saat pengguna mulai mengirim, agar jawaban pertama langsung ter-render.
    void import('./components/MarkdownContent').catch(() => undefined)
    chat.sendMessage(text, config)
    setDraft('')
  }, [draft, chat, configured, config, showToast])

  const handleRegenerate = useCallback(() => {
    if (!configured) {
      setSettingsOpen(true)
      showToast('Atur endpoint, API key, dan model terlebih dahulu.')
      return
    }
    void import('./components/MarkdownContent').catch(() => undefined)
    chat.regenerate(config)
  }, [chat, config, configured, showToast])

  const handleSaveConfig = useCallback(
    (nextConfig: typeof config, nextConnection: typeof connection) => {
      chat.stopGenerating()
      saveConfig(nextConfig, nextConnection)
      setSettingsOpen(false)
      showToast('Pengaturan API disimpan.')
    },
    [chat, saveConfig, showToast],
  )

  const handleConfirmDelete = useCallback(() => {
    if (!deleteTarget) return
    chat.deleteConversation(deleteTarget.id)
    setDeleteTarget(null)
    showToast('Percakapan dihapus.')
  }, [chat, deleteTarget, showToast])

  const emptyState = (
    <EmptyState
      configured={configured}
      model={config.model}
      connection={connection}
      onOpenSettings={handleOpenSettings}
      onPickPrompt={handlePickPrompt}
    />
  )

  return (
    <div className={`app-shell${sidebarOpen ? ' is-sidebar-open' : ' is-sidebar-closed'}${isMobile ? ' is-mobile' : ''}`}>
      <a className="skip-link" href="#main-content">
        Lewati ke percakapan
      </a>

      <Sidebar
        open={sidebarOpen}
        mobile={isMobile}
        conversations={chat.conversations}
        activeId={chat.activeId}
        configured={configured}
        model={config.model}
        connection={connection}
        onNewConversation={handleNewConversation}
        onSelectConversation={handleSelectConversation}
        onRequestDelete={setDeleteTarget}
        onOpenSettings={handleOpenSettings}
        onClose={handleCloseSidebar}
      />

      {isMobile && sidebarOpen && (
        <div className="sidebar-backdrop" aria-hidden="true" onClick={() => closeMobileSidebar(true)} />
      )}

      <div className="main-shell" inert={isMobile && sidebarOpen ? true : undefined}>
        <TopBar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={handleToggleSidebar}
          title={chat.activeConversation?.title ?? 'Percakapan baru'}
          model={config.model}
          configured={configured}
          connection={connection}
          onOpenSettings={handleOpenSettings}
        />

        <main id="main-content" className="main-content" tabIndex={-1}>
          <ChatView
            activeId={chat.activeId}
            messages={chat.activeMessages}
            isStreaming={chat.isStreamingActive}
            emptyState={emptyState}
            onRegenerate={handleRegenerate}
          />
          <Composer
            value={draft}
            onChange={setDraft}
            onSubmit={handleSubmit}
            onStop={chat.stopGenerating}
            isStreaming={chat.isStreamingActive}
            configured={configured}
            inputRef={composerRef}
          />
        </main>
      </div>

      {settingsOpen && (
        <SettingsDialog
          config={config}
          connection={connection}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveConfig}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus percakapan ini?"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" beserta seluruh pesannya akan dihapus dari browser ini dan tidak dapat dikembalikan.`
            : ''
        }
        confirmLabel="Hapus percakapan"
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}
