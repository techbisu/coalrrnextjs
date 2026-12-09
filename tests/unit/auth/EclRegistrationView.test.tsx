// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EclRegistrationView } from '@/app/register/ecl/EclRegistrationView'

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

// Mock next-intl translations
vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, varsOrFallback?: any, fallback?: string) => {
    if (typeof varsOrFallback === 'string') return varsOrFallback
    if (varsOrFallback?.defaultValue) return varsOrFallback.defaultValue
    if (fallback) return fallback
    return key
  },
}))

// Mock Captcha component
vi.mock('@/modules/captcha/components/Captcha', () => ({
  Captcha: ({ onVerified }: any) => (
    <div data-testid="mock-captcha">
      <button
        type="button"
        onClick={() => onVerified?.('test-captcha-id', 'test-captcha-solution')}
      >
        Simulate Captcha Success
      </button>
    </div>
  ),
}))

// Mock shadcn/ui Select to support deterministic testing in jsdom
vi.mock('@/shared/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: any) => (
    <div data-testid="mock-select-root">
      {React.Children.map(children, (child) =>
        React.isValidElement(child)
          ? React.cloneElement(child, { value, onValueChange } as any)
          : child
      )}
    </div>
  ),
  SelectTrigger: ({ children, className }: any) => (
    <button type="button" role="combobox" className={className} data-testid="select-trigger">
      {children}
    </button>
  ),
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children, value, onValueChange }: any) => (
    <select
      data-testid="designation-select"
      value={value || ''}
      onChange={(e) => onValueChange?.(e.target.value)}
    >
      <option value="">-- Select Official Designation --</option>
      {children}
    </select>
  ),
  SelectGroup: ({ children }: any) => <optgroup>{children}</optgroup>,
  SelectLabel: () => null,
  SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}))

// Mock AreaSelect & MineSelect to keep tests unit-focused and deterministic
vi.mock('@/shared/components/coalrr/selects', () => ({
  AreaSelect: ({ value, onChange, disabled, ignoreScope, placeholder }: any) => (
    <div data-testid="area-select-wrapper" data-ignore-scope={String(ignoreScope)}>
      <select
        data-testid="area-select"
        value={value || ''}
        disabled={disabled}
        onChange={(e) =>
          onChange?.(
            e.target.value,
            e.target.value
              ? { value: e.target.value, label: e.target.value === '4101' ? 'Sripur Area' : 'Selected Area' }
              : undefined
          )
        }
      >
        <option value="">{placeholder || 'Select Area...'}</option>
        <option value="4101">Sripur Area</option>
        <option value="4102">Sodepur Area</option>
      </select>
    </div>
  ),
  MineSelect: ({ value, onChange, disabled, areaCd, ignoreScope, placeholder }: any) => (
    <div data-testid="mine-select-wrapper" data-ignore-scope={String(ignoreScope)} data-area-cd={areaCd || ''}>
      <select
        data-testid="mine-select"
        value={value || ''}
        disabled={disabled || !areaCd}
        onChange={(e) =>
          onChange?.(
            e.target.value,
            e.target.value
              ? { value: e.target.value, label: e.target.value === '4103' ? 'Ningah Colliery' : 'Selected Mine' }
              : undefined
          )
        }
      >
        <option value="">{placeholder || 'Select Colliery / Mine...'}</option>
        <option value="4103">Ningah Colliery</option>
      </select>
    </div>
  ),
}))

// Mock InputOTP component to allow deterministic input events in jsdom
vi.mock('@/shared/components/ui/input-otp', () => ({
  InputOTP: ({ value, onChange, children }: any) => (
    <div data-testid="mock-input-otp-root">
      <input
        data-testid="mock-otp-input"
        value={value || ''}
        maxLength={6}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {children}
    </div>
  ),
  InputOTPGroup: ({ children }: any) => <div className="flex gap-1">{children}</div>,
  InputOTPSlot: ({ index }: any) => <div data-testid={`otp-slot-${index}`} />,
}))

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      {ui}
    </QueryClientProvider>
  )
}

