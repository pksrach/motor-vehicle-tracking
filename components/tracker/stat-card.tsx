import type { ReactNode } from 'react'

export function DashboardStat({
  icon,
  label,
  value,
  valueTone,
  note,
  accent,
}: {
  icon: ReactNode
  label: string
  value: string
  valueTone?: 'usd' | 'khr'
  note: string
  accent: string
}) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${accent}`}>{icon}</span>
      <span className="stat-label">{label}</span>
      <strong className={`stat-value${valueTone ? ` ${valueTone}-price` : ''}`}>{value}</strong>
      <span className="stat-note">{note}</span>
    </article>
  )
}
