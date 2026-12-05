import { NextResponse } from 'next/server';
import { LanguageService } from '@/localization/services/LanguageService';

// PUBLIC ROUTE: Intentionally public to provide supported UI languages for LanguageSwitcher in both login and dashboard layouts.
// Supported languages are static config — cache the DB read for an hour and let
// browsers/CDNs reuse the response in between.
export const revalidate = 3600;

export async function GET() {
  try {
    const languages = await LanguageService.getSupportedLanguages();
    return NextResponse.json(
      { languages },
      {
        headers: {
          'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
        },
      }
    );
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch languages' }, { status: 500 });
  }
}
