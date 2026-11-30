import { notFound } from 'next/navigation'
import { and, desc, eq } from 'drizzle-orm'
import { cookies } from 'next/headers'
import { PrintReport as PrintReportView } from '@/components/print-report'
import { requireUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { maintenanceItems, maintenanceRecords, vehicles } from '@/lib/db/schema'
import { isLocale, type Locale } from '@/lib/i18n'
import { formatReportDate, maintenanceTotals } from '@/lib/utils'

export default async function PrintReport({ params }: { params: Promise<{ vehicleId: string }> }) {
  const user = await requireUser()
  const userId = user.id
  const cookieStore = await cookies()
  const localeValue = cookieStore.get('locale')?.value ?? 'en'
  const locale: Locale = isLocale(localeValue) ? localeValue : 'en'
  const { vehicleId } = await params
  const [foundVehicle] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.userId, userId)))
    .limit(1)
  if (!foundVehicle) return notFound()
  const vehicle = foundVehicle
  const records = await db
    .select()
    .from(maintenanceRecords)
    .where(and(eq(maintenanceRecords.vehicleId, vehicle.id), eq(maintenanceRecords.userId, userId)))
    .orderBy(desc(maintenanceRecords.serviceDate))
  const entries = records.length
    ? await db
        .select({
          recordId: maintenanceItems.maintenanceRecordId,
          remark: maintenanceItems.remark,
          priceUsd: maintenanceItems.priceUsd,
          priceKhr: maintenanceItems.priceKhr,
        })
        .from(maintenanceItems)
        .innerJoin(
          maintenanceRecords,
          eq(maintenanceItems.maintenanceRecordId, maintenanceRecords.id),
        )
        .where(
          and(eq(maintenanceRecords.vehicleId, vehicle.id), eq(maintenanceRecords.userId, userId)),
        )
        .orderBy(desc(maintenanceRecords.serviceDate))
    : []
  const recordDates = new Map(
    records.map((record) => [record.id, formatReportDate(record.serviceDate, locale)]),
  )
  const reportEntries = entries.map((item) => ({
    ...item,
    date: recordDates.get(item.recordId) || '—',
  }))
  const totals = maintenanceTotals(entries)
  return (
    <PrintReportView
      vehicle={{
        name: vehicle.name,
        plateNumber: vehicle.plateNumber,
        lastOdometerKm: vehicle.lastOdometerKm,
      }}
      owner={user.name || user.email || ''}
      exportedAt={formatReportDate(new Date(), locale)}
      entries={reportEntries}
      totals={totals}
      initialLocale={locale}
    />
  )
}
