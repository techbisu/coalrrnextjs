import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PublicationFreezeCountdownBanner } from '@/shared/components/coalrr/employment/PublicationFreezeCountdownBanner'
import { GenericWorkflowActionCenter } from '@/shared/components/coalrr/workflow/GenericWorkflowActionCenter'
import { MedicalBoardPanel } from '@/shared/components/coalrr/employment/MedicalBoardPanel'
import type { FreezeStatusDTO } from '@/core/workflow/repositories/IWorkflowFreezeRepository'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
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

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: '42', name: 'HQ Officer', roles: ['GM_LRE'], permissions: ['*'] },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: (role: string) => role === 'GM_LRE',
    hasAnyRole: (roles: string[]) => roles.includes('GM_LRE'),
    hasAllRoles: (roles: string[]) => roles.length === 1 && roles[0] === 'GM_LRE',
  }),
}))

vi.mock('@/core/authorization/hooks/usePermission', () => ({
  usePermission: () => ({
    hasPermission: () => true,
    hasAnyPermission: () => true,
    hasAllPermissions: () => true,
  }),
}))

vi.mock('@/shared/components/coalrr', () => ({
  SectionCard: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  ),
  DocumentUploader: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" data-testid="mock-doc-uploader" disabled={disabled}>
      Upload Certificate
    </button>
  ),
}))

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

