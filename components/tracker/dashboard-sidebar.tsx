'use client'

import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { useLingui } from '@lingui/react/macro'
import { Activity, CarFront, ChevronDown, Clock3, Gauge, ShieldCheck, Tags } from 'lucide-react'
import type { DashboardSection } from '@/components/tracker/types'

export function DashboardSidebar({
  activeSection,
  displayName,
  vehicleCount,
  onNavigate,
}: {
  activeSection: DashboardSection
  displayName: string
  vehicleCount: number
  onNavigate: (section: DashboardSection) => void
}) {
  const { t } = useLingui()

  function sectionLink(section: DashboardSection, href: string, label: React.ReactNode) {
    return (
      <a
        className={`nav-item ${activeSection === section ? 'active' : ''}`}
        href={href}
        aria-current={activeSection === section ? 'location' : undefined}
        onClick={(event) => {
          event.preventDefault()
          onNavigate(section)
        }}
      >
        {label}
      </a>
    )
  }

  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <span className="brand-mark">
          <Gauge size={19} />
        </span>
        <span>
          motive<span className="brand-dot">.</span>
          <small>VEHICLE CARE</small>
        </span>
      </Link>
      <div className="nav-label">{t`WORKSPACE`}</div>
      {sectionLink(
        'overview',
        '#overview',
        <>
          <Activity size={17} /> {t`Overview`}
        </>,
      )}
      {sectionLink(
        'garage',
        '#garage',
        <>
          <CarFront size={17} /> {t`My garage`} <span className="nav-count">{vehicleCount}</span>
        </>,
      )}
      {sectionLink(
        'timeline',
        '#timeline',
        <>
          <Clock3 size={17} /> {t`Service history`}
        </>,
      )}
      {sectionLink(
        'remarks',
        '/remarks',
        <>
          <Tags size={17} /> {t`Remarks`}
        </>,
      )}
      <div className="sidebar-spacer" />
      <div className="secure-note">
        <ShieldCheck size={16} />
        <span>
          {t`Your records are private`}
          <br />
          {t`and secured to your account.`}
        </span>
      </div>
      <button className="account" onClick={() => signOut({ callbackUrl: '/login' })}>
        <span className="avatar">{displayName.trim().charAt(0).toUpperCase()}</span>
        <span className="account-name">
          {displayName}
          <small>{t`Personal workspace`}</small>
        </span>
        <ChevronDown size={15} />
      </button>
    </aside>
  )
}
