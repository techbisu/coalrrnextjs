'use client'

import React from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Bell, CheckCheck, Clock, ShieldCheck, ArrowLeft, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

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
      toast.error(err.message || 'Error updating notification')
    },
  })

  const notifications: CitizenNotification[] = data?.notifications || []
  const unreadCount: number = data?.unread_count || 0

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/citizen"
          className="inline-flex items-center text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Dashboard
        </Link>
        <span className="text-xs text-muted-foreground">Citizen Alerts</span>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            Notification Center
            {unreadCount > 0 && (
              <Badge className="bg-primary text-primary-foreground text-xs font-mono">
                {unreadCount} new
              </Badge>
            )}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Statutory notice publications, title verification updates, and RTGS payment alerts
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="text-xs h-8 gap-1.5"
            onClick={() => markReadMutation.mutate({ action: 'mark_all_read' })}
            disabled={markReadMutation.isPending}
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : notifications.length === 0 ? (
        <Card className="border border-border/80 p-8 text-center space-y-2">
          <div className="mx-auto rounded-full bg-muted p-3 w-fit text-muted-foreground">
            <Bell className="h-6 w-6" />
          </div>
          <h3 className="text-sm font-semibold">No Notifications</h3>
          <p className="text-xs text-muted-foreground">
            You are all caught up! New statutory updates regarding your claims and nominations will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => {
            const isUnread = notif.status !== 'READ'
            return (
              <Card
                key={notif.id}
                className={`border transition-all ${
                  isUnread
                    ? 'border-primary/40 bg-primary/5 shadow-xs'
                    : 'border-border/60 bg-card'
                }`}
              >
                <CardContent className="p-4 flex items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-foreground">
                        {notif.title}
                      </h4>
                      {isUnread && (
                        <Badge variant="default" className="text-[10px] px-1.5 py-0 h-4">
                          NEW
                        </Badge>
                      )}
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 ml-auto">
                        <Clock className="h-3 w-3" />
                        {new Date(notif.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {notif.message}
                    </p>
                  </div>
                  {isUnread && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-xs h-7 px-2 shrink-0"
                      onClick={() =>
                        markReadMutation.mutate({ id: notif.id, action: 'mark_read' })
                      }
                      disabled={markReadMutation.isPending}
                    >
                      Mark Read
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
