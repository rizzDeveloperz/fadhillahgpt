import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Info,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  X,
} from 'lucide-react'
import type { ApiConfig, ConnectionState } from '../types'
import { ApiError, describeError, fetchModels, normalizeEndpoint } from '../lib/api'
import {
  clearModelCache,
  IDLE_CONNECTION,
  loadModelCache,
  saveModelCache,
} from '../lib/storage'
import { useModalDialog } from '../hooks/useModalDialog'

interface SettingsDialogProps {
  config: ApiConfig
  connection: ConnectionState
  onClose: () => void
  onSave: (config: ApiConfig, connection: ConnectionState) => void
}

type ModelMode = 'list' | 'manual'
const MANUAL_VALUE = '__manual__'

interface FieldErrors {
  endpoint?: string
  apiKey?: string
  model?: string
}

export function SettingsDialog({ config, connection, onClose, onSave }: SettingsDialogProps) {
  const dialogRef = useModalDialog(true)
  const testAbortRef = useRef<AbortController | null>(null)

  const [initialModels] = useState<string[]>(() => (config.endpoint ? loadModelCache(config.endpoint) : []))
  const [draft, setDraft] = useState<ApiConfig>(config)
  const [models, setModels] = useState<string[]>(initialModels)
  const [mode, setMode] = useState<ModelMode>(
    initialModels.length > 0 && (!config.model || initialModels.includes(config.model)) ? 'list' : 'manual',
  )
  const [testState, setTestState] = useState<ConnectionState>(connection)
  const [showKey, setShowKey] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})

  const isTesting = testState.status === 'testing'

  useEffect(() => {
    return () => testAbortRef.current?.abort()
  }, [])

  const invalidateTest = () => {
    testAbortRef.current?.abort()
    testAbortRef.current = null
    setTestState(IDLE_CONNECTION)
  }

  const handleEndpointChange = (value: string) => {
    setDraft((previous) => ({ ...previous, endpoint: value }))
    setErrors((previous) => ({ ...previous, endpoint: undefined }))
    invalidateTest()
    if (models.length > 0) {
      setModels([])
      setMode('manual')
      clearModelCache()
    }
  }

  const handleKeyChange = (value: string) => {
    setDraft((previous) => ({ ...previous, apiKey: value }))
    setErrors((previous) => ({ ...previous, apiKey: undefined }))
    invalidateTest()
    if (models.length > 0) {
      setModels([])
      setMode('manual')
      clearModelCache()
    }
  }

  const handleDetect = async () => {
    let base: string
    try {
      base = normalizeEndpoint(draft.endpoint)
    } catch (error) {
      setErrors((previous) => ({ ...previous, endpoint: describeError(error, draft.apiKey) }))
      return
    }
    const key = draft.apiKey.trim()
    if (!key) {
      setErrors((previous) => ({ ...previous, apiKey: 'API key wajib diisi untuk menguji koneksi.' }))
      return
    }

    testAbortRef.current?.abort()
    const controller = new AbortController()
    testAbortRef.current = controller
    setErrors((previous) => ({ ...previous, endpoint: undefined, apiKey: undefined, model: undefined }))
    setTestState({ status: 'testing', message: 'Menghubungkan ke endpoint dan memuat daftar model…' })

    try {
      const result = await fetchModels(base, key, controller.signal, draft.useProxy)
      if (controller.signal.aborted) return

      const currentModel = draft.model.trim()
      const included = currentModel.length > 0 && result.models.includes(currentModel)
      const nextMode: ModelMode = currentModel && !included ? 'manual' : 'list'
      const nextModel = currentModel || result.models[0]

      setModels(result.models)
      saveModelCache(result.baseUrl, result.models)
      setMode(nextMode)
      setDraft((previous) => ({
        ...previous,
        endpoint: result.baseUrl,
        model: nextModel,
      }))
      setTestState({
        status: 'connected',
        message: `Terhubung. ${result.models.length} model tersedia.`,
      })
    } catch (error) {
      if (controller.signal.aborted) return
      const message = describeError(error, key)
      const unsupported =
        error instanceof ApiError && (error.kind === 'not-found' || error.kind === 'empty')

      setModels([])
      clearModelCache()
      setMode('manual')
      if (unsupported) {
        setTestState({
          status: 'unsupported',
          message: `${message} Masukkan nama model secara manual.`,
        })
      } else {
        setTestState({ status: 'error', message })
      }
    } finally {
      if (testAbortRef.current === controller) testAbortRef.current = null
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isTesting) return

    const nextErrors: FieldErrors = {}
    let endpoint = ''
    try {
      endpoint = normalizeEndpoint(draft.endpoint)
    } catch (error) {
      nextErrors.endpoint = describeError(error, draft.apiKey)
    }
    const apiKey = draft.apiKey.trim()
    if (!apiKey) nextErrors.apiKey = 'API key wajib diisi.'
    const model = draft.model.trim()
    if (!model) {
      nextErrors.model = models.length > 0 ? 'Pilih model dari daftar atau masukkan nama model manual.' : 'Nama model wajib diisi.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    onSave({ endpoint, apiKey, model, rememberKey: draft.rememberKey, useProxy: draft.useProxy }, testState)
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) onClose()
  }

  const showManual = mode === 'manual' || models.length === 0
  const selectValue = mode === 'list' ? draft.model : MANUAL_VALUE

  return (
    <dialog
      ref={dialogRef}
      className="dialog settings-dialog"
      aria-labelledby="settings-title"
      aria-describedby="settings-subtitle"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={handleBackdropClick}
    >
      <form className="settings-form" onSubmit={handleSubmit} noValidate>
        <header className="settings-head">
          <div>
            <h2 id="settings-title" className="dialog-title">
              Pengaturan API
            </h2>
            <p id="settings-subtitle" className="dialog-subtitle">
              Terhubung langsung dari browser ke penyedia API pilihan Anda.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Tutup pengaturan">
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <div className="settings-body">
          <div className="field">
            <label htmlFor="api-endpoint" className="field-label">
              API Endpoint
            </label>
            <input
              id="api-endpoint"
              className="input"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://api.openai.com/v1"
              value={draft.endpoint}
              onChange={(event) => handleEndpointChange(event.target.value)}
              aria-invalid={Boolean(errors.endpoint)}
              aria-describedby={errors.endpoint ? 'endpoint-error' : 'endpoint-hint'}
              autoFocus
            />
            {errors.endpoint ? (
              <p id="endpoint-error" className="field-error" role="alert">
                {errors.endpoint}
              </p>
            ) : (
              <p id="endpoint-hint" className="field-hint">
                Base URL OpenAI-compatible. Anda juga boleh menempelkan URL lengkap{' '}
                <code>/chat/completions</code>.
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor="api-key" className="field-label">
              API Key
            </label>
            <div className="input-with-action">
              <input
                id="api-key"
                className="input input--with-action"
                type={showKey ? 'text' : 'password'}
                placeholder="Masukkan API key Anda"
                value={draft.apiKey}
                onChange={(event) => handleKeyChange(event.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(errors.apiKey)}
                aria-describedby={errors.apiKey ? 'api-key-error' : 'api-key-hint'}
              />
              <button
                type="button"
                className="input-action"
                onClick={() => setShowKey((previous) => !previous)}
                aria-label={showKey ? 'Sembunyikan API key' : 'Tampilkan API key'}
                title={showKey ? 'Sembunyikan API key' : 'Tampilkan API key'}
                aria-pressed={showKey}
              >
                {showKey ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            {errors.apiKey ? (
              <p id="api-key-error" className="field-error" role="alert">
                {errors.apiKey}
              </p>
            ) : (
              <p id="api-key-hint" className="field-hint">
                {draft.useProxy
                  ? 'Diteruskan lewat fungsi /api/proxy di situs ini ke endpoint di atas. Kunci tidak disimpan di server.'
                  : 'Dikirim hanya ke endpoint di atas. Tidak pernah melewati server perantara.'}
              </p>
            )}
          </div>

          <button
            type="button"
            className="btn btn--secondary btn--full"
            onClick={() => void handleDetect()}
            disabled={isTesting}
          >
            {isTesting ? (
              <LoaderCircle size={17} className="spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={16} aria-hidden="true" />
            )}
            <span>{isTesting ? 'Menguji koneksi…' : 'Uji koneksi & muat model'}</span>
          </button>

          <div
            className={`notice notice--${noticeTone(testState.status)}`}
            role="status"
            aria-live="polite"
          >
            <NoticeIcon status={testState.status} />
            <p>{noticeMessage(testState)}</p>
          </div>

          <div className="field">
            <div className="field-label-row">
              <label htmlFor={showManual ? 'model-manual' : 'model-select'} className="field-label">
                {showManual && models.length > 0 ? 'Nama model manual' : 'Model'}
              </label>
              {models.length > 0 && !showManual && (
                <span className="field-meta">{models.length} tersedia</span>
              )}
            </div>

            {models.length > 0 && (
              <div className="select-wrap">
                <select
                  id="model-select"
                  className="input select"
                  value={selectValue}
                  onChange={(event) => {
                    const value = event.target.value
                    if (value === MANUAL_VALUE) {
                      setMode('manual')
                      return
                    }
                    setMode('list')
                    setDraft((previous) => ({ ...previous, model: value }))
                    setErrors((previous) => ({ ...previous, model: undefined }))
                  }}
                >
                  {!draft.model && mode === 'list' && (
                    <option value="" disabled>
                      Pilih model…
                    </option>
                  )}
                  {models.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                  <option value={MANUAL_VALUE}>Masukkan nama model manual…</option>
                </select>
                <ChevronDown size={17} className="select-icon" aria-hidden="true" />
              </div>
            )}

            {showManual && (
              <input
                id="model-manual"
                className="input"
                type="text"
                placeholder="mis. gpt-4o-mini"
                value={draft.model}
                onChange={(event) => {
                  setDraft((previous) => ({ ...previous, model: event.target.value }))
                  setErrors((previous) => ({ ...previous, model: undefined }))
                }}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={Boolean(errors.model)}
                aria-describedby={errors.model ? 'model-error' : 'model-hint'}
              />
            )}

            {errors.model ? (
              <p id="model-error" className="field-error" role="alert">
                {errors.model}
              </p>
            ) : (
              <p id="model-hint" className="field-hint">
                {models.length > 0
                  ? 'Pilih dari daftar hasil deteksi, atau ketik nama model sendiri.'
                  : 'Uji koneksi untuk memuat daftar model otomatis. Jika tidak didukung, ketik nama model manual.'}
              </p>
            )}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              className="checkbox"
              checked={draft.useProxy}
              onChange={(event) => {
                const checked = event.target.checked
                setDraft((previous) => ({ ...previous, useProxy: checked }))
                invalidateTest()
              }}
            />
            <span className="checkbox-copy">
              <span className="checkbox-title">Gunakan proxy untuk endpoint tanpa CORS</span>
              <span className="checkbox-hint">
                Untuk penyedia yang tidak mengirim header CORS. Permintaan dan API key diteruskan oleh
                fungsi serverless /api/proxy di situs ini ke host yang diizinkan
                (xrouter.rfnintern.biz.id); tidak ada yang disimpan atau dicatat.
              </span>
            </span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              className="checkbox"
              checked={draft.rememberKey}
              onChange={(event) => setDraft((previous) => ({ ...previous, rememberKey: event.target.checked }))}
            />
            <span className="checkbox-copy">
              <span className="checkbox-title">Simpan API key di perangkat ini</span>
              <span className="checkbox-hint">
                Nonaktif secara default. Tanpa centang, API key hanya bertahan selama sesi browser dan terhapus
                ketika tab ditutup.
              </span>
            </span>
          </label>
        </div>

        <footer className="settings-foot">
          <p className="settings-privacy">
            <LockKeyhole size={13} aria-hidden="true" />
            {draft.useProxy
              ? 'API key diteruskan lewat proxy situs ini ke endpoint tujuan.'
              : 'API key tidak pernah dikirim ke server lain.'}
          </p>
          <div className="settings-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Batal
            </button>
            <button type="submit" className="btn btn--primary" disabled={isTesting}>
              Simpan &amp; gunakan
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  )
}

function noticeTone(status: ConnectionState['status']): 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'connected') return 'success'
  if (status === 'unsupported') return 'warning'
  if (status === 'error') return 'error'
  return 'neutral'
}

function noticeMessage(state: ConnectionState): string {
  if (state.status === 'idle') {
    return 'Belum diuji. Klik Uji koneksi untuk memeriksa endpoint dan memuat daftar model.'
  }
  return state.message
}

function NoticeIcon({ status }: { status: ConnectionState['status'] }) {
  if (status === 'testing') return <LoaderCircle size={17} className="spin" aria-hidden="true" />
  if (status === 'connected') return <CheckCircle2 size={17} aria-hidden="true" />
  if (status === 'unsupported') return <AlertTriangle size={17} aria-hidden="true" />
  if (status === 'error') return <AlertCircle size={17} aria-hidden="true" />
  return <Info size={17} aria-hidden="true" />
}
