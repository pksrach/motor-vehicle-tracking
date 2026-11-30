import type { ReactNode } from 'react'

export function DashboardStat({
  icon,
  label,
  value,
  valueTone,
  note,
  accent,
  details,
  action,
  warning = false,
}: {
  icon: ReactNode
  label: string
  value: string
  valueTone?: 'usd' | 'khr'
  note: string
  accent: string
  details?: ReactNode
  action?: ReactNode
  warning?: boolean
}) {
  return (
    <article className={`stat-card${warning ? ' stat-card-warning' : ''}`}>
      <span className={`stat-icon ${accent}`}>{icon}</span>
      <span className="stat-label">{label}</span>
      <strong className={`stat-value${valueTone ? ` ${valueTone}-price` : ''}`}>{value}</strong>
      <span className="stat-note">{note}</span>
      {details}
      {action}
    </article>
  )
}
