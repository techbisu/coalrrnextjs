import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ForwardDialog } from '@/shared/components/coalrr/ForwardDialog'
import { ReturnDialog } from '@/shared/components/coalrr/ReturnDialog'
import { UnifiedRoutingActionDialog } from '@/shared/components/coalrr/workflow/UnifiedRoutingActionDialog'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, fallback?: string | Record<string, unknown>) =>
    typeof fallback === 'string'
      ? fallback
      : (fallback?.defaultValue as string | undefined) || _key,
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: '99', name: 'Current Officer', roles: ['AreaLandOfficer'] },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: (role: string) => role === 'AreaLandOfficer',
    hasAnyRole: (roles: string[]) => roles.includes('AreaLandOfficer'),
    hasAllRoles: (roles: string[]) => roles.length === 1 && roles[0] === 'AreaLandOfficer',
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
      queries: { retry: false },
    },
  })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

describe('Wave 3 Workflow Dialogs (ForwardDialog, ReturnDialog, UnifiedRoutingActionDialog)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('ForwardDialog', () => {
    it('resolves moduleCode dynamically, enforces BR-29 client validation, and posts FORWARD payload', async () => {
      const mockFetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url.includes('/api/workflow/route-preview/')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              route: {
                machineCode: MODULE_CODES.COMPENSATION_PAYROLL,
                targetState: 'AreaVetting',
                targetGroups: ['AreaLandOfficer'],
                scopeMode: 'AREA',
                desks: [
                  {
                    role: 'AreaLandOfficer',
                    scope: { level: 'AREA', areaCd: '4101', mineCd: null },
                    assignees: [
                      {
                        userId: 51,
                        name: 'Ramesh Verma',
                        email: 'ramesh@coal.in',
                        role: 'AreaLandOfficer',
                      },
                    ],
                    vacant: false,
                  },
                ],
                assignees: [
                  {
                    userId: 51,
                    name: 'Ramesh Verma',
                    email: 'ramesh@coal.in',
                    role: 'AreaLandOfficer',
                  },
                ],
                suggestions: [{ userId: 51, name: 'Ramesh Verma', role: 'AreaLandOfficer' }],
                warnings: [],
                isAuto: true,
              },
            }),
          })
        }
        if (url === '/api/workflow/transition' && init?.method === 'POST') {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, mode: 'suggest' }),
          })
        }
        return Promise.resolve({ ok: false, json: async () => ({ error: 'Unexpected call' }) })
      })
      global.fetch = mockFetch

      const onOpenChange = vi.fn()
      const onSuccess = vi.fn()

      render(
        <ForwardDialog
          open={true}
          onOpenChange={onOpenChange}
          entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
          entityId="pay-101"
          targetState="AreaVetting"
          onSuccess={onSuccess}
        />
      )

      // Resolves COMPENSATION_PAYROLL from entityType and fetches route preview
      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          `/api/workflow/route-preview/${MODULE_CODES.COMPENSATION_PAYROLL}/compensation_payroll/pay-101?transition=AreaVetting`
        )
      })

      await waitFor(() => {
        expect(screen.getByText('AreaLandOfficer')).toBeDefined()
        expect(screen.getByText('4101')).toBeDefined()
      })

      // Live character counter & disabled button before 20 chars
      expect(screen.getByText('0 / 20 characters minimum')).toBeDefined()
      const submitBtn = screen.getByRole('button', { name: /Confirm & Route/i })
      expect((submitBtn as HTMLButtonElement).disabled).toBe(true)

      const textarea = screen.getByLabelText(/Justification & Routing Remarks/i)
      fireEvent.change(textarea, { target: { value: 'Too short' } })

      expect(screen.getByText('9 / 20 characters minimum')).toBeDefined()
      expect(textarea.getAttribute('aria-invalid')).toBe('true')
      expect(textarea.getAttribute('aria-describedby')).toContain('comments-error')
      expect(screen.getByRole('alert').textContent).toContain('20')
      expect((submitBtn as HTMLButtonElement).disabled).toBe(true)

      // Enter >= 20 non-whitespace chars
      const validComment = 'Verified statutory compensation roll calculations and enclosures.'
      fireEvent.change(textarea, { target: { value: validComment } })

      expect(screen.getByText(`${validComment.length} / 20 characters minimum`)).toBeDefined()
      expect(textarea.getAttribute('aria-invalid')).toBe('false')
      expect(screen.queryByRole('alert')).toBeNull()

      // Switch to Suggest mode (top suggestion 51 should be pre-selected)
      fireEvent.click(screen.getByRole('button', { name: /Suggest/i }))
      const confirmForwardBtn = screen.getByRole('button', { name: /Confirm Forward/i })
      expect((confirmForwardBtn as HTMLButtonElement).disabled).toBe(false)

      fireEvent.click(confirmForwardBtn)

      await waitFor(() => {
        const postCall = mockFetch.mock.calls.find((c) => c[0] === '/api/workflow/transition')
        expect(postCall).toBeDefined()
        const body = JSON.parse(String(postCall?.[1]?.body))
        expect(body).toEqual({
          moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: 'pay-101',
          transition: 'AreaVetting',
          action: 'FORWARD',
          mode: 'suggest',
          assignees: [51],
          comments: validComment,
        })
        expect(onOpenChange).toHaveBeenCalledWith(false)
        expect(onSuccess).toHaveBeenCalledTimes(1)
      })
    })

    it('honors explicit moduleCode override when provided', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          route: {
            machineCode: MODULE_CODES.COMPENSATION_PAYROLL_DP,
            targetState: 'HqApproval',
            targetGroups: [],
            scopeMode: 'HQ',
            desks: [],
            assignees: [],
            suggestions: [],
            warnings: [],
            isAuto: true,
          },
        }),
      })
      global.fetch = mockFetch

      render(
        <ForwardDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
          moduleCode={MODULE_CODES.COMPENSATION_PAYROLL_DP}
          entityId="pay-dp-1"
          targetState="HqApproval"
        />
      )

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          `/api/workflow/route-preview/${MODULE_CODES.COMPENSATION_PAYROLL_DP}/compensation_payroll/pay-dp-1?transition=HqApproval`
        )
      })
    })
  })

  describe('ReturnDialog', () => {
    it('fetches return route preview with &intent=return, shows scope/vacant/Last Forwarder badges, and enforces BR-29', async () => {
      const mockFetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url.includes('/api/workflow/route-preview/')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              route: {
                machineCode: MODULE_CODES.LAND_SCHEDULE,
                targetState: 'Drafting',
                targetGroups: ['Surveyor', 'UnitOfficer'],
                scopeMode: 'UNIT',
                desks: [
                  {
                    role: 'Surveyor',
                    scope: { level: 'UNIT', areaCd: '4101', mineCd: '4103' },
                    assignees: [
                      {
                        userId: 17,
                        name: 'Suresh Kumar',
                        email: 'suresh@coal.in',
                        role: 'Surveyor',
                      },
                    ],
                    vacant: false,
                  },
                  {
                    role: 'UnitOfficer',
                    scope: { level: 'HQ', areaCd: null, mineCd: null },
                    assignees: [],
                    vacant: true,
                  },
                ],
                assignees: [
                  {
                    userId: 17,
                    name: 'Suresh Kumar',
                    email: 'suresh@coal.in',
                    role: 'Surveyor',
                  },
                ],
                suggestions: [{ userId: 17, name: 'Suresh Kumar', role: 'Surveyor' }],
                warnings: [],
                isAuto: true,
              },
            }),
          })
        }
        if (url === '/api/workflow/transition' && init?.method === 'POST') {
          return Promise.resolve({
            ok: true,
            json: async () => ({ success: true, mode: 'suggest' }),
          })
        }
        return Promise.resolve({ ok: false, json: async () => ({ error: 'Unexpected' }) })
      })
      global.fetch = mockFetch

      const onOpenChange = vi.fn()
      const onSuccess = vi.fn()

      render(
        <ReturnDialog
          open={true}
          onOpenChange={onOpenChange}
          entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
          entityId="prop-77"
          targetState="Drafting"
          canOverride={true}
          onSuccess={onSuccess}
        />
      )

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          `/api/workflow/route-preview/${MODULE_CODES.LAND_SCHEDULE}/acq_land_schedule/prop-77?transition=Drafting&intent=return`
        )
      })

      await waitFor(() => {
        expect(screen.getByText('4101 · 4103')).toBeDefined()
        expect(screen.getByText('HQ')).toBeDefined()
        expect(screen.getByText('WAITING_ON_ASSIGNEE')).toBeDefined()
        expect(screen.getByText('Suresh Kumar')).toBeDefined()
        expect(screen.getByText('Last Forwarder')).toBeDefined()
      })

      // BR-29 client validation
      const confirmBtn = screen.getByRole('button', { name: /Confirm Return/i })
      expect((confirmBtn as HTMLButtonElement).disabled).toBe(true)

      const textarea = screen.getByLabelText(/Return Reason & Correction Instructions/i)
      fireEvent.change(textarea, { target: { value: 'Missing sheet' } })
      expect(screen.getByText('13 / 20 characters minimum')).toBeDefined()
      expect(textarea.getAttribute('aria-invalid')).toBe('true')
      expect(screen.getByRole('alert').textContent).toContain('20')
      expect((confirmBtn as HTMLButtonElement).disabled).toBe(true)

      const validReason = 'Please attach signed Form-XVI and correct plot Khata numbers.'
      fireEvent.change(textarea, { target: { value: validReason } })
      expect(screen.getByText(`${validReason.length} / 20 characters minimum`)).toBeDefined()
      expect((confirmBtn as HTMLButtonElement).disabled).toBe(false)

      // Switch to Suggest mode — Last Forwarder (17) is pre-selected
      fireEvent.click(screen.getByRole('button', { name: /Suggest/i }))
      expect(screen.getAllByText('Last Forwarder').length).toBeGreaterThanOrEqual(1)

      fireEvent.click(confirmBtn)

      await waitFor(() => {
        const postCall = mockFetch.mock.calls.find((c) => c[0] === '/api/workflow/transition')
        expect(postCall).toBeDefined()
        const body = JSON.parse(String(postCall?.[1]?.body))
        expect(body).toEqual({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entityId: 'prop-77',
          transition: 'Drafting',
          action: 'RETURN',
          mode: 'suggest',
          assignees: [17],
          comments: validReason,
        })
        expect(onOpenChange).toHaveBeenCalledWith(false)
        expect(onSuccess).toHaveBeenCalledTimes(1)
      })
    })

    it('surfaces error when transition response fails (!res.ok or !(success || ok))', async () => {
      const mockFetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/workflow/route-preview/')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              route: {
                machineCode: MODULE_CODES.LAND_SCHEDULE,
                targetState: 'Drafting',
                targetGroups: [],
                scopeMode: 'UNIT',
                desks: [],
                assignees: [],
                suggestions: [],
                warnings: [],
                isAuto: true,
              },
            }),
          })
        }
        return Promise.resolve({
          ok: false,
          json: async () => ({ success: false, error: 'Return target stage blocked' }),
        })
      })
      global.fetch = mockFetch

      render(
        <ReturnDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
          entityId="prop-77"
          targetState="Drafting"
        />
      )

      const textarea = screen.getByLabelText(/Return Reason & Correction Instructions/i)
      fireEvent.change(textarea, {
        target: { value: 'Valid return reason explaining why corrections are needed.' },
      })

      fireEvent.click(screen.getByRole('button', { name: /Confirm Return/i }))

      await waitFor(() => {
        expect(screen.getByText('Return target stage blocked')).toBeDefined()
      })
    })
  })

  describe('UnifiedRoutingActionDialog', () => {
    it('resolves moduleCode with resolveModuleCodeForEntityType and passes &intent=return for RETURN previews', async () => {
      const mockFetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/workflow/spine/route')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              ok: true,
              data: {
                process: {
                  id: 'proc-ret-1',
                  entityType: CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
                  entityId: 'rnr-1',
                  flowCode: 'RNR_PAYROLL',
                  state: 'AreaVetting',
                  claimedBy: null,
                },
                currentState: { code: 'AreaVetting', label: 'Area Vetting' },
                routes: [
                  {
                    action: 'RETURN',
                    from: 'AreaVetting',
                    to: 'Drafting',
                    targetStateLabel: 'Drafting',
                    allowed: true,
                  },
                ],
              },
            }),
          })
        }
        if (url.includes('/api/workflow/spine/readiness')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ ok: true, data: { isReady: true, gates: [] } }),
          })
        }
        if (url.includes('/api/workflow/route-preview/')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              route: {
                desks: [],
                assignees: [],
                suggestions: [],
              },
            }),
          })
        }
        return Promise.resolve({ ok: false, json: async () => ({}) })
      })
      global.fetch = mockFetch

      const Wrapper = createWrapper()
      const { unmount } = render(
        <UnifiedRoutingActionDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
          entityId="rnr-1"
          defaultAction="RETURN"
          targetPhase="Drafting"
        />,
        { wrapper: Wrapper }
      )

      await waitFor(() => {
        const previewCalls = mockFetch.mock.calls
          .map((c) => String(c[0]))
          .filter((u) => u.includes('/api/workflow/route-preview/'))
        expect(
          previewCalls.some(
            (u) =>
              u ===
              `/api/workflow/route-preview/${MODULE_CODES.RNR_PAYROLL}/rnr_payroll/rnr-1?transition=Drafting&intent=return`
          )
        ).toBe(true)
      })

      unmount()
    })

    it('renders candidates for EMPLOYMENT_APP FORM_V_SUBMITTED -> ACCEPTED, hides REJECTED, and submits ACCEPT action', async () => {
      let submittedBody: any = null
      const mockFetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url.includes('/api/workflow/spine/route') && init?.method === 'POST') {
          submittedBody = JSON.parse(String(init.body))
          return Promise.resolve({
            ok: true,
            json: async () => ({ ok: true, data: { process: { id: '11111111-1111-4111-8111-111111111111', state: 'ACCEPTED' } } }),
          })
        }
        if (url.includes('/api/workflow/spine/route')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              ok: true,
              data: {
                process: {
                  id: '11111111-1111-4111-8111-111111111111',
                  entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
                  entityId: 'emp-1',
                  flowCode: MODULE_CODES.EMPLOYMENT_APP,
                  state: 'FORM_V_SUBMITTED',
                  claimedBy: null,
                },
                currentState: { code: 'FORM_V_SUBMITTED', label: 'Form-V Submitted' },
                routes: [
                  {
                    action: 'ACCEPT',
                    from: 'FORM_V_SUBMITTED',
                    to: 'ACCEPTED',
                    targetStateLabel: 'Accepted',
                    allowed: true,
                  },
                  {
                    action: 'REJECT',
                    from: 'FORM_V_SUBMITTED',
                    to: 'REJECTED',
                    targetStateLabel: 'Rejected',
                    allowed: true,
                  },
                ],
              },
            }),
          })
        }
        if (url.includes('/api/workflow/spine/readiness')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({ ok: true, data: { isReady: true, gates: [] } }),
          })
        }
        if (url.includes('/api/workflow/route-preview/')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              route: {
                desks: [
                  {
                    role: 'COLLIERY_MANAGER',
                    scope: { level: 'UNIT', areaCd: '4101', mineCd: '4103' },
                    scopeMode: 'SAME_TIER',
                    assignees: [
                      {
                        userId: 502,
                        name: 'Colliery Manager Emp',
                        email: 'cm@coalrr.gov.in',
                        role: 'COLLIERY_MANAGER',
                      },
                    ],
                    vacant: false,
                  },
                ],
                assignees: [
                  {
                    userId: 502,
                    name: 'Colliery Manager Emp',
                    email: 'cm@coalrr.gov.in',
                    role: 'COLLIERY_MANAGER',
                  },
                ],
                suggestions: [{ userId: 502, name: 'Colliery Manager Emp', role: 'COLLIERY_MANAGER' }],
              },
            }),
          })
        }
        return Promise.resolve({ ok: false, json: async () => ({}) })
      })
      global.fetch = mockFetch

      const Wrapper = createWrapper()
      const { unmount } = render(
        <UnifiedRoutingActionDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
          entityId="emp-1"
          defaultAction="FORWARD"
        />,
        { wrapper: Wrapper }
      )

      await waitFor(() => {
        expect(screen.getByText(/Colliery Manager Emp \(COLLIERY_MANAGER\)/)).toBeDefined()
        expect(screen.getByText('Accepted')).toBeDefined()
      })

      expect(screen.queryByText('REJECTED')).toBeNull()

      const select = screen.getByLabelText(/Designated Desk Recipient/i) as HTMLSelectElement
      fireEvent.change(select, { target: { value: '502' } })

      const textarea = screen.getByLabelText(/Statutory Action Comments/i)
      fireEvent.change(textarea, {
        target: { value: 'Form-V scrutiny verified and accepted for Colliery Manager verification.' },
      })

      const submitBtn = screen.getByRole('button', { name: /Confirm & Route/i })
      await waitFor(() => {
        expect((submitBtn as HTMLButtonElement).disabled).toBe(false)
      })
      fireEvent.click(submitBtn)

      await waitFor(() => {
        expect(submittedBody).not.toBeNull()
        expect(submittedBody.action).toBe('ACCEPT')
        expect(submittedBody.toState).toBe('ACCEPTED')
        expect(submittedBody.meta?.targetUserId).toBe(502)
      })

      unmount()
    })

    it('for PAF_FAMILY_CENSUS in PAF_FIELDSURVEY, excludes PAF_RETURN_TO_INTAKE from Forward targets and routes FORWARD to PAF_VERIFICATION', async () => {
      let submittedBody: any = null
      const mockFetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url.includes('/api/workflow/spine/route') && init?.method === 'POST') {
          submittedBody = JSON.parse(String(init.body))
          return Promise.resolve({
            ok: true,
            json: async () => ({
              ok: true,
              data: {
                process: {
                  id: '22222222-2222-4222-8222-222222222222',
                  state: submittedBody.toState,
                },
              },
            }),
          })
        }
        if (url.includes('/api/workflow/spine/route')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              ok: true,
              data: {
                process: {
                  id: '22222222-2222-4222-8222-222222222222',
                  entityType: CHECKABLE_ENTITY_TYPES.PAF_FAMILY,
                  entityId: 'paf-1',
                  flowCode: 'PAF_FAMILY_CENSUS',
                  state: 'PAF_FIELDSURVEY',
                  claimedBy: null,
                },
                currentState: { code: 'PAF_FIELDSURVEY', label: 'Field Survey Submitted' },
                routes: [
                  {
                    action: 'PAF_RETURN_TO_INTAKE',
                    from: 'PAF_FIELDSURVEY',
                    to: 'PAF_INTAKE',
                    targetStateLabel: 'PAF Intake',
                    allowed: true,
                    metadata: { label: 'Return Survey for Correction', variant: 'warning' },
                  },
                  {
                    action: 'RETURN',
                    from: 'PAF_FIELDSURVEY',
                    to: 'PAF_INTAKE',
                    targetStateLabel: 'PAF Intake',
                    allowed: true,
                    metadata: { label: 'Return Survey for Correction', variant: 'warning' },
                  },
                  {
                    action: 'PAF_FORWARD_VERIFICATION',
                    from: 'PAF_FIELDSURVEY',
                    to: 'PAF_VERIFICATION',
                    targetStateLabel: 'Area Officer Verification',
                    allowed: true,
                    metadata: {
                      label: 'Forward for Area Officer Statutory Verification',
                      variant: 'primary',
                    },
                  },
                  {
                    action: 'FORWARD',
                    from: 'PAF_FIELDSURVEY',
                    to: 'PAF_VERIFICATION',
                    targetStateLabel: 'Area Officer Verification',
                    allowed: true,
                    metadata: {
                      label: 'Forward for Area Officer Statutory Verification',
                      variant: 'primary',
                    },
                  },
                ],
              },
            }),
          })
        }
        if (url.includes('/api/workflow/spine/readiness')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              ok: true,
              data: { isReady: true, forwardTargetState: 'PAF_VERIFICATION', gates: [] },
            }),
          })
        }
        if (url.includes('/api/workflow/route-preview/')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              success: true,
              route: {
                desks: [
                  {
                    role: 'Area Land Officer',
                    scope: { level: 'AREA', areaCd: '4101', mineCd: null },
                    assignees: [
                      {
                        userId: 301,
                        name: 'Area Officer One',
                        email: 'alo@coalrr.gov.in',
                        role: 'Area Land Officer',
                      },
                    ],
                    vacant: false,
                  },
                ],
                assignees: [
                  {
                    userId: 301,
                    name: 'Area Officer One',
                    email: 'alo@coalrr.gov.in',
                    role: 'Area Land Officer',
                  },
                ],
                suggestions: [{ userId: 301, name: 'Area Officer One', role: 'Area Land Officer' }],
              },
            }),
          })
        }
        return Promise.resolve({ ok: false, json: async () => ({}) })
      })
      global.fetch = mockFetch

      const Wrapper = createWrapper()
      const { unmount } = render(
        <UnifiedRoutingActionDialog
          open={true}
          onOpenChange={vi.fn()}
          entityType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY}
          entityId="paf-1"
          defaultAction="FORWARD"
        />,
        { wrapper: Wrapper }
      )

      // Should auto-select PAF_VERIFICATION and NOT show PAF_INTAKE as a Forward target
      await waitFor(() => {
        expect(screen.getByText('Area Officer Verification')).toBeDefined()
        expect(screen.getByText('PAF_VERIFICATION')).toBeDefined()
      })
      expect(screen.queryByText('PAF_INTAKE')).toBeNull()

      await waitFor(() => {
        const previewCalls = mockFetch.mock.calls
          .map((c) => String(c[0]))
          .filter((u) => u.includes('/api/workflow/route-preview/'))
        expect(
          previewCalls.some(
            (u) =>
              u ===
              `/api/workflow/route-preview/${MODULE_CODES.PAF_CENSUS}/paf_family/paf-1?transition=PAF_VERIFICATION`
          )
        ).toBe(true)
      })

      const textarea = screen.getByLabelText(/Statutory Action Comments/i)
      fireEvent.change(textarea, {
        target: { value: 'Biometric & asset field survey verified and forwarded to Area Officer.' },
      })

      const submitBtn = screen.getByRole('button', { name: /Confirm & Route/i })
      await waitFor(() => {
        expect((submitBtn as HTMLButtonElement).disabled).toBe(false)
      })
      fireEvent.click(submitBtn)

      await waitFor(() => {
        expect(submittedBody).not.toBeNull()
        expect(submittedBody.action).toBe('FORWARD')
        expect(submittedBody.toState).toBe('PAF_VERIFICATION')
      })

      // Switching to Return should deduplicate PAF_INTAKE and allow Return submission
      fireEvent.click(screen.getByRole('button', { name: /^Return$/i }))
      await waitFor(() => {
        expect(screen.getAllByText('PAF_INTAKE')).toHaveLength(1)
      })

      fireEvent.click(screen.getByRole('button', { name: /Confirm Return/i }))
      await waitFor(() => {
        expect(submittedBody.action).toBe('RETURN')
        expect(submittedBody.toState).toBe('PAF_INTAKE')
      })

      unmount()
    })
  })
})
