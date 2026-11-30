'use client'

import { Fragment, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { useLingui } from '@lingui/react/macro'
import { LanguageSwitcher } from '@/components/language-switcher'
import { PrintButton } from '@/components/print-button'
import type { Locale } from '@/lib/i18n'
import { khr, usd } from '@/lib/utils'

type ReportEntry = {
  recordId: string
  remark: string
  priceUsd: string
  priceKhr: string
  date: string
}

export function PrintReport({
  vehicle,
  owner,
  exportedAt,
  entries,
  totals,
  initialLocale,
}: {
  vehicle: { name: string; plateNumber: string | null; lastOdometerKm: number | null }
  owner: string
  exportedAt: string
  entries: ReportEntry[]
  totals: { usd: number; khr: number }
  initialLocale: Locale
}) {
  const { t } = useLingui()
  const [locale, setLocale] = useState(initialLocale)
  const dateGroups: Array<{
    date: string
    entries: ReportEntry[]
    firstRowNumber: number
    totals: { usd: number; khr: number }
  }> = []
  let nextRowNumber = 0
  for (const item of entries) {
    let group = dateGroups[dateGroups.length - 1]
    if (!group || group.date !== item.date) {
      group = {
        date: item.date,
        entries: [],
        firstRowNumber: nextRowNumber,
        totals: { usd: 0, khr: 0 },
      }
      dateGroups.push(group)
    }
    group.entries.push(item)
    group.totals.usd += Number(item.priceUsd)
    group.totals.khr += Number(item.priceKhr)
    nextRowNumber += 1
  }

  return (
    <main className="print-page">
      <div className="print-toolbar">
        <Link href="/" className="button quiet">
          <ArrowLeft size={16} /> {t`Back to overview`}
        </Link>
        <LanguageSwitcher onLocaleChange={setLocale} />
        <PrintButton />
      </div>
      <div className="print-sheet">
        <div className="print-brand">
          MOTIVE <span>· {t`VEHICLE CARE`}</span>
        </div>
        <h1>{t`Maintenance report`}</h1>
        <p className="print-subtitle">{t`A complete service record for this vehicle.`}</p>
        <div className="print-meta">
          <div>
            <span>{t`VEHICLE`}</span>
            <strong>{vehicle.name}</strong>
          </div>
          <div>
            <span>{t`LAST ODOMETER`}</span>
            <strong>
              {vehicle.lastOdometerKm !== null
                ? `${vehicle.lastOdometerKm.toLocaleString(locale)} km`
                : '—'}
            </strong>
          </div>
          <div>
            <span>{t`PLATE NUMBER`}</span>
            <strong>{vehicle.plateNumber || '—'}</strong>
          </div>
          <div>
            <span>{t`OWNER`}</span>
            <strong>{owner}</strong>
          </div>
          <div>
            <span>{t`EXPORTED`}</span>
            <strong>{exportedAt}</strong>
          </div>
        </div>
        <table className="report-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t`Date`}</th>
              <th>{t`Maintenance remark / part`}</th>
              <th>{t`Price`} USD ($)</th>
              <th>{t`Price`} KHR (៛)</th>
            </tr>
          </thead>
          <tbody>
            {dateGroups.map((group) => {
              return (
                <Fragment key={group.date}>
                  {group.entries.map((item, index) => {
                    const rowNumber = group.firstRowNumber + index
                    return (
                      <tr
                        key={`${item.recordId}-${rowNumber}`}
                        className={`report-entry${
                          index < group.entries.length - 1 ? ' report-entry-same-date' : ''
                        }`}
                      >
                        <td>{String(rowNumber + 1).padStart(2, '0')}</td>
                        {index === 0 && (
                          <td style={{ verticalAlign: 'top' }} rowSpan={group.entries.length}>
                            {group.date}
                          </td>
                        )}
                        <td>{item.remark}</td>
                        <td>{Number(item.priceUsd) > 0 && usd(Number(item.priceUsd), locale)}</td>
                        <td>{Number(item.priceKhr) > 0 && khr(Number(item.priceKhr), locale)}</td>
                      </tr>
                    )
                  })}
                  <tr className="report-subtotal">
                    <td colSpan={3}>{t`VISIT SUBTOTAL`}</td>
                    <td>{group.totals.usd > 0 && usd(group.totals.usd, locale)}</td>
                    <td>{group.totals.khr > 0 && khr(group.totals.khr, locale)}</td>
                  </tr>
                </Fragment>
              )
            })}
            {!entries.length && (
              <tr>
                <td colSpan={5} className="report-empty">
                  {t`No maintenance entries recorded yet.`}
                </td>
              </tr>
            )}
            <tr className="report-total">
              <td colSpan={3}>{t`GRAND TOTAL`}</td>
              <td>{totals.usd > 0 && usd(totals.usd, locale)}</td>
              <td>{totals.khr > 0 && khr(totals.khr, locale)}</td>
            </tr>
          </tbody>
        </table>
        <div className="print-foot">{t`Generated by Motive · Private vehicle care`}</div>
      </div>
    </main>
  )
}
