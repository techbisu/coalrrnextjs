// @vitest-environment node
/**
 * POST /api/rnr-payrolls/[id]/publish — server-side statutory identity tests.
 *
 * Invariant (mirrors docs/payrolls.md for the M4 sibling module):
 *   `published_by` and `payroll_id` are captured from the authenticated
 *   session and the route param — the request body can NEVER supply them.
 *   Regression context: the body used to be spread AFTER the server values,
 *   letting clients spoof the statutory publication identity.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/rnr-payrolls/[id]/publish/route';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { Container, publishRnrAwardUseCase } from '@/infrastructure/di/Container';

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}));

vi.mock('@/infrastructure/di/Container', () => ({
  publishRnrAwardUseCase: {
    execute: vi.fn(),
  },
  Container: {
    auditService: {
      logCustomAction: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

const ROUTE_ID = '11111111-1111-4111-8111-111111111111';
const AUTH_USER = { id: 'USER_42', email: 'officer@coalrr.test' };

function postRoute(body: unknown, routeId: string = ROUTE_ID): Promise<Response> {
  const url = `http://localhost:3000/api/rnr-payrolls/${routeId}/publish`;
  const req = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return POST(req as never, { params: Promise.resolve({ id: routeId }) });
}

describe('POST /api/rnr-payrolls/[id]/publish — server-side identity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authorizeApi).mockResolvedValue({ success: true, user: AUTH_USER } as never);
    vi.mocked(publishRnrAwardUseCase.execute).mockResolvedValue({
      isSuccess: true,
      value: { rr_award_no: 'RNR/PRJ001/0001' },
    } as never);
  });

  it('ignores client-supplied published_by and payroll_id (spoof attempt)', async () => {
    const res = await postRoute({
      published_by: 'SPOOFED_ACTOR',
      payroll_id: '99999999-9999-4999-8999-999999999999',
      website_url: 'https://example.com/awards',
      newspaper_references: ['Times of India 2026-09-11'],
      village_pasting_confirmed: true,
    });

    expect(res.status).toBe(200);

    const executedWith = vi.mocked(publishRnrAwardUseCase.execute).mock.calls[0][0];
    expect(executedWith.published_by).toBe('USER_42');
    expect(executedWith.payroll_id).toBe(ROUTE_ID);
    expect(executedWith.published_by).not.toBe('SPOOFED_ACTOR');

    // Client-controlled fields still pass through and remain validated.
    expect(executedWith.website_url).toBe('https://example.com/awards');
    expect(executedWith.village_pasting_confirmed).toBe(true);

    // Audit trail is attributed to the session principal.
    expect(Container.auditService.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'USER_42' })
    );
  });

  it('uses the session principal when the body is absent (never "system")', async () => {
    const res = await postRoute(undefined);

    expect(res.status).toBe(200);

    const executedWith = vi.mocked(publishRnrAwardUseCase.execute).mock.calls[0][0];
    expect(executedWith.published_by).toBe('USER_42');
    expect(executedWith.payroll_id).toBe(ROUTE_ID);
    expect(executedWith.village_pasting_confirmed).toBe(false);
  });

  it('returns 400 and skips the use-case on schema violations', async () => {
    const res = await postRoute({ website_url: 'not-a-url' });

    expect(res.status).toBe(400);
    expect(publishRnrAwardUseCase.execute).not.toHaveBeenCalled();
    const payload = await res.json();
    expect(payload.error).toContain('Validation failed');
  });

  it('rejects unauthenticated callers before any business logic', async () => {
    vi.mocked(authorizeApi).mockResolvedValue({
      success: false,
      response: new Response(null, { status: 401 }),
    } as never);

    const res = await postRoute({ published_by: 'SPOOFED_ACTOR' });

    expect(res.status).toBe(401);
    expect(publishRnrAwardUseCase.execute).not.toHaveBeenCalled();
  });
});
