'use server'

import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNotNull, lt, or, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import {
  serviceHistoryRequestSchema,
  type ServiceHistoryCursor,
  type ServiceHistoryPage,
} from '@/lib/service-history'
import { maintenanceItems, maintenanceRecords, maintenanceRemarks, vehicles } from '@/lib/db/schema'

async function currentUserId() {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Unauthorized')
  return session.user.id
}

const vehicleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  plateNumber: z.string().trim().max(24).optional(),
  notes: z.string().trim().max(500).optional(),
})
const vehicleMaintenanceLimitsSchema = z.object({
  odometerLimitKm: z.number().int().min(1).max(1_000_000_000).nullable(),
  oilAgeLimitMonths: z.number().int().min(1).max(1200).nullable(),
})
const vehicleLastOdometerSchema = z.object({
  lastOdometerKm: z.number().int().min(0).max(2_147_483_647).nullable(),
})
const remarkNameSchema = z.string().trim().min(1).max(160)
const remarkSearchSchema = z.string().trim().max(160)
const recordSchema = z.object({
  vehicleId: z.string().min(1),
  serviceDate: z.string().min(1),
  timeZoneOffsetMinutes: z.number().int().min(-840).max(840),
  odometerKm: z.number().int().nonnegative().max(2_147_483_647).optional(),
  trackOdometer: z.boolean(),
  items: z
    .array(
      z.object({
        remark: z.string().trim().min(1).max(160),
        priceUsd: z
          .number()
          .nonnegative()
          .lt(1e24)
          .refine((price) => Number(price.toFixed(6)) === price),
        priceKhr: z
          .number()
          .nonnegative()
          .lt(1e24)
          .refine((price) => Number(price.toFixed(6)) === price),
      }),
    )
    .min(1)
    .max(30),
})

type ServiceHistorySummary = {
  totalVisits: number
  totals: { usd: number; khr: number }
  latestTrackedOdometer: { odometerKm: number; serviceDate: string } | null
}
type ProcessCacheEntry<T> = { value: T; expiresAt: number }

const serviceHistoryCacheTtl = 30_000
const serviceHistoryCacheLimit = 100
const serviceHistoryPageCache = new Map<string, ProcessCacheEntry<ServiceHistoryPage>>()
const serviceHistorySummaryCache = new Map<string, ProcessCacheEntry<ServiceHistorySummary>>()

function readProcessCache<T>(cache: Map<string, ProcessCacheEntry<T>>, key: string) {
  const entry = cache.get(key)
  if (!entry) return undefined
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key)
    return undefined
  }
  cache.delete(key)
  cache.set(key, entry)
  return entry.value
}

function writeProcessCache<T>(cache: Map<string, ProcessCacheEntry<T>>, key: string, value: T) {
  if (!cache.has(key) && cache.size >= serviceHistoryCacheLimit) {
    const oldestKey = cache.keys().next().value
    if (oldestKey !== undefined) cache.delete(oldestKey)
  }
  cache.set(key, { value, expiresAt: Date.now() + serviceHistoryCacheTtl })
}

function serviceHistoryCachePrefix(userId: string) {
  return `${JSON.stringify(userId)}:`
}

function invalidateServiceHistoryCache(userId: string) {
  const prefix = serviceHistoryCachePrefix(userId)
  for (const key of serviceHistoryPageCache.keys()) {
    if (key.startsWith(prefix)) serviceHistoryPageCache.delete(key)
  }
  for (const key of serviceHistorySummaryCache.keys()) {
    if (key.startsWith(prefix)) serviceHistorySummaryCache.delete(key)
  }
}

