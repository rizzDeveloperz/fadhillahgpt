import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiConfig, ConnectionState } from '../types'
import { ApiError, describeError, fetchModels } from '../lib/api'
import { IDLE_CONNECTION, loadApiConfig, saveApiConfig, saveModelCache } from '../lib/storage'

export function useApiConfig() {
  const [config, setConfig] = useState<ApiConfig>(() => loadApiConfig())
  const [connection, setConnection] = useState<ConnectionState>(() =>
    config.endpoint && config.apiKey && config.model
      ? { status: 'testing', message: 'Menghubungkan…' }
      : IDLE_CONNECTION,
  )
  const autoTestRef = useRef<AbortController | null>(null)

  // Saat halaman dimuat ulang, verifikasi konfigurasi yang tersimpan agar indikator status akurat.
  useEffect(() => {
    if (!config.endpoint || !config.apiKey || !config.model) return

    const controller = new AbortController()
    autoTestRef.current = controller

    fetchModels(config.endpoint, config.apiKey, controller.signal, config.useProxy)
      .then((result) => {
        if (controller.signal.aborted) return
        saveModelCache(result.baseUrl, result.models)
        setConnection({
          status: 'connected',
          message: `Terhubung. ${result.models.length} model tersedia.`,
        })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = describeError(error, config.apiKey)
        const unsupported = error instanceof ApiError && (error.kind === 'not-found' || error.kind === 'empty')
        setConnection(
          unsupported
            ? { status: 'unsupported', message: `${message} Nama model manual tetap dapat digunakan.` }
            : { status: 'error', message },
        )
      })
      .finally(() => {
        if (autoTestRef.current === controller) autoTestRef.current = null
      })

    return () => {
      controller.abort()
      if (autoTestRef.current === controller) autoTestRef.current = null
    }
    // Hanya sekali saat mount; konfigurasi awal dibaca dari state awal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveConfig = useCallback((next: ApiConfig, nextConnection: ConnectionState) => {
    autoTestRef.current?.abort()
    autoTestRef.current = null
    saveApiConfig(next)
    setConfig(next)
    setConnection(nextConnection)
  }, [])

  return { config, connection, saveConfig, setConnection }
}
