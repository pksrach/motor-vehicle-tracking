import { redirect } from 'next/navigation'
import { desc, eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { TrackerDashboard } from '@/components/tracker-dashboard'
import { db } from '@/lib/db'
import { vehicles } from '@/lib/db/schema'

export default async function RemarksPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/login')

  const userId = session.user.id
  const payload = await db
    .select({
      id: vehicles.id,
      name: vehicles.name,
      plateNumber: vehicles.plateNumber,
      notes: vehicles.notes,
    })
    .from(vehicles)
    .where(eq(vehicles.userId, userId))
    .orderBy(desc(vehicles.createdAt))

  return (
    <TrackerDashboard
      vehicles={payload}
      userId={userId}
      userName={session.user.name || session.user.email || 'Driver'}
      initialSection="remarks"
    />
  )
}
