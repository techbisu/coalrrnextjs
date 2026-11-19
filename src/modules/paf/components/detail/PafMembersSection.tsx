import * as React from 'react'
import { Users } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { CollapsibleSectionCard } from '@/shared/components/coalrr'

interface PafMembersSectionProps {
  members: any[]
  t: any
}

export function PafMembersSection({ members, t }: PafMembersSectionProps) {
  return (
    <CollapsibleSectionCard
      title={t('step2.title', { defaultMessage: 'Family Members' })}
      subtitle={t('step2.desc_detail', { defaultMessage: 'Household members registered under this Project Affected Family' })}
      badge={<Badge variant="secondary" className="text-xs">{members.length} {t('registry.members', { defaultMessage: 'Members' })}</Badge>}
      icon={Users}
      defaultOpen={true}
    >
      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">{t('step2.no_members', { defaultMessage: 'No family members recorded.' })}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/40 border-b text-muted-foreground font-semibold">
              <tr>
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">{t('fields.member_name', { defaultMessage: 'Name' })}</th>
                <th className="py-2.5 px-3">{t('fields.relation', { defaultMessage: 'Relation' })}</th>
                <th className="py-2.5 px-3">{t('fields.age', { defaultMessage: 'Age' })}</th>
                <th className="py-2.5 px-3">{t('fields.gender', { defaultMessage: 'Gender' })}</th>
                <th className="py-2.5 px-3">{t('fields.is_dependent', { defaultMessage: 'Dependency' })}</th>
                <th className="py-2.5 px-3">{t('fields.pan', { defaultMessage: 'PAN' })}</th>
                <th className="py-2.5 px-3">{t('fields.aadhaar', { defaultMessage: 'Aadhaar' })}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {members.map((m: any, idx: number) => (
                <tr key={m.member_id || idx} className="hover:bg-muted/20 transition-colors">
                  <td className="py-2.5 px-3 font-mono text-muted-foreground">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-medium text-foreground">{m.member_name}</td>
                  <td className="py-2.5 px-3">
                    <Badge variant="outline" className="text-xs font-normal">
                      {t(`relations.${m.relation}`, { defaultMessage: m.relation })}
                    </Badge>
                  </td>
                  <td className="py-2.5 px-3">{m.age != null ? `${m.age} ${t('fields.years', { defaultMessage: 'yrs' })}` : '—'}</td>
                  <td className="py-2.5 px-3">{m.gender || '—'}</td>
                  <td className="py-2.5 px-3">
                    {m.is_dependent ? (
                      <Badge className="bg-info-soft text-info dark:bg-info-soft dark:text-info-soft-foreground border-info text-xs ">
                        {t('fields.dependent', { defaultMessage: 'Dependent' })}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs">
                        {t('fields.independent', { defaultMessage: 'Independent' })}
                      </Badge>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono">
                    {m.pan_last4 ? `••••••••${m.pan_last4}` : (m.age != null && m.age < 18 ? <span className="text-muted-foreground italic">{t('fields.child_exempt', { defaultMessage: 'Exempt (Child)' })}</span> : '—')}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-muted-foreground">
                    {m.aadhaar_last4 ? `••••••••${m.aadhaar_last4}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CollapsibleSectionCard>
  )
}
