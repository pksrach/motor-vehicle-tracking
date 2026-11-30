import { desc, eq } from 'drizzle-orm'
import { TrackerDashboard } from '@/components/tracker-dashboard'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { vehicles } from '@/lib/db/schema'

export default async function RemarksPage() {
  const user = await requireUser()

  const userId = user.id
  const payload = await db
    .select({
      id: vehicles.id,
      name: vehicles.name,
      plateNumber: vehicles.plateNumber,
      notes: vehicles.notes,
      lastOdometerKm: vehicles.lastOdometerKm,
      odometerLimitKm: vehicles.odometerLimitKm,
      oilAgeLimitMonths: vehicles.oilAgeLimitMonths,
    })
    .from(vehicles)
    .where(eq(vehicles.userId, userId))
    .orderBy(desc(vehicles.createdAt))

  return (
    <TrackerDashboard
      vehicles={payload}
      userId={userId}
      userName={user.name || user.email || 'Driver'}
      initialSection="remarks"
    />
  )
}
