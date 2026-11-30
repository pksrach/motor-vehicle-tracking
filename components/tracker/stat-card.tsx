import type { ReactNode } from 'react'

export function DashboardStat({
  icon,
  label,
  value,
  valueContent,
  valueTone,
  valueLabel,
  secondaryValue,
  note,
  accent,
  details,
  action,
  warning = false,
}: {
  icon: ReactNode
  label: string
  value: string
  valueContent?: ReactNode
  valueTone?: 'usd' | 'khr' | 'violet' | 'amber'
  valueLabel?: string
  secondaryValue?: { label: string; value: string; tone?: 'usd' | 'khr' }
  note: ReactNode
  accent: string
  details?: ReactNode
  action?: ReactNode
  warning?: boolean
}) {
  return (
    <article className={`stat-card${warning ? ' stat-card-warning' : ''}`}>
      <span className={`stat-icon ${accent}`}>{icon}</span>
      <span className="stat-label">{label}</span>
      {secondaryValue ? (
        <div className="stat-multi-values">
          <div className="stat-multi-value">
            <span className="stat-multi-label">{valueLabel}</span>
            <strong className={`stat-multi-amount${valueTone ? ` ${valueTone}-price` : ''}`}>
              {value}
            </strong>
          </div>
          <div className="stat-multi-value">
            <span className="stat-multi-label">{secondaryValue.label}</span>
            <strong
              className={`stat-multi-amount${secondaryValue.tone ? ` ${secondaryValue.tone}-price` : ''}`}
            >
              {secondaryValue.value}
            </strong>
          </div>
        </div>
      ) : (
        (valueContent ?? (
          <strong className={`stat-value${valueTone ? ` ${valueTone}-price` : ''}`}>{value}</strong>
        ))
      )}
      <span className="stat-note">{note}</span>
      {details}
      {action}
    </article>
  )
}
