'use client'

import { plural } from '@lingui/core/macro'
import { useLingui, Trans } from '@lingui/react/macro'
import { ArrowDownRight, Bike, CarFront, Check, CirclePlus } from 'lucide-react'
import type { MaintenanceVehicle } from '@/components/tracker/types'

export function GarageSection({
  vehicles,
  selectedVehicleId,
  historyLoading,
  totalVisits,
  onSelectVehicle,
  onAddVehicle,
}: {
  vehicles: MaintenanceVehicle[]
  selectedVehicleId?: string
  historyLoading: boolean
  totalVisits: number
  onSelectVehicle: (vehicleId: string) => void
  onAddVehicle: () => void
}) {
  const { t } = useLingui()
  const vehicleVisits = (count: number) => t`${plural(count, { one: 'visit', other: 'visits' })}`

  return (
    <>
      <div className="section-heading" id="garage">
        <div>
          <div className="eyebrow">{t`YOUR VEHICLES`}</div>
          <h2>
            <Trans>Garage</Trans>{' '}
            <span className="subcount">{vehicles.length.toString().padStart(2, '0')}</span>
          </h2>
        </div>
        <button className="button quiet" onClick={onAddVehicle}>
          <CirclePlus size={16} /> {t`Add Motor Vehicle`}
        </button>
      </div>
      {vehicles.length ? (
        <div className="vehicle-list">
          {vehicles.map((vehicle) => {
            const isSelected = vehicle.id === selectedVehicleId
            return (
              <button
                key={vehicle.id}
                className={`vehicle-card ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectVehicle(vehicle.id)}
                aria-pressed={isSelected}
              >
                <span className="vehicle-icon">
                  {vehicle.name.toLowerCase().includes('motor') ||
                  vehicle.name.toLowerCase().includes('bike') ? (
                    <Bike size={20} />
                  ) : (
                    <CarFront size={21} />
                  )}
                </span>
                <span className="vehicle-info">
                  <strong>{vehicle.name}</strong>
                  <small>
                    {vehicle.plateNumber || t`No plate number`}
                    {isSelected && (
                      <>
                        {' '}
                        <i />{' '}
                        {historyLoading ? '…' : `${totalVisits} ${vehicleVisits(totalVisits)}`}
                      </>
                    )}
                  </small>
                </span>
                <span className="vehicle-select">
                  {isSelected ? <Check size={15} /> : <ArrowDownRight size={15} />}
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <div className="empty-garage">
          <div className="empty-icon">
            <CarFront size={23} />
          </div>
          <strong>{t`Your garage is ready`}</strong>
          <span>{t`Add your first vehicle to start tracking its care.`}</span>
          <button className="button primary" onClick={onAddVehicle}>
            <CirclePlus size={16} /> {t`Add your first vehicle`}
          </button>
        </div>
      )}
    </>
  )
}
