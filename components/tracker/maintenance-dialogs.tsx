'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import { Check, CirclePlus, Pencil, X } from 'lucide-react'
import { useLanguage } from '@/components/i18n-provider'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { RemarkPicker } from '@/components/tracker/remark-management'
import type { MaintenanceRecord, MaintenanceVehicle } from '@/components/tracker/types'
import { isValidAmount, khr, limitDecimalInput, normalizeDecimalInput, usd } from '@/lib/utils'

type VehicleFormValues = { name: string; plateNumber?: string; notes?: string }
export type MaintenanceFormValues = {
  vehicleId: string
  serviceDate: string
  timeZoneOffsetMinutes: number
  odometerKm?: number
  trackOdometer: boolean
  items: { remark: string; priceUsd: number; priceKhr: number }[]
}

function localDateInputValue(date: Date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

export function VehicleDialog({
  initial,
  busy,
  onClose,
  onSave,
}: {
  initial: MaintenanceVehicle | null
  busy: boolean
  onClose: () => void
  onSave: (value: VehicleFormValues) => void
}) {
  const { t } = useLingui()
  const [name, setName] = useState(initial?.name ?? '')
  const [plateNumber, setPlate] = useState(initial?.plateNumber ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const isEditing = Boolean(initial)
  return (
    <Modal
      title={isEditing ? t`Edit vehicle details` : t`Add a vehicle`}
      subtitle={
        isEditing
          ? t`Update this vehicle’s name, plate number, or notes.`
          : t`Give your vehicle a name you’ll recognize.`
      }
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave({ name, plateNumber, notes })
        }}
      >
        <label className="form-label">
          {t`Vehicle name`}
          <input
            autoFocus
            required
            minLength={2}
            maxLength={80}
            placeholder={t`e.g. Honda Dream 2017`}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="form-label">
          {t`Plate number`} <span>{t`OPTIONAL`}</span>
          <input
            maxLength={24}
            placeholder={t`e.g. 2AB-1234`}
            value={plateNumber}
            onChange={(event) => setPlate(event.target.value)}
          />
        </label>
        <label className="form-label">
          {t`Notes`} <span>{t`OPTIONAL`}</span>
          <textarea
            maxLength={500}
            rows={3}
            placeholder={t`Anything useful to remember`}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="button quiet" onClick={onClose}>
            {t`Cancel`}
          </button>
          <button className="button primary" disabled={busy}>
            <CirclePlus size={15} /> {isEditing ? t`Save changes` : t`Save vehicle`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function MaintenanceLimitsDialog({
  vehicle,
  busy,
  onClose,
  onSave,
}: {
  vehicle: MaintenanceVehicle
  busy: boolean
  onClose: () => void
  onSave: (value: { odometerLimitKm: number | null; oilAgeLimitMonths: number | null }) => void
}) {
  const { t } = useLingui()
  const [odometerLimitKm, setOdometerLimitKm] = useState(vehicle.odometerLimitKm?.toString() ?? '')
  const [oilAgeLimitMonths, setOilAgeLimitMonths] = useState(
    vehicle.oilAgeLimitMonths?.toString() ?? '',
  )

  return (
    <Modal
      title={t`Maintenance limits`}
      subtitle={t`Set distance and oil-age alerts for ${vehicle.name}.`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave({
            odometerLimitKm: odometerLimitKm ? Number(odometerLimitKm) : null,
            oilAgeLimitMonths: oilAgeLimitMonths ? Number(oilAgeLimitMonths) : null,
          })
        }}
      >
        <label className="form-label">
          {t`Distance limit`} <span>{t`KM BETWEEN TRACKED READINGS`}</span>
          <input
            type="number"
            min="1"
            max="1000000000"
            step="1"
            placeholder={t`e.g. 5,000`}
            value={odometerLimitKm}
            onChange={(event) => setOdometerLimitKm(event.target.value)}
          />
        </label>
        <label className="form-label">
          {t`Oil age limit`} <span>{t`MONTHS`}</span>
          <input
            type="number"
            min="1"
            max="1200"
            step="1"
            placeholder={t`e.g. 6`}
            value={oilAgeLimitMonths}
            onChange={(event) => setOilAgeLimitMonths(event.target.value)}
          />
        </label>
        <p className="limit-dialog-hint">
          {t`Leave a field empty to turn off that alert. Oil age starts from the service date of the latest tracked odometer reading.`}
        </p>
        <div className="modal-actions">
          <button type="button" className="button quiet" onClick={onClose}>
            {t`Cancel`}
          </button>
          <button className="button primary" disabled={busy}>
            <Check size={15} /> {t`Save limits`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ServiceDialog({
  vehicle,
  initial,
  busy,
  remarkCacheScope,
  onClose,
  onSave,
}: {
  vehicle: MaintenanceVehicle
  initial: MaintenanceRecord | null
  busy: boolean
  remarkCacheScope: string
  onClose: () => void
  onSave: (value: MaintenanceFormValues) => void
}) {
  const { t } = useLingui()
  const { locale } = useLanguage()
  const today = localDateInputValue(new Date())
  const [serviceDate, setDate] = useState(initial ? initial.serviceDate.slice(0, 10) : today)
  const [odometerKm, setOdometer] = useState(initial?.odometerKm?.toString() ?? '')
  const [trackOdometer, setTrackOdometer] = useState(initial?.trackOdometer ?? false)
  const [items, setItems] = useState(
    initial?.items.map((item) => ({
      remark: item.remark,
      priceUsd: item.priceUsd,
      priceKhr: item.priceKhr,
    })) ?? [],
  )
  const [editingItem, setEditingItem] = useState<{
    index: number
    remark: string
    priceUsd: string
    priceKhr: string
  } | null>(null)
  const [itemConfirmation, setItemConfirmation] = useState<{ index: number } | null>(null)
  const [draftRemark, setDraftRemark] = useState('')
  const [draftPriceUsd, setDraftPriceUsd] = useState('0')
  const [draftPriceKhr, setDraftPriceKhr] = useState('0')
  const [isAddingItem, setIsAddingItem] = useState(initial === null)
  const priceInputSelection = useRef(new WeakMap<HTMLInputElement, boolean>())
  const selectEditedRemark = useCallback((remark: string) => {
    setEditingItem((current) => (current ? { ...current, remark } : current))
  }, [])
  const subtotalUsd = items.reduce((sum, item) => sum + Number(item.priceUsd || 0), 0)
  const subtotalKhr = items.reduce((sum, item) => sum + Number(item.priceKhr || 0), 0)

  function togglePriceInputSelection(input: HTMLInputElement) {
    const isSelected = priceInputSelection.current.get(input) ?? false
    if (isSelected) {
      input.setSelectionRange(input.value.length, input.value.length)
    } else {
      input.select()
    }
    priceInputSelection.current.set(input, !isSelected)
  }

  function addItem() {
    const priceUsd = Number(draftPriceUsd || 0)
    const priceKhr = Number(draftPriceKhr || 0)
    if (
      !draftRemark.trim() ||
      !isValidAmount(draftPriceUsd, 1e24) ||
      !isValidAmount(draftPriceKhr, 1e24)
    ) {
      return
    }
    setItems((current) => [
      ...current,
      {
        remark: draftRemark.trim(),
        priceUsd: String(priceUsd),
        priceKhr: String(priceKhr),
      },
    ])
    setDraftRemark('')
    setDraftPriceUsd('0')
    setDraftPriceKhr('0')
    setIsAddingItem(false)
  }

  function hasEditingItemChanges() {
    if (!editingItem) return false
    const original = items[editingItem.index]
    if (!original) return false
    return (
      editingItem.remark.trim() !== original.remark ||
      Number(editingItem.priceUsd || 0) !== Number(original.priceUsd || 0) ||
      Number(editingItem.priceKhr || 0) !== Number(original.priceKhr || 0)
    )
  }

  function saveEditedItem() {
    if (
      !editingItem ||
      !hasEditingItemChanges() ||
      !editingItem.remark.trim() ||
      !isValidAmount(editingItem.priceUsd, 1e24) ||
      !isValidAmount(editingItem.priceKhr, 1e24)
    ) {
      return
    }
    setItems((current) =>
      current.map((item, index) =>
        index === editingItem.index
          ? {
              remark: editingItem.remark.trim(),
              priceUsd: String(Number(editingItem.priceUsd || 0)),
              priceKhr: String(Number(editingItem.priceKhr || 0)),
            }
          : item,
      ),
    )
    setEditingItem(null)
  }

  function confirmItemRemoval() {
    if (!itemConfirmation) return
    setItems((current) => current.filter((_, index) => index !== itemConfirmation.index))
    setItemConfirmation(null)
  }

  return (
    <>
      <Modal
        title={initial ? t`Edit service visit` : t`Log a service`}
        subtitle={t`Record the visit and the work completed.`}
        onClose={onClose}
        wide
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (editingItem !== null) return
            onSave({
              vehicleId: vehicle.id,
              serviceDate,
              timeZoneOffsetMinutes: new Date().getTimezoneOffset(),
              odometerKm: odometerKm ? Number(odometerKm) : undefined,
              trackOdometer,
              items: items.map((item) => ({
                remark: item.remark,
                priceUsd: Number(item.priceUsd || 0),
                priceKhr: Number(item.priceKhr || 0),
              })),
            })
          }}
        >
          <div className="form-row">
            <label className="form-label">
              {t`Service date`}
              <input
                type="date"
                required
                max={today}
                value={serviceDate}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <div className="form-label">
              <label className="form-label-heading" htmlFor="service-odometer">
                {t`Odometer`} <span>{t`KM`}</span>
              </label>
              <div className="odometer-entry-row">
                <input
                  id="service-odometer"
                  type="number"
                  min="0"
                  required={trackOdometer}
                  placeholder={t`e.g. 12,345`}
                  value={odometerKm}
                  onChange={(event) => setOdometer(event.target.value)}
                />
                <label className="odometer-track-control">
                  <input
                    type="checkbox"
                    checked={trackOdometer}
                    onChange={(event) => setTrackOdometer(event.target.checked)}
                  />
                  {t`Track odometer`}
                </label>
              </div>
            </div>
          </div>
          <div className="line-items-title">
            <strong>{t`Work & parts`}</strong>
            <button
              type="button"
              className="button quiet item-add-button"
              aria-expanded={isAddingItem}
              aria-controls="item-entry-form"
              disabled={!isAddingItem && (items.length >= 30 || editingItem !== null)}
              onClick={() => setIsAddingItem((current) => !current)}
            >
              {isAddingItem ? (
                t`Cancel`
              ) : (
                <>
                  <CirclePlus size={14} /> {t`Add item`}
                </>
              )}
            </button>
          </div>
          {isAddingItem && (
            <div className="item-entry-form" id="item-entry-form">
              <div className="form-label item-entry-remark">
                {t`Remark`}
                <RemarkPicker
                  label={t`Remark`}
                  placeholder={t`Search or select a remark`}
                  value={draftRemark}
                  onSelect={setDraftRemark}
                  cacheScope={remarkCacheScope}
                />
              </div>
              <div className="form-label">
                {t`Price`} USD ($)
                <input
                  type="text"
                  aria-label={t`Price USD`}
                  inputMode="decimal"
                  maxLength={31}
                  value={draftPriceUsd}
                  onBlur={(event) => priceInputSelection.current.delete(event.currentTarget)}
                  onClick={(event) => togglePriceInputSelection(event.currentTarget)}
                  onChange={(event) => {
                    priceInputSelection.current.delete(event.currentTarget)
                    const value = limitDecimalInput(event.target.value)
                    if (value !== null) setDraftPriceUsd(value)
                  }}
                />
              </div>
              <div className="form-label">
                {t`Price`} KHR (៛)
                <input
                  type="text"
                  aria-label={t`Price KHR`}
                  inputMode="decimal"
                  maxLength={31}
                  value={draftPriceKhr}
                  onBlur={(event) => priceInputSelection.current.delete(event.currentTarget)}
                  onClick={(event) => togglePriceInputSelection(event.currentTarget)}
                  onChange={(event) => {
                    priceInputSelection.current.delete(event.currentTarget)
                    const value = limitDecimalInput(event.target.value)
                    if (value !== null) setDraftPriceKhr(value)
                  }}
                />
              </div>
              <button
                type="button"
                className="button quiet item-add-button"
                onClick={addItem}
                disabled={
                  !draftRemark.trim() ||
                  !isValidAmount(draftPriceUsd, 1e24) ||
                  !isValidAmount(draftPriceKhr, 1e24) ||
                  items.length >= 30 ||
                  editingItem !== null
                }
              >
                <CirclePlus size={14} /> {t`Add item`}
              </button>
            </div>
          )}
          <div className="line-items-table-wrap">
            <table className="line-items-table">
              <colgroup>
                <col className="line-items-remark-column" />
                <col className="line-items-price-column" />
                <col className="line-items-price-column" />
                <col className="line-items-actions-column" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t`Remark`}</th>
                  <th scope="col">{t`Price`} USD ($)</th>
                  <th scope="col">{t`Price`} KHR (៛)</th>
                  <th scope="col">
                    <span className="sr-only">{t`Actions`}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td className="empty-items" colSpan={4}>
                      {t`No work or parts added yet`}
                    </td>
                  </tr>
                ) : (
                  items.map((item, index) => (
                    <tr key={index}>
                      {editingItem?.index === index ? (
                        <>
                          <td>
                            <RemarkPicker
                              label={t`Remark`}
                              inputClassName="line-item-input"
                              value={editingItem.remark}
                              onSelect={selectEditedRemark}
                              cacheScope={remarkCacheScope}
                            />
                          </td>
                          <td>
                            <input
                              className="line-item-input"
                              aria-label={t`Price USD`}
                              inputMode="decimal"
                              maxLength={31}
                              value={editingItem.priceUsd}
                              onBlur={(event) =>
                                priceInputSelection.current.delete(event.currentTarget)
                              }
                              onClick={(event) => togglePriceInputSelection(event.currentTarget)}
                              onChange={(event) => {
                                priceInputSelection.current.delete(event.currentTarget)
                                const value = limitDecimalInput(event.target.value)
                                if (value !== null)
                                  setEditingItem({ ...editingItem, priceUsd: value })
                              }}
                            />
                          </td>
                          <td>
                            <input
                              className="line-item-input"
                              aria-label={t`Price KHR`}
                              inputMode="decimal"
                              maxLength={31}
                              value={editingItem.priceKhr}
                              onBlur={(event) =>
                                priceInputSelection.current.delete(event.currentTarget)
                              }
                              onClick={(event) => togglePriceInputSelection(event.currentTarget)}
                              onChange={(event) => {
                                priceInputSelection.current.delete(event.currentTarget)
                                const value = limitDecimalInput(event.target.value)
                                if (value !== null)
                                  setEditingItem({ ...editingItem, priceKhr: value })
                              }}
                            />
                          </td>
                          <td>
                            <div className="line-item-actions">
                              <button
                                type="button"
                                className="line-item-action"
                                aria-label={t`Save line item`}
                                disabled={
                                  !hasEditingItemChanges() ||
                                  !editingItem.remark.trim() ||
                                  !isValidAmount(editingItem.priceUsd, 1e24) ||
                                  !isValidAmount(editingItem.priceKhr, 1e24)
                                }
                                onClick={saveEditedItem}
                              >
                                <Check size={15} />
                              </button>
                              <button
                                type="button"
                                className="line-item-action"
                                aria-label={t`Cancel line item edit`}
                                onClick={() => setEditingItem(null)}
                              >
                                <X size={15} />
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>{item.remark}</td>
                          <td>{usd(Number(item.priceUsd), locale)}</td>
                          <td>{khr(Number(item.priceKhr), locale)}</td>
                          <td>
                            <div className="line-item-actions">
                              <button
                                type="button"
                                className="line-item-action"
                                aria-label={t`Edit line item`}
                                disabled={editingItem !== null}
                                onClick={() =>
                                  setEditingItem({
                                    index,
                                    remark: item.remark,
                                    priceUsd: normalizeDecimalInput(item.priceUsd),
                                    priceKhr: normalizeDecimalInput(item.priceKhr),
                                  })
                                }
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="remove-line"
                                aria-label={t`Remove line item`}
                                disabled={editingItem !== null}
                                onClick={() => setItemConfirmation({ index })}
                              >
                                <X size={15} />
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="subtotal">
            <span>{t`VISIT SUBTOTAL`}</span>
            <strong>
              {usd(subtotalUsd, locale)} <i /> {khr(subtotalKhr, locale)}
            </strong>
          </div>
          <div className="modal-actions">
            <button type="button" className="button quiet" onClick={onClose}>
              {t`Cancel`}
            </button>
            <button
              className="button primary"
              disabled={busy || items.length === 0 || editingItem !== null}
            >
              <Check size={15} /> {initial ? t`Save changes` : t`Save service`}
            </button>
          </div>
        </form>
      </Modal>
      {itemConfirmation && (
        <ConfirmDialog
          title={t`Remove line item?`}
          description={t`This removes the line item from this service visit.`}
          confirmLabel={t`Remove item`}
          confirmVariant="danger"
          onCancel={() => setItemConfirmation(null)}
          onConfirm={confirmItemRemoval}
        />
      )}
    </>
  )
}

function Modal({
  title,
  subtitle,
  onClose,
  wide = false,
  children,
}: {
  title: string
  subtitle: string
  onClose: () => void
  wide?: boolean
  children: React.ReactNode
}) {
  const { t } = useLingui()

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className={`modal${wide ? ' modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <header className="modal-header">
          <div>
            <h2 id="modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="icon-button" aria-label={t`Close dialog`} onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
