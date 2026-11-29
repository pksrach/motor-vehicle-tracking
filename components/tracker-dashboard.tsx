'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { plural } from '@lingui/core/macro'
import { useLingui, Trans } from '@lingui/react/macro'
import { useLanguage } from '@/components/i18n-provider'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { LanguageSwitcher } from '@/components/language-switcher'
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bike,
  CarFront,
  Check,
  CirclePlus,
  Clock3,
  Edit,
  FileText,
  Gauge,
  Menu,
  PenLine,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import {
  createVehicle,
  deleteVehicle,
  getVehicleServiceHistory,
  removeMaintenance,
  saveMaintenance,
  updateVehicle,
} from '@/app/actions/tracker'
import { DashboardLoading } from '@/components/dashboard-loading'
import { DashboardSidebar } from '@/components/tracker/dashboard-sidebar'
import { ServiceDialog, VehicleDialog } from '@/components/tracker/maintenance-dialogs'
import { RemarkManagement } from '@/components/tracker/remark-management'
import { DashboardStat } from '@/components/tracker/stat-card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useServiceHistoryLocalCache } from '@/lib/service-history-local-cache'
import type {
  DashboardSection,
  MaintenanceRecord,
  MaintenanceVehicle,
} from '@/components/tracker/types'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  serviceHistoryMaxPageSize,
  serviceHistoryPageSize,
  serviceHistoryPageSizeOptions,
} from '@/lib/service-history'
import { dateLabel, khr, maintenanceTotals, relativeDateParts, usd } from '@/lib/utils'

type Confirmation =
  { type: 'record'; recordId: string } | { type: 'vehicle'; vehicleId: string; vehicleName: string }
type VehicleHistoryState = {
  vehicleId: string
} & Awaited<ReturnType<typeof getVehicleServiceHistory>>

const emptyTotals = { usd: 0, khr: 0 }

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function sectionFromHash(hash: string): DashboardSection {
  const section = hash.slice(1)
  return section === 'garage' || section === 'timeline' || section === 'remarks'
    ? section
    : 'overview'
}

