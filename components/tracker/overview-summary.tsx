'use client'

import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { Activity, ArrowUpRight, Clock3, Wrench } from 'lucide-react'
import { useLanguage } from '@/components/i18n-provider'
import { DashboardStat } from '@/components/tracker/stat-card'
import { dateLabel, khr, usd } from '@/lib/utils'

export function OverviewSummary({
  totalVisits,
  totals,
  latestServiceDate,
  currentTime,
}: {
  totalVisits: number
  totals: { usd: number; khr: number }
  latestServiceDate?: string
  currentTime: Date | null
}) {
  const { t } = useLingui()
  const { locale } = useLanguage()
  const newestDate = latestServiceDate ? new Date(latestServiceDate) : null
  const daysSince =
    newestDate && currentTime
      ? Math.max(0, Math.floor((currentTime.getTime() - newestDate.getTime()) / 86400000))
      : null
  const recordedVisits = (count: number) =>
    t`${plural(count, { one: '# recorded visit', other: '# recorded visits' })}`
  const daysAgo = (count: number) => t`${count}d ago`

  return (
    <section className="stat-grid vehicle-data-enter" aria-label={t`Maintenance summary`}>
      <DashboardStat
        icon={<Wrench size={17} />}
        label={t`SERVICE VISITS`}
        value={String(totalVisits).padStart(2, '0')}
        note={totalVisits ? recordedVisits(totalVisits) : t`Start your service history`}
        accent="amber"
      />
      <DashboardStat
        icon={<ArrowUpRight size={17} />}
        label={t`TOTAL SPENT · USD`}
        value={usd(totals.usd, locale)}
        valueTone="usd"
        note={t`Across all service visits`}
        accent="green"
      />
      <DashboardStat
        icon={<Activity size={17} />}
        label={t`TOTAL SPENT · KHR`}
        value={khr(totals.khr, locale)}
        valueTone="khr"
        note={t`Cambodian riel`}
        accent="blue"
      />
      <DashboardStat
        icon={<Clock3 size={17} />}
        label={t`LAST SERVICE`}
        value={latestServiceDate && daysSince !== null ? daysAgo(daysSince) : '—'}
        note={latestServiceDate ? dateLabel(latestServiceDate, locale) : t`No visits yet`}
        accent="violet"
      />
    </section>
  )
}
