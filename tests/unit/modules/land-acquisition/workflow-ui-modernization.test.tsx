import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UnifiedRoutingActionDialog } from '@/shared/components/coalrr/workflow/UnifiedRoutingActionDialog'
import { ManualMilestonePanel, Milestone } from '@/shared/components/coalrr/ManualMilestonePanel'
import { ProposalWorkflowActionsBanner } from '@/modules/land-acquisition/components/sections/ProposalWorkflowActionsBanner'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, fallback?: string | any) =>
    typeof fallback === 'string' ? fallback : fallback?.defaultValue || _key,
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: '99', name: 'Current User', roles: ['Surveyor'] },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: (role: string) => role === 'Surveyor',
    hasAnyRole: (roles: string[]) => roles.includes('Surveyor'),
    hasAllRoles: (roles: string[]) => roles.length === 1 && roles[0] === 'Surveyor',
  }),
}))

vi.mock('@/core/authorization/hooks/usePermission', () => ({
  usePermission: () => ({
    hasPermission: () => true,
    hasAnyPermission: () => true,
    hasAllPermissions: () => true,
  }),
}))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

describe('UI/UX Modernization: Phase 8 Plan 04', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('UnifiedRoutingActionDialog', () => {
    it('surfaces actionable pre-flight readiness badges and operational candidate groups', async () => {
      const mockSpineData = {
        ok: true,
        data: {
          process: {
            id: 'proc-1',
            entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entityId: 'prop-1',
            flowCode: 'LAND_SCHEDULE_CBA',
            state: 'UnitSubmitted',
            claimedBy: 12,
          },
          currentState: {
            code: 'UnitSubmitted',
            label: 'Unit Submitted',
          },
          routes: [
            {
              action: 'FORWARD',
              from: 'UnitSubmitted',
              to: 'AreaVetting',
              targetStateLabel: 'Area Level Review',
              allowed: true,
            },
            {
              action: 'RETURN',
              from: 'UnitSubmitted',
              to: 'Drafting',
              targetStateLabel: 'Unit Initiation & Drafting',
              allowed: true,
            },
          ],
        },
      }

      const mockReadinessData = {
        ok: true,
        data: {
          processId: 'proc-1',
          flowCode: 'LAND_SCHEDULE_CBA',
          state: 'UnitSubmitted',
          isReady: true,
          gates: [
            { gate: 'plotsValidated', name: 'plotsValidated', passed: true },
            { gate: 'checklistComplete', name: 'checklistComplete', passed: true },
            { gate: 'documentsSigned', name: 'documentsSigned', passed: false, reason: 'Missing Surveyor signature' },
          ],
        },
      }

      const mockRoutePreviewData = {
        success: true,
        route: {
          desks: [
            {
              role: 'Colliery Manager',
              scope: { level: 'UNIT', mineCd: 'M01', areaCd: 'A01' },
              assignees: [{ userId: 101, name: 'Rajesh Sharma', email: 'rajesh@coal.in' }],
            },
            {
              role: 'Project Agent',
              scope: { level: 'UNIT', mineCd: 'M01', areaCd: 'A01' },
              assignees: [{ userId: 102, name: 'A. K. Singh', email: 'singh@coal.in' }],
            },
          ],
        },
      }

      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/workflow/spine/route')) {
          return Promise.resolve({ ok: true, json: async () => mockSpineData })
        }
        if (url.includes('/api/workflow/spine/readiness')) {
          return Promise.resolve({ ok: true, json: async () => mockReadinessData })
        }
        if (url.includes('/api/workflow/route-preview')) {
          return Promise.resolve({ ok: true, json: async () => mockRoutePreviewData })
        }
        if (url.includes('/api/proposals/prop-1/sections')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              data: {
                sections: [
                  { key: 'CALCULATION_SHEET', isComplete: true, errors: [] },
                  { key: 'RATES', isComplete: true, errors: [] },
                  { key: 'ADJACENT_MINES', isComplete: true, errors: [] },
                ],
                gate: { canForward: true, incompleteSectionNames: [] },
              },
            }),
          })
        }
        return Promise.resolve({ ok: false, json: async () => ({}) })
      })

      const Wrapper = createWrapper()
      const { unmount } = render(
        <UnifiedRoutingActionDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
          entityId="prop-1"
          defaultAction="FORWARD"
        />,
        { wrapper: Wrapper }
      )

      // 1. Verify pre-flight badges rendered
      await waitFor(() => {
        expect(screen.getByText('BR-9 Balanced (B + C ≡ T)')).toBeDefined()
        expect(screen.getByText('Mandatory Checklist Cleared')).toBeDefined()
        expect(screen.getByText('Missing Surveyor Signature on Form-XVI')).toBeDefined()
      })

      // 2. Verify role-wise signature tasks rendered
      expect(screen.getByText('Your Signatures')).toBeDefined()
      expect(screen.getByText('Peer Desk Status')).toBeDefined()
      expect(screen.getByText('Adjacent Colliery')).toBeDefined()

      // 3. Verify operational candidate dropdown groups
      await waitFor(() => {
        const option = screen.getByText(/Rajesh Sharma \(Colliery Manager\)/)
        expect(option).toBeDefined()
        const agentOption = screen.getByText(/A\. K\. Singh \(Project Agent\)/)
        expect(agentOption).toBeDefined()
      })

      // 4. Test selecting a user from the dropdown
      const select = screen.getByRole('combobox')
      fireEvent.change(select, { target: { value: '101' } })

      // Verify selected user pill appears
      await waitFor(() => {
        expect(screen.getByText('Rajesh Sharma')).toBeDefined()
      })

      unmount()
    })

    it('does not enter an infinite re-render loop or overwrite toState when user dropdown is selected', async () => {
      let routePreviewCalls = 0
      const mockSpineData = {
        ok: true,
        data: {
          process: {
            id: 'proc-loop-test',
            entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entityId: 'prop-loop',
            flowCode: 'LAND_SCHEDULE_CBA',
            state: 'Drafting',
            claimedBy: null,
          },
          currentState: { code: 'Drafting', label: 'Drafting' },
          routes: [
            {
              action: 'FORWARD',
              from: 'Drafting',
              to: 'UnitSubmitted',
              targetStateLabel: 'Unit Submission',
              allowed: true,
            },
            {
              action: 'RETURN',
              from: 'Drafting',
              to: 'Drafting',
              targetStateLabel: 'Prior Stage',
              allowed: true,
            },
          ],
        },
      }

      const mockRoutePreviewData = {
        success: true,
        route: {
          desks: [
            {
              role: 'Colliery Manager',
              scope: { level: 'UNIT', mineCd: 'M01', areaCd: 'A01' },
              assignees: [{ userId: 201, name: 'Sanjay Dutt', email: 'sanjay@coal.in' }],
            },
          ],
        },
      }

      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/workflow/spine/route')) {
          return Promise.resolve({ ok: true, json: async () => mockSpineData })
        }
        if (url.includes('/api/workflow/spine/readiness')) {
          return Promise.resolve({ ok: true, json: async () => ({ ok: true, data: { gates: [] } }) })
        }
        if (url.includes('/api/workflow/route-preview')) {
          routePreviewCalls++
          return Promise.resolve({ ok: true, json: async () => mockRoutePreviewData })
        }
        if (url.includes('/api/proposals/prop-loop/sections')) {
          return Promise.resolve({ ok: true, json: async () => ({ data: { sections: [], gate: { canForward: true } } }) })
        }
        return Promise.resolve({ ok: false, json: async () => ({}) })
      })

      const Wrapper = createWrapper()
      const { unmount } = render(
        <UnifiedRoutingActionDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
          entityId="prop-loop"
          defaultAction="FORWARD"
        />,
        { wrapper: Wrapper }
      )

      await waitFor(() => {
        expect(screen.getByText(/Sanjay Dutt \(Colliery Manager\)/)).toBeDefined()
      })

      const select = screen.getByRole('combobox') as HTMLSelectElement
      // Select user 201
      fireEvent.change(select, { target: { value: '201' } })

      // Verify Sanjay Dutt is displayed in selected pill
      await waitFor(() => {
        expect(screen.getByText('Sanjay Dutt')).toBeDefined()
      })

      // Select back to Unpinned
      fireEvent.change(select, { target: { value: '' } })

      // Verify unpinned
      await waitFor(() => {
        expect(screen.queryByText('Sanjay Dutt')).toBeNull()
      })

      // Route preview call count must remain minimal (not an infinite loop)
      expect(routePreviewCalls).toBeLessThanOrEqual(3)

      unmount()
    })
  })

  describe('ManualMilestonePanel', () => {
    it('renders 1-click dossier download, milestone lifecycle badges and IN_PROGRESS dispatch tracking', async () => {
      const mockMilestones: Milestone[] = [
        {
          id: 'ms-1',
          milestone_type: 'SEC_4_DISPATCH',
          authority: 'Ministry of Coal',
          reference_no: 'CIL/LA/2026/0491',
          milestone_date: '2026-03-01T00:00:00.000Z',
          outcome: 'IN_PROGRESS',
          remarks: 'Dispatched via special messenger',
          document_id: null,
          entry_ts: '2026-03-01T00:00:00.000Z',
          entry_by: 'officer-1',
          sent_at: '2026-03-01T00:00:00.000Z',
        },
        {
          id: 'ms-2',
          milestone_type: 'SEC_7_PUBLISHED',
          authority: 'Gazette of India',
          reference_no: 'S.O. 1824(E)',
          milestone_date: '2026-04-10T00:00:00.000Z',
          outcome: 'APPROVED',
          remarks: 'Published in Extraordinary Gazette',
          document_id: 'doc-uuid-88',
          entry_ts: '2026-04-10T00:00:00.000Z',
          entry_by: 'officer-1',
        },
      ]

      const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null)

      const Wrapper = createWrapper()
      render(
        <ManualMilestonePanel
          entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
          entityId="prop-1"
          milestones={mockMilestones}
          readOnly={false}
        />,
        { wrapper: Wrapper }
      )

      // 1. Verify 1-click Download Sealed Dossier Docket top button
      const topDossierBtn = screen.getByText('Download Sealed Dossier Docket')
      expect(topDossierBtn).toBeDefined()
      fireEvent.click(topDossierBtn)
      expect(windowOpenSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/milestones/dossier?entityType=acq_land_schedule&entityId=prop-1'),
        '_blank'
      )

      // 2. Verify lifecycle badges: IN_PROGRESS and COMPLETED
      expect(screen.getByText('IN_PROGRESS')).toBeDefined()
      expect(screen.getByText('COMPLETED')).toBeDefined()

      // 3. Verify IN_PROGRESS dispatch tracking memo display
      expect(screen.getByText('Dispatch In Progress')).toBeDefined()
      expect(screen.getByText('CIL/LA/2026/0491')).toBeDefined()
    })
  })

  describe('ProposalWorkflowActionsBanner', () => {
    it('renders canonical state, claimant info, readiness badge and 1-click workflow action triggers', async () => {
      const mockHeaderData = {
        data: {
          currentState: {
            stateCode: 'UnitSubmitted',
            label: 'Unit Level Verification',
            color: 'bg-amber-100 text-amber-800 border-amber-300',
          },
          holder: {
            desks: ['Colliery Manager'],
            users: [{ id: 101, name: 'Rajesh Sharma' }],
            vacantCount: 0,
            since: '2026-04-01T10:00:00Z',
          },
        },
      }

      const mockSectionData = {
        data: {
          gate: {
            canForward: true,
            incompleteSectionNames: [],
          },
        },
      }

      global.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/workflow-header')) {
          return Promise.resolve({ ok: true, json: async () => mockHeaderData })
        }
        if (url.includes('/sections')) {
          return Promise.resolve({ ok: true, json: async () => mockSectionData })
        }
        return Promise.resolve({ ok: false, json: async () => ({}) })
      })

      const Wrapper = createWrapper()
      render(
        <ProposalWorkflowActionsBanner
          schedule={{ id: 'prop-1', state: 'UnitSubmitted', schedule_code: 'PROP-01' }}
        />,
        { wrapper: Wrapper }
      )

      // 1. Verify state pill and desk claimant info
      await waitFor(() => {
        expect(screen.getByText('Unit Level Verification')).toBeDefined()
        expect(screen.getByText('Rajesh Sharma')).toBeDefined()
      })

      // 2. Verify readiness quick badge
      await waitFor(() => {
        expect(screen.getByText('Ready to Forward')).toBeDefined()
      })

      // 3. Verify 1-click action buttons
      expect(screen.getByText('Forward Proposal')).toBeDefined()
      expect(screen.getByText('Return')).toBeDefined()
      expect(screen.getByText('Request Review')).toBeDefined()
    })
  })
})

