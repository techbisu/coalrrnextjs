// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from '@/app/api/users/[id]/route';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { db } from '@/lib/db';

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    user_org_scope: {
      findMany: vi.fn(),
    },
    model_has_role: {
      findMany: vi.fn(),
    },
    area: {
      findFirst: vi.fn(),
    },
    mine: {
      findFirst: vi.fn(),
    },
  },
}));

describe('GET /api/users/[id] Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: { id: 'admin-1' } } as never);
  });

  it('should return user details with id when numId is valid', async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      user_id: 1,
      name: 'Test Officer',
      email: 'officer@example.com',
      mobile: '9876543210',
      designation: 'Nodal Officer',
      tenant_id: 'default-tenant',
      user_org_scopes: [],
    } as any);

    vi.mocked(db.user_org_scope.findMany).mockResolvedValue([
      {
        scope_level: 'AREA',
        area: { area_en: 'Sodepur', area_cd: 'A01' },
        mine: null,
        effective_to: null,
      },
    ] as any);

    vi.mocked(db.model_has_role.findMany).mockResolvedValue([
      {
        role: { name: 'nodal_officer', display_name: 'Nodal Officer' },
      },
    ] as any);

    const req = new Request('http://localhost:3000/api/users/1');
    const res = await GET(req as never, { params: Promise.resolve({ id: '1' }) });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.id).toBe(1);
    expect(json.name).toBe('Test Officer');
    expect(json.role_name).toBe('Nodal Officer');
    expect(json.area_name).toBe('Sodepur');
  });

  it('should return 404 when user is not found', async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue(null);

    const req = new Request('http://localhost:3000/api/users/999');
    const res = await GET(req as never, { params: Promise.resolve({ id: '999' }) });

    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error).toBe('User not found');
  });
});
