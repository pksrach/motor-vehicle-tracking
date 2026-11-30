'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLingui } from '@lingui/react/macro'
import { ChevronDown, CirclePlus, Pencil, Search, X } from 'lucide-react'
import {
  createMaintenanceRemark,
  deleteMaintenanceRemark,
  listMaintenanceRemarks,
  searchMaintenanceRemarks,
  updateMaintenanceRemark,
} from '@/app/actions/tracker'
import { StandardTable, type ColumnDefinition } from '@/components/standard-table'
import type { RemarkOption } from '@/components/tracker/types'

export function RemarkManagement({ onHistoryChanged }: { onHistoryChanged: () => void }) {
  const { t } = useLingui()
  const remarkColumns = useMemo<ColumnDefinition<RemarkOption>[]>(
    () => [
      {
        key: 'name',
        label: t`Remark name`,
        type: 'string',
      },
    ],
    [t],
  )
  const [query, setQuery] = useState('')
  const [listRefresh, setListRefresh] = useState(0)
  const [name, setName] = useState('')
  const remarkNameInputRef = useRef<HTMLInputElement>(null)
  const [editingRemark, setEditingRemark] = useState<RemarkOption | null>(null)
  const [remarks, setRemarks] = useState<RemarkOption[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!editingRemark) return
    remarkNameInputRef.current?.focus()
    remarkNameInputRef.current?.select()
  }, [editingRemark])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      setLoadError('')
      listMaintenanceRemarks(query)
        .then((results) => {
          if (!cancelled) setRemarks(results)
        })
        .catch((error: unknown) => {
          if (cancelled) return
          setLoadError(
            error instanceof Error ? error.message : t`Could not load remarks. Please try again.`,
          )
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 200)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [listRefresh, query, t])

  async function addRemark(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName || saving) return

    setSaving(true)
    setSaveError('')
    setNotice('')
    try {
      const savedName = editingRemark
        ? await updateMaintenanceRemark(editingRemark.id, trimmedName)
        : await createMaintenanceRemark(trimmedName)
      if (editingRemark) {
        onHistoryChanged()
        setRemarks((current) =>
          current.map((remark) =>
            remark.id === editingRemark.id ? { ...remark, name: savedName } : remark,
          ),
        )
        setNotice(t`Remark updated.`)
      } else {
        setNotice(t`Remark added.`)
      }
      setName('')
      setEditingRemark(null)
      setQuery('')
      setListRefresh((current) => current + 1)
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message === 'Remark already exists'
            ? t`A remark with this name already exists.`
            : error.message
          : t`Could not save remark. Please try again.`,
      )
    } finally {
      setSaving(false)
    }
  }

  function editRemark(remark: RemarkOption) {
    setEditingRemark(remark)
    setName(remark.name)
    setSaveError('')
    setNotice('')
  }

  async function removeRemark(remark: RemarkOption) {
    setSaving(true)
    setSaveError('')
    setNotice('')
    try {
      await deleteMaintenanceRemark(remark.id)
      setRemarks((current) => current.filter((item) => item.id !== remark.id))
      if (editingRemark?.id === remark.id) {
        setEditingRemark(null)
        setName('')
      }
      setNotice(t`Remark deleted.`)
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message === 'Remark not found or access denied'
            ? t`Remark not found or access denied`
            : error.message
          : t`Could not save remark. Please try again.`,
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="remark-catalog" id="remarks">
      <div className="section-heading">
        <div>
          <div className="eyebrow">{t`REUSABLE SERVICE NAMES`}</div>
          <h2>{t`Remarks`}</h2>
        </div>
      </div>
      <p className="remark-description">
        {t`Create unique remarks here to use them when logging service work. Deleting a remark keeps its saved text in existing maintenance records.`}
      </p>
      <form className="remark-create-form" onSubmit={addRemark}>
        <label className="form-label">
          {t`Remark name`}
          <input
            ref={remarkNameInputRef}
            required
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t`e.g. Change engine oil`}
          />
        </label>
        <div className="remark-form-actions">
          <button className="button primary" type="submit" disabled={!name.trim() || saving}>
            {editingRemark ? <Pencil size={15} /> : <CirclePlus size={15} />}
            {saving
              ? editingRemark
                ? t`Saving...`
                : t`Adding...`
              : editingRemark
                ? t`Save changes`
                : t`Add remark`}
          </button>
          {editingRemark && (
            <button
              className="button quiet"
              type="button"
              disabled={saving}
              onClick={() => {
                setEditingRemark(null)
                setName('')
                setSaveError('')
              }}
            >
              {t`Cancel`}
            </button>
          )}
        </div>
      </form>
      {saveError && (
        <p className="remark-feedback error" role="alert">
          {saveError}
        </p>
      )}
      {notice && (
        <p className="remark-feedback success" role="status">
          {notice}
        </p>
      )}
      <label className="search-field remark-search">
        <Search size={15} />
        <input
          aria-label={t`Search remarks`}
          placeholder={t`Filter remarks by name`}
          maxLength={160}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {loadError ? (
        <p className="remark-feedback error" role="alert">
          {loadError}
        </p>
      ) : loading ? (
        <p className="remark-list-state" aria-live="polite">
          {t`Loading remarks...`}
        </p>
      ) : (
        <StandardTable
          data={remarks}
          columns={remarkColumns}
          className="remark-table"
          enableColumnVisibility={false}
          itemsPerPageOptions={[5, 10, 20]}
          defaultItemsPerPage={10}
          paginationStorageKey="maintenance-remarks"
          showFooter={false}
          showActions
          onEdit={editRemark}
          onDelete={(remark) => void removeRemark(remark)}
          emptyStateMessage={query ? t`No matching remarks.` : t`No remarks yet. Add one above.`}
        />
      )}
    </section>
  )
}

