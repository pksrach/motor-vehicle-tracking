'use client'

import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { Activity, ArrowUpRight, Clock3, Gauge, PenLine, Wrench } from 'lucide-react'
import { useLanguage } from '@/components/i18n-provider'
import { DashboardStat } from '@/components/tracker/stat-card'
import { dateLabel, khr, usd } from '@/lib/utils'

function elapsedMonthsAndDays(value: string, currentTime: Date) {
  const start = new Date(value)
  if (Number.isNaN(start.getTime())) return null

  const startYear = start.getFullYear()
  const startMonth = start.getMonth()
  const startDay = start.getDate()
  const endYear = currentTime.getFullYear()
  const endMonth = currentTime.getMonth()
  const endDay = currentTime.getDate()
  const endDate = Date.UTC(endYear, endMonth, endDay)
  let months = (endYear - startYear) * 12 + endMonth - startMonth
  const monthAnchor = (monthOffset: number) => {
    const targetMonth = startMonth + monthOffset
    const lastDay = new Date(startYear, targetMonth + 1, 0).getDate()
    return Date.UTC(startYear, targetMonth, Math.min(startDay, lastDay))
  }

  if (monthAnchor(months) > endDate) months -= 1
  const days = Math.max(0, Math.floor((endDate - monthAnchor(months)) / 86400000))
  return { months: Math.max(0, months), days }
}

export function OverviewSummary({
  totalVisits,
  totals,
  latestServiceDate,
  latestOdometer,
  latestTrackedOdometer,
  previousTrackedOdometer,
  odometerLimitKm,
  oilAgeLimitMonths,
  currentTime,
  onEditLimits,
}: {
  totalVisits: number
  totals: { usd: number; khr: number }
  latestServiceDate?: string
  latestOdometer: { odometerKm: number; serviceDate: string } | null
  latestTrackedOdometer: { odometerKm: number; serviceDate: string } | null
  previousTrackedOdometer: { odometerKm: number; serviceDate: string } | null
  odometerLimitKm: number | null
  oilAgeLimitMonths: number | null
  currentTime: Date | null
  onEditLimits?: () => void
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
  const distanceSincePrevious =
    latestOdometer &&
    previousTrackedOdometer &&
    latestOdometer.odometerKm >= previousTrackedOdometer.odometerKm
      ? latestOdometer.odometerKm - previousTrackedOdometer.odometerKm
      : null
  const oilAge =
    latestTrackedOdometer && currentTime
      ? elapsedMonthsAndDays(latestTrackedOdometer.serviceDate, currentTime)
      : null
  const odometerOverLimit =
    odometerLimitKm !== null &&
    distanceSincePrevious !== null &&
    distanceSincePrevious > odometerLimitKm
  const oilAgeOverLimit =
    oilAgeLimitMonths !== null &&
    oilAge !== null &&
    (oilAge.months > oilAgeLimitMonths || (oilAge.months === oilAgeLimitMonths && oilAge.days > 0))
  const recordedVisits = (count: number) =>
    t`${plural(count, { one: '# recorded visit', other: '# recorded visits' })}`
  const daysAgo = (count: number) => t`${count}d ago`
  const oilAgeLabel = oilAge
    ? t`${plural(oilAge.months, { one: '# month', other: '# months' })} ${plural(oilAge.days, { one: '# day', other: '# days' })}`
    : null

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
        warning={odometerOverLimit || oilAgeOverLimit}
        details={
          odometerLimitKm !== null || oilAgeLimitMonths !== null ? (
            <div className="stat-details">
              {odometerLimitKm !== null && (
                <div className={`stat-detail${odometerOverLimit ? ' over-limit' : ''}`}>
                  <span>
                    {distanceSincePrevious !== null
                      ? t`Since previous reading: ${distanceSincePrevious.toLocaleString(locale)} km`
                      : latestOdometer &&
                          previousTrackedOdometer &&
                          latestOdometer.odometerKm < previousTrackedOdometer.odometerKm
                        ? t`Latest reading is below the previous one`
                        : t`Add another tracked reading to start km tracking`}
                  </span>
                  <span>{t`Limit: ${odometerLimitKm.toLocaleString(locale)} km`}</span>
                  {odometerOverLimit && <strong>{t`Over limit`}</strong>}
                </div>
              )}
              {oilAgeLimitMonths !== null && (
                <div className={`stat-detail${oilAgeOverLimit ? ' over-limit' : ''}`}>
                  <span>
                    {oilAgeLabel ? t`Oil age: ${oilAgeLabel}` : t`No tracked reading date yet`}
                  </span>
                  <span>
                    {t`${plural(oilAgeLimitMonths, { one: '# month limit', other: '# months limit' })}`}
                  </span>
                  {oilAgeOverLimit && <strong>{t`Over limit`}</strong>}
                </div>
              )}
            </div>
          ) : null
        }
        action={
          onEditLimits ? (
            <button type="button" className="stat-action" onClick={onEditLimits}>
              <PenLine size={12} />
              {odometerLimitKm !== null || oilAgeLimitMonths !== null
                ? t`Edit limits`
                : t`Set limits`}
            </button>
          ) : null
        }
      />
    </section>
  )
}
