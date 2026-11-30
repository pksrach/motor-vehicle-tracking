import { z } from 'zod'

export const serviceHistoryPageSize = 5
export const serviceHistoryMaxPageSize = 50
export const serviceHistoryPageSizeOptions = [5, 10, 20, 50] as const

export const serviceHistoryCursorSchema = z.object({
  id: z.string().min(1).max(128),
  serviceDate: z.iso.datetime(),
})

export const serviceHistoryRequestSchema = z.object({
  vehicleId: z.string().min(1).max(128),
  cursor: serviceHistoryCursorSchema.optional(),
  pageSize: z.number().int().min(1).max(serviceHistoryMaxPageSize).default(serviceHistoryPageSize),
})

export const serviceHistoryPageSchema = z.object({
  records: z.array(
    z.object({
      id: z.string(),
      serviceDate: z.iso.datetime(),
      odometerKm: z.number().nullable(),
      trackOdometer: z.boolean(),
      items: z.array(
        z.object({
          id: z.string(),
          maintenanceRecordId: z.string(),
          remarkId: z.string().nullable(),
          remark: z.string(),
          priceUsd: z.string(),
          priceKhr: z.string(),
        }),
      ),
    }),
  ),
  nextCursor: serviceHistoryCursorSchema.nullable(),
  summary: z.object({
    totalVisits: z.number().int().nonnegative(),
    totals: z.object({
      usd: z.number(),
      khr: z.number(),
    }),
    latestOdometer: z
      .object({
        odometerKm: z.number().int().nonnegative(),
        serviceDate: z.iso.datetime(),
      })
      .nullable(),
    latestTrackedOdometer: z
      .object({
        odometerKm: z.number().int().nonnegative(),
        serviceDate: z.iso.datetime(),
      })
      .nullable(),
    previousTrackedOdometer: z
      .object({
        odometerKm: z.number().int().nonnegative(),
        serviceDate: z.iso.datetime(),
      })
      .nullable(),
  }),
})

export type ServiceHistoryCursor = z.infer<typeof serviceHistoryCursorSchema>
export type ServiceHistoryPage = z.infer<typeof serviceHistoryPageSchema>