async function getServiceHistorySummary(userId: string, vehicleId: string) {
  const key = `${serviceHistoryCachePrefix(userId)}${JSON.stringify(vehicleId)}`
  const cachedSummary = readProcessCache(serviceHistorySummaryCache, key)
  if (cachedSummary) return cachedSummary

  const [[result], trackedOdometers] = await Promise.all([
    db
      .select({
        totalVisits: sql<number>`count(distinct ${maintenanceRecords.id})::int`,
        totalUsd: sql<string>`coalesce(sum(${maintenanceItems.priceUsd}), 0)::text`,
        totalKhr: sql<string>`coalesce(sum(${maintenanceItems.priceKhr}), 0)::text`,
      })
      .from(maintenanceRecords)
      .leftJoin(maintenanceItems, eq(maintenanceItems.maintenanceRecordId, maintenanceRecords.id))
      .where(
        and(eq(maintenanceRecords.vehicleId, vehicleId), eq(maintenanceRecords.userId, userId)),
      ),
    db
      .select({
        id: maintenanceRecords.id,
        odometerKm: maintenanceRecords.odometerKm,
        serviceDate: maintenanceRecords.serviceDate,
      })
      .from(maintenanceRecords)
      .where(
        and(
          eq(maintenanceRecords.vehicleId, vehicleId),
          eq(maintenanceRecords.userId, userId),
          eq(maintenanceRecords.trackOdometer, true),
          isNotNull(maintenanceRecords.odometerKm),
        ),
      )
      .orderBy(desc(maintenanceRecords.serviceDate), desc(maintenanceRecords.id))
      .limit(1),
  ])
  const [latestTrackedOdometer] = trackedOdometers
  const summary = {
    totalVisits: result?.totalVisits ?? 0,
    totals: {
      usd: Number(result?.totalUsd ?? '0'),
      khr: Number(result?.totalKhr ?? '0'),
    },
    latestTrackedOdometer:
      latestTrackedOdometer && latestTrackedOdometer.odometerKm !== null
        ? {
            odometerKm: latestTrackedOdometer.odometerKm,
            serviceDate: latestTrackedOdometer.serviceDate.toISOString(),
          }
        : null,
  }
  writeProcessCache(serviceHistorySummaryCache, key, summary)
  return summary
}

export async function createVehicle(input: unknown) {
  const userId = await currentUserId()
  const data = vehicleSchema.parse(input)
  await db.insert(vehicles).values({
    id: randomUUID(),
    userId,
    name: data.name,
    plateNumber: data.plateNumber || null,
    notes: data.notes || null,
  })
  revalidatePath('/')
}

export async function updateVehicle(id: string, input: unknown) {
  const userId = await currentUserId()
  const data = vehicleSchema.parse(input)
  const [updated] = await db
    .update(vehicles)
    .set({ name: data.name, plateNumber: data.plateNumber || null, notes: data.notes || null })
    .where(and(eq(vehicles.id, id), eq(vehicles.userId, userId)))
    .returning({ id: vehicles.id })
  if (!updated) throw new Error('Vehicle not found or access denied')
  revalidatePath('/')
}

export async function updateVehicleMaintenanceLimits(id: string, input: unknown) {
  const userId = await currentUserId()
  const data = vehicleMaintenanceLimitsSchema.parse(input)
  const [updated] = await db
    .update(vehicles)
    .set(data)
    .where(and(eq(vehicles.id, id), eq(vehicles.userId, userId)))
    .returning({ id: vehicles.id })
  if (!updated) throw new Error('Vehicle not found or access denied')
  revalidatePath('/')
}

export async function updateVehicleLastOdometer(id: string, input: unknown) {
  const userId = await currentUserId()
  const data = vehicleLastOdometerSchema.parse(input)
  const [updated] = await db
    .update(vehicles)
    .set({ lastOdometerKm: data.lastOdometerKm, updatedAt: new Date() })
    .where(and(eq(vehicles.id, id), eq(vehicles.userId, userId)))
    .returning({ id: vehicles.id })
  if (!updated) throw new Error('Vehicle not found or access denied')
  revalidatePath('/')
}

export async function deleteVehicle(id: string) {
  const userId = await currentUserId()
  await db.delete(vehicles).where(and(eq(vehicles.id, id), eq(vehicles.userId, userId)))
  invalidateServiceHistoryCache(userId)
  revalidatePath('/')
}

