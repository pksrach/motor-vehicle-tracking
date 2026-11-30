'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react/macro'
import {
  ArrowUpRight,
  CirclePlus,
  Check,
  Edit,
  FileText,
  Gauge,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useLanguage } from '@/components/i18n-provider'
import { useLocalStorage } from '@/hooks/use-local-storage'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { MaintenanceRecord, MaintenanceVehicle } from '@/components/tracker/types'
import { serviceHistoryPageSize, serviceHistoryPageSizeOptions } from '@/lib/service-history'
import { dateLabel, khr, maintenanceTotals, relativeDateParts, usd } from '@/lib/utils'

export function ServiceHistorySection({
  userId,
  selected,
  records,
  historyLoading,
  currentTime,
  loadingMore,
  isRefreshing,
  hasMore,
  onLoadMore,
  onAddService,
  onEditRecord,
  onDeleteRecord,
}: {
  userId: string
  selected?: MaintenanceVehicle
  records: MaintenanceRecord[]
  historyLoading: boolean
  currentTime: Date | null
  loadingMore: boolean
  isRefreshing: boolean
  hasMore: boolean
  onLoadMore: (pageSize: number) => Promise<void>
  onAddService: () => void
  onEditRecord: (record: MaintenanceRecord) => void
  onDeleteRecord: (recordId: string) => void
}) {
  const { t } = useLingui()
  const { locale } = useLanguage()
  const [query, setQuery] = useState('')
  const [storedHistoryFetchLimit, setHistoryFetchLimit] = useLocalStorage(
    `motive:service-history-fetch-limit:${userId}`,
    serviceHistoryPageSize,
  )
  const historyFetchLimit =
    serviceHistoryPageSizeOptions.find((option) => option === storedHistoryFetchLimit) ??
    serviceHistoryPageSize
  const historyLoadTriggerRef = useRef<HTMLDivElement>(null)
  const historyScrollContainerRef = useRef<HTMLDivElement>(null)
  const filtered = useMemo(
    () =>
      records.filter((record) =>
        record.items.some((item) => item.remark.toLowerCase().includes(query.toLowerCase())),
      ),
    [records, query],
  )

  function serviceAgeLabel(value: string) {
    if (!currentTime) return null
    const { count, direction, unit } = relativeDateParts(value, currentTime)
    if (count === 0) return t`Today`

    if (direction === 'past') {
      switch (unit) {
        case 'day':
          return t`${plural(count, { one: '# day ago', other: '# days ago' })}`
        case 'week':
          return t`${plural(count, { one: '# week ago', other: '# weeks ago' })}`
        case 'month':
          return t`${plural(count, { one: '# month ago', other: '# months ago' })}`
        case 'year':
          return t`${plural(count, { one: '# year ago', other: '# years ago' })}`
      }
    }

    switch (unit) {
      case 'day':
        return t`${plural(count, { one: 'in # day', other: 'in # days' })}`
      case 'week':
        return t`${plural(count, { one: 'in # week', other: 'in # weeks' })}`
      case 'month':
        return t`${plural(count, { one: 'in # month', other: 'in # months' })}`
      case 'year':
        return t`${plural(count, { one: 'in # year', other: 'in # years' })}`
    }
  }

  useEffect(() => {
    const sentinel = historyLoadTriggerRef.current
    if (!sentinel || !hasMore || loadingMore || isRefreshing) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void onLoadMore(historyFetchLimit)
      },
      { root: historyScrollContainerRef.current, rootMargin: '250px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMore, historyFetchLimit, isRefreshing, loadingMore, onLoadMore])

  const historyLoadMoreControl = hasMore ? (
    <div className="history-load-more">
      <div className="history-page-size">
        <span>{t`Records per fetch`}</span>
        <Select
          value={String(historyFetchLimit)}
          onValueChange={(value) => {
            const selectedOption = serviceHistoryPageSizeOptions.find(
              (option) => String(option) === value,
            )
            if (selectedOption !== undefined) setHistoryFetchLimit(selectedOption)
          }}
        >
          <SelectTrigger className="w-[76px]" size="sm" aria-label={t`Records per fetch`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {serviceHistoryPageSizeOptions.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {(loadingMore || isRefreshing) && (
        <span className="history-load-status" role="status">
          {t`Loading service history...`}
        </span>
      )}
      <div ref={historyLoadTriggerRef} className="history-load-sentinel" aria-hidden="true" />
    </div>
  ) : null

  return (
    <>
      <div className="section-heading history-heading" id="timeline">
        <div>
          <div className="eyebrow">{t`THE COMPLETE PICTURE`}</div>
          <h2>{t`Service history`}</h2>
        </div>
        <div className="history-actions">
          <label className="search-field">
            <Search size={15} />
            <input
              aria-label={t`Filter service items`}
              placeholder={t`Find a part or service`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {selected && (
            <Link
              className="export-button"
              href={`/vehicles/export/${selected.id}/print`}
              target="_blank"
            >
              <FileText size={15} /> {t`Report`}
            </Link>
          )}
          <button
            className="button primary log-service-button"
            onClick={onAddService}
            disabled={!selected}
          >
            <CirclePlus size={15} /> {t`Log a service`}
          </button>
        </div>
      </div>

      <div className="history-scroll-region" ref={historyScrollContainerRef}>
        {!selected ? (
          <div className="empty-history">
            <div className="empty-icon">
              <Wrench size={22} />
            </div>
            <strong>{t`Your maintenance timeline starts here`}</strong>
            <span>{t`Add a vehicle, then log each service visit and its parts.`}</span>
          </div>
        ) : historyLoading ? (
          <div key={selected.id} className="empty-history history-state-enter" aria-live="polite">
            <div className="empty-icon">
              <Wrench size={22} />
            </div>
            <strong>{t`Loading service history...`}</strong>
          </div>
        ) : filtered.length ? (
          <div key={selected.id} className="timeline history-state-enter">
            {filtered.map((record, index) => {
              const sum = maintenanceTotals(record.items)
              return (
                <article
                  className={`timeline-row${index === 0 ? ' timeline-row-latest' : ''}`}
                  key={record.id}
                >
                  <div className="timeline-rail">
                    {currentTime ? (
                      <span className="timeline-age">{serviceAgeLabel(record.serviceDate)}</span>
                    ) : null}
                    <span className={`timeline-node${index === 0 ? ' timeline-node-latest' : ''}`}>
                      {index === 0 ? <span className="node-core" /> : null}
                    </span>
                  </div>
                  <div className={`record-card${index === 0 ? ' record-card-latest' : ''}`}>
                    <header className="record-head">
                      <div>
                        <span className="record-date">{dateLabel(record.serviceDate, locale)}</span>
                        <span className="record-meta">
                          {record.odometerKm !== null ? (
                            <span
                              className={`record-odometer${index === 0 ? '' : ' record-odometer-previous'}`}
                            >
                              <Gauge size={13} aria-hidden="true" />
                              {record.odometerKm.toLocaleString()} km
                              {record.trackOdometer && (
                                <span
                                  className="odometer-tracked"
                                  role="img"
                                  aria-label={t`Tracked odometer`}
                                  title={t`Tracked odometer`}
                                >
                                  <Check size={11} aria-hidden="true" />
                                </span>
                              )}
                            </span>
                          ) : (
                            t`Service visit`
                          )}
                          {index === 0 ? <b className="latest-tag">{t`LATEST`}</b> : null}
                        </span>
                      </div>
                      <div className="record-controls">
                        <button
                          aria-label={t`Edit service record`}
                          onClick={() => onEditRecord(record)}
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          className="delete-record-button"
                          aria-label={t`Delete service record`}
                          onClick={() => onDeleteRecord(record.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </header>
                    <div className="item-list">
                      {record.items.map((item) => (
                        <div className="service-item" key={item.id}>
                          <span className="item-point" aria-hidden="true" />
                          <span className="item-name">{item.remark}</span>
                          <span
                            className="item-price usd-price"
                            aria-hidden={Number(item.priceUsd) === 0}
                          >
                            {Number(item.priceUsd) !== 0 && usd(Number(item.priceUsd), locale)}
                          </span>
                          <span
                            className="item-price khr-price"
                            aria-hidden={Number(item.priceKhr) === 0}
                          >
                            {Number(item.priceKhr) !== 0 && khr(Number(item.priceKhr), locale)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <footer className="record-total">
                      <span>{t`VISIT TOTAL`}</span>
                      <strong className="usd-price" aria-hidden={sum.usd === 0}>
                        {sum.usd !== 0 && usd(sum.usd, locale)}
                      </strong>
                      <strong className="khr-price" aria-hidden={sum.khr === 0}>
                        {sum.khr !== 0 && khr(sum.khr, locale)}
                      </strong>
                    </footer>
                  </div>
                </article>
              )
            })}
            <div className="timeline-end">{t`↑  CHRONOLOGICAL PROGRESSION`}</div>
            {historyLoadMoreControl}
          </div>
        ) : (
          <div key={selected.id} className="empty-history history-state-enter">
            <div className="empty-icon">
              <Search size={21} />
            </div>
            <strong>{query ? t`No matching service items` : t`No service visits yet`}</strong>
            <span>
              {query
                ? t`Try another part name or clear your search.`
                : t`Your maintenance entries will appear here.`}
            </span>
            {!query && (
              <button className="text-button" onClick={onAddService}>
                {t`Add the first service record`} <ArrowUpRight size={14} />
              </button>
            )}
            {historyLoadMoreControl}
          </div>
        )}
      </div>
    </>
  )
}
