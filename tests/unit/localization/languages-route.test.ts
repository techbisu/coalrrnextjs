import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getSupportedLanguages } = vi.hoisted(() => ({ getSupportedLanguages: vi.fn() }));

vi.mock('@/localization/services/LanguageService', () => ({
  LanguageService: { getSupportedLanguages },
}));

import { GET } from '@/app/api/localization/languages/route';

describe('GET /api/localization/languages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns only the switcher fields with a public cache header', async () => {
    getSupportedLanguages.mockResolvedValue([
      { code: 'en', name: 'English', native_name: 'English' },
      { code: 'hi', name: 'Hindi', native_name: 'हिन्दी' },
    ]);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('public');
    expect(res.headers.get('Cache-Control')).toContain('stale-while-revalidate');
    await expect(res.json()).resolves.toEqual({
      languages: [
        { code: 'en', name: 'English', native_name: 'English' },
        { code: 'hi', name: 'Hindi', native_name: 'हिन्दी' },
      ],
    });
  });

  it('reports a 500 json error when the service fails', async () => {
    getSupportedLanguages.mockRejectedValue(new Error('db unavailable'));

    const res = await GET();

    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ error: 'Failed to fetch languages' });
  });
});
