'use client'

import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { Activity, ArrowUpRight, Clock3, Gauge, Wrench } from 'lucide-react'
import { useLanguage } from '@/components/i18n-provider'
import { DashboardStat } from '@/components/tracker/stat-card'
import { dateLabel, khr, usd } from '@/lib/utils'

export function OverviewSummary({
  totalVisits,
  totals,
  latestServiceDate,
  latestOdometer,
  currentTime,
}: {
  totalVisits: number
  totals: { usd: number; khr: number }
  latestServiceDate?: string
  latestOdometer: { odometerKm: number; serviceDate: string } | null
  currentTime: Date | null
}) {
  const { t } = useLingui()
  const { locale } = useLanguage()
  const daysSince = (date: string | undefined) => {
    const newestDate = date ? new Date(date) : null
    return newestDate && currentTime
      ? Math.max(0, Math.floor((currentTime.getTime() - newestDate.getTime()) / 86400000))
      : null
  }
  const daysSinceLatestService = daysSince(latestServiceDate)
  const daysSinceLatestOdometer = daysSince(latestOdometer?.serviceDate)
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
        value={
          latestServiceDate && daysSinceLatestService !== null
            ? daysAgo(daysSinceLatestService)
            : '—'
        }
        note={latestServiceDate ? dateLabel(latestServiceDate, locale) : t`No visits yet`}
        accent="violet"
      />
      <DashboardStat
        icon={<Gauge size={17} />}
        label={t`LAST ODOMETER`}
        value={latestOdometer ? `${latestOdometer.odometerKm.toLocaleString(locale)} km` : '—'}
        note={
          latestOdometer
            ? daysSinceLatestOdometer !== null
              ? daysAgo(daysSinceLatestOdometer)
              : dateLabel(latestOdometer.serviceDate, locale)
            : t`No odometer reading`
        }
        accent="amber"
      />
    </section>
  )
}
