import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { FilePreview } from '@/modules/file-management/components/FilePreview'
import { filePreviewConfig } from '@/core/config/file-preview.config'

describe('FilePreview', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      headers: new Headers(),
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps native PDF toolbar/scrollbar enabled (no #toolbar=0 fragment) and merges className with cn()', () => {
    const { container } = render(
      <FilePreview
        file_id="doc-1"
        mime_type="application/pdf"
        original_name="statutory-form.pdf"
        className="rounded-none"
      />,
    )

    const outer = container.firstElementChild as HTMLElement
    expect(outer.className).toContain('rounded-none')
    expect(outer.className).not.toContain('rounded-lg')
    expect(outer.className).toContain('bg-card')
    expect(outer.className).toContain('text-card-foreground')

    const iframe = document.querySelector('iframe')
    expect(iframe).not.toBeNull()
    const src = iframe?.getAttribute('src') ?? ''
    expect(src).toBe('/api/files/doc-1/download?preview=true&k=0')
    expect(src).not.toContain('#toolbar=0')
    expect(src).not.toContain('navpanes=0')
    expect(src).not.toContain('scrollbar=0')

    // Inner wrapper should not hardcode bg-white
    expect(iframe?.parentElement?.className).toContain('bg-card')
    expect(iframe?.parentElement?.className).not.toContain('bg-white')

    // Loading backdrop clears on iframe load
    expect(screen.getByTestId('file-preview-loading')).toBeInTheDocument()
    fireEvent.load(iframe!)
    expect(screen.queryByTestId('file-preview-loading')).not.toBeInTheDocument()
  })

  it('renders unsupported file fallback cleanly without state updates during render', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <FilePreview
        file_id="zip-1"
        mime_type="application/zip"
        original_name="archive.zip"
      />,
    )

    expect(screen.getByText('Preview is not available for this file type.')).toBeInTheDocument()
    expect(screen.queryByTestId('file-preview-loading')).not.toBeInTheDocument()
    expect(consoleErrorSpy).not.toHaveBeenCalled()
  })

  it('clears loading and shows Retry / Open in New Tab / Download fallback on iframe error', () => {
    render(
      <FilePreview
        file_id="doc-err"
        mime_type="application/pdf"
        original_name="broken.pdf"
      />,
    )

    const iframe = document.querySelector('iframe')
    expect(iframe).not.toBeNull()
    fireEvent.error(iframe!)

    expect(screen.queryByTestId('file-preview-loading')).not.toBeInTheDocument()
    expect(screen.getByText(/Unable to display the preview inline/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open in New Tab/i })).toHaveAttribute(
      'href',
      '/api/files/doc-err/download?preview=true&k=0',
    )
    expect(screen.getByRole('link', { name: /Download/i })).toHaveAttribute(
      'href',
      '/api/files/doc-err/download',
    )

    // Clicking Retry remounts iframe with incremented key
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }))
    const retriedIframe = document.querySelector('iframe')
    expect(retriedIframe).not.toBeNull()
    expect(retriedIframe?.getAttribute('src')).toBe('/api/files/doc-err/download?preview=true&k=1')
  })

  it('clears loading backdrop after fallback timeout for slow PDFs', () => {
    vi.useFakeTimers()

    render(
      <FilePreview
        file_id="doc-slow"
        mime_type="application/pdf"
        original_name="large.pdf"
      />,
    )

    expect(screen.getByTestId('file-preview-loading')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(filePreviewConfig.loadTimeoutMs)
    })

    expect(screen.queryByTestId('file-preview-loading')).not.toBeInTheDocument()
  })
})
