import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/localization/services/LanguageCache', () => ({
  loadLanguages: vi.fn().mockRejectedValue(new Error('Failed to fetch')),
}));

import { LanguageSwitcher } from '@/localization/components/LanguageSwitcher';

function renderSwitcher() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <LanguageSwitcher compact />
    </QueryClientProvider>
  );
}

describe('LanguageSwitcher', () => {
  afterEach(() => {
    document.cookie = 'NEXT_LOCALE=;path=/;max-age=0';
  });

  it('renders the switcher when the languages request fails', async () => {
    renderSwitcher();

    expect(await screen.findByRole('combobox')).toBeDefined();
    expect(screen.getByRole('combobox').textContent).toContain('English');
  });

  it('falls back to the default locale when the saved locale is not in the options', async () => {
    document.cookie = 'NEXT_LOCALE=hi;path=/';

    renderSwitcher();

    const trigger = await screen.findByRole('combobox');
    expect(trigger.textContent).toContain('English');
    expect(trigger.textContent).not.toContain('language');
  });
});
