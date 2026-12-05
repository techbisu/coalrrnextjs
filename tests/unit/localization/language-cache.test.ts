import { describe, it, expect, vi, beforeEach } from 'vitest';

const { idbGet, idbSet } = vi.hoisted(() => ({ idbGet: vi.fn(), idbSet: vi.fn() }));

vi.mock('@/core/master-lookup/cache/MasterIDBCache', () => ({
  MasterIDBCache: { get: idbGet, set: idbSet },
}));

import { loadLanguages } from '@/localization/services/LanguageCache';
import { DEFAULT_LANGUAGE, ensureDefaultLanguage } from '@/localization/locale.constants';

describe('loadLanguages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns cached languages without any network request', async () => {
    idbGet.mockResolvedValue({
      version: '1',
      cachedAt: Date.now(),
      options: [
        { value: 'en', label: 'English' },
        { value: 'hi', label: 'हिन्दी' },
      ],
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const languages = await loadLanguages();

    expect(languages).toEqual([
      { code: 'en', name: 'English', native_name: 'English' },
      { code: 'hi', name: 'हिन्दी', native_name: 'हिन्दी' },
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fetches and persists on a cache miss', async () => {
    idbGet.mockResolvedValue(null);
    const payload = {
      languages: [{ code: 'en', name: 'English', native_name: 'English' }],
    };
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
    vi.stubGlobal('fetch', fetchSpy);

    const languages = await loadLanguages();

    expect(fetchSpy).toHaveBeenCalledWith('/api/localization/languages');
    expect(idbSet).toHaveBeenCalled();
    expect(languages).toEqual(payload.languages);
  });

  it('rejects when the API responds with an error', async () => {
    idbGet.mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));

    await expect(loadLanguages()).rejects.toThrow(/500/);
  });
});

describe('ensureDefaultLanguage', () => {
  it('prepends English when the list is empty', () => {
    expect(ensureDefaultLanguage([])).toEqual([DEFAULT_LANGUAGE]);
  });

  it('leaves a list that already contains English untouched', () => {
    const list = [
      { code: 'en', name: 'English', native_name: 'English' },
      { code: 'hi', name: 'Hindi', native_name: 'हिन्दी' },
    ];
    expect(ensureDefaultLanguage(list)).toBe(list);
  });

  it('adds English when only other locales are returned', () => {
    const list = [{ code: 'bn', name: 'Bengali', native_name: 'বাংলা' }];
    expect(ensureDefaultLanguage(list).map((language) => language.code)).toEqual(['en', 'bn']);
  });
});