describe('Phase 20 Plan 04 UI: PublicationFreezeCountdownBanner, ActionCenter Freeze & MedicalBoardPanel ReadOnly', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.useRealTimers()
  })

  describe('PublicationFreezeCountdownBanner', () => {
    it('renders live DDd HHh MMm SSs countdown and decrements on 1s timer tick', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
      const nowSec = Math.floor(Date.now() / 1000)
      const expiresAtTs = nowSec + 2 * 86400 + 3 * 3600 + 4 * 60 + 5 // 02d 03h 04m 05s

      const freezeStatus: FreezeStatusDTO = {
        isFrozen: true,
        freezeId: 'frz-1',
        freezeType: 'EMPLOYMENT_FROZEN',
        reason: '21-Day Website Publication Notice Active',
        createdAtTs: nowSec - 1000,
        expiresAtTs,
        remainingSeconds: expiresAtTs - nowSec,
        totalWindowDays: 21,
        windowElapsed: false,
      }

      render(
        <PublicationFreezeCountdownBanner
          applicationId="app-1"
          currentState="WEBSITE_PUBLICATION"
          freezeStatus={freezeStatus}
          formXivPdfFileId="file-xiv-pdf-1"
          onPreviewWorkspace={vi.fn()}
        />
      )

      const timer = screen.getByTestId('publication-countdown-timer')
      expect(timer.textContent).toContain('02d 03h 04m 05s')

      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(timer.textContent).toContain('02d 03h 04m 04s')
    })

    it('renders Preview Form-XIV Workspace and direct /api/files/[fileId]/download?format=pdf link when fileId exists', () => {
      const onPreview = vi.fn()
      const nowSec = Math.floor(Date.now() / 1000)
      const freezeStatus: FreezeStatusDTO = {
        isFrozen: true,
        freezeId: 'frz-2',
        freezeType: 'EMPLOYMENT_FROZEN',
        reason: 'Frozen',
        createdAtTs: nowSec,
        expiresAtTs: nowSec + 86400,
        remainingSeconds: 86400,
        totalWindowDays: 21,
        windowElapsed: false,
      }

      render(
        <PublicationFreezeCountdownBanner
          applicationId="app-1"
          currentState="WEBSITE_PUBLICATION"
          freezeStatus={freezeStatus}
          formXivPdfFileId="file/xiv-1"
          onPreviewWorkspace={onPreview}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Preview Form-XIV Workspace/i }))
      expect(onPreview).toHaveBeenCalledTimes(1)

      const downloadLink = screen.getByRole('link', {
        name: /Download Website Publication PDF \(Form-XIV\)/i,
      })
      expect(downloadLink.getAttribute('href')).toBe(
        '/api/files/file%2Fxiv-1/download?format=pdf'
      )
    })

    it('falls back to opening workspace when formXivPdfFileId is absent and shows completed state when window elapsed', () => {
      const onPreview = vi.fn()
      const nowSec = Math.floor(Date.now() / 1000)
      const freezeStatus: FreezeStatusDTO = {
        isFrozen: true,
        freezeId: 'frz-3',
        freezeType: 'EMPLOYMENT_FROZEN',
        reason: 'Window elapsed',
        createdAtTs: nowSec - 22 * 86400,
        expiresAtTs: nowSec - 60,
        remainingSeconds: 0,
        totalWindowDays: 21,
        windowElapsed: true,
      }

      render(
        <PublicationFreezeCountdownBanner
          applicationId="app-1"
          currentState="WEBSITE_PUBLICATION"
          freezeStatus={freezeStatus}
          formXivPdfFileId={null}
          onPreviewWorkspace={onPreview}
        />
      )

      expect(
        screen.getAllByText(/21-Day Statutory Window Completed — Ready for Sweep \/ Clearance/i)
          .length
      ).toBeGreaterThanOrEqual(1)

      expect(
        screen.queryByRole('link', { name: /Download Website Publication PDF/i })
      ).toBeNull()

      const fallbackBtn = screen.getByRole('button', {
        name: /Download Website Publication PDF \(Form-XIV\)/i,
      })
      fireEvent.click(fallbackBtn)
      expect(onPreview).toHaveBeenCalledTimes(1)
    })
  })

  describe('GenericWorkflowActionCenter freeze locks and Review visibility', () => {
    it('disables Forward, Return, Unclaim and hides Review when no REQUEST_REVIEW route exists and freeze is active', async () => {
      const nowSec = Math.floor(Date.now() / 1000)
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/header-summary')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                processId: 'proc-emp-1',
                currentState: {
                  stateCode: 'WEBSITE_PUBLICATION',
                  label: '21-Day Website Publication Notice',
                  phaseCategory: 'publish',
                  color: '',
                },
                holder: {
                  desks: ['GM_LRE'],
                  users: [{ id: 42, name: 'HQ Officer', role: 'GM_LRE' }],
                  vacantCount: 0,
                  since: '2026-12-01T00:00:00Z',
                  sinceTs: nowSec * 1000,
                },
                claim: {
                  isClaimed: true,
                  claimedBy: 42,
                  claimantName: 'HQ Officer',
                  canClaim: true,
                },
                freezeStatus: {
                  isFrozen: true,
                  freezeId: 'frz-10',
                  freezeType: 'EMPLOYMENT_FROZEN',
                  reason: 'Active 21-day notice period',
                  createdAtTs: nowSec,
                  expiresAtTs: nowSec + 10 * 86400,
                  remainingSeconds: 10 * 86400,
                  totalWindowDays: 21,
                  windowElapsed: false,
                },
              },
            }),
          })
        }
        if (url.includes('/spine/readiness')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ data: { isReady: false, gates: [] } }),
          })
        }
        if (url.includes('/spine/route')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                routes: [
                  { action: 'APPOINT', from: 'WEBSITE_PUBLICATION', to: 'APPOINTED' },
                  { action: 'RETURN', from: 'WEBSITE_PUBLICATION', to: 'HQ_SCREENING' },
                ],
              },
            }),
          })
        }
        return Promise.resolve({ ok: true, json: async () => ({}) })
      }) as unknown as typeof fetch

      render(
        <GenericWorkflowActionCenter
          entityType="employment_application"
          entityId="app-1"
        />,
        { wrapper: createWrapper() }
      )

      await waitFor(() => {
        expect(screen.getByTestId('workflow-freeze-lock-alert')).toBeInTheDocument()
      })

      expect(screen.getByText('Application Frozen — 21-Day Notice Active')).toBeInTheDocument()
      expect(screen.getByText('Active 21-day notice period')).toBeInTheDocument()

      expect(screen.getByRole('button', { name: /Forward to Next Stage/i })).toBeDisabled()
      expect(screen.getByRole('button', { name: /Return/i })).toBeDisabled()
      expect(screen.getByRole('button', { name: /Unclaim/i })).toBeDisabled()
      expect(screen.queryByRole('button', { name: /^Review$/i })).toBeNull()
    })

    it('disables Claim Desk and Recall / Re-Forward when unclaimed and frozen', async () => {
      const nowSec = Math.floor(Date.now() / 1000)
      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/header-summary')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                processId: 'proc-emp-2',
                currentState: {
                  stateCode: 'WEBSITE_PUBLICATION',
                  label: '21-Day Website Publication Notice',
                  phaseCategory: 'publish',
                  color: '',
                },
                holder: {
                  desks: ['GM_LRE'],
                  users: [],
                  vacantCount: 1,
                  since: '2026-12-01T00:00:00Z',
                  sinceTs: nowSec * 1000,
                },
                claim: {
                  isClaimed: false,
                  claimedBy: null,
                  canClaim: true,
                },
                previousAction: {
                  id: 'act-1',
                  action: 'PUBLISH_NOTICE',
                  fromState: 'HQ_SCREENING',
                  toState: 'WEBSITE_PUBLICATION',
                  actorId: 42,
                  createdAt: '2026-12-01T00:00:00Z',
                  createdAtTs: nowSec * 1000,
                  canRecallOrReforward: true,
                },
                freezeStatus: {
                  isFrozen: true,
                  freezeId: 'frz-11',
                  freezeType: 'EMPLOYMENT_FROZEN',
                  reason: 'Frozen notice',
                  createdAtTs: nowSec,
                  expiresAtTs: nowSec + 5 * 86400,
                  remainingSeconds: 5 * 86400,
                  totalWindowDays: 21,
                  windowElapsed: false,
                },
              },
            }),
          })
        }
        if (url.includes('/spine/readiness')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ data: { isReady: false, gates: [] } }),
          })
        }
        if (url.includes('/spine/route')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ data: { routes: [] } }),
          })
        }
        return Promise.resolve({ ok: true, json: async () => ({}) })
      }) as unknown as typeof fetch

      render(
        <GenericWorkflowActionCenter
          entityType="employment_application"
          entityId="app-2"
        />,
        { wrapper: createWrapper() }
      )

      await waitFor(() => {
        expect(screen.getByTestId('workflow-freeze-lock-alert')).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: /Claim Desk to Take Action/i })).toBeDisabled()
      expect(screen.getByRole('button', { name: /Recall \/ Re-Forward Proposal/i })).toBeDisabled()
    })
  })

  describe('MedicalBoardPanel readOnly mode', () => {
    it('renders lock banner and disables schedule/result/uploader controls when readOnly=true', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            medical_board: {
              hospital_name: 'ECL Central Hospital, Sanctoria',
              exam_date: '2026-12-10',
              reporting_time: '10:00',
              fitness_standard: 'A-1',
              medical_status: 'SCHEDULED',
            },
          },
        }),
      }) as unknown as typeof fetch

      render(
        <MedicalBoardPanel
          applicationId="app-1"
          currentState="WEBSITE_PUBLICATION"
          readOnly={true}
        />,
        { wrapper: createWrapper() }
      )

      await waitFor(() => {
        expect(screen.getByTestId('medical-board-readonly-banner')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Fit$/i })).toBeDisabled()
      })

      expect(screen.getByRole('button', { name: /^Unfit$/i })).toBeDisabled()
      expect(screen.getByRole('button', { name: /^Deferred$/i })).toBeDisabled()
      expect(screen.getByTestId('mock-doc-uploader')).toBeDisabled()
      expect(screen.queryByRole('button', { name: /Save Schedule/i })).toBeNull()
      expect(screen.queryByRole('button', { name: /Save Result Details/i })).toBeNull()
    })
  })
})
