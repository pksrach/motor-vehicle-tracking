'use client'

import { useState } from 'react'
import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import { ArrowUpRight, Check, Clock3, Gauge, PenLine, Wrench, X } from 'lucide-react'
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
  lastOdometerKm,
  latestTrackedOdometer,
  odometerLimitKm,
  oilAgeLimitMonths,
  currentTime,
  onEditLimits,
  onSaveLastOdometer,
}: {
  totalVisits: number
  totals: { usd: number; khr: number }
  latestServiceDate?: string
  lastOdometerKm: number | null
  latestTrackedOdometer: { odometerKm: number; serviceDate: string } | null
  odometerLimitKm: number | null
  oilAgeLimitMonths: number | null
  currentTime: Date | null
  onEditLimits?: () => void
  onSaveLastOdometer?: (value: number | null) => Promise<boolean>
}) {
  const { t } = useLingui()
  const { locale } = useLanguage()
  const [isEditingOdometer, setIsEditingOdometer] = useState(false)
  const [odometerInput, setOdometerInput] = useState(lastOdometerKm?.toString() ?? '')
  const [isSavingOdometer, setIsSavingOdometer] = useState(false)
  const daysSince = (date: string | undefined) => {
    const newestDate = date ? new Date(date) : null
    return newestDate && currentTime
      ? Math.max(0, Math.floor((currentTime.getTime() - newestDate.getTime()) / 86400000))
      : null
  }
  const daysSinceLatestService = daysSince(latestServiceDate)
  const daysSinceLastTracked = daysSince(latestTrackedOdometer?.serviceDate)
  const distanceSinceLastTracked =
    lastOdometerKm !== null &&
    latestTrackedOdometer &&
    lastOdometerKm >= latestTrackedOdometer.odometerKm
      ? lastOdometerKm - latestTrackedOdometer.odometerKm
      : null
  const oilAge =
    latestTrackedOdometer && currentTime
      ? elapsedMonthsAndDays(latestTrackedOdometer.serviceDate, currentTime)
      : null
  const odometerOverLimit =
    odometerLimitKm !== null &&
    distanceSinceLastTracked !== null &&
    distanceSinceLastTracked > odometerLimitKm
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
        label={t`TOTAL SPENT`}
        value={usd(totals.usd, locale)}
        valueTone="usd"
        valueLabel="USD"
        secondaryValue={{ label: 'KHR', value: khr(totals.khr, locale), tone: 'khr' }}
        note={t`Across all service visits`}
        accent="green"
      />
      <DashboardStat
        icon={<Clock3 size={17} />}
        label={t`LAST ODOMETER`}
        value={lastOdometerKm !== null ? `${lastOdometerKm.toLocaleString(locale)} km` : '—'}
        valueContent={
          isEditingOdometer ? (
            <form
              className="stat-odometer-editor"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!onSaveLastOdometer) return
                setIsSavingOdometer(true)
                try {
                  const saved = await onSaveLastOdometer(
                    odometerInput === '' ? null : Number(odometerInput),
                  )
                  if (saved) setIsEditingOdometer(false)
                } finally {
                  setIsSavingOdometer(false)
                }
              }}
            >
              <input
                autoFocus
                aria-label={t`LAST ODOMETER`}
                type="number"
                min="0"
                max="2147483647"
                step="1"
                value={odometerInput}
                onChange={(event) => setOdometerInput(event.target.value)}
              />
              <button type="submit" aria-label={t`Save changes`} disabled={isSavingOdometer}>
                <Check size={14} />
              </button>
              <button
                type="button"
                aria-label={t`Cancel`}
                disabled={isSavingOdometer}
                onClick={() => {
                  setOdometerInput(lastOdometerKm?.toString() ?? '')
                  setIsEditingOdometer(false)
                }}
              >
                <X size={14} />
              </button>
            </form>
          ) : undefined
        }
        valueTone="amber"
        note={
          latestServiceDate
            ? `${t`Last service`}\n${
                daysSinceLatestService !== null ? `${daysAgo(daysSinceLatestService)} · ` : ''
              }${dateLabel(latestServiceDate, locale)}`
            : t`No visits yet`
        }
        accent="amber"
        action={
          onSaveLastOdometer && !isEditingOdometer ? (
            <button
              type="button"
              className="stat-action"
              aria-label={t`Edit last odometer`}
              onClick={() => {
                setOdometerInput(lastOdometerKm?.toString() ?? '')
                setIsEditingOdometer(true)
              }}
            >
              <PenLine size={12} />
              {t`Edit last odometer`}
            </button>
          ) : null
        }
      />
      <DashboardStat
        icon={<Gauge size={17} />}
        label={t`LAST TRACK ODOMETER`}
        value={
          latestTrackedOdometer
            ? `${latestTrackedOdometer.odometerKm.toLocaleString(locale)} km`
            : '—'
        }
        valueTone="violet"
        note={
          latestTrackedOdometer ? (
            <span className="stat-note-row">
              <span>{t`Last tracked`}</span>
              <span className="stat-note-right">
                {daysSinceLastTracked !== null ? `${daysAgo(daysSinceLastTracked)} · ` : ''}
                {dateLabel(latestTrackedOdometer.serviceDate, locale)}
              </span>
            </span>
          ) : (
            t`No tracked reading yet`
          )
        }
        accent="violet"
        warning={odometerOverLimit || oilAgeOverLimit}
        details={
          odometerLimitKm !== null || oilAgeLimitMonths !== null ? (
            <div className="stat-details">
              {odometerLimitKm !== null && (
                <div className={`stat-detail${odometerOverLimit ? ' over-limit' : ''}`}>
                  <span className="stat-detail-label">{t`Since last tracked`}</span>
                  <strong className="stat-detail-value">
                    {distanceSinceLastTracked !== null
                      ? `${distanceSinceLastTracked.toLocaleString(locale)} / ${odometerLimitKm.toLocaleString(locale)} km`
                      : lastOdometerKm !== null &&
                          latestTrackedOdometer &&
                          lastOdometerKm < latestTrackedOdometer.odometerKm
                        ? t`Last odometer is below the last tracked reading`
                        : t`Add another tracked reading to start km tracking`}
                  </strong>
                  {odometerOverLimit && <span className="stat-detail-status">{t`Over limit`}</span>}
                </div>
              )}
              {oilAgeLimitMonths !== null && (
                <div className={`stat-detail${oilAgeOverLimit ? ' over-limit' : ''}`}>
                  <span className="stat-detail-label">{t`Oil age`}</span>
                  <strong className="stat-detail-value">
                    {oilAgeLabel
                      ? `${oilAgeLabel} / ${t`${plural(oilAgeLimitMonths, { one: '# month limit', other: '# months limit' })}`}`
                      : t`No tracked reading date yet`}
                  </strong>
                  {oilAgeOverLimit && <span className="stat-detail-status">{t`Over limit`}</span>}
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