describe('EclRegistrationView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Initial Step 1 Render', () => {
    it('renders Step 1 (Identity & Scope) by default with required inputs', () => {
      renderWithClient(<EclRegistrationView />)

      expect(screen.getByText('ECL Officer Self-Registration')).toBeDefined()
      expect(screen.getByPlaceholderText('e.g. Ramesh Kumar')).toBeDefined()
      expect(screen.getByPlaceholderText('e.g. ECL10482')).toBeDefined()
      expect(screen.getAllByText('-- Select Official Designation --').length).toBeGreaterThan(0)
    })

    it('confirms the bulky Inferred Scope Level card is NOT rendered', () => {
      renderWithClient(<EclRegistrationView />)

      expect(screen.queryByText(/Inferred Scope Level/i)).toBeNull()
      expect(screen.queryByText(/Area Level Scope \(Area Office Scope\)/i)).toBeNull()
      expect(screen.queryByText(/Unit Level Scope \(Mine \/ Colliery Operational Scope\)/i)).toBeNull()
    })
  })

  describe('Scope Inference & Cascading Master Selects', () => {
    it('renders both AreaSelect and MineSelect with ignoreScope for UNIT designation', async () => {
      renderWithClient(<EclRegistrationView />)

      const designationSelect = screen.getByTestId('designation-select')
      fireEvent.change(designationSelect, { target: { value: 'Surveyor' } })

      // AreaSelect and MineSelect should be visible
      const areaWrapper = screen.getByTestId('area-select-wrapper')
      const mineWrapper = screen.getByTestId('mine-select-wrapper')
      expect(areaWrapper).toBeDefined()
      expect(mineWrapper).toBeDefined()

      // Both should have ignoreScope=true
      expect(areaWrapper.getAttribute('data-ignore-scope')).toBe('true')
      expect(mineWrapper.getAttribute('data-ignore-scope')).toBe('true')

      // MineSelect should initially be disabled without an area selected
      const mineSelect = screen.getByTestId('mine-select') as HTMLSelectElement
      expect(mineSelect.disabled).toBe(true)

      // Select an area
      const areaSelect = screen.getByTestId('area-select')
      fireEvent.change(areaSelect, { target: { value: '4101' } })

      // MineSelect should receive areaCd and become enabled
      expect(mineWrapper.getAttribute('data-area-cd')).toBe('4101')
      expect(mineSelect.disabled).toBe(false)

      // Still no visual scope badge card
      expect(screen.queryByText(/Inferred Scope Level/i)).toBeNull()
    })

    it('renders only AreaSelect for AREA designation and no MineSelect', async () => {
      renderWithClient(<EclRegistrationView />)

      const designationSelect = screen.getByTestId('designation-select')
      fireEvent.change(designationSelect, { target: { value: 'Area Land Officer' } })

      // AreaSelect should be visible with ignoreScope
      const areaWrapper = screen.getByTestId('area-select-wrapper')
      expect(areaWrapper).toBeDefined()
      expect(areaWrapper.getAttribute('data-ignore-scope')).toBe('true')

      // MineSelect should NOT be in the DOM
      expect(screen.queryByTestId('mine-select-wrapper')).toBeNull()

      // No bulky Inferred Scope card
      expect(screen.queryByText(/Inferred Scope Level/i)).toBeNull()
    })

    it('renders Corporate HQ notice and neither AreaSelect nor MineSelect for HQ designation', async () => {
      renderWithClient(<EclRegistrationView />)

      const designationSelect = screen.getByTestId('designation-select')
      fireEvent.change(designationSelect, { target: { value: 'Land Officer (L&RE)' } })

      // Corporate HQ notice should appear
      expect(
        screen.getByText(/Corporate Headquarters \(L&RE Department, Sanctoria\)/i)
      ).toBeDefined()
      expect(
        screen.getByText(/Area & Colliery are not applicable for Corporate HQ level officers/i)
      ).toBeDefined()

      // Neither AreaSelect nor MineSelect should be in the DOM
      expect(screen.queryByTestId('area-select-wrapper')).toBeNull()
      expect(screen.queryByTestId('mine-select-wrapper')).toBeNull()

      // No bulky Inferred Scope card
      expect(screen.queryByText(/Inferred Scope Level/i)).toBeNull()
    })
  })

  describe('Embedded Mode vs Standalone Mode', () => {
    it('renders in embedded mode with Back to Login button and handles onBackToLogin callback', async () => {
      const handleBack = vi.fn()
      renderWithClient(<EclRegistrationView isEmbedded onBackToLogin={handleBack} />)

      const backButton = screen.getByRole('button', { name: /Back to Login/i })
      expect(backButton).toBeDefined()

      fireEvent.click(backButton)
      expect(handleBack).toHaveBeenCalledTimes(1)
    })

    it('does not render Back to Login button in standalone mode (isEmbedded=false)', async () => {
      renderWithClient(<EclRegistrationView />)
      expect(screen.queryByRole('button', { name: /Back to Login/i })).toBeNull()
      expect(screen.getByText(/Already registered\? Return to Login/i)).toBeDefined()
    })
  })

  describe('Form Validation & Step Navigation', () => {
    it('renders disabled Continue button when step 1 fields are empty', () => {
      renderWithClient(<EclRegistrationView />)
      const button = screen.getByRole('button', { name: /Continue to Contact Verification/i })
      expect(button).toBeDisabled()
    })

    it('enables Continue button and advances to Step 2 when step 1 is complete for HQ', async () => {
      renderWithClient(<EclRegistrationView />)

      // Fill name & employee id
      fireEvent.change(screen.getByPlaceholderText('e.g. Ramesh Kumar'), {
        target: { value: 'Anand Sharma' },
      })
      fireEvent.change(screen.getByPlaceholderText('e.g. ECL10482'), {
        target: { value: 'ECL99881' },
      })

      // Select HQ designation (no area/mine needed)
      fireEvent.change(screen.getByTestId('designation-select'), {
        target: { value: 'Land Officer (L&RE)' },
      })

      const continueButton = screen.getByRole('button', {
        name: /Continue to Contact Verification/i,
      })
      expect(continueButton).not.toBeDisabled()

      fireEvent.click(continueButton)

      // Step 2 header should now be visible
      await waitFor(() => {
        expect(screen.getByText('Dual Contact Verification (OTP)')).toBeDefined()
      })
    })

    it('confirms Assigned Scope text is completely removed from Step 4 review UI', async () => {
      global.fetch = vi.fn().mockImplementation(async (url: string) => {
        return {
          ok: true,
          json: async () => ({
            success: true,
            sessionId: 'test-session-id',
            token: 'test-verified-token',
          }),
        }
      }) as any

      renderWithClient(<EclRegistrationView />)

      // Step 1: Identity & HQ Designation
      fireEvent.change(screen.getByPlaceholderText('e.g. Ramesh Kumar'), {
        target: { value: 'Anand Sharma' },
      })
      fireEvent.change(screen.getByPlaceholderText('e.g. ECL10482'), {
        target: { value: 'ECL99881' },
      })
      fireEvent.change(screen.getByTestId('designation-select'), {
        target: { value: 'Land Officer (L&RE)' },
      })
      fireEvent.click(screen.getByRole('button', { name: /Continue to Contact Verification/i }))

      // Step 2: Email & Mobile OTP
      await waitFor(() => {
        expect(screen.getByPlaceholderText('officer@easterncoal.gov.in')).toBeDefined()
      })
      fireEvent.change(screen.getByPlaceholderText('officer@easterncoal.gov.in'), {
        target: { value: 'anand.sharma@easterncoal.gov.in' },
      })
      fireEvent.change(screen.getByPlaceholderText('9876543210'), {
        target: { value: '9876543210' },
      })

      // Solve Step 2 CAPTCHA & send/verify email OTP
      fireEvent.click(screen.getByText('Simulate Captcha Success'))
      const sendEmailBtn = screen.getAllByRole('button', { name: /Send OTP/i })[0]
      fireEvent.click(sendEmailBtn)
      await waitFor(() => {
        expect(screen.getByText(/Enter 6-digit Email Verification Code/i)).toBeDefined()
      })
      const emailOtpInput = screen.getAllByTestId('mock-otp-input')[0]
      fireEvent.change(emailOtpInput, { target: { value: '123456' } })
      const verifyEmailBtn = screen.getAllByRole('button', { name: /Verify Code/i })[0]
      fireEvent.click(verifyEmailBtn)

      // Solve refreshed Step 2 CAPTCHA & send/verify mobile OTP
      await waitFor(() => {
        expect(screen.getByText('Simulate Captcha Success')).toBeDefined()
      })
      fireEvent.click(screen.getByText('Simulate Captcha Success'))
      const sendMobileBtn = screen.getAllByRole('button', { name: /Send OTP/i })[0]
      fireEvent.click(sendMobileBtn)
      await waitFor(() => {
        expect(screen.getByText(/Enter 6-digit Mobile Verification Code/i)).toBeDefined()
      })
      const mobileOtpInput = screen.getAllByTestId('mock-otp-input')[0]
      fireEvent.change(mobileOtpInput, { target: { value: '654321' } })
      const verifyMobileBtn = screen.getAllByRole('button', { name: /Verify Code/i })[0]
      fireEvent.click(verifyMobileBtn)

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Continue to Credentials/i })).not.toBeDisabled()
      })
      fireEvent.click(screen.getByRole('button', { name: /Continue to Credentials/i }))

      // Step 3: Credentials
      await waitFor(() => {
        expect(screen.getByPlaceholderText('e.g. ramesh_k or rkumar104')).toBeDefined()
      })
      fireEvent.change(screen.getByPlaceholderText('e.g. ramesh_k or rkumar104'), {
        target: { value: 'anand.sharma' },
      })
      const passwordInputs = screen.getAllByPlaceholderText('••••••••••••')
      fireEvent.change(passwordInputs[0], { target: { value: 'Password@123' } })
      fireEvent.change(passwordInputs[1], { target: { value: 'Password@123' } })

      // Solve Captcha
      fireEvent.click(screen.getByText('Simulate Captcha Success'))

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Proceed to Review/i })).not.toBeDisabled()
      })
      fireEvent.click(screen.getByRole('button', { name: /Proceed to Review/i }))

      // Step 4: Review Registration Application
      await waitFor(() => {
        expect(screen.getByText('Review Registration Application')).toBeDefined()
      })

      // Verify Employee Name, Designation, Username are present
      expect(screen.getByText('Anand Sharma')).toBeDefined()
      expect(screen.getByText('ECL99881')).toBeDefined()
      expect(screen.getByText('Land Officer (L&RE)')).toBeDefined()

      // VERIFY Assigned Scope and all scope text is completely REMOVED
      expect(screen.queryByText(/Assigned Scope/i)).toBeNull()
      expect(screen.queryByText(/Unit Level Scope/i)).toBeNull()
      expect(screen.queryByText(/Area Level Scope/i)).toBeNull()
      expect(screen.queryByText(/Corporate HQ Scope/i)).toBeNull()
    })

    it('allows editing email and mobile after OTP is sent if entered incorrectly', async () => {
      global.fetch = vi.fn().mockImplementation(async (url: string) => {
        return {
          ok: true,
          json: async () => ({
            success: true,
            sessionId: 'test-session-id',
          }),
        }
      }) as any

      renderWithClient(<EclRegistrationView />)

      // Step 1: Identity & HQ Designation
      fireEvent.change(screen.getByPlaceholderText('e.g. Ramesh Kumar'), { target: { value: 'Anand Sharma' } })
      fireEvent.change(screen.getByPlaceholderText('e.g. ECL10482'), { target: { value: 'ECL99881' } })
      fireEvent.change(screen.getByTestId('designation-select'), { target: { value: 'Land Officer (L&RE)' } })
      fireEvent.click(screen.getByRole('button', { name: /Continue to Contact Verification/i }))

      // Enter typo email, solve Step 2 CAPTCHA, and send OTP
      const emailInput = screen.getByPlaceholderText('officer@easterncoal.gov.in')
      fireEvent.change(emailInput, { target: { value: 'wrong.email@easterncoal.gov.in' } })
      fireEvent.click(screen.getByText('Simulate Captcha Success'))
      fireEvent.click(screen.getAllByRole('button', { name: /Send OTP/i })[0])

      // OTP section appears
      await waitFor(() => {
        expect(screen.getByText(/Enter 6-digit Email Verification Code/i)).toBeDefined()
      })

      // Click "Edit Email" button
      const editEmailBtn = screen.getByRole('button', { name: /Edit Email/i })
      fireEvent.click(editEmailBtn)

      // OTP section closes, Send OTP button reappears, user can fix email
      await waitFor(() => {
        expect(screen.queryByText(/Enter 6-digit Email Verification Code/i)).toBeNull()
        expect(screen.getAllByRole('button', { name: /Send OTP/i })[0]).toBeDefined()
      })

      // Type corrected email
      fireEvent.change(emailInput, { target: { value: 'correct.officer@easterncoal.gov.in' } })
      expect((emailInput as HTMLInputElement).value).toBe('correct.officer@easterncoal.gov.in')
    })

    it('sends captcha_id and captcha_solution with Step 2 Send OTP and resets CAPTCHA proof after dispatch', async () => {
      const fetchMock = vi.fn().mockImplementation(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          sessionId: 'test-session-id',
          message: 'OTP sent successfully to your email.',
        }),
      }))
      global.fetch = fetchMock as any

      renderWithClient(<EclRegistrationView />)

      // Step 1 -> Step 2
      fireEvent.change(screen.getByPlaceholderText('e.g. Ramesh Kumar'), { target: { value: 'Anand Sharma' } })
      fireEvent.change(screen.getByPlaceholderText('e.g. ECL10482'), { target: { value: 'ECL99881' } })
      fireEvent.change(screen.getByTestId('designation-select'), { target: { value: 'Land Officer (L&RE)' } })
      fireEvent.click(screen.getByRole('button', { name: /Continue to Contact Verification/i }))

      const emailInput = screen.getByPlaceholderText('officer@easterncoal.gov.in')
      fireEvent.change(emailInput, { target: { value: 'anand.sharma@easterncoal.gov.in' } })

      // Send OTP is disabled until Step 2 CAPTCHA is solved
      const sendEmailBtn = screen.getAllByRole('button', { name: /Send OTP/i })[0]
      expect(sendEmailBtn).toBeDisabled()

      // Solve Step 2 CAPTCHA
      fireEvent.click(screen.getByText('Simulate Captcha Success'))
      expect(sendEmailBtn).not.toBeDisabled()

      // Send Email OTP
      fireEvent.click(sendEmailBtn)

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/auth/register/send-otp',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              contact: 'anand.sharma@easterncoal.gov.in',
              type: 'email',
              captcha_id: 'test-captcha-id',
              captcha_solution: 'test-captcha-solution',
            }),
          })
        )
      })

      // After Email OTP is dispatched, Mobile Send OTP remains disabled until refreshed CAPTCHA is solved
      fireEvent.change(screen.getByPlaceholderText('9876543210'), { target: { value: '9876543210' } })
      const sendMobileBtn = screen.getAllByRole('button', { name: /Send OTP/i })[0]
      expect(sendMobileBtn).toBeDisabled()

      fireEvent.click(screen.getByText('Simulate Captcha Success'))
      expect(sendMobileBtn).not.toBeDisabled()
    })
  })
})
