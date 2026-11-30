'use client'

import { useCallback, useEffect, useRef } from 'react'
import { z } from 'zod'
import { useLocalStorage } from '@/hooks/use-local-storage'
import type { ServiceHistoryCursor, ServiceHistoryPage } from '@/lib/service-history'
import { serviceHistoryPageSchema, serviceHistoryPageSize } from '@/lib/service-history'

const cacheTtlMs = 60_000
const progressTtlMs = 24 * 60 * 60 * 1_000
const maxCachedPages = 10
const cachedPageSchema = z.object({
  type: z.literal('page'),
  savedAt: z.number().int().nonnegative(),
  page: serviceHistoryPageSchema,
})
const cachedProgressSchema = z.object({
  type: z.literal('progress'),
  savedAt: z.number().int().nonnegative(),
  history: serviceHistoryPageSchema,
})
const cachedEntrySchema = z.discriminatedUnion('type', [cachedPageSchema, cachedProgressSchema])
const serviceHistoryCacheSchema = z.record(z.string(), cachedEntrySchema)
type CachedServiceHistoryEntry = z.infer<typeof cachedEntrySchema>
type ServiceHistoryCache = Record<string, CachedServiceHistoryEntry>

const emptyCache: ServiceHistoryCache = {}

function pageKey(
  vehicleId: string,
  cursor?: ServiceHistoryCursor,
  pageSize = serviceHistoryPageSize,
) {
  const cursorKey = cursor
    ? `${encodeURIComponent(cursor.serviceDate)}:${encodeURIComponent(cursor.id)}`
    : 'first'
  return `${encodeURIComponent(vehicleId)}:${pageSize}:${cursorKey}`
}

function progressKey(vehicleId: string) {
  return `${encodeURIComponent(vehicleId)}:progress`
}

function isExpired(entry: CachedServiceHistoryEntry, now: number) {
  const ttl = entry.type === 'progress' ? progressTtlMs : cacheTtlMs
  return entry.savedAt + ttl <= now
}

export function useServiceHistoryLocalCache(userId: string) {
  const storageKey = `motive:service-history-cache:v2:${encodeURIComponent(userId)}`
  const [cache, setCache, isHydrated] = useLocalStorage<ServiceHistoryCache>(storageKey, emptyCache)
  const cacheRef = useRef(cache)

  useEffect(() => {
    cacheRef.current = cache
  }, [cache])

  const readPage = useCallback(
    (vehicleId: string, cursor?: ServiceHistoryCursor, pageSize = serviceHistoryPageSize) => {
      if (!isHydrated) return null
      const parsedCache = serviceHistoryCacheSchema.safeParse(cacheRef.current)
      if (!parsedCache.success) return null

      const entry = parsedCache.data[pageKey(vehicleId, cursor, pageSize)]
      if (entry?.type !== 'page' || entry.savedAt + cacheTtlMs <= Date.now()) return null
      return entry.page
    },
    [isHydrated],
  )

  const readProgress = useCallback(
    (vehicleId: string) => {
      if (!isHydrated) return null
      const parsedCache = serviceHistoryCacheSchema.safeParse(cacheRef.current)
      if (!parsedCache.success) return null

      const entry = parsedCache.data[progressKey(vehicleId)]
      if (entry?.type !== 'progress' || isExpired(entry, Date.now())) return null
      return entry.history
    },
    [isHydrated],
  )

  const writeEntry = useCallback(
    (key: string, entry: CachedServiceHistoryEntry) => {
      setCache((storedCache) => {
        const parsedCache = serviceHistoryCacheSchema.safeParse(storedCache)
        const now = Date.now()
        const activeEntries = parsedCache.success
          ? Object.entries(parsedCache.data).filter(([, value]) => !isExpired(value, now))
          : []
        const nextCache = new Map(activeEntries)
        nextCache.set(key, entry)

        return Object.fromEntries(
          [...nextCache.entries()]
            .sort(([, left], [, right]) => left.savedAt - right.savedAt)
            .slice(-maxCachedPages),
        )
      })
    },
    [setCache],
  )

  const writePage = useCallback(
    (
      vehicleId: string,
      page: ServiceHistoryPage,
      cursor?: ServiceHistoryCursor,
      pageSize = serviceHistoryPageSize,
    ) => {
      writeEntry(pageKey(vehicleId, cursor, pageSize), {
        type: 'page',
        savedAt: Date.now(),
        page,
      })
    },
    [writeEntry],
  )

  const writeProgress = useCallback(
    (vehicleId: string, history: ServiceHistoryPage) => {
      writeEntry(progressKey(vehicleId), {
        type: 'progress',
        savedAt: Date.now(),
        history,
      })
    },
    [writeEntry],
  )

  const clear = useCallback(() => setCache(emptyCache), [setCache])

  return { clear, isHydrated, readPage, readProgress, writePage, writeProgress }
}
