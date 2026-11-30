import { pool } from './index'

const statements = [
  `CREATE TABLE IF NOT EXISTS "user" (
    "id" text PRIMARY KEY,
    "name" text,
    "email" text NOT NULL UNIQUE,
    "passwordHash" text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp with time zone NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "vehicle" (
    "id" text PRIMARY KEY,
    "userId" text NOT NULL,
    "name" text NOT NULL,
    "plateNumber" text,
    "notes" text,
    "lastOdometerKm" integer,
    "odometerLimitKm" integer,
    "oilAgeLimitMonths" integer,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp with time zone NOT NULL DEFAULT now()
  )`,
  `DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'vehicle'
          AND column_name = 'lastOdometerKm'
      ) THEN
        ALTER TABLE "vehicle" ADD COLUMN "lastOdometerKm" integer;
        UPDATE "vehicle" AS vehicle
        SET "lastOdometerKm" = (
          SELECT record."odometerKm"
          FROM "maintenance_record" AS record
          WHERE record."vehicleId" = vehicle."id"
            AND record."userId" = vehicle."userId"
            AND record."odometerKm" IS NOT NULL
          ORDER BY record."serviceDate" DESC, record."id" DESC
          LIMIT 1
        )
        WHERE EXISTS (
          SELECT 1
          FROM "maintenance_record" AS record
          WHERE record."vehicleId" = vehicle."id"
            AND record."userId" = vehicle."userId"
            AND record."odometerKm" IS NOT NULL
        );
      END IF;
    END
  $$`,
  'ALTER TABLE "vehicle" ADD COLUMN IF NOT EXISTS "odometerLimitKm" integer',
  'ALTER TABLE "vehicle" ADD COLUMN IF NOT EXISTS "oilAgeLimitMonths" integer',
  `CREATE TABLE IF NOT EXISTS "maintenance_record" (
    "id" text PRIMARY KEY,
    "userId" text NOT NULL,
    "vehicleId" text NOT NULL,
    "serviceDate" timestamp with time zone NOT NULL,
    "odometerKm" integer,
    "trackOdometer" boolean NOT NULL DEFAULT false,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp with time zone NOT NULL DEFAULT now()
  )`,
  `DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'maintenance_record'
          AND column_name = 'trackOdometer'
      ) THEN
        ALTER TABLE "maintenance_record"
          ADD COLUMN "trackOdometer" boolean NOT NULL DEFAULT true;
        ALTER TABLE "maintenance_record"
          ALTER COLUMN "trackOdometer" SET DEFAULT false;
      END IF;
    END
  $$`,
  `CREATE TABLE IF NOT EXISTS "maintenance_item" (
    "id" text PRIMARY KEY,
    "maintenanceRecordId" text NOT NULL,
    "remark_id" text,
    "remark" text NOT NULL,
    "priceUsd" numeric(30, 6) NOT NULL DEFAULT '0',
    "priceKhr" numeric(30, 6) NOT NULL DEFAULT '0',
    "createdAt" timestamp with time zone NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "maintenance_remark" (
    "id" text PRIMARY KEY,
    "userId" text NOT NULL,
    "name" text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
    "updatedAt" timestamp with time zone NOT NULL DEFAULT now()
  )`,
  'ALTER TABLE "maintenance_item" ADD COLUMN IF NOT EXISTS "remark_id" text',
  'ALTER TABLE "maintenance_remark" ADD COLUMN IF NOT EXISTS "updatedAt" timestamp with time zone NOT NULL DEFAULT now()',
  `DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'maintenance_item_remark_id_fkey'
          AND conrelid = '"maintenance_item"'::regclass
      ) THEN
        ALTER TABLE "maintenance_item"
          ADD CONSTRAINT "maintenance_item_remark_id_fkey"
          FOREIGN KEY ("remark_id") REFERENCES "maintenance_remark" ("id") ON DELETE SET NULL;
      END IF;
    END
  $$`,
  `DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'maintenance_item'
          AND column_name = 'quantity'
      ) THEN
        ALTER TABLE "maintenance_item"
          ALTER COLUMN "priceUsd" TYPE numeric(30, 6)
          USING ("priceUsd" * "quantity")::numeric(30, 6);
        ALTER TABLE "maintenance_item"
          ALTER COLUMN "priceKhr" TYPE numeric(30, 6)
          USING ("priceKhr" * "quantity")::numeric(30, 6);
        ALTER TABLE "maintenance_item" DROP COLUMN "quantity";
      END IF;
    END
  $$`,
  `DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'maintenance_item'
          AND column_name = 'priceUsd'
          AND (
            data_type <> 'numeric'
            OR numeric_scale IS DISTINCT FROM 6
            OR numeric_precision IS DISTINCT FROM 30
          )
      ) THEN
        ALTER TABLE "maintenance_item"
          ALTER COLUMN "priceUsd" TYPE numeric(30, 6)
          USING "priceUsd"::numeric(30, 6);
      END IF;
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'maintenance_item'
          AND column_name = 'priceKhr'
          AND (
            data_type <> 'numeric'
            OR numeric_scale IS DISTINCT FROM 6
            OR numeric_precision IS DISTINCT FROM 30
          )
      ) THEN
        ALTER TABLE "maintenance_item"
          ALTER COLUMN "priceKhr" TYPE numeric(30, 6)
          USING "priceKhr"::numeric(30, 6);
      END IF;
    END
  $$`,
  'CREATE INDEX IF NOT EXISTS "vehicle_user_idx" ON "vehicle" ("userId")',
  'CREATE INDEX IF NOT EXISTS "maintenance_record_user_vehicle_date_idx" ON "maintenance_record" ("userId", "vehicleId", "serviceDate")',
  'CREATE INDEX IF NOT EXISTS "maintenance_item_record_idx" ON "maintenance_item" ("maintenanceRecordId")',
  'CREATE INDEX IF NOT EXISTS "maintenance_item_remark_idx" ON "maintenance_item" ("remark_id")',
  'CREATE UNIQUE INDEX IF NOT EXISTS "maintenance_remark_user_name_unique" ON "maintenance_remark" ("userId", lower("name"))',
  `UPDATE "maintenance_item" AS item
    SET "remark_id" = remark."id"
    FROM "maintenance_record" AS record, "maintenance_remark" AS remark
    WHERE record."id" = item."maintenanceRecordId"
      AND remark."userId" = record."userId"
      AND lower(btrim(remark."name")) = lower(btrim(item."remark"))
      AND item."remark_id" IS NULL`,
]

export async function initializeDatabase() {
  for (const statement of statements) {
    await pool.query(statement)
  }
}
