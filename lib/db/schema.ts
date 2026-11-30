import { sql } from 'drizzle-orm'
import {
  pgTable,
  text,
  timestamp,
  integer,
  numeric,
  boolean,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const users = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name'),
  email: text('email').notNull().unique(),
  passwordHash: text('passwordHash').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

export const vehicles = pgTable(
  'vehicle',
  {
    id: text('id').primaryKey(),
    userId: text('userId').notNull(),
    name: text('name').notNull(),
    plateNumber: text('plateNumber'),
    notes: text('notes'),
    lastOdometerKm: integer('lastOdometerKm'),
    odometerLimitKm: integer('odometerLimitKm'),
    oilAgeLimitMonths: integer('oilAgeLimitMonths'),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('vehicle_user_idx').on(table.userId)],
)

export const maintenanceRecords = pgTable(
  'maintenance_record',
  {
    id: text('id').primaryKey(),
    userId: text('userId').notNull(),
    vehicleId: text('vehicleId').notNull(),
    serviceDate: timestamp('serviceDate', { withTimezone: true }).notNull(),
    odometerKm: integer('odometerKm'),
    trackOdometer: boolean('trackOdometer').notNull().default(false),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('maintenance_record_user_vehicle_date_idx').on(
      table.userId,
      table.vehicleId,
      table.serviceDate,
    ),
  ],
)

export const maintenanceRemarks = pgTable(
  'maintenance_remark',
  {
    id: text('id').primaryKey(),
    userId: text('userId').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('maintenance_remark_user_name_unique').on(table.userId, sql`lower(${table.name})`),
  ],
)

export const maintenanceItems = pgTable(
  'maintenance_item',
  {
    id: text('id').primaryKey(),
    maintenanceRecordId: text('maintenanceRecordId').notNull(),
    remarkId: text('remark_id').references(() => maintenanceRemarks.id, { onDelete: 'set null' }),
    remark: text('remark').notNull(),
    priceUsd: numeric('priceUsd', { precision: 30, scale: 6 }).notNull().default('0'),
    priceKhr: numeric('priceKhr', { precision: 30, scale: 6 }).notNull().default('0'),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('maintenance_item_record_idx').on(table.maintenanceRecordId),
    index('maintenance_item_remark_idx').on(table.remarkId),
  ],
)
