import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  getAllCitizenManuals,
  getCitizenManualBySlug,
  isValidManualSlug,
} from '@/modules/citizen/manuals/citizenManualData'
import { proxy as middleware } from '@/proxy'
import { authConfig } from '@/core/config/auth.config'
import CitizenLayout from '@/app/citizen/layout'
import CitizenManualIndexPage from '@/app/citizen/manual/page'
import CitizenManualApplicationPage, {
  generateMetadata,
} from '@/app/citizen/manual/[application]/page'
import * as citizenAuth from '@/lib/citizen-auth'
import * as nextNavigation from 'next/navigation'
import * as nextHeaders from 'next/headers'

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
  })),
}))

vi.mock('next/headers', () => ({
  headers: vi.fn(),
  cookies: vi.fn(),
}))

function createRequest(
  url: string,
  options?: {
    headers?: Record<string, string>
    cookies?: Record<string, string>
    method?: string
  }
): NextRequest {
  const reqUrl = new URL(url)
  const reqHeaders = new Headers(options?.headers || {})
  if (!reqHeaders.has('host')) {
    reqHeaders.set('host', reqUrl.host || 'localhost:3000')
  }
  const req = new NextRequest(reqUrl, {
    method: options?.method || 'GET',
    headers: reqHeaders,
  })
  if (options?.cookies) {
    for (const [name, val] of Object.entries(options.cookies)) {
      req.cookies.set(name, val)
    }
  }
  return req
}

