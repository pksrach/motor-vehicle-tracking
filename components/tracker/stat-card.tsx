import type { ReactNode } from 'react'

export function DashboardStat({
  icon,
  label,
  value,
  note,
  accent,
}: {
  icon: ReactNode
  label: string
  value: string
  note: string
  accent: string
}) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${accent}`}>{icon}</span>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      <span className="stat-note">{note}</span>
    </article>
  )
}
