import * as React from 'react'
import { db } from '@/lib/db'
import { notFound } from 'next/navigation'
import { ShieldCheck, Calendar, MapPin, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ id: string }>
}

export default async function PublicFormIIINoticePage({ params }: Props) {
  const { id } = await params

  const claim = await db.form_i_claim.findFirst({
    where: {
      OR: [{ id }, { claim_code: id }],
    },
    include: {
      owner: true,
      citizen: true,
      form_i_claim_plot: true,
    },
  })

  if (!claim) {
    notFound()
  }

  const claimAny = claim as any
  const plots = claim.form_i_claim_plot || []
  const ownerName = claim.citizen?.full_name || claimAny.claimant_name || 'Landowner'
  const stateName = claim.status || 'Published'

  const publishedDate = claim.updt_ts ? new Date(claim.updt_ts).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN')

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header Branding */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-semibold tracking-wider uppercase">
            <ShieldCheck className="w-4 h-4" /> Statutory Public Notice (Form-III)
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Eastern Coalfields Limited
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Land Acquisition & Rehabilitation Management Portal &bull; Notice under Statutory Compliance
          </p>
        </div>

        {/* Notice Card */}
        <Card className="border-slate-200 dark:border-slate-800 shadow-md">
          <CardHeader className="bg-slate-100/60 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Claim Reference
                </span>
                <CardTitle className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {claim.claim_code || claim.id}
                </CardTitle>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20">
                  Status: {stateName}
                </Badge>
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20">
                  Verified QR Entry
                </Badge>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-6 space-y-6">
            {/* Notice Description */}
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200 text-sm leading-relaxed">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold mb-1">Notice of Public Objection Window (21 Days)</p>
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    This notice is published for public transparency. Any person having interest, co-ownership, mortgage, or dispute in respect of the land schedule detailed below may file an objection with the Area General Manager (ECL) within 21 days from the date of publication.
                  </p>
                </div>
              </div>
            </div>

            {/* Claimant & Land Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 font-medium">Claimant / Land Loser</span>
                <p className="text-base font-semibold text-slate-800 dark:text-slate-200 mt-1">{ownerName}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Father/Husband: {claim.citizen?.father_husband_name || claimAny.father_husband_name || 'N/A'}
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <span className="text-xs text-slate-500 font-medium">Published Date</span>
                <div className="flex items-center gap-2 mt-1">
                  <Calendar className="w-4 h-4 text-slate-400" />
                  <p className="text-base font-semibold text-slate-800 dark:text-slate-200">{publishedDate}</p>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  ECL Unit / Area: {claimAny.present_address || 'Asansol / Raniganj Field'}
                </p>
              </div>
            </div>

            {/* Land Schedule Table */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-500" /> Notified Land Schedule
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">Plot No.</th>
                      <th className="px-4 py-2.5">Khatian No.</th>
                      <th className="px-4 py-2.5 text-right">Claimed Share (Acres)</th>
                      <th className="px-4 py-2.5 text-center">Benefit Mode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {plots.map((p, idx) => (
                      <tr key={p.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="px-4 py-2.5 text-slate-500">{idx + 1}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {p.plot_no || 'Plot ' + (idx + 1)}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{p.khatian_no || 'N/A'}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800 dark:text-slate-200">
                          {p.own_share_acres != null ? Number(p.own_share_acres).toFixed(4) : '0.0000'}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {p.opted_monetary_in_lieu === true ? (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs">
                              Monetary Compensation
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs">
                              Land-for-Job (Nominee)
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Statutory Footer & Certification */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Digitally Certified by Eastern Coalfields Limited (ECL)</span>
              </div>
              <div>
                <span>Official Verification Reference: {claim.id}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
