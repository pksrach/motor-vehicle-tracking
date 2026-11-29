'use client'

import { useLingui } from '@lingui/react/macro'
import { Menu, Settings2, X } from 'lucide-react'
import { LanguageSwitcher } from '@/components/language-switcher'
import type { DashboardSection } from '@/components/tracker/types'

export function DashboardHeader({
  activeSection,
  isMobileMenuOpen,
  onToggleMobileMenu,
}: {
  activeSection: DashboardSection
  isMobileMenuOpen: boolean
  onToggleMobileMenu: () => void
}) {
  const { t } = useLingui()
  const sectionLabel =
    activeSection === 'garage'
      ? t`My garage`
      : activeSection === 'timeline'
        ? t`Service history`
        : activeSection === 'remarks'
          ? t`Remarks`
          : t`Overview`

  return (
    <header className="topbar">
      <div className="crumb">
        {t`Workspace`} <span>/</span> {sectionLabel}
      </div>
      <div className="top-actions">
        <span className="live-dot">
          <i /> {t`All systems ready`}
        </span>
        <LanguageSwitcher />
        <button
          className="mobile-menu-toggle icon-button"
          type="button"
          aria-label={isMobileMenuOpen ? t`Close navigation menu` : t`Open navigation menu`}
          aria-expanded={isMobileMenuOpen}
          aria-controls="dashboard-sidebar"
          onClick={onToggleMobileMenu}
        >
          {isMobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
    </header>
  )
}
