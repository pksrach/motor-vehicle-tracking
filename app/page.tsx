import { desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { vehicles } from '@/lib/db/schema'
import { TrackerDashboard } from '@/components/tracker-dashboard'

export default async function Home() {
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
    />
  )
}
