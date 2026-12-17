import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import {
  getAllCitizenManualDocs,
  getCitizenManualDocBySlug,
  searchCitizenManualDocs,
} from '@/lib/docs/citizenManualReader'
import {
  getAllCitizenManuals,
  getCitizenManualBySlug,
  isValidManualSlug,
} from '@/modules/citizen/manuals/citizenManualData'
import { proxy as middleware } from '@/proxy'
import { authConfig } from '@/core/config/auth.config'
import CitizenLayout from '@/app/citizen/layout'
import CitizenManualLayout from '@/app/citizen/manual/layout'
import CitizenManualHubPage from '@/app/citizen/manual/page'
import CitizenManualSlugPage, {
  generateMetadata,
} from '@/app/citizen/manual/[...slug]/page'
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
  usePathname: vi.fn(() => '/citizen/manual'),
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

describe('Citizen Portal Application-Wise User Manual (Markdown & UI/UX)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Part 1: Markdown Files & Comprehensive Practical Content in docs/citizen-manual/', () => {
    it('discovers all 6 practical step-by-step citizen manual markdown files', () => {
      const docs = getAllCitizenManualDocs()
      expect(docs.length).toBeGreaterThanOrEqual(6)

      const slugs = docs.map((d) => d.slugPath)
      expect(slugs.some((s) => s.includes('01-how-to-file-form-i-land-compensation-claim'))).toBe(true)
      expect(slugs.some((s) => s.includes('02-how-to-nominate-for-employment-form-a'))).toBe(true)
      expect(slugs.some((s) => s.includes('03-how-nominated-candidate-applies-for-employment-form-v'))).toBe(true)
      expect(slugs.some((s) => s.includes('04-how-to-check-compensation-award-and-dbt-payment'))).toBe(true)
      expect(slugs.some((s) => s.includes('05-how-to-participate-in-paf-census-and-get-card'))).toBe(true)
      expect(slugs.some((s) => s.includes('06-how-to-view-public-notices-and-file-objections'))).toBe(true)
    })

    it('resolves documentation via both filenames and short aliases', () => {
      const docDirect = getCitizenManualDocBySlug(['01-how-to-file-form-i-land-compensation-claim'])
      expect(docDirect).not.toBeNull()
      expect(docDirect!.meta.title).toContain('Form-I')

      const docAlias = getCitizenManualDocBySlug(['form-i-claims'])
      expect(docAlias).not.toBeNull()
      expect(docAlias!.meta.id).toBe(docDirect!.meta.id)

      const docNomination = getCitizenManualDocBySlug(['employment-nomination'])
      expect(docNomination).not.toBeNull()
      expect(docNomination!.meta.title).toContain('Form-A')

      const docCandidate = getCitizenManualDocBySlug(['candidate-employment'])
      expect(docCandidate).not.toBeNull()
      expect(docCandidate!.meta.title).toContain('Form-V')
    })

    it('Guide 1 (Form-I Claims): includes step-by-step wizard, document checklist table, and acknowledgment slip', () => {
      const doc = getCitizenManualDocBySlug(['01-how-to-file-form-i-land-compensation-claim'])
      expect(doc).not.toBeNull()
      const content = doc!.content

      // Statutory backing
      expect(content).toContain('Sections 4, 7, 9 & 11')
      expect(content).toContain('Coal Bearing Areas')

      // Required Document Uploads table
      expect(content).toContain('Record of Rights (RoR / Parcha / Khatian)')
      expect(content).toContain('Recent Passport Photograph')
      expect(content).toContain('PAN Card Copy')
      expect(content).toContain('Cancelled Cheque / Bank Passbook')

      // Practical Steps
      expect(content).toContain('Step 1: Login to the Citizen Portal')
      expect(content).toContain('Step 2: Access the Form-I Claim Wizard')
      expect(content).toContain('Plot Selection & Share Determination')
      expect(content).toContain('Monetary Compensation Package')
      expect(content).toContain('AES-256 Bank Account Linking')
      expect(content).toContain('Form-I Acknowledgment Slip')
      expect(content).toContain('21-Day Public Notice Transparency Window')
      expect(content).toContain('Joint Measurement Survey')
    })

    it('Guide 2 (Employment Nomination): includes 2.0000-acre pooling, PAN & Choose Once rules, separate Form-A per contributor, 2 witnesses, and 10 readiness checks', () => {
      const doc = getCitizenManualDocBySlug(['02-how-to-nominate-for-employment-form-a'])
      expect(doc).not.toBeNull()
      const content = doc!.content

      // Statutory backing & key plain-English rules
      expect(content).toContain('CIL R&R Policy 2012')
      expect(content).toContain('Minimum 2.0000 Acres Land Rule (Pooling Permitted)')
      expect(content).toContain('2.00-Acre Gate Met')
      expect(content).toContain('One Job Per Person (PAN Rule)')
      expect(content).toContain('Choose Once Rule (Employment OR Cash-in-Lieu)')

      // Eligible relationships
      expect(content).toContain('Biological son')
      expect(content).toContain('Biological unmarried daughter')
      expect(content).toContain('Legally Adopted Son / Daughter')

      // Separate Form-A per contributor, signed copy upload & witnesses
      expect(content).toContain('separate, personalized Form-A deed for each contributing landowner')
      expect(content).toContain('Upload Signed Copy')
      expect(content).toContain('Two independent local village / colliery witnesses')
      expect(content).toContain('Form-VI')

      // Downstream 10 readiness checks & GM (L&RE) appointment
      expect(content).toContain('The 10 Final Readiness Checks Before Appointment')
      expect(content).toContain('100% Signed Form-A Uploaded')
      expect(content).toContain('General Manager (L&RE)')
      expect(content).toContain('Appointment Order')
    })

    it('Guide 3 (Candidate Application): includes Form-V & Form-VI, Document Center 4 uploads, 21-day notice, Category A-1 medical, police verification, 10 readiness checks, and GM (L&RE) appointment', () => {
      const doc = getCitizenManualDocBySlug(['03-how-nominated-candidate-applies-for-employment-form-v'])
      expect(doc).not.toBeNull()
      const content = doc!.content

      // Pooling gate & Form-V / Form-VI application flow
      expect(content).toContain('2.0000 acres')
      expect(content).toContain('Start Application (Form-V & VI)')
      expect(content).toContain('Form-V (Candidate Bio-Data)')
      expect(content).toContain('Form-VI (Self-Declaration & Plots)')
      expect(content).toContain('two permanent ECL employee witnesses')

      // Document Center 4 upload slots & auto-submission
      expect(content).toContain('4 Upload Slots')
      expect(content).toContain('Age Proof (Matric/Class 10th)')
      expect(content).toContain('Land Loser Non-Employment Affidavit')
      expect(content).toContain('SIGNED_COPY_PENDING')
      expect(content).toContain('FORM_V_SUBMITTED')

      // 21-day notice, Category A-1 medical, police verification, 10 readiness checks & appointment
      expect(content).toContain('21-Day Public Website Notice')
      expect(content).toContain('Category A-1 Medical Examination')
      expect(content).toContain('ECL Central Hospital, Sanctoria')
      expect(content).toContain('Form-O Medical Fitness Certificate')
      expect(content).toContain('Police Verification')
      expect(content).toContain('The 10 Final Readiness Checks Before Appointment')
      expect(content).toContain('General Manager (L&RE)')
      expect(content).toContain('Download Official Appointment Order (PDF)')
      expect(content).toContain('Permanent Job Serial Code')
    })

    it('Guide 4 (Compensation Award): includes BMV, 100% Solatium, 12% Additional Comp, B+C=T invariant, and Maker-Checker bank update', () => {
      const doc = getCitizenManualDocBySlug(['04-how-to-check-compensation-award-and-dbt-payment'])
      expect(doc).not.toBeNull()
      const content = doc!.content

      // Award breakdown
      expect(content).toContain('Basic Market Value (BMV)')
      expect(content).toContain('100% of BMV')
      expect(content).toContain('12% per annum')
      expect(content).toContain('B + C') // Golden invariant
      expect(content).toContain('Direct Benefit Transfer (DBT)')
      expect(content).toContain('Maker-Checker Protocol')
      expect(content).toContain('Section 96 of the RFCTLARR Act 2013') // Tax exemption
    })

    it('Guide 5 (PAF Census): includes Head of Family, adult son units, structures, resettlement options, and CR-80 card', () => {
      const doc = getCitizenManualDocBySlug(['05-how-to-participate-in-paf-census-and-get-card'])
      expect(doc).not.toBeNull()
      const content = doc!.content

      expect(content).toContain('Head of Family (HoF)')
      expect(content).toContain('Adult Sons')
      expect(content).toContain('Joint Baseline Survey')
      expect(content).toContain('Pucca Residential House')
      expect(content).toContain('100 sq. meters')
      expect(content).toContain('12 Months Subsistence Allowance')
      expect(content).toContain('CR-80 Digital PAF Identity Card')
      expect(content).toContain('QR Code')
    })

    it('Guide 6 (Public Notices & Objections): includes Form-III 21 days, Grounds A-D, SLAO, Section 14/17, and CPGRAMS/Helpline', () => {
      const doc = getCitizenManualDocBySlug(['06-how-to-view-public-notices-and-file-objections'])
      expect(doc).not.toBeNull()
      const content = doc!.content

      expect(content).toContain('21 calendar days')
      expect(content).toContain('Ground A')
      expect(content).toContain('Ground B')
      expect(content).toContain('Ground C')
      expect(content).toContain('Ground D')
      expect(content).toContain('Special Land Acquisition Officer (SLAO)')
      expect(content).toContain('Section 14 & 17')
      expect(content).toContain('1800-345-6500')
      expect(content).toContain('Wednesday')
      expect(content).toContain('pgportal.gov.in')
    })
  })

  describe('Part 2: Strict Portal Separation (DEC-3) & Anti-Leakage', () => {
    it('ensures citizen manual files never leak internal developer doc links or internal employee paths', () => {
      const docs = getAllCitizenManualDocs()
      for (const doc of docs) {
        const detail = getCitizenManualDocBySlug(doc.slug)
        expect(detail).not.toBeNull()
        expect(detail!.content).not.toContain('"/docs"')
        expect(detail!.content).not.toContain('"/docs/')
        expect(detail!.content).not.toContain('docs/usermanual')
        expect(detail!.content).not.toContain('docs/adr')
        expect(detail!.content).not.toContain('localhost:3000/docs')
      }
    })

    it('exempts /citizen/manual from enterprise staff redirect in proxy.ts', () => {
      const req = createRequest('http://localhost:3000/citizen/manual', {
        cookies: {
          [authConfig.cookies.session]: 'emp-staff-session-xyz',
          [authConfig.cookies.sessionTimestamp]: Date.now().toString(),
        },
      })
      const res = middleware(req)
      expect(res.status).not.toBe(307)
      expect(res.headers.get('location')).toBeNull()
    })

    it('allows search across citizen manuals via searchCitizenManualDocs', () => {
      const results = searchCitizenManualDocs('solatium')
      expect(results.length).toBeGreaterThan(0)
      expect(results.some((r) => r.slugPath.includes('compensation'))).toBe(true)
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

    it('CitizenManualHubPage renders all available guides successfully', async () => {
      const hubPage = await CitizenManualHubPage()
      expect(hubPage).toBeDefined()
    })

    it('CitizenManualLayout renders canonical DocsLayoutClient with citizen config', async () => {
      const layout = await CitizenManualLayout({
        children: 'Manual Page Content',
      })
      expect(layout).toBeDefined()
      expect(layout.props.basePath).toBe('/citizen/manual')
      expect(layout.props.brandTitle).toBe('Citizen User Manual')
      expect(layout.props.homeHref).toBe('/citizen')
      expect(layout.props.allDocs.length).toBeGreaterThanOrEqual(6)
    })

    it('CitizenManualSlugPage renders valid document and generates correct metadata', async () => {
      const meta = await generateMetadata({
        params: Promise.resolve({ slug: ['01-how-to-file-form-i-land-compensation-claim'] }),
      })
      expect(meta.title).toContain('Form-I')

      const page = await CitizenManualSlugPage({
        params: Promise.resolve({ slug: ['01-how-to-file-form-i-land-compensation-claim'] }),
      })
      expect(page).toBeDefined()
      expect(nextNavigation.notFound).not.toHaveBeenCalled()
    })

    it('CitizenManualSlugPage calls notFound for invalid slugs', async () => {
      await CitizenManualSlugPage({
        params: Promise.resolve({ slug: ['completely-invalid-doc-slug'] }),
      })
      expect(nextNavigation.notFound).toHaveBeenCalled()
    })
  })
})