describe('Citizen Portal Application-Wise User Manual (DEC-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Part 1: Comprehensive Statutory Data Coverage for all 5 Applications', () => {
    it('provides exactly 5 comprehensive statutory manuals', () => {
      const manuals = getAllCitizenManuals()
      expect(manuals).toHaveLength(5)

      const slugs = manuals.map((m) => m.slug)
      expect(slugs).toContain('form-i-claims')
      expect(slugs).toContain('employment-nomination')
      expect(slugs).toContain('paf-census')
      expect(slugs).toContain('compensation-tracking')
      expect(slugs).toContain('grievances-objections')
    })

    it('validates manual slugs with isValidManualSlug', () => {
      expect(isValidManualSlug('form-i-claims')).toBe(true)
      expect(isValidManualSlug('employment-nomination')).toBe(true)
      expect(isValidManualSlug('paf-census')).toBe(true)
      expect(isValidManualSlug('compensation-tracking')).toBe(true)
      expect(isValidManualSlug('grievances-objections')).toBe(true)
      expect(isValidManualSlug('invalid-slug')).toBe(false)
      expect(isValidManualSlug('internal-docs')).toBe(false)
    })

    it('form-i-claims: includes CBA Act 1957 backing, 4-step wizard, 21-day notice, and acknowledgment slip', () => {
      const manual = getCitizenManualBySlug('form-i-claims')
      expect(manual).toBeDefined()
      expect(manual!.statutoryRef).toContain('CBA')
      expect(manual!.statutoryRef).toContain('1957')

      const sectionsText = JSON.stringify(manual!.sections)
      // Statutory backing: Sections 4, 7, 9, 11
      expect(sectionsText).toContain('Section 4')
      expect(sectionsText).toContain('Section 9')
      expect(sectionsText).toContain('Section 11')

      // 4-Step Intake Wizard
      expect(sectionsText).toContain('Citizen Identity & KYC')
      expect(sectionsText).toContain('Plot Selection')
      expect(sectionsText).toContain('AES-256')
      expect(sectionsText).toContain('Mandatory Document')

      // 21-Day Transparency Window & Joint Measurement
      expect(sectionsText).toContain('21-Day Public Notice')
      expect(sectionsText).toContain('Joint Measurement')

      // Form-I Acknowledgment Slip
      expect(sectionsText).toContain('Form-I Acknowledgment Slip')
    })

    it('employment-nomination: includes CIL R&R Policy 2012, BR-1, BR-2, BR-10, BR-56, 8 gates, and medical exam', () => {
      const manual = getCitizenManualBySlug('employment-nomination')
      expect(manual).toBeDefined()
      expect(manual!.statutoryRef).toContain('CIL R&R Policy 2012')

      const sectionsText = JSON.stringify(manual!.sections)
      // Statutory rules
      expect(sectionsText).toContain('2.0000') // BR-10
      expect(sectionsText).toContain('BR-1') // One job per PAN
      expect(sectionsText).toContain('BR-2') // XOR Burn
      expect(sectionsText).toContain('BR-56') // Multi-Landowner Separate Form-A Deeds

      // Nominee eligibility & Form-V / Form-VI
      expect(sectionsText).toContain('Son')
      expect(sectionsText).toContain('Unmarried Daughter')
      expect(sectionsText).toContain('Form-V')
      expect(sectionsText).toContain('Form-VI')

      // 8-Gate Scrutiny & Category-I Medical Board
      expect(sectionsText).toContain('8-Gate')
      expect(sectionsText).toContain('Category-I Medical')
      expect(sectionsText).toContain('Appointment Order')
    })

    it('paf-census: includes Head of Family (HoF), family roster, structures, and CR-80 digital card', () => {
      const manual = getCitizenManualBySlug('paf-census')
      expect(manual).toBeDefined()

      const sectionsText = JSON.stringify(manual!.sections)
      expect(sectionsText).toContain('Head of Family')
      expect(sectionsText).toContain('Family Roster')
      expect(sectionsText).toContain('Plinth Area')
      expect(sectionsText).toContain('Resettlement')
      expect(sectionsText).toContain('CR-80 Digital PAF')
      expect(sectionsText).toContain('QR Code')
    })

    it('compensation-tracking: includes Section 11 CBA Act, Golden Invariant (B + C = T), and 4 stages', () => {
      const manual = getCitizenManualBySlug('compensation-tracking')
      expect(manual).toBeDefined()

      const sectionsText = JSON.stringify(manual!.sections)
      expect(sectionsText).toContain('Section 11')
      expect(sectionsText).toContain('100%') // 100% Solatium
      expect(sectionsText).toContain('12%') // 12% additional compensation
      expect(sectionsText).toContain('B + C') // Golden invariant
      expect(sectionsText).toContain('Direct Benefit Transfer')
      expect(sectionsText).toContain('Maker-Checker')
    })

    it('grievances-objections: includes Section 8 objections, Dispute Tribunal, SLAO, and CPGRAMS/Helpline', () => {
      const manual = getCitizenManualBySlug('grievances-objections')
      expect(manual).toBeDefined()

      const sectionsText = JSON.stringify(manual!.sections)
      expect(sectionsText).toContain('21-Day')
      expect(sectionsText).toContain('Section 8')
      expect(sectionsText).toContain('Tribunal')
      expect(sectionsText).toContain('SLAO')
      expect(sectionsText).toContain('CPGRAMS')
      expect(sectionsText).toContain('1800-345-6500')
    })
  })

  describe('Part 2: Strict Portal Separation (DEC-3) & Anti-Leakage', () => {
    it('never contains internal enterprise doc links (/docs) or internal developer ADR paths', () => {
      const allManuals = getAllCitizenManuals()
      const serialized = JSON.stringify(allManuals)

      // Must not link to internal developer docs
      expect(serialized).not.toContain('"/docs"')
      expect(serialized).not.toContain('"/docs/')
      expect(serialized).not.toContain('docs/usermanual')
      expect(serialized).not.toContain('docs/adr')
      expect(serialized).not.toContain('localhost:3000/docs')
    })

    it('exempts /citizen/manual from enterprise staff redirect in proxy.ts', () => {
      const req = createRequest('http://localhost:3000/citizen/manual', {
        cookies: {
          [authConfig.cookies.session]: 'emp-staff-session-xyz',
          [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
        },
      })
      const res = middleware(req)
      // Should NOT redirect staff to / when accessing public citizen manual
      expect(res.status).not.toBe(307)
      expect(res.headers.get('location')).toBeNull()
    })

    it('still strictly redirects enterprise staff accessing protected citizen dashboard /citizen to /', () => {
      const req = createRequest('http://localhost:3000/citizen', {
        cookies: {
          [authConfig.cookies.session]: 'emp-staff-session-xyz',
          [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
        },
      })
      const res = middleware(req)
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toBe('http://localhost:3000/')
    })

    it('allows public visitor without cookies to access /citizen/manual in proxy.ts', () => {
      const req = createRequest('http://localhost:3000/citizen/manual')
      const res = middleware(req)
      expect(res.status).not.toBe(307)
      expect(res.headers.get('location')).toBeNull()
    })
  })

  describe('Part 3: Citizen Layout Public Access & Server Pages', () => {
    it('CitizenLayout allows unauthenticated visitor to view /citizen/manual without redirect', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)
      vi.mocked(nextHeaders.headers).mockResolvedValue(
        new Headers({
          'x-pathname': '/citizen/manual',
        }) as any
      )

      const result = await CitizenLayout({
        children: 'Public Citizen Manual Content',
      })

      expect(nextNavigation.redirect).not.toHaveBeenCalled()
      expect(result).toBeDefined()
    })

    it('CitizenLayout redirects unauthenticated visitor visiting /citizen to /', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)
      vi.mocked(nextHeaders.headers).mockResolvedValue(
        new Headers({
          'x-pathname': '/citizen',
        }) as any
      )

      await CitizenLayout({
        children: 'Protected Citizen Content',
      })

      expect(nextNavigation.redirect).toHaveBeenCalledWith('/')
    })

    it('CitizenLayout renders with citizen profile info when citizen is logged in', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-123',
        full_name: 'Anil Hansda',
        pan_last4: '9876',
        kyc_status: 'VERIFIED',
      } as any)
      vi.mocked(nextHeaders.headers).mockResolvedValue(
        new Headers({
          'x-pathname': '/citizen/manual',
        }) as any
      )

      const result = await CitizenLayout({
        children: 'Authenticated Citizen Manual Content',
      })

      expect(nextNavigation.redirect).not.toHaveBeenCalled()
      expect(result).toBeDefined()
    })

    it('CitizenManualIndexPage renders successfully for both unauthenticated and authenticated sessions', async () => {
      // Unauthenticated
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)
      const unauthPage = await CitizenManualIndexPage()
      expect(unauthPage).toBeDefined()

      // Authenticated
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue({
        id: 'cit-123',
        full_name: 'Anil Hansda',
        pan_last4: '9876',
        kyc_status: 'VERIFIED',
      } as any)
      const authPage = await CitizenManualIndexPage()
      expect(authPage).toBeDefined()
    })

    it('CitizenManualApplicationPage renders valid application and generates correct metadata', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)

      const meta = await generateMetadata({
        params: Promise.resolve({ application: 'employment-nomination' }),
      })
      expect(meta.title).toContain('Employment Nomination')

      const page = await CitizenManualApplicationPage({
        params: Promise.resolve({ application: 'employment-nomination' }),
      })
      expect(page).toBeDefined()
      expect(nextNavigation.notFound).not.toHaveBeenCalled()
    })

    it('CitizenManualApplicationPage calls notFound for invalid application slugs', async () => {
      vi.mocked(citizenAuth.getCurrentCitizen).mockResolvedValue(null)

      await CitizenManualApplicationPage({
        params: Promise.resolve({ application: 'non-existent-app' }),
      })
      expect(nextNavigation.notFound).toHaveBeenCalled()
    })
  })
})