export function TrackerDashboard({
  vehicles: initialVehicles,
  userId,
  userName,
  initialSection = 'overview',
}: {
  vehicles: MaintenanceVehicle[]
  userId: string
  userName: string
  initialSection?: DashboardSection
}) {
  const { t } = useLingui()
  const { locale } = useLanguage()
  const pathname = usePathname()
  const router = useRouter()
  const {
    clear: clearHistoryCache,
    isHydrated: historyCacheReady,
    readPage: readCachedHistoryPage,
    readProgress: readCachedHistoryProgress,
    writePage: writeCachedHistoryPage,
    writeProgress: writeCachedHistoryProgress,
  } = useServiceHistoryLocalCache(userId)
  const errorTranslations: { [message: string]: string } = {
    Unauthorized: t`Unauthorized`,
    'Vehicle not found or access denied': t`Vehicle not found or access denied`,
    'Invalid service date': t`Invalid service date`,
    'Record not found or access denied': t`Record not found or access denied`,
    'Remark already exists': t`A remark with this name already exists.`,
    'Remark not found or access denied': t`Remark not found or access denied`,
  }
  const [vehicles] = useState(initialVehicles)
  const [selectedId, setSelectedId] = useState(initialVehicles[0]?.id ?? '')
  const [selectionReady, setSelectionReady] = useState(false)
  const [history, setHistory] = useState<VehicleHistoryState | null>(null)
  const [historyLoadErrorFor, setHistoryLoadErrorFor] = useState<string | null>(null)
  const [refreshingHistoryFor, setRefreshingHistoryFor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreLockRef = useRef(false)
  const historyLoadTriggerRef = useRef<HTMLDivElement>(null)
  const historyScrollContainerRef = useRef<HTMLDivElement>(null)
  const [storedHistoryFetchLimit, setHistoryFetchLimit] = useLocalStorage(
    `motive:service-history-fetch-limit:${userId}`,
    serviceHistoryPageSize,
  )
  const historyFetchLimit =
    serviceHistoryPageSizeOptions.find((option) => option === storedHistoryFetchLimit) ??
    serviceHistoryPageSize
  const [notice, setNotice] = useState('')
  const [noticeIsError, setNoticeIsError] = useState(false)
  const [currentTime, setCurrentTime] = useState<Date | null>(null)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const storageKey = `motive:selectedVehicle:${userId}`

  useEffect(() => {
    if (!isMobileMenuOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileMenuOpen(false)
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isMobileMenuOpen])

  useEffect(() => {
    const timer = window.setTimeout(() => setCurrentTime(new Date()), 0)
    return () => window.clearTimeout(timer)
  }, [])
  useIsomorphicLayoutEffect(() => {
    try {
      const savedId = window.localStorage.getItem(storageKey)
      if (savedId && initialVehicles.some((vehicle) => vehicle.id === savedId))
        setSelectedId(savedId)
      else if (savedId) window.localStorage.removeItem(storageKey)
    } catch {
      setNotice(
        t`Error: Browser storage is unavailable, so the selected vehicle could not be restored.`,
      )
      setNoticeIsError(true)
    } finally {
      setSelectionReady(true)
    }
  }, [initialVehicles, storageKey])
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'vehicle' | 'service' | null>(null)
  const [editing, setEditing] = useState<MaintenanceRecord | null>(null)
  const [editingVehicle, setEditingVehicle] = useState<MaintenanceVehicle | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [activeSection, setActiveSection] = useState<DashboardSection>(initialSection)
  const [pending, startTransition] = useTransition()
  const displayName = userName === 'Driver' ? t`Driver` : userName
  const vehicleName = confirmation?.type === 'vehicle' ? confirmation.vehicleName : ''
  const selected = vehicles.find((vehicle) => vehicle.id === selectedId) ?? vehicles[0]
  const selectedVehicleId = selected?.id
  const selectedHistory = history?.vehicleId === selectedVehicleId ? history : null
  const records = useMemo(() => selectedHistory?.records ?? [], [selectedHistory])
  const totalVisits = selectedHistory?.summary.totalVisits ?? 0
  const totals = selectedHistory?.summary.totals ?? emptyTotals
  const historyLoading = Boolean(
    selectionReady &&
    selectedVehicleId &&
    !selectedHistory &&
    historyLoadErrorFor !== selectedVehicleId,
  )
  const historyLoadError = Boolean(selectedVehicleId && historyLoadErrorFor === selectedVehicleId)

  useEffect(() => {
    const syncSectionFromUrl = () => {
      if (window.location.pathname === '/remarks') {
        setActiveSection('remarks')
        return
      }

      const section = sectionFromHash(window.location.hash)
      if (section === 'remarks') {
        router.replace('/remarks')
        return
      }
      setActiveSection(section)
    }

    syncSectionFromUrl()
    window.addEventListener('popstate', syncSectionFromUrl)
    window.addEventListener('hashchange', syncSectionFromUrl)
    return () => {
      window.removeEventListener('popstate', syncSectionFromUrl)
      window.removeEventListener('hashchange', syncSectionFromUrl)
    }
  }, [pathname, router])

  useEffect(() => {
    if (!selectionReady) return
    document.getElementById(activeSection)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [activeSection, pathname, selectionReady])

  useEffect(() => {
    if (!selectionReady || !selectedVehicleId || !historyCacheReady) return
    let cancelled = false
    let serverRefreshCompleted = false
    let cachedHistoryApplied = false
    const cachedProgress = readCachedHistoryProgress(selectedVehicleId)
    const cacheTimer = cachedProgress
      ? window.setTimeout(() => {
          if (cancelled || serverRefreshCompleted) return
          cachedHistoryApplied = true
          setHistory({ vehicleId: selectedVehicleId, ...cachedProgress })
          setRefreshingHistoryFor(selectedVehicleId)
          setHistoryLoadErrorFor(null)
        }, 0)
      : undefined

    async function refreshHistory() {
      try {
        const restoreCount = Math.max(
          serviceHistoryPageSize,
          cachedProgress?.records.length ?? serviceHistoryPageSize,
        )
        const firstPageSize = Math.min(restoreCount, serviceHistoryMaxPageSize)
        const firstPage = await getVehicleServiceHistory(
          selectedVehicleId,
          undefined,
          firstPageSize,
        )
        if (cancelled) return
        writeCachedHistoryPage(selectedVehicleId, firstPage, undefined, firstPageSize)

        let refreshedHistory = firstPage
        while (
          refreshedHistory.records.length < restoreCount &&
          refreshedHistory.nextCursor &&
          !cancelled
        ) {
          const cursor = refreshedHistory.nextCursor
          const pageSize = Math.min(
            restoreCount - refreshedHistory.records.length,
            serviceHistoryMaxPageSize,
          )
          const nextPage = await getVehicleServiceHistory(selectedVehicleId, cursor, pageSize)
          writeCachedHistoryPage(selectedVehicleId, nextPage, cursor, pageSize)
          refreshedHistory = {
            records: [...refreshedHistory.records, ...nextPage.records],
            nextCursor: nextPage.nextCursor,
            summary: nextPage.summary,
          }
        }

        if (cancelled) return
        serverRefreshCompleted = true
        setHistory({ vehicleId: selectedVehicleId, ...refreshedHistory })
        writeCachedHistoryProgress(selectedVehicleId, refreshedHistory)
        setRefreshingHistoryFor((current) => (current === selectedVehicleId ? null : current))
        setHistoryLoadErrorFor(null)
      } catch {
        if (cancelled) return
        serverRefreshCompleted = true
        if (cachedProgress && !cachedHistoryApplied)
          setHistory({ vehicleId: selectedVehicleId, ...cachedProgress })
        setRefreshingHistoryFor((current) => (current === selectedVehicleId ? null : current))
        setHistoryLoadErrorFor(selectedVehicleId)
      }
    }

    void refreshHistory()
    return () => {
      cancelled = true
      if (cacheTimer !== undefined) window.clearTimeout(cacheTimer)
    }
  }, [
    historyCacheReady,
    readCachedHistoryProgress,
    selectionReady,
    selectedVehicleId,
    userId,
    writeCachedHistoryPage,
    writeCachedHistoryProgress,
  ])

  const filtered = useMemo(
    () =>
      records.filter((record) =>
        record.items.some((item) => item.remark.toLowerCase().includes(query.toLowerCase())),
      ),
    [records, query],
  )
  const latest = records[0]
  const newestDate = latest ? new Date(latest.serviceDate) : null
  const daysSince =
    newestDate && currentTime
      ? Math.max(0, Math.floor((currentTime.getTime() - newestDate.getTime()) / 86400000))
      : null
  const greeting = currentTime
    ? currentTime.getHours() < 12
      ? t`morning`
      : currentTime.getHours() < 18
        ? t`afternoon`
        : t`evening`
    : null
  const name = displayName.split(' ')[0]
  const recordedVisits = (count: number) =>
    t`${plural(count, { one: '# recorded visit', other: '# recorded visits' })}`
  const vehicleVisits = (count: number) => t`${plural(count, { one: 'visit', other: 'visits' })}`
  const daysAgo = (count: number) => t`${count}d ago`
  const serviceAgeLabel = (value: string) => {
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

  const loadMoreHistory = useCallback(async () => {
    const vehicleId = selectedVehicleId
    const currentHistory = selectedHistory
    const cursor = currentHistory?.nextCursor
    if (
      !vehicleId ||
      !currentHistory ||
      !cursor ||
      loadMoreLockRef.current ||
      refreshingHistoryFor === vehicleId
    )
      return

    loadMoreLockRef.current = true
    setLoadingMore(true)
    try {
      const cachedPage = readCachedHistoryPage(vehicleId, cursor, historyFetchLimit)
      const nextPage =
        cachedPage ?? (await getVehicleServiceHistory(vehicleId, cursor, historyFetchLimit))
      if (!cachedPage) writeCachedHistoryPage(vehicleId, nextPage, cursor, historyFetchLimit)
      const updatedHistory = {
        records: [...currentHistory.records, ...nextPage.records],
        nextCursor: nextPage.nextCursor,
        summary: nextPage.summary,
      }
      setHistory((current) =>
        current?.vehicleId === vehicleId ? { vehicleId, ...updatedHistory } : current,
      )
      writeCachedHistoryProgress(vehicleId, updatedHistory)
      setHistoryLoadErrorFor(null)
    } catch {
      setHistoryLoadErrorFor(vehicleId)
    } finally {
      loadMoreLockRef.current = false
      setLoadingMore(false)
    }
  }, [
    historyFetchLimit,
    readCachedHistoryPage,
    refreshingHistoryFor,
    selectedHistory,
    selectedVehicleId,
    writeCachedHistoryPage,
    writeCachedHistoryProgress,
  ])

  useEffect(() => {
    const sentinel = historyLoadTriggerRef.current
    if (
      !sentinel ||
      !selectedHistory?.nextCursor ||
      loadingMore ||
      refreshingHistoryFor === selectedVehicleId
    )
      return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void loadMoreHistory()
      },
      { root: historyScrollContainerRef.current, rootMargin: '250px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [
    loadMoreHistory,
    loadingMore,
    refreshingHistoryFor,
    selectedHistory?.nextCursor,
    selectedVehicleId,
  ])

  const historyLoadMoreControl = selectedHistory?.nextCursor ? (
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
      {(loadingMore || refreshingHistoryFor === selectedVehicleId) && (
        <span className="history-load-status" role="status">
          {t`Loading service history...`}
        </span>
      )}
      <div ref={historyLoadTriggerRef} className="history-load-sentinel" aria-hidden="true" />
    </div>
  ) : null

  function selectVehicle(id: string) {
    setSelectedId(id)
    try {
      window.localStorage.setItem(storageKey, id)
      setNotice('')
      setNoticeIsError(false)
      setHistoryLoadErrorFor(null)
    } catch {
      setNotice(
        t`Error: Browser storage is unavailable, so this selection will not be remembered after refresh.`,
      )
      setNoticeIsError(true)
    }
  }

  function navigateToSection(section: DashboardSection) {
    if (section === 'remarks') {
      setActiveSection('remarks')
      if (pathname !== '/remarks') router.push('/remarks')
      return
    }

    if (pathname === '/remarks') {
      router.push(`/#${section}`)
      return
    }

    setActiveSection(section)
    const hash = `#${section}`
    if (window.location.hash !== hash) {
      window.history.pushState(
        null,
        '',
        `${window.location.pathname}${window.location.search}${hash}`,
      )
    }
  }

  function run(action: () => Promise<void>, success: string) {
    setNotice('')
    setNoticeIsError(false)
    startTransition(async () => {
      try {
        await action()
        clearHistoryCache()
        setNotice(success)
        setNoticeIsError(false)
        window.location.reload()
      } catch (error) {
        setNotice(
          error instanceof Error
            ? (errorTranslations[error.message] ?? error.message)
            : t`Something went wrong. Please try again.`,
        )
        setNoticeIsError(true)
      }
    })
  }

  function confirmPendingAction() {
    if (!confirmation) return
    const target = confirmation
    setConfirmation(null)
    if (target.type === 'record')
      run(() => removeMaintenance(target.recordId), t`Service visit deleted.`)
    else run(() => deleteVehicle(target.vehicleId), t`Vehicle removed.`)
  }

  if (!selectionReady) return <DashboardLoading />

  return (
    <div className="shell">
      <DashboardSidebar
        activeSection={activeSection}
        displayName={displayName}
        vehicleCount={vehicles.length}
        onNavigate={navigateToSection}
        isMobileOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
      />
      {isMobileMenuOpen ? (
        <button
          className="mobile-menu-backdrop"
          type="button"
          aria-label={t`Close navigation menu`}
          onClick={() => setIsMobileMenuOpen(false)}
        />
      ) : null}

      <main className="main" id="overview">
        <header className="topbar">
          <div className="crumb">
            {t`Workspace`} <span>/</span>{' '}
            {activeSection === 'garage'
              ? t`My garage`
              : activeSection === 'timeline'
                ? t`Service history`
                : activeSection === 'remarks'
                  ? t`Remarks`
                  : t`Overview`}
          </div>
          <div className="top-actions">
            <span className="live-dot">
              <i /> {t`All systems ready`}
            </span>
            <LanguageSwitcher />
            <button
              className="mobile-menu-toggle icon-button"
              type="button"
              aria-label={isMobileMenuOpen ? t`Close navigation menu` : t`Open navigation menu`}
              aria-expanded={isMobileMenuOpen}
              aria-controls="dashboard-sidebar"
              onClick={() => setIsMobileMenuOpen((open) => !open)}
            >
              {isMobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>
        {activeSection === 'remarks' ? (
          <RemarkManagement onHistoryChanged={clearHistoryCache} />
        ) : (
          <>
            <section className="welcome">
              <div>
                <div className="eyebrow">
                  <Sparkles size={13} /> {t`YOUR GARAGE, IN GOOD ORDER`}
                </div>
                <h1>{greeting ? t`Good ${greeting}, ${name}.` : t`Welcome, ${name}.`}</h1>
                <p>{t`Stay ahead of every mile. Your vehicle care, all in one place.`}</p>
              </div>
            </section>

            {(notice || historyLoadError) && (
              <div
                className={`notice ${noticeIsError || historyLoadError ? 'error' : ''}`}
                role="status"
              >
                {historyLoadError ? t`Could not load service history. Please try again.` : notice}
              </div>
            )}
            <section
              key={selectedVehicleId ?? 'no-vehicle'}
              className="stat-grid vehicle-data-enter"
              aria-label={t`Maintenance summary`}
            >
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
                value={latest && daysSince !== null ? daysAgo(daysSince) : '—'}
                note={latest ? dateLabel(latest.serviceDate, locale) : t`No visits yet`}
                accent="violet"
              />
            </section>

            <section className="content-grid">
              <div className="primary-column">
                <div className="section-heading" id="garage">
                  <div>
                    <div className="eyebrow">{t`YOUR VEHICLES`}</div>
                    <h2>
                      <Trans>Garage</Trans>{' '}
                      <span className="subcount">
                        {vehicles.length.toString().padStart(2, '0')}
                      </span>
                    </h2>
                  </div>
                  <button
                    className="button quiet"
                    onClick={() => {
                      setEditingVehicle(null)
                      setDialog('vehicle')
                    }}
                  >
                    <CirclePlus size={16} /> {t`Add Motor Vehicle`}
                  </button>
                </div>
                {vehicles.length ? (
                  <div className="vehicle-list">
                    {vehicles.map((vehicle) => (
                      <button
                        key={vehicle.id}
                        className={`vehicle-card ${vehicle.id === selected?.id ? 'selected' : ''}`}
                        onClick={() => selectVehicle(vehicle.id)}
                        aria-pressed={vehicle.id === selected?.id}
                      >
                        <span className="vehicle-icon">
                          {vehicle.name.toLowerCase().includes('motor') ||
                          vehicle.name.toLowerCase().includes('bike') ? (
                            <Bike size={20} />
                          ) : (
                            <CarFront size={21} />
                          )}
                        </span>
                        <span className="vehicle-info">
                          <strong>{vehicle.name}</strong>
                          <small>
                            {vehicle.plateNumber || t`No plate number`}
                            {vehicle.id === selected?.id && (
                              <>
                                {' '}
                                <i />{' '}
                                {historyLoading
                                  ? '…'
                                  : `${totalVisits} ${vehicleVisits(totalVisits)}`}
                              </>
                            )}
                          </small>
                        </span>
                        <span className="vehicle-select">
                          {vehicle.id === selected?.id ? (
                            <Check size={15} />
                          ) : (
                            <ArrowDownRight size={15} />
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty-garage">
                    <div className="empty-icon">
                      <CarFront size={23} />
                    </div>
                    <strong>{t`Your garage is ready`}</strong>
                    <span>{t`Add your first vehicle to start tracking its care.`}</span>
                    <button
                      className="button primary"
                      onClick={() => {
                        setEditingVehicle(null)
                        setDialog('vehicle')
                      }}
                    >
                      <CirclePlus size={16} /> {t`Add your first vehicle`}
                    </button>
                  </div>
                )}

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
                      onClick={() => setDialog('service')}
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
                    <div
                      key={selectedVehicleId}
                      className="empty-history history-state-enter"
                      aria-live="polite"
                    >
                      <div className="empty-icon">
                        <Wrench size={22} />
                      </div>
                      <strong>{t`Loading service history...`}</strong>
                    </div>
                  ) : filtered.length ? (
                    <div key={selectedVehicleId} className="timeline history-state-enter">
                      {filtered.map((record, index) => {
                        const sum = maintenanceTotals(record.items)
                        return (
                          <article
                            className={`timeline-row${index === 0 ? ' timeline-row-latest' : ''}`}
                            key={record.id}
                          >
                            <div className="timeline-rail">
                              {currentTime ? (
                                <span className="timeline-age">
                                  {serviceAgeLabel(record.serviceDate)}
                                </span>
                              ) : null}
                              <span
                                className={`timeline-node${index === 0 ? ' timeline-node-latest' : ''}`}
                              >
                                {index === 0 ? <span className="node-core" /> : null}
                              </span>
                            </div>
                            <div
                              className={`record-card${index === 0 ? ' record-card-latest' : ''}`}
                            >
                              <header className="record-head">
                                <div>
                                  <span className="record-date">
                                    {dateLabel(record.serviceDate, locale)}
                                  </span>
                                  <span className="record-meta">
                                    {record.odometerKm ? (
                                      <span
                                        className={`record-odometer${index === 0 ? '' : ' record-odometer-previous'}`}
                                      >
                                        <Gauge size={13} aria-hidden="true" />
                                        {record.odometerKm.toLocaleString()} km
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
                                    onClick={() => {
                                      setEditing(record)
                                      setDialog('service')
                                    }}
                                  >
                                    <Edit size={15} />
                                  </button>
                                  <button
                                    className="delete-record-button"
                                    aria-label={t`Delete service record`}
                                    onClick={() =>
                                      setConfirmation({ type: 'record', recordId: record.id })
                                    }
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
                                      {Number(item.priceUsd) !== 0 &&
                                        usd(Number(item.priceUsd), locale)}
                                    </span>
                                    <span
                                      className="item-price khr-price"
                                      aria-hidden={Number(item.priceKhr) === 0}
                                    >
                                      {Number(item.priceKhr) !== 0 &&
                                        khr(Number(item.priceKhr), locale)}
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
                    <div key={selectedVehicleId} className="empty-history history-state-enter">
                      <div className="empty-icon">
                        <Search size={21} />
                      </div>
                      <strong>
                        {query ? t`No matching service items` : t`No service visits yet`}
                      </strong>
                      <span>
                        {query
                          ? t`Try another part name or clear your search.`
                          : t`Your maintenance entries will appear here.`}
                      </span>
                      {!query && (
                        <button className="text-button" onClick={() => setDialog('service')}>
                          {t`Add the first service record`} <ArrowUpRight size={14} />
                        </button>
                      )}
                      {historyLoadMoreControl}
                    </div>
                  )}
                </div>
              </div>
              <aside className="insight-column">
                <div
                  key={selectedVehicleId ?? 'no-vehicle'}
                  className="insight-card focus-card vehicle-data-enter"
                >
                  <div className="insight-top">
                    <span className="insight-icon">
                      <Gauge size={17} />
                    </span>
                    <span className="insight-kicker">{t`CURRENT VEHICLE`}</span>
                  </div>
                  {selected ? (
                    <>
                      <h3>{selected.name}</h3>
                      <div className="plate-chip">{selected.plateNumber || t`PLATE NOT ADDED`}</div>
                      <div className="insight-divider" />
                      <div className="insight-data">
                        <span>{t`Visits tracked`}</span>
                        <strong>
                          {historyLoading ? '—' : String(totalVisits).padStart(2, '0')}
                        </strong>
                      </div>
                      <div className="insight-data">
                        <span>{t`Last service`}</span>
                        <strong>{latest ? dateLabel(latest.serviceDate, locale) : '—'}</strong>
                      </div>
                      <div className="insight-data">
                        <span>{t`Lifetime spend`}</span>
                        <strong>{usd(totals.usd, locale)}</strong>
                      </div>
                      <button
                        className="text-button"
                        onClick={() => {
                          setEditingVehicle(selected)
                          setDialog('vehicle')
                        }}
                      >
                        <PenLine size={14} /> {t`Edit vehicle details`}
                      </button>
                      <button
                        className="remove-vehicle"
                        onClick={() =>
                          setConfirmation({
                            type: 'vehicle',
                            vehicleId: selected.id,
                            vehicleName: selected.name,
                          })
                        }
                      >
                        <Trash2 size={14} /> {t`Remove vehicle`}
                      </button>
                    </>
                  ) : (
                    <p className="muted">{t`Choose a vehicle to see its details.`}</p>
                  )}
                </div>
                <div className="tip-card">
                  <div className="tip-icon">
                    <Sparkles size={16} />
                  </div>
                  <span className="insight-kicker">{t`A LITTLE HEAD START`}</span>
                  <h3>
                    {t`Small checks.`}
                    <br />
                    {t`Longer journeys.`}
                  </h3>
                  <p>
                    {t`Keep service dates and mileage up to date to spot patterns in your vehicle care.`}
                  </p>
                </div>
                <div className="privacy-line">
                  <ShieldCheck size={15} />
                  <span>{t`Private by design. Your records belong to your account.`}</span>
                </div>
              </aside>
            </section>
          </>
        )}
      </main>

      {dialog === 'vehicle' && (
        <VehicleDialog
          initial={editingVehicle}
          busy={pending}
          onClose={() => {
            setDialog(null)
            setEditingVehicle(null)
          }}
          onSave={(values) =>
            run(
              async () => {
                if (editingVehicle) await updateVehicle(editingVehicle.id, values)
                else await createVehicle(values)
              },
              editingVehicle ? t`Vehicle details updated.` : t`Vehicle added.`,
            )
          }
        />
      )}
      {dialog === 'service' && selected && (
        <ServiceDialog
          vehicle={selected}
          initial={editing}
          busy={pending}
          onClose={() => {
            setDialog(null)
            setEditing(null)
          }}
          onSave={(values) =>
            run(
              async () => {
                await saveMaintenance(values, editing?.id)
              },
              editing ? t`Service visit updated.` : t`Service visit saved.`,
            )
          }
        />
      )}
      {confirmation && (
        <ConfirmDialog
          title={confirmation.type === 'record' ? t`Delete service visit?` : t`Remove vehicle?`}
          description={
            confirmation.type === 'record'
              ? t`Delete this service visit and its line items?`
              : t`Remove ${vehicleName} and all its service history?`
          }
          confirmLabel={confirmation.type === 'record' ? t`Delete visit` : t`Remove vehicle`}
          onCancel={() => setConfirmation(null)}
          onConfirm={confirmPendingAction}
        />
      )}
    </div>
  )
}
