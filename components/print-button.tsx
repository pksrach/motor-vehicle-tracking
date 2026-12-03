'use client'

import { LoaderCircle, Printer } from 'lucide-react'
import { useLingui } from '@lingui/react/macro'

async function shareOrDownloadPdf(blob: Blob, filename: string) {
  if (navigator.share && typeof File !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], filename, { type: 'application/pdf' })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] })
        return
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function PrintButton({
  standaloneExport,
  pdf,
  filename,
  preparing,
  onRetry,
  onExportError,
  onExportSuccess,
}: {
  standaloneExport: boolean
  pdf: Blob | null
  filename: string
  preparing: boolean
  onRetry: () => void
  onExportError: (error: unknown) => void
  onExportSuccess: () => void
}) {
  const { t } = useLingui()

  async function handleClick() {
    if (!standaloneExport) {
      window.print()
      return
    }
    if (!pdf) {
      onRetry()
      return
    }
    try {
      await shareOrDownloadPdf(pdf, filename)
      onExportSuccess()
    } catch (error) {
      onExportError(error)
    }
  }

  return (
    <button
      className="button primary"
      onClick={() => void handleClick()}
      disabled={standaloneExport && preparing}
      aria-busy={standaloneExport && preparing}
    >
      {preparing ? (
        <LoaderCircle className="print-export-spinner" size={16} />
      ) : (
        <Printer size={16} />
      )}{' '}
      {t`Print / Save PDF`}
    </button>
  )
}
