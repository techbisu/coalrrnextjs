import { NextResponse } from 'next/server';
import { LanguageService } from '@/localization/services/LanguageService';

// PUBLIC ROUTE: Intentionally public to provide supported UI languages for LanguageSwitcher in both login and dashboard layouts.
export async function GET() {
  try {
    const languages = await LanguageService.getSupportedLanguages();
    return NextResponse.json({ languages });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch languages' }, { status: 500 });
  }
}
