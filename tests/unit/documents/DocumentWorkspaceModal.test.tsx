import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  // Return a brand-new function on every render to mirror the real hook behavior
  useAppTranslation: () => (key: string, fallbackOrVars?: unknown, fallbackStr?: string) => {
    if (typeof fallbackStr === 'string') return fallbackStr
    if (typeof fallbackOrVars === 'string') return fallbackOrVars
    if (
      fallbackOrVars &&
      typeof fallbackOrVars === 'object' &&
      'defaultValue' in fallbackOrVars
    ) {
      return String((fallbackOrVars as { defaultValue: unknown }).defaultValue)
    }
    return key
  },
}))

vi.mock('@/modules/file-management/components/FilePreview', () => ({
  FilePreview: ({ file_id }: { file_id: string }) => (
    <div data-testid="mock-file-preview">{file_id}</div>
  ),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}))

function createQueryWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

describe('DocumentWorkspaceModal', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.useRealTimers()
  })

  it('does not fetch /api/document-engine/workspace when closed', () => {
    const fetchMock = vi.fn()
    global.fetch = fetchMock as unknown as typeof fetch

    render(
      <DocumentWorkspaceModal
        isOpen={false}
        onOpenChange={vi.fn()}
        templateCode="FORM_VII"
        businessId="app-1"
      />,
      { wrapper: createQueryWrapper() },
    )

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('calls POST /api/document-engine/workspace once and emits no React non-boolean attribute warnings', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        currentState: 'DRAFTING',
        instance: {
          id: 'inst-1',
          status: 'GENERATED',
          pdf_file_id: 'pdf-123',
          form_data: {},
          signature_data: [],
          form_submitted_at: '2026-12-07T00:00:00.000Z',
        },
        fields: [],
        signatures: [],
        userRoles: ['Surveyor'],
        userPermissions: ['document.view'],
        userName: 'Test Officer',
      }),
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const Wrapper = createQueryWrapper()
    const { rerender } = render(
      <Wrapper>
        <DocumentWorkspaceModal
          isOpen={true}
          onOpenChange={vi.fn()}
          templateCode="FORM_VII"
          businessId="app-1"
          extraData={{ mode: 'CBA' }}
        />
      </Wrapper>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('mock-file-preview')).toHaveTextContent('pdf-123')
    })

    // Re-render with a fresh inline extraData object of identical content
    rerender(
      <Wrapper>
        <DocumentWorkspaceModal
          isOpen={true}
          onOpenChange={vi.fn()}
          templateCode="FORM_VII"
          businessId="app-1"
          extraData={{ mode: 'CBA' }}
        />
      </Wrapper>,
    )

    await new Promise((r) => setTimeout(r, 50))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Header actions & full-screen dialog positioning should render cleanly
    expect(screen.getByText('Word (.docx)')).toBeInTheDocument()
    expect(screen.getByText('PDF')).toBeInTheDocument()
    expect(screen.getByText('Regenerate')).toBeInTheDocument()

    const dialogEl = document.querySelector('[data-slot="dialog-content"]')
    expect(dialogEl?.className).toContain('inset-0')
    expect(dialogEl?.className).not.toContain('top-[50%]')

    const nonBooleanWarnings = consoleErrorSpy.mock.calls.filter((args) =>
      args.some((arg) => String(arg).includes('non-boolean attribute')),
    )
    expect(nonBooleanWarnings).toHaveLength(0)
    consoleErrorSpy.mockRestore()
  })

  it('ignores AbortError without entering error state', async () => {
    const abortError = new DOMException('signal is aborted without reason', 'AbortError')
    const fetchMock = vi.fn().mockRejectedValue(abortError)
    global.fetch = fetchMock as unknown as typeof fetch

    render(
      <DocumentWorkspaceModal
        isOpen={true}
        onOpenChange={vi.fn()}
        templateCode="FORM_VII"
        businessId="app-1"
      />,
      { wrapper: createQueryWrapper() },
    )

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    expect(screen.queryByText('Workspace Error')).not.toBeInTheDocument()
    expect(screen.queryByText('signal is aborted without reason')).not.toBeInTheDocument()
  })

  it('polls GET status while QUEUED and stops once GENERATED', async () => {
    vi.useFakeTimers()

    const fetchMock = vi
      .fn()
      // Initial POST
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          currentState: 'DRAFTING',
          instance: {
            id: 'inst-queue-1',
            status: 'QUEUED',
            pdf_file_id: null,
            form_data: {},
            signature_data: [],
            form_submitted_at: null,
          },
          fields: [],
          signatures: [],
          userRoles: [],
          userPermissions: [],
          userName: 'Officer',
        }),
      })
      // Follow-up GET poll
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          instance: {
            id: 'inst-queue-1',
            status: 'GENERATED',
            pdf_file_id: 'pdf-ready-99',
            form_submitted_at: null,
            signature_data: [],
          },
        }),
      })

    global.fetch = fetchMock as unknown as typeof fetch

    render(
      <DocumentWorkspaceModal
        isOpen={true}
        onOpenChange={vi.fn()}
        templateCode="FORM_VII"
        businessId="app-1"
      />,
      { wrapper: createQueryWrapper() },
    )

    // Flush initial POST
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST')

    // Advance timer to trigger GET status poll
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300)
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      '/api/document-engine/workspace?document_instance_id=inst-queue-1&application_id=app-1',
    )
    expect(screen.getByTestId('mock-file-preview')).toHaveTextContent('pdf-ready-99')

    // Advancing further should NOT fire any additional requests
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('stops polling immediately when GET status returns HTTP 400 and does not fetch when templateCode or businessId is empty', async () => {
    vi.useFakeTimers()

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          currentState: 'DRAFTING',
          instance: {
            id: 'inst-400',
            status: 'QUEUED',
            pdf_file_id: null,
            form_data: {},
            signature_data: [],
            form_submitted_at: null,
          },
          fields: [],
          signatures: [],
          userRoles: [],
          userPermissions: [],
          userName: 'Officer',
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'validation.invalid_input' }),
      })

    global.fetch = fetchMock as unknown as typeof fetch

    const Wrapper = createQueryWrapper()
    const { rerender } = render(
      <Wrapper>
        <DocumentWorkspaceModal
          isOpen={true}
          onOpenChange={vi.fn()}
          templateCode=""
          businessId=""
        />
      </Wrapper>,
    )
    expect(fetchMock).not.toHaveBeenCalled()

    rerender(
      <Wrapper>
        <DocumentWorkspaceModal
          isOpen={true}
          onOpenChange={vi.fn()}
          templateCode="FORM_VII"
          businessId="app-1"
        />
      </Wrapper>,
    )

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1300)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByText('validation.invalid_input')).toBeInTheDocument()

    // No further retries after 400
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('enforces readOnly mode (prop and server isFrozen): locks mutations/auto-generate while preserving FilePreview and Word/PDF downloads', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        currentState: 'WEBSITE_PUBLICATION',
        isFrozen: true,
        freezeReason: '21-day website publication notice is active.',
        instance: {
          id: 'inst-ro-1',
          status: 'GENERATED',
          pdf_file_id: 'pdf-ro-1',
          isFrozen: true,
          freezeReason: '21-day website publication notice is active.',
          form_data: { Remarks: 'Initial text' },
          signature_data: [
            {
              role: 'form_xiv.sign.gm_lre',
              sig_permission: 'form_xiv.sign.gm_lre',
              userName: 'GM LRE',
              signatureText: 'GM LRE',
              signedAt: '2026-12-01T10:00:00.000Z',
            },
          ],
          form_submitted_at: null,
        },
        fields: [
          {
            id: 'f-1',
            field_key: 'Remarks',
            field_type: 'text',
            label: 'Remarks',
            is_required: false,
            display_order: 1,
          },
        ],
        signatures: [
          {
            id: 'sig-1',
            sig_permission: 'form_xiv.sign.gm_lre',
            role: 'form_xiv.sign.gm_lre',
            is_required: true,
            display_order: 1,
          },
          {
            id: 'sig-2',
            sig_permission: 'form_xiv.sign.hq_officer',
            role: 'form_xiv.sign.hq_officer',
            is_required: true,
            display_order: 2,
          },
        ],
        userRoles: ['GM_LRE'],
        userPermissions: ['*'],
        userName: 'GM LRE',
      }),
    })
    global.fetch = fetchMock as unknown as typeof fetch

    render(
      <DocumentWorkspaceModal
        isOpen={true}
        onOpenChange={vi.fn()}
        templateCode="FORM_XIV"
        businessId="app-ro-1"
        readOnly={true}
        readOnlyReason="Locked during 21-day publication freeze."
      />,
      { wrapper: createQueryWrapper() },
    )

    await waitFor(() => {
      expect(screen.getByTestId('mock-file-preview')).toHaveTextContent('pdf-ro-1')
    })

    // Lock banner visible
    const banner = screen.getByTestId('workspace-readonly-banner')
    expect(banner).toHaveTextContent('Locked during 21-day publication freeze.')

    // FilePreview + Word (.docx) + PDF downloads remain active
    expect(screen.getByRole('button', { name: /Word \(\.docx\)/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^PDF$/i })).toBeEnabled()

    // Generate / Regenerate / Sign buttons hidden
    expect(screen.queryByRole('button', { name: /Regenerate/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Generate Document/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Sign Document/i })).toBeNull()

    // Completed signature still shown; expand Additional Information to verify DynamicForm is locked
    expect(screen.getByText('Signed By:')).toBeInTheDocument()
    expect(screen.getByText('Submitted & Locked')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Additional Information/i }))
    expect(screen.getByText('Form Submitted & Locked')).toBeDisabled()

    // Only initial POST /api/document-engine/workspace fired (no auto-generate)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('activates readOnly automatically from server data.isFrozen even when readOnly prop is omitted and skips auto-generate', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        currentState: 'WEBSITE_PUBLICATION',
        isFrozen: true,
        freezeReason: 'Server freeze active',
        instance: {
          id: 'inst-srv-ro-1',
          status: 'DRAFT',
          pdf_file_id: null,
          generated_docx_path: null,
          form_data: {},
          signature_data: [],
          form_submitted_at: null,
        },
        fields: [],
        signatures: [],
        userRoles: ['GM_LRE'],
        userPermissions: ['*'],
        userName: 'GM LRE',
      }),
    })
    global.fetch = fetchMock as unknown as typeof fetch

    render(
      <DocumentWorkspaceModal
        isOpen={true}
        onOpenChange={vi.fn()}
        templateCode="FORM_XIV"
        businessId="app-srv-ro-1"
      />,
      { wrapper: createQueryWrapper() },
    )

    await waitFor(() => {
      expect(screen.getByTestId('workspace-readonly-banner')).toHaveTextContent(
        'Server freeze active',
      )
    })

    // Empty state must NOT show Generate Document and must NOT auto-POST /generate
    expect(screen.queryByRole('button', { name: /Generate Document/i })).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