async function findMaintenanceRemarks(userId: string, query: string, limit?: number) {
  const escapedQuery = query.replace(/[!%_]/g, '!$&').toLowerCase()

  const results = db
    .select({ id: maintenanceRemarks.id, name: maintenanceRemarks.name })
    .from(maintenanceRemarks)
    .where(
      and(
        eq(maintenanceRemarks.userId, userId),
        sql`lower(${maintenanceRemarks.name}) LIKE ${`${escapedQuery}%`} ESCAPE '!'`,
      ),
    )
    .orderBy(
      sql`CASE WHEN lower(${maintenanceRemarks.name}) = ${query.toLowerCase()} THEN 0 ELSE 1 END`,
      sql`lower(${maintenanceRemarks.name})`,
    )

  return limit === undefined ? results : results.limit(limit)
}

export async function searchMaintenanceRemarks(query: unknown = '') {
  const userId = await currentUserId()
  const normalizedQuery = remarkSearchSchema.parse(query)
  return findMaintenanceRemarks(userId, normalizedQuery, 20)
}

export async function listMaintenanceRemarks(query: unknown = '') {
  const userId = await currentUserId()
  const normalizedQuery = remarkSearchSchema.parse(query)
  return findMaintenanceRemarks(userId, normalizedQuery)
}

export async function createMaintenanceRemark(input: unknown) {
  const userId = await currentUserId()
  const name = remarkNameSchema.parse(input)
  const [existing] = await db
    .select({ id: maintenanceRemarks.id })
    .from(maintenanceRemarks)
    .where(
      and(
        eq(maintenanceRemarks.userId, userId),
        sql`lower(${maintenanceRemarks.name}) = lower(${name})`,
      ),
    )
    .limit(1)
  if (existing) throw new Error('Remark already exists')

  try {
    await db.insert(maintenanceRemarks).values({ id: randomUUID(), userId, name })
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505' &&
      'constraint' in error &&
      error.constraint === 'maintenance_remark_user_name_unique'
    ) {
      throw new Error('Remark already exists')
    }
    throw error
  }

  revalidatePath('/')
  return name
}

export async function updateMaintenanceRemark(id: string, input: unknown) {
  const userId = await currentUserId()
  const name = remarkNameSchema.parse(input)
  const [duplicate] = await db
    .select({ id: maintenanceRemarks.id })
    .from(maintenanceRemarks)
    .where(
      and(
        eq(maintenanceRemarks.userId, userId),
        sql`lower(${maintenanceRemarks.name}) = lower(${name})`,
        sql`${maintenanceRemarks.id} <> ${id}`,
      ),
    )
    .limit(1)
  if (duplicate) throw new Error('Remark already exists')

  try {
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(maintenanceRemarks)
        .set({ name, updatedAt: new Date() })
        .where(and(eq(maintenanceRemarks.id, id), eq(maintenanceRemarks.userId, userId)))
        .returning({ id: maintenanceRemarks.id })
      if (!updated) throw new Error('Remark not found or access denied')

      await tx
        .update(maintenanceItems)
        .set({ remark: name })
        .where(eq(maintenanceItems.remarkId, id))
    })
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505' &&
      'constraint' in error &&
      error.constraint === 'maintenance_remark_user_name_unique'
    ) {
      throw new Error('Remark already exists')
    }
    throw error
  }

  invalidateServiceHistoryCache(userId)
  revalidatePath('/')
  return name
}

export async function deleteMaintenanceRemark(id: string) {
  const userId = await currentUserId()
  const [deleted] = await db
    .delete(maintenanceRemarks)
    .where(and(eq(maintenanceRemarks.id, id), eq(maintenanceRemarks.userId, userId)))
    .returning({ id: maintenanceRemarks.id })
  if (!deleted) throw new Error('Remark not found or access denied')
  revalidatePath('/')
}