export function RemarkPicker({
  value,
  onSelect,
  label,
  placeholder,
  inputClassName,
}: {
  value: string
  onSelect: (name: string) => void
  label: string
  placeholder?: string
  inputClassName?: string
}) {
  const { t } = useLingui()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [menuPosition, setMenuPosition] = useState<{
    top: number | undefined
    bottom: number | undefined
    left: number
    width: number
    maxHeight: number
  } | null>(null)
  const [query, setQuery] = useState(value)
  const [options, setOptions] = useState<RemarkOption[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const normalizedQuery = query.trim()
  const exactMatch = options.find(
    (option) => option.name.toLowerCase() === normalizedQuery.toLowerCase(),
  )
  const updateMenuPosition = useCallback(() => {
    const bounds = inputRef.current?.getBoundingClientRect()
    if (!bounds) return

    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const width = Math.min(Math.max(bounds.width, 260), Math.max(0, viewportWidth - 16))
    const left = Math.max(8, Math.min(bounds.left, viewportWidth - width - 8))
    const spaceBelow = viewportHeight - bounds.bottom - 8
    const spaceAbove = bounds.top - 8
    const opensAbove = spaceBelow < 240 && spaceAbove > spaceBelow
    const availableSpace = opensAbove ? spaceAbove : spaceBelow
    const maxHeight = Math.max(80, Math.min(360, availableSpace - 8))
    const top = opensAbove ? undefined : bounds.bottom + 5
    const bottom = opensAbove ? viewportHeight - bounds.top + 5 : undefined

    setMenuPosition((current) =>
      current &&
      current.top === top &&
      current.bottom === bottom &&
      current.left === left &&
      current.width === width &&
      current.maxHeight === maxHeight
        ? current
        : { top, bottom, left, width, maxHeight },
    )
  }, [])

  const openMenu = useCallback(() => {
    updateMenuPosition()
    setIsOpen(true)
  }, [updateMenuPosition])

  useEffect(() => {
    if (!isOpen) return
    const reposition = () => updateMenuPosition()
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [isOpen, updateMenuPosition])

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return
    document.getElementById(`${listId}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, isOpen, listId])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      setOptions([])
      setError('')
      searchMaintenanceRemarks(query)
        .then((results) => {
          if (!cancelled) setOptions(results)
        })
        .catch((searchError: unknown) => {
          if (cancelled) return
          setOptions([])
          setError(
            searchError instanceof Error
              ? searchError.message
              : t`Could not load remarks. Please try again.`,
          )
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 200)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, t])

  useEffect(() => {
    if (normalizedQuery && exactMatch) onSelect(exactMatch.name)
  }, [exactMatch, normalizedQuery, onSelect])

  function updateQuery(nextValue: string) {
    setQuery(nextValue)
    setLoading(true)
    setError('')
    setActiveIndex(-1)
    const matchingOption = options.find(
      (option) => option.name.toLowerCase() === nextValue.trim().toLowerCase(),
    )
    onSelect(matchingOption?.name ?? '')
  }

  function selectOption(option: RemarkOption) {
    updateQuery(option.name)
    setIsOpen(false)
    inputRef.current?.focus()
  }

  function selectNewRemark() {
    if (!normalizedQuery || exactMatch || loading || error) return
    onSelect(normalizedQuery)
    setIsOpen(false)
    inputRef.current?.focus()
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      openMenu()
      setActiveIndex((current) => (options.length ? (current + 1) % options.length : -1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      openMenu()
      setActiveIndex((current) =>
        options.length ? (current <= 0 ? options.length - 1 : current - 1) : -1,
      )
    } else if (event.key === 'Enter' && isOpen) {
      event.preventDefault()
      const option = options[activeIndex]
      if (option) selectOption(option)
      else if (exactMatch) selectOption(exactMatch)
      else selectNewRemark()
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      setIsOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <div className="remark-picker">
      <div className="remark-picker-input">
        <input
          ref={inputRef}
          className={inputClassName}
          type="text"
          autoComplete="off"
          maxLength={160}
          aria-label={label}
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-activedescendant={
            isOpen && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
          }
          placeholder={placeholder}
          value={query}
          onFocus={openMenu}
          onClick={openMenu}
          onBlur={() => setIsOpen(false)}
          onKeyDown={handleInputKeyDown}
          onChange={(event) => updateQuery(event.target.value)}
        />
        {query ? (
          <button
            type="button"
            className="remark-picker-control"
            aria-label={t`Clear remark`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              updateQuery('')
              openMenu()
              inputRef.current?.focus()
            }}
          >
            <X size={14} />
          </button>
        ) : (
          <button
            type="button"
            className={`remark-picker-control${isOpen ? ' open' : ''}`}
            aria-label={placeholder ?? label}
            aria-expanded={isOpen}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (isOpen) setIsOpen(false)
              else openMenu()
              inputRef.current?.focus()
            }}
          >
            <ChevronDown size={14} />
          </button>
        )}
      </div>
      {isOpen &&
        menuPosition &&
        createPortal(
          <div className="remark-picker-menu" style={menuPosition}>
            <div className="remark-picker-list" id={listId} role="listbox" aria-label={label}>
              {loading ? (
                <div
                  className="remark-picker-state"
                  role="option"
                  aria-disabled="true"
                  aria-selected={false}
                >
                  {t`Searching remarks...`}
                </div>
              ) : options.length ? (
                options.map((option, index) => (
                  <button
                    type="button"
                    className="remark-picker-option"
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    tabIndex={-1}
                    key={option.id}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectOption(option)}
                  >
                    {option.name}
                  </button>
                ))
              ) : !error ? (
                <div
                  className="remark-picker-state"
                  role="option"
                  aria-disabled="true"
                  aria-selected={false}
                >
                  {normalizedQuery
                    ? t`No matching remarks.`
                    : t`No remarks yet. Type a name to create one.`}
                </div>
              ) : null}
            </div>
            {!loading && !error && normalizedQuery && !exactMatch && (
              <button
                type="button"
                className="remark-picker-create"
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={selectNewRemark}
              >
                <CirclePlus size={14} />
                <span>{t`Add remark`}</span>
                <strong>{normalizedQuery}</strong>
              </button>
            )}
            {error && (
              <span className="remark-picker-message error" role="alert">
                {error}
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
