'use client'

import React from 'react'
import { Card, CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Bell, CheckCheck, Clock, ArrowLeft, ChevronRight, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'

interface CitizenNotification {
  id: string
  channel: string
  title: string
  message: string
  status: string
  priority: string
  created_at: string
  read_at: string | null
}

export default function CitizenNotificationsPage() {
  const t = useAppTranslation('citizen')
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['citizen_notifications'],
    queryFn: async () => {
      const res = await fetch('/api/citizen/notifications')
      if (!res.ok) throw new Error('Failed to fetch notifications')
      return res.json()
    },
  })

  const markReadMutation = useMutation({
    mutationFn: async ({ id, action }: { id?: string; action: string }) => {
      const res = await fetch('/api/citizen/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      })
      if (!res.ok) throw new Error('Failed to update notification')
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['citizen_notifications'] })
      queryClient.invalidateQueries({ queryKey: ['citizen_notifications_count'] })
    },
    onError: (err: any) => {
      toast.error(err.message || t('notifications.update_error', 'Error updating notification'))
    },
  })

  const notifications: CitizenNotification[] = data?.notifications || []
  const unreadCount: number = data?.unread_count || 0

  return (
    <div className="mx-auto max-w-7xl w-full px-4 py-6 sm:py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-muted-foreground" aria-label="Breadcrumb">
        <Link
          href="/citizen"
          className="hover:text-foreground transition-colors flex items-center gap-1 font-medium"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t('notifications.breadcrumb_home', 'Home')}</span>
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/70" />
        <span className="text-foreground font-semibold">
          {t('notifications.title', 'Notification Center')}
        </span>
      </nav>

      {/* Consistent Citizen Portal Hero Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-r from-card via-card to-muted/30 p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Bell className="h-3.5 w-3.5" />
                {t('notifications.badge', 'Citizen Alerts')}
              </span>
              {unreadCount > 0 && (
                <Badge className="bg-primary text-primary-foreground text-xs font-mono">
                  {unreadCount} {t('notifications.new_count', 'new')}
                </Badge>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {t('notifications.title', 'Notification Center')}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
              {t(
                'notifications.subtitle',
                'Statutory notice publications, title verification updates, and RTGS payment alerts'
              )}
            </p>
          </div>

          {unreadCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="text-xs h-9 gap-1.5 shrink-0 self-start sm:self-auto"
              onClick={() => markReadMutation.mutate({ action: 'mark_all_read' })}
              disabled={markReadMutation.isPending}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {t('notifications.mark_all_read', 'Mark All Read')}
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <Card className="border border-border/70 bg-card p-12 shadow-xs">
          <div className="flex flex-col items-center justify-center gap-2.5">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              {t('notifications.loading', 'Loading notifications…')}
            </p>
          </div>
        </Card>
      ) : notifications.length === 0 ? (
        <Card className="border border-dashed border-border/80 bg-card/60 p-10 text-center space-y-2.5 shadow-2xs">
          <div className="mx-auto rounded-2xl bg-muted p-3.5 w-fit text-muted-foreground">
            <Bell className="h-6 w-6" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">
            {t('notifications.empty_title', 'No Notifications')}
          </h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {t(
              'notifications.empty_desc',
              'You are all caught up! New statutory updates regarding your claims and nominations will appear here.'
            )}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => {
            const isUnread = notif.status !== 'READ'
            return (
              <Card
                key={notif.id}
                className={cn(
                  'border transition-all',
                  isUnread
                    ? 'border-primary/40 bg-primary/5 shadow-xs'
                    : 'border-border/70 bg-card shadow-2xs'
                )}
              >
                <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-foreground">
                        {notif.title}
                      </h4>
                      {isUnread && (
                        <Badge variant="default" className="text-xs px-1.5 py-0 h-5">
                          {t('notifications.new_badge', 'NEW')}
                        </Badge>
                      )}
                      {notif.channel && (
                        <Badge variant="outline" className="text-xs font-mono px-1.5 py-0 h-5">
                          {notif.channel}
                        </Badge>
                      )}
                      {notif.priority && (
                        <Badge variant="secondary" className="text-xs font-mono px-1.5 py-0 h-5">
                          {notif.priority}
                        </Badge>
                      )}
                      <span className="text-xs text-muted-foreground flex items-center gap-1 sm:ml-auto">
                        <Clock className="h-3 w-3" />
                        {new Date(notif.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {notif.message}
                    </p>
                  </div>
                  {isUnread && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-9 px-3 shrink-0 self-start"
                      onClick={() =>
                        markReadMutation.mutate({ id: notif.id, action: 'mark_read' })
                      }
                      disabled={markReadMutation.isPending}
                    >
                      {t('notifications.mark_read', 'Mark Read')}
                    </Button>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
