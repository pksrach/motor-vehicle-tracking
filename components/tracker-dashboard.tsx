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
import { usePathname, useRouter } from 'next/navigation'
import { useLingui } from '@lingui/react/macro'
import { useLanguage } from '@/components/i18n-provider'
import { Gauge, PenLine, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import {
  createVehicle,
  deleteVehicle,
  getVehicleServiceHistory,
  removeMaintenance,
  saveMaintenance,
  updateVehicleLastOdometer,
  updateVehicleMaintenanceLimits,
  updateVehicle,
} from '@/app/actions/tracker'
import { DashboardLoading } from '@/components/dashboard-loading'
import { DashboardHeader } from '@/components/tracker/dashboard-header'
import { GarageSection } from '@/components/tracker/garage-section'
import { DashboardSidebar } from '@/components/tracker/dashboard-sidebar'
import {
  MaintenanceLimitsDialog,
  ServiceDialog,
  VehicleDialog,
} from '@/components/tracker/maintenance-dialogs'
import type { MaintenanceFormValues } from '@/components/tracker/maintenance-dialogs'
import { OverviewSummary } from '@/components/tracker/overview-summary'
import { clearRemarkSearchCache, RemarkManagement } from '@/components/tracker/remark-management'
import { ServiceHistorySection } from '@/components/tracker/service-history-section'
import { useServiceHistoryLocalCache } from '@/lib/service-history-local-cache'
import type {
  DashboardSection,
  MaintenanceRecord,
  MaintenanceVehicle,
} from '@/components/tracker/types'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { serviceHistoryMaxPageSize, serviceHistoryPageSize } from '@/lib/service-history'
import { dateLabel, usd } from '@/lib/utils'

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
    'Odometer is required to track it': t`Enter an odometer reading to track it.`,
    'Record not found or access denied': t`Record not found or access denied`,
    'Remark already exists': t`A remark with this name already exists.`,
    'Remark not found or access denied': t`Remark not found or access denied`,
  }
  const [vehicles, setVehicles] = useState(initialVehicles)
  const [selectedId, setSelectedId] = useState(initialVehicles[0]?.id ?? '')
  const [selectionReady, setSelectionReady] = useState(false)
  const [history, setHistory] = useState<VehicleHistoryState | null>(null)
  const [historyLoadErrorFor, setHistoryLoadErrorFor] = useState<string | null>(null)
  const [refreshingHistoryFor, setRefreshingHistoryFor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreLockRef = useRef(false)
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
  const [dialog, setDialog] = useState<'vehicle' | 'service' | 'limits' | null>(null)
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

  const fetchHistoryThroughCount = useCallback(
    async (vehicleId: string, requestedCount: number, isCancelled?: () => boolean) => {
      const restoreCount = Math.max(serviceHistoryPageSize, requestedCount)
      const firstPageSize = Math.min(restoreCount, serviceHistoryMaxPageSize)
      const firstPage = await getVehicleServiceHistory(vehicleId, undefined, firstPageSize)
      if (isCancelled?.()) return firstPage
      writeCachedHistoryPage(vehicleId, firstPage, undefined, firstPageSize)

      let refreshedHistory = firstPage
      while (
        refreshedHistory.records.length < restoreCount &&
        refreshedHistory.nextCursor &&
        !isCancelled?.()
      ) {
        const cursor = refreshedHistory.nextCursor
        const pageSize = Math.min(
          restoreCount - refreshedHistory.records.length,
          serviceHistoryMaxPageSize,
        )
        const nextPage = await getVehicleServiceHistory(vehicleId, cursor, pageSize)
        if (isCancelled?.()) return refreshedHistory
        writeCachedHistoryPage(vehicleId, nextPage, cursor, pageSize)
        refreshedHistory = {
          records: [...refreshedHistory.records, ...nextPage.records],
          nextCursor: nextPage.nextCursor,
          summary: nextPage.summary,
        }
      }

      return refreshedHistory
    },
    [writeCachedHistoryPage],
  )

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
        const refreshedHistory = await fetchHistoryThroughCount(
          selectedVehicleId,
          restoreCount,
          () => cancelled,
        )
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
    fetchHistoryThroughCount,
    writeCachedHistoryProgress,
  ])

  const latest = records[0]
  const greeting = currentTime
    ? currentTime.getHours() < 12
      ? t`morning`
      : currentTime.getHours() < 18
        ? t`afternoon`
        : t`evening`
    : null
  const name = displayName.split(' ')[0]
  const loadMoreHistory = useCallback(
    async (pageSize: number) => {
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
        const cachedPage = readCachedHistoryPage(vehicleId, cursor, pageSize)
        const nextPage = cachedPage ?? (await getVehicleServiceHistory(vehicleId, cursor, pageSize))
        if (!cachedPage) writeCachedHistoryPage(vehicleId, nextPage, cursor, pageSize)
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
    },
    [
      readCachedHistoryPage,
      refreshingHistoryFor,
      selectedHistory,
      selectedVehicleId,
      writeCachedHistoryPage,
      writeCachedHistoryProgress,
    ],
  )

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

  function reportActionError(error: unknown) {
    setNotice(
      error instanceof Error
        ? (errorTranslations[error.message] ?? error.message)
        : t`Something went wrong. Please try again.`,
    )
    setNoticeIsError(true)
  }

  function saveService(values: MaintenanceFormValues) {
    const vehicleId = selected?.id
    if (!vehicleId) return
    const recordId = editing?.id
    const success = recordId ? t`Service visit updated.` : t`Service visit saved.`
    const historyCount = selectedHistory?.records.length ?? serviceHistoryPageSize
    setNotice('')
    setNoticeIsError(false)
    startTransition(async () => {
      try {
        const lastOdometerKm = await saveMaintenance(values, recordId)
        clearRemarkSearchCache(userId)
        setVehicles((current) =>
          current.map((vehicle) =>
            vehicle.id === vehicleId ? { ...vehicle, lastOdometerKm } : vehicle,
          ),
        )
      } catch (error) {
        reportActionError(error)
        return
      }

      clearHistoryCache()
      setDialog(null)
      setEditing(null)
      setNotice(success)
      setNoticeIsError(false)
      setRefreshingHistoryFor(vehicleId)
      setHistoryLoadErrorFor((current) => (current === vehicleId ? null : current))

      try {
        const refreshedHistory = await fetchHistoryThroughCount(vehicleId, historyCount)
        setHistory((current) =>
          current && current.vehicleId !== vehicleId ? current : { vehicleId, ...refreshedHistory },
        )
        writeCachedHistoryProgress(vehicleId, refreshedHistory)
        setRefreshingHistoryFor((current) => (current === vehicleId ? null : current))
        setHistoryLoadErrorFor((current) => (current === vehicleId ? null : current))
      } catch {
        setRefreshingHistoryFor((current) => (current === vehicleId ? null : current))
        setHistoryLoadErrorFor(vehicleId)
      }
    })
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
        reportActionError(error)
      }
    })
  }

  function deleteServiceRecord(recordId: string) {
    const vehicleId = selectedVehicleId
    if (!vehicleId) return

    const historyCount = Math.max(serviceHistoryPageSize, selectedHistory?.records.length ?? 0)
    setNotice('')
    setNoticeIsError(false)
    startTransition(async () => {
      try {
        await removeMaintenance(recordId)
      } catch (error) {
        reportActionError(error)
        return
      }

      clearHistoryCache()
      setNotice(t`Service visit deleted.`)
      setNoticeIsError(false)
      setRefreshingHistoryFor(vehicleId)
      setHistoryLoadErrorFor((current) => (current === vehicleId ? null : current))

      try {
        const refreshedHistory = await fetchHistoryThroughCount(vehicleId, historyCount)
        setHistory((current) =>
          current && current.vehicleId !== vehicleId ? current : { vehicleId, ...refreshedHistory },
        )
        writeCachedHistoryProgress(vehicleId, refreshedHistory)
        setHistoryLoadErrorFor((current) => (current === vehicleId ? null : current))
      } catch {
        setHistoryLoadErrorFor(vehicleId)
      } finally {
        setRefreshingHistoryFor((current) => (current === vehicleId ? null : current))
      }
    })
  }

  async function saveLastOdometer(value: number | null) {
    if (!selected) return false
    setNotice('')
    setNoticeIsError(false)
    try {
      await updateVehicleLastOdometer(selected.id, { lastOdometerKm: value })
      setVehicles((current) =>
        current.map((vehicle) =>
          vehicle.id === selected.id ? { ...vehicle, lastOdometerKm: value } : vehicle,
        ),
      )
      setNotice(t`Vehicle details updated.`)
      return true
    } catch (error) {
      reportActionError(error)
      return false
    }
  }

  function confirmPendingAction() {
    if (!confirmation) return
    const target = confirmation
    setConfirmation(null)
    if (target.type === 'record') deleteServiceRecord(target.recordId)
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
        <DashboardHeader
          activeSection={activeSection}
          isMobileMenuOpen={isMobileMenuOpen}
          onToggleMobileMenu={() => setIsMobileMenuOpen((open) => !open)}
        />
        {activeSection === 'remarks' ? (
          <RemarkManagement userId={userId} onHistoryChanged={clearHistoryCache} />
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
            <OverviewSummary
              key={selectedVehicleId ?? 'no-vehicle'}
              totalVisits={totalVisits}
              totals={totals}
              latestServiceDate={latest?.serviceDate}
              lastOdometerKm={selected?.lastOdometerKm ?? null}
              latestTrackedOdometer={selectedHistory?.summary.latestTrackedOdometer ?? null}
              odometerLimitKm={selected?.odometerLimitKm ?? null}
              oilAgeLimitMonths={selected?.oilAgeLimitMonths ?? null}
              currentTime={currentTime}
              onEditLimits={selected ? () => setDialog('limits') : undefined}
              onSaveLastOdometer={selected ? saveLastOdometer : undefined}
            />

            <section className="content-grid">
              <div className="primary-column">
                <GarageSection
                  vehicles={vehicles}
                  selectedVehicleId={selected?.id}
                  historyLoading={historyLoading}
                  totalVisits={totalVisits}
                  onSelectVehicle={selectVehicle}
                  onAddVehicle={() => {
                    setEditingVehicle(null)
                    setDialog('vehicle')
                  }}
                />

                <ServiceHistorySection
                  userId={userId}
                  selected={selected}
                  records={records}
                  historyLoading={historyLoading}
                  currentTime={currentTime}
                  loadingMore={loadingMore}
                  isRefreshing={refreshingHistoryFor === selectedVehicleId}
                  hasMore={Boolean(selectedHistory?.nextCursor)}
                  onLoadMore={loadMoreHistory}
                  onAddService={() => setDialog('service')}
                  onEditRecord={(record) => {
                    setEditing(record)
                    setDialog('service')
                  }}
                  onDeleteRecord={(recordId) => setConfirmation({ type: 'record', recordId })}
                />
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
          remarkCacheScope={userId}
          onClose={() => {
            setDialog(null)
            setEditing(null)
          }}
          onSave={saveService}
        />
      )}
      {dialog === 'limits' && selected && (
        <MaintenanceLimitsDialog
          vehicle={selected}
          busy={pending}
          onClose={() => setDialog(null)}
          onSave={(values) =>
            run(
              () => updateVehicleMaintenanceLimits(selected.id, values),
              t`Maintenance limits updated.`,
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
