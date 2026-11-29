import { redirect } from 'next/navigation'
import { auth } from '@/auth'

export async function requireUser() {
  const session = await auth()
  if (!session) return redirect('/login')

  const user = session.user
  if (!user || !user.id) return redirect('/login')

  return user
}
