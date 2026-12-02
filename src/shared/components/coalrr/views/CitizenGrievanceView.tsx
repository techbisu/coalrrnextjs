'use client'

import * as React from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  submitGrievanceSchema,
  SubmitGrievanceInput,
  GRIEVANCE_GROUNDS,
  GRIEVANCE_TIERS,
} from '@/shared/schemas/citizen-grievance.schema'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/shared/components/ui/tabs'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import {
  AlertCircle,
  FileText,
  Clock,
  CheckCircle2,
  Send,
  Loader2,
  XCircle,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react'

interface GrievanceItem {
  id: string
  grievance_code: string
  claim_id?: string | null
  form_i_claim_plot_id?: string | null
  description: string
  sla_due_at: string
  capa_status: string
  resolution_type?: string | null
  resolution_note?: string | null
  related_type?: string | null
  entry_ts?: string | null
}

export function CitizenGrievanceView() {
  const [activeTab, setActiveTab] = React.useState<'file' | 'track'>('file')
  const [grievances, setGrievances] = React.useState<GrievanceItem[]>([])
  const [loading, setLoading] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [withdrawingId, setWithdrawingId] = React.useState<string | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SubmitGrievanceInput>({
    resolver: zodResolver(submitGrievanceSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      grounds: 'BOUNDARY_DISPUTE',
      tier: 'COLLIERY',
      claim_id: '',
      form_i_claim_plot_id: '',
      description: '',
      document_url: '',
    },
  })

  const fetchGrievances = React.useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/citizen/grievances')
      if (res.ok) {
        const data = await res.json()
        setGrievances(Array.isArray(data) ? data : data.data || [])
      }
    } catch {
      toast.error('Failed to load existing grievances')
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    fetchGrievances()
  }, [fetchGrievances])

  const onSubmit = async (values: SubmitGrievanceInput) => {
    try {
      setSubmitting(true)
      const payload = {
        ...values,
        claim_id: values.claim_id?.trim() || null,
        form_i_claim_plot_id: values.form_i_claim_plot_id?.trim() || null,
        document_url: values.document_url?.trim() || null,
      }

      const res = await fetch('/api/citizen/grievances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit grievance')
      }

      toast.success(`Grievance ${data.grievance_code || 'filed'} successfully!`)
      reset()
      await fetchGrievances()
      setActiveTab('track')
    } catch (err: any) {
      toast.error(err.message || 'Submission error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleWithdraw = async (id: string) => {
    try {
      setWithdrawingId(id)
      const res = await fetch(`/api/citizen/grievances/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'WITHDRAW', reason: 'Withdrawn by applicant' }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to withdraw')
      }
      toast.success('Grievance withdrawn successfully')
      await fetchGrievances()
    } catch (err: any) {
      toast.error(err.message || 'Failed to withdraw grievance')
    } finally {
      setWithdrawingId(null)
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'OPEN':
        return <Badge variant="outline" className="border-warning-500 text-warning-700 bg-warning-50 dark:bg-warning-950/40">Open</Badge>
      case 'UNDER_REVIEW':
        return <Badge variant="outline" className="border-info-500 text-info-700 bg-info-50 dark:bg-info-950/40">Under Review</Badge>
      case 'ESCALATED':
        return <Badge variant="destructive">Escalated</Badge>
      case 'RESOLVED':
        return <Badge variant="outline" className="border-success-500 text-success-700 bg-success-50 dark:bg-success-950/40">Resolved</Badge>
      case 'WITHDRAWN':
        return <Badge variant="secondary">Withdrawn</Badge>
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <ShieldAlert className="h-6 w-6 text-success-600 dark:text-success-400" />
          Statutory Grievance & Objection Redressal
        </h1>
        <p className="text-sm text-muted-foreground">
          Submit and monitor formal disputes, boundary rectifications, and title claims across Colliery, Area, and Corporate HQ tiers.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="file" className="gap-2">
            <FileText className="h-4 w-4" />
            File an Objection
          </TabsTrigger>
          <TabsTrigger value="track" className="gap-2">
            <Clock className="h-4 w-4" />
            Track Grievances ({grievances.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="file">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">File an Objection / Grievance</CardTitle>
              <CardDescription>
                Statutory statutory dispute filings are bound by a 30-day escalation SLA. Ensure accurate details are provided.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="grounds">Grounds of Dispute *</Label>
                    <select
                      id="grounds"
                      {...register('grounds')}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-2xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {GRIEVANCE_GROUNDS.map((ground) => (
                        <option key={ground} value={ground}>
                          {ground.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    {errors.grounds && (
                      <p className="text-xs text-destructive">{errors.grounds.message}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tier">Initial Submission Tier *</Label>
                    <select
                      id="tier"
                      {...register('tier')}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-2xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {GRIEVANCE_TIERS.map((tier) => (
                        <option key={tier} value={tier}>
                          {tier}
                        </option>
                      ))}
                    </select>
                    {errors.tier && (
                      <p className="text-xs text-destructive">{errors.tier.message}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="claim_id">Associated Form-I Claim Reference (Optional)</Label>
                    <Input
                      id="claim_id"
                      placeholder="e.g. FORM1-2026-00001 or Claim ID"
                      {...register('claim_id')}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="form_i_claim_plot_id">Plot ID / Survey Schedule Ref (Optional)</Label>
                    <Input
                      id="form_i_claim_plot_id"
                      placeholder="e.g. PLOT-712"
                      {...register('form_i_claim_plot_id')}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Detailed Description of Grounds *</Label>
                  <Textarea
                    id="description"
                    rows={4}
                    placeholder="Describe the discrepancy, omission in publication, or title objection..."
                    {...register('description')}
                  />
                  {errors.description && (
                    <p className="text-xs text-destructive">{errors.description.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="document_url">Supporting Document URL / Reference</Label>
                  <Input
                    id="document_url"
                    placeholder="https://... or scanned document link"
                    {...register('document_url')}
                  />
                  {errors.document_url && (
                    <p className="text-xs text-destructive">{errors.document_url.message}</p>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={submitting} className="gap-2 bg-success-600 hover:bg-success-700 text-white">
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Submit Statutory Grievance
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="track">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Existing Grievances & Escalation Stepper</CardTitle>
              <CardDescription>
                Track active dispute reviews across Colliery Review &rarr; Area Redressal &rarr; HQ Review &rarr; Tribunal Referral.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : grievances.length === 0 ? (
                <div className="text-center p-8 border border-dashed rounded-lg">
                  <CheckCircle2 className="h-8 w-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                  <p className="text-sm text-muted-foreground">No grievances recorded for your citizen account.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {grievances.map((item) => (
                    <div
                      key={item.id}
                      className="border rounded-lg p-4 space-y-3 bg-card shadow-2xs hover:border-success-500/50 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{item.grievance_code}</span>
                          {getStatusBadge(item.capa_status)}
                          {item.related_type && (
                            <Badge variant="outline" className="text-xs">
                              {item.related_type.replace(/_/g, ' ')}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          SLA Due: {new Date(item.sla_due_at).toLocaleDateString()}
                        </div>
                      </div>

                      <p className="text-sm text-foreground/90 whitespace-pre-wrap">{item.description}</p>

                      {/* Escalation Stepper */}
                      <div className="pt-2 border-t">
                        <div className="text-xs font-semibold text-muted-foreground mb-2">Escalation Pathway:</div>
                        <div className="flex items-center gap-1 sm:gap-2 text-xs overflow-x-auto py-1">
                          <span className="px-2 py-0.5 rounded bg-success-100 text-success-800 dark:bg-success-950/60 dark:text-success-300 font-medium">
                            Colliery Review
                          </span>
                          <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className={cn(
                            'px-2 py-0.5 rounded font-medium',
                            item.capa_status === 'ESCALATED' || item.capa_status === 'RESOLVED'
                              ? 'bg-success-100 text-success-800 dark:bg-success-950/60 dark:text-success-300'
                              : 'bg-muted text-muted-foreground'
                          )}>
                            Area Redressal
                          </span>
                          <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className={cn(
                            'px-2 py-0.5 rounded font-medium',
                            item.capa_status === 'RESOLVED'
                              ? 'bg-success-100 text-success-800 dark:bg-success-950/60 dark:text-success-300'
                              : 'bg-muted text-muted-foreground'
                          )}>
                            HQ Review
                          </span>
                          <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground font-medium">
                            Tribunal Referral
                          </span>
                        </div>
                      </div>

                      {item.resolution_note && (
                        <Alert className="bg-muted/50 border-success-500/30">
                          <AlertCircle className="h-4 w-4 text-success-600 dark:text-success-400" />
                          <AlertDescription className="text-xs">
                            <span className="font-semibold">Resolution Remarks: </span>
                            {item.resolution_note}
                          </AlertDescription>
                        </Alert>
                      )}

                      {(item.capa_status === 'OPEN' || item.capa_status === 'UNDER_REVIEW') && (
                        <div className="flex justify-end pt-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={withdrawingId === item.id}
                            onClick={() => handleWithdraw(item.id)}
                            className="text-xs text-destructive hover:bg-destructive/10 border-destructive/30"
                          >
                            {withdrawingId === item.id ? (
                              <Loader2 className="h-3 w-3 animate-spin mr-1" />
                            ) : (
                              <XCircle className="h-3 w-3 mr-1" />
                            )}
                            Withdraw Grievance
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