export async function getVehicleServiceHistory(
  vehicleId: string,
  cursorInput?: ServiceHistoryCursor,
  pageSizeInput?: number,
): Promise<ServiceHistoryPage> {
  const userId = await currentUserId()
  const request = serviceHistoryRequestSchema.parse({
    vehicleId,
    cursor: cursorInput,
    pageSize: pageSizeInput,
  })
  const pageKey = `${serviceHistoryCachePrefix(userId)}${JSON.stringify(request.vehicleId)}:${request.pageSize}:${JSON.stringify(request.cursor ?? null)}`
  const cachedPage = readProcessCache(serviceHistoryPageCache, pageKey)
  if (cachedPage) return cachedPage

  const cursor = request.cursor
  const cursorDate = cursor ? new Date(cursor.serviceDate) : undefined
  const [summary, rows] = await Promise.all([
    getServiceHistorySummary(userId, request.vehicleId),
    db
      .select()
      .from(maintenanceRecords)
      .where(
        and(
          eq(maintenanceRecords.vehicleId, request.vehicleId),
          eq(maintenanceRecords.userId, userId),
          cursor && cursorDate
            ? or(
                lt(maintenanceRecords.serviceDate, cursorDate),
                and(
                  eq(maintenanceRecords.serviceDate, cursorDate),
                  lt(maintenanceRecords.id, cursor.id),
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(maintenanceRecords.serviceDate), desc(maintenanceRecords.id))
      .limit(request.pageSize + 1),
  ])
  const hasMore = rows.length > request.pageSize
  const records = rows.slice(0, request.pageSize)
  const recordIds = records.map((record) => record.id)
  const items = recordIds.length
    ? await db
        .select({
          id: maintenanceItems.id,
          maintenanceRecordId: maintenanceItems.maintenanceRecordId,
          remarkId: maintenanceItems.remarkId,
          remark: maintenanceItems.remark,
          priceUsd: maintenanceItems.priceUsd,
          priceKhr: maintenanceItems.priceKhr,
        })
        .from(maintenanceItems)
        .where(inArray(maintenanceItems.maintenanceRecordId, recordIds))
    : []
  const itemsByRecord = new Map<string, (typeof items)[number][]>()
  for (const item of items) {
    const recordItems = itemsByRecord.get(item.maintenanceRecordId) ?? []
    recordItems.push(item)
    itemsByRecord.set(item.maintenanceRecordId, recordItems)
  }
  const pageRecords = records.map((record) => ({
    id: record.id,
    serviceDate: record.serviceDate.toISOString(),
    odometerKm: record.odometerKm,
    trackOdometer: record.trackOdometer,
    items: itemsByRecord.get(record.id) ?? [],
  }))
  const lastRecord = pageRecords[pageRecords.length - 1]
  const page = {
    records: pageRecords,
    nextCursor:
      hasMore && lastRecord ? { id: lastRecord.id, serviceDate: lastRecord.serviceDate } : null,
    summary,
  }
  writeProcessCache(serviceHistoryPageCache, pageKey, page)
  return page
}

export async function saveMaintenance(input: unknown, recordId?: string) {
  const userId = await currentUserId()
  const data = recordSchema.parse(input)
  if (data.trackOdometer && data.odometerKm === undefined)
    throw new Error('Odometer is required to track it')
  const date = new Date(`${data.serviceDate}T12:00:00`)
  const clientToday = new Date(Date.now() - data.timeZoneOffsetMinutes * 60_000)
    .toISOString()
    .slice(0, 10)
  if (Number.isNaN(date.getTime()) || data.serviceDate > clientToday)
    throw new Error('Invalid service date')
  const requestedRemarks = [
    ...new Map(data.items.map((item) => [item.remark.toLowerCase(), item.remark])),
  ]

  const [vehicle] = await db
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(and(eq(vehicles.id, data.vehicleId), eq(vehicles.userId, userId)))
    .limit(1)
  if (!vehicle) throw new Error('Vehicle not found or access denied')

  const lastOdometerKm = await db.transaction(async (tx) => {
    await tx
      .insert(maintenanceRemarks)
      .values(
        requestedRemarks.map(([, name]) => ({
          id: randomUUID(),
          userId,
          name,
        })),
      )
      .onConflictDoNothing()
    const ownedRemarks = await tx
      .select({ id: maintenanceRemarks.id, name: maintenanceRemarks.name })
      .from(maintenanceRemarks)
      .where(
        and(
          eq(maintenanceRemarks.userId, userId),
          inArray(
            sql`lower(${maintenanceRemarks.name})`,
            requestedRemarks.map(([normalizedName]) => normalizedName),
          ),
        ),
      )
    const canonicalRemarkNames = new Map(
      ownedRemarks.map((remark) => [remark.name.toLowerCase(), remark]),
    )
    const items = data.items.map((item) => {
      const remark = canonicalRemarkNames.get(item.remark.toLowerCase())
      if (!remark) throw new Error('Remark not found or access denied')
      return { ...item, remarkId: remark.id, remark: remark.name }
    })

    let id = recordId
    if (recordId) {
      const [existing] = await tx
        .select({ id: maintenanceRecords.id })
        .from(maintenanceRecords)
        .where(and(eq(maintenanceRecords.id, recordId), eq(maintenanceRecords.userId, userId)))
        .limit(1)
      if (!existing) throw new Error('Record not found or access denied')
      await tx
        .update(maintenanceRecords)
        .set({
          vehicleId: data.vehicleId,
          serviceDate: date,
          odometerKm: data.odometerKm ?? null,
          trackOdometer: data.trackOdometer,
          updatedAt: new Date(),
        })
        .where(and(eq(maintenanceRecords.id, recordId), eq(maintenanceRecords.userId, userId)))
      await tx.delete(maintenanceItems).where(eq(maintenanceItems.maintenanceRecordId, recordId))
    } else {
      id = randomUUID()
      await tx.insert(maintenanceRecords).values({
        id,
        userId,
        vehicleId: data.vehicleId,
        serviceDate: date,
        odometerKm: data.odometerKm ?? null,
        trackOdometer: data.trackOdometer,
      })
    }
    await tx.insert(maintenanceItems).values(
      items.map((item) => ({
        id: randomUUID(),
        maintenanceRecordId: id!,
        remarkId: item.remarkId,
        remark: item.remark,
        priceUsd: item.priceUsd.toFixed(6),
        priceKhr: item.priceKhr.toFixed(6),
      })),
    )
    if (data.odometerKm !== undefined) {
      await tx
        .update(vehicles)
        .set({ lastOdometerKm: data.odometerKm, updatedAt: new Date() })
        .where(
          and(
            eq(vehicles.id, data.vehicleId),
            eq(vehicles.userId, userId),
            or(
              sql`${vehicles.lastOdometerKm} IS NULL`,
              lt(vehicles.lastOdometerKm, data.odometerKm),
            ),
          ),
        )
    }
    const [savedVehicle] = await tx
      .select({ lastOdometerKm: vehicles.lastOdometerKm })
      .from(vehicles)
      .where(and(eq(vehicles.id, data.vehicleId), eq(vehicles.userId, userId)))
      .limit(1)
    if (!savedVehicle) throw new Error('Vehicle not found or access denied')
    return savedVehicle.lastOdometerKm
  })
  invalidateServiceHistoryCache(userId)
  revalidatePath('/')
  return lastOdometerKm
}

export async function removeMaintenance(recordId: string) {
  const userId = await currentUserId()
  await db.transaction(async (tx) => {
    const [record] = await tx
      .select({ id: maintenanceRecords.id })
      .from(maintenanceRecords)
      .where(and(eq(maintenanceRecords.id, recordId), eq(maintenanceRecords.userId, userId)))
      .limit(1)
    if (!record) throw new Error('Record not found or access denied')
    await tx.delete(maintenanceItems).where(eq(maintenanceItems.maintenanceRecordId, recordId))
    const [deleted] = await tx
      .delete(maintenanceRecords)
      .where(and(eq(maintenanceRecords.id, recordId), eq(maintenanceRecords.userId, userId)))
      .returning({ id: maintenanceRecords.id })
    if (!deleted) throw new Error('Record not found or access denied')
  })
  invalidateServiceHistoryCache(userId)
  revalidatePath('/')
}
