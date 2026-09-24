import { MASTER_REGISTRY } from '@/core/config/master.config'
import { Database, ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { Button } from '@/shared/components/ui/button'
import { getTranslations } from 'next-intl/server'

export default async function MasterDataLandingPage() {
  const auth = await authorizeApi('project.view')
  if (auth.error) redirect('/')

  const t = await getTranslations('admin')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="outline" size="icon" asChild className="shrink-0">
          <Link href="/admin">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('master_data.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('master_data.desc')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {Object.entries(MASTER_REGISTRY).map(([key, config]) => (
          <Link href={`/admin/master-data/${key}`} key={key}>
            <div className="group rounded-xl border bg-card hover:border-brand-ring/50 hover:bg-brand-soft/50 transition-all cursor-pointer h-full">
              <div className="p-5 flex flex-col space-y-1.5">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-brand-soft rounded-lg text-brand-foreground-strong group-hover:scale-110 transition-transform">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold leading-none tracking-tight">{config.title}</h3>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground mt-3 line-clamp-2">{config.description}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
