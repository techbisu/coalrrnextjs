import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/dashboard/route'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import * as Container from '@/infrastructure/di/Container'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  getSystemDashboardUseCase: {
    execute: vi.fn(),
  },
}))

describe('GET /api/dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 403 Forbidden when user lacks dashboard.view permission', async () => {
    const forbiddenResponse = new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    })

    vi.mocked(authorizeApi).mockResolvedValue({
      success: false,
      response: forbiddenResponse as any,
    })

    const req = new NextRequest('http://localhost:3000/api/dashboard')
    const res = await GET(req)

    expect(authorizeApi).toHaveBeenCalledWith('dashboard.view')
    expect(res.status).toBe(403)
  })

  it('returns 200 OK with dashboard data when user has dashboard.view permission', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: {
        id: '5',
        name: 'Unit Surveyor',
        roles: ['Surveyor', 'Unit Surveyor'],
        permissions: ['dashboard.view', 'project.view'],
      } as any,
    })

    vi.mocked(Container.getSystemDashboardUseCase.execute).mockResolvedValue({
      isFailure: false,
      value: {
        stats: { projectCount: 5, totalBudget: '1000' },
        projects: [],
      },
    } as any)

    const req = new NextRequest('http://localhost:3000/api/dashboard')
    const res = await GET(req)

    expect(authorizeApi).toHaveBeenCalledWith('dashboard.view')
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.stats.projectCount).toBe(5)
  })
})
