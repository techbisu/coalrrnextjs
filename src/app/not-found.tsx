'use client'

import Link from 'next/link'

import { FileQuestion } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export default function NotFound() {
  const t = useAppTranslation('common')

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <FileQuestion className="h-12 w-12 text-muted-foreground" aria-hidden />
      <p className="text-4xl font-bold tracking-tight">404</p>
      <h1 className="text-xl font-semibold">{t('not_found_title', 'Page not found')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {t('not_found_desc', 'The page you are looking for does not exist or has been moved.')}
      </p>
      <Button asChild className="bg-brand text-brand-foreground hover:bg-brand/90">
        <Link href="/">{t('not_found_back_home', 'Back to home')}</Link>
      </Button>
    </div>
  )
}
