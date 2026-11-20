import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { NomineeSubmissionSuccessDialog } from '@/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog'
import { toast } from 'sonner'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, defaultVal?: string) => defaultVal || key,
}))

describe('NomineeSubmissionSuccessDialog', () => {
  const mockApplication = {
    application_id: 'app-uuid-101',
    application_code: 'APP-EMP-2026-001',
    nominee_name: 'Rahul Soren',
    pooled_acreage: 2.45,
    project_name: 'Kottadih OCP',
    state: 'SUBMITTED',
    pool_id: 'pool-uuid-202',
  }

  const defaultProps = {
    open: true,
    onClose: vi.fn(),
    application: mockApplication,
    onProceedToUpload: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
    window.open = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders modal when open={true} with valid application data', () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    // Header & Badge
    expect(screen.getByText('Form-V Employment Application Submitted!')).toBeDefined()
    expect(screen.getByText('Coal India R&R Policy 2012 §164.04 (Form-V & Form-VI Intake)')).toBeDefined()

    // Application details
    expect(screen.getByText('APP-EMP-2026-001')).toBeDefined()
    expect(screen.getByText('Rahul Soren')).toBeDefined()
    expect(screen.getByText('Kottadih OCP')).toBeDefined()
    expect(screen.getByText('2.4500 Acres')).toBeDefined()
    expect(screen.getByText('SUBMITTED')).toBeDefined()
  })

  it('does not render modal when open={false} or application={null}', () => {
    const { container: closedContainer } = render(
      <NomineeSubmissionSuccessDialog {...defaultProps} open={false} />
    )
    expect(screen.queryByText('APP-EMP-2026-001')).toBeNull()

    const { container: nullContainer } = render(
      <NomineeSubmissionSuccessDialog {...defaultProps} application={null} />
    )
    expect(nullContainer.firstChild).toBeNull()
  })

  it('renders the 4-step statutory action guide in sequence', () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    expect(
      screen.getByText('4-Step Statutory Execution Guide (Mandatory Action Required)')
    ).toBeDefined()

    // Step 1: Download
    expect(screen.getByText('1. Download')).toBeDefined()
    expect(screen.getByText('Pre-filled Form-V & Form-VI (PDF via DocxEngine)')).toBeDefined()

    // Step 2: Print
    expect(screen.getByText('2. Print')).toBeDefined()
    expect(screen.getByText('Print on legal bond paper')).toBeDefined()

    // Step 3: Wet-Ink Sign
    expect(screen.getByText('3. Wet-Ink Sign')).toBeDefined()
    expect(
      screen.getByText('Candidate sign + 2 ECL witnesses (with UM & stamp)')
    ).toBeDefined()

    // Step 4: Upload
    expect(screen.getByText('4. Upload')).toBeDefined()
    expect(screen.getByText('Upload signed scans in Document Center')).toBeDefined()
  })

  it('clicking the copy code button writes the application code to clipboard and displays toast feedback', async () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    const copyBtn = screen.getByTitle('Copy Application Code')
    expect(copyBtn).toBeDefined()

    await act(async () => {
      fireEvent.click(copyBtn)
    })

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('APP-EMP-2026-001')
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Application Reference Code copied to clipboard!')
    })
  })

  it('clicking the copy code button falls back to toast.info when clipboard API rejects', async () => {
    const clipboardError = new Error('Clipboard denied')
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(clipboardError),
      },
    })

    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    const copyBtn = screen.getByTitle('Copy Application Code')

    await act(async () => {
      fireEvent.click(copyBtn)
    })

    await waitFor(() => {
      expect(toast.info).toHaveBeenCalledWith('APP-EMP-2026-001')
    })
  })

  it('clicking "Proceed to Statutory Document Center" triggers onProceedToUpload with the application object', () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    const proceedBtn = screen.getByText('Proceed to Statutory Document Center')
    fireEvent.click(proceedBtn)

    expect(defaultProps.onProceedToUpload).toHaveBeenCalledTimes(1)
    expect(defaultProps.onProceedToUpload).toHaveBeenCalledWith(mockApplication)
  })

  it('clicking "Go to Dashboard" triggers onClose callback', () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    const dashboardBtn = screen.getByText('Go to Dashboard (Upload Later)')
    fireEvent.click(dashboardBtn)

    expect(defaultProps.onClose).toHaveBeenCalledTimes(1)
  })

  it('clicking "Download Pre-filled Form-V (PDF)" calls window.open with /api/employment/documents/download-form-v?pool_id=...', () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    const downloadFormVBtn = screen.getByText('Download Pre-filled Form-V (PDF)')
    fireEvent.click(downloadFormVBtn)

    expect(window.open).toHaveBeenCalledWith(
      '/api/employment/documents/download-form-v?pool_id=pool-uuid-202',
      '_blank'
    )
  })

  it('clicking "Download Pre-filled Form-VI (PDF)" calls window.open with /api/employment/documents/download-form-vi?pool_id=...', () => {
    render(<NomineeSubmissionSuccessDialog {...defaultProps} />)

    const downloadFormVIBtn = screen.getByText('Download Pre-filled Form-VI (PDF)')
    fireEvent.click(downloadFormVIBtn)

    expect(window.open).toHaveBeenCalledWith(
      '/api/employment/documents/download-form-vi?pool_id=pool-uuid-202',
      '_blank'
    )
  })

  it('falls back to application_id when pool_id is missing for downloads', () => {
    const appWithoutPool = {
      ...mockApplication,
      pool_id: undefined,
    }

    render(<NomineeSubmissionSuccessDialog {...defaultProps} application={appWithoutPool} />)

    const downloadFormVBtn = screen.getByText('Download Pre-filled Form-V (PDF)')
    fireEvent.click(downloadFormVBtn)

    expect(window.open).toHaveBeenCalledWith(
      '/api/employment/documents/download-form-v?pool_id=app-uuid-101',
      '_blank'
    )
  })

  it('displays error toast when neither pool_id nor application_id is provided', () => {
    const appWithoutIds = {
      ...mockApplication,
      pool_id: undefined,
      application_id: '',
    }

    render(<NomineeSubmissionSuccessDialog {...defaultProps} application={appWithoutIds} />)

    const downloadFormVBtn = screen.getByText('Download Pre-filled Form-V (PDF)')
    fireEvent.click(downloadFormVBtn)

    expect(toast.error).toHaveBeenCalledWith('Cannot download: Missing pool or application ID')
    expect(window.open).not.toHaveBeenCalled()
  })
})
