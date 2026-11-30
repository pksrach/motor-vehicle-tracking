'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLingui } from '@lingui/react/macro'
import { Check, ChevronsUpDown, CirclePlus, Pencil, Search, X } from 'lucide-react'
import {
  createMaintenanceRemark,
  deleteMaintenanceRemark,
  listMaintenanceRemarks,
  searchMaintenanceRemarks,
  updateMaintenanceRemark,
} from '@/app/actions/tracker'
import { StandardTable, type ColumnDefinition } from '@/components/standard-table'
import type { RemarkOption } from '@/components/tracker/types'

type RemarkSearchCacheEntry = { results: RemarkOption[]; expiresAt: number }
const remarkSearchCacheTtl = 30_000
const remarkSearchCacheLimit = 50
const remarkSearchCache = new Map<string, Map<string, RemarkSearchCacheEntry>>()
const remarkCatalogCache = new Map<string, Map<string, RemarkSearchCacheEntry>>()
const remarkCatalogRequests = new Map<string, Map<string, Promise<RemarkOption[]>>>()

function getCachedRemarkSearch(cacheScope: string, query: string) {
  const scopedCache = remarkSearchCache.get(cacheScope)
  const normalizedQuery = query.trim().toLowerCase()
  const entry = scopedCache?.get(normalizedQuery)
  if (!entry) return undefined
  if (entry.expiresAt <= Date.now()) {
    scopedCache?.delete(normalizedQuery)
    return undefined
  }
  scopedCache?.delete(normalizedQuery)
  scopedCache?.set(normalizedQuery, entry)
  return entry.results
}

function cacheRemarkSearch(cacheScope: string, query: string, results: RemarkOption[]) {
  let scopedCache = remarkSearchCache.get(cacheScope)
  if (!scopedCache) {
    scopedCache = new Map()
    remarkSearchCache.set(cacheScope, scopedCache)
  }
  const normalizedQuery = query.trim().toLowerCase()
  scopedCache.delete(normalizedQuery)
  scopedCache.set(normalizedQuery, {
    results,
    expiresAt: Date.now() + remarkSearchCacheTtl,
  })
  if (scopedCache.size > remarkSearchCacheLimit) {
    const oldestQuery = scopedCache.keys().next().value
    if (oldestQuery !== undefined) scopedCache.delete(oldestQuery)
  }
}

function getCachedRemarkCatalog(cacheScope: string, query: string) {
  const scopedCache = remarkCatalogCache.get(cacheScope)
  const normalizedQuery = query.trim().toLowerCase()
  const entry = scopedCache?.get(normalizedQuery)
  if (!entry) return undefined
  if (entry.expiresAt <= Date.now()) {
    scopedCache?.delete(normalizedQuery)
    return undefined
  }
  scopedCache?.delete(normalizedQuery)
  scopedCache?.set(normalizedQuery, entry)
  return entry.results
}

function loadRemarkCatalog(cacheScope: string, query: string) {
  const normalizedQuery = query.trim().toLowerCase()
  const cachedResults = getCachedRemarkCatalog(cacheScope, normalizedQuery)
  if (cachedResults !== undefined) return Promise.resolve(cachedResults)

  let scopedRequests = remarkCatalogRequests.get(cacheScope)
  if (!scopedRequests) {
    scopedRequests = new Map()
    remarkCatalogRequests.set(cacheScope, scopedRequests)
  }
  const pendingRequest = scopedRequests.get(normalizedQuery)
  if (pendingRequest) return pendingRequest

  const request = listMaintenanceRemarks(query.trim())
    .then((results) => {
      if (remarkCatalogRequests.get(cacheScope) === scopedRequests) {
        let scopedCache = remarkCatalogCache.get(cacheScope)
        if (!scopedCache) {
          scopedCache = new Map()
          remarkCatalogCache.set(cacheScope, scopedCache)
        }
        scopedCache.set(normalizedQuery, {
          results,
          expiresAt: Date.now() + remarkSearchCacheTtl,
        })
        if (scopedCache.size > remarkSearchCacheLimit) {
          const oldestQuery = scopedCache.keys().next().value
          if (oldestQuery !== undefined) scopedCache.delete(oldestQuery)
        }
      }
      return results
    })
    .finally(() => {
      scopedRequests.delete(normalizedQuery)
    })
  scopedRequests.set(normalizedQuery, request)
  return request
}

export function clearRemarkSearchCache(cacheScope?: string) {
  if (cacheScope === undefined) {
    remarkSearchCache.clear()
    remarkCatalogCache.clear()
    remarkCatalogRequests.clear()
  } else {
    remarkSearchCache.delete(cacheScope)
    remarkCatalogCache.delete(cacheScope)
    remarkCatalogRequests.delete(cacheScope)
  }
}

export function RemarkManagement({
  userId,
  onHistoryChanged,
}: {
  userId: string
  onHistoryChanged: () => void
}) {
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
  const [appliedQuery, setAppliedQuery] = useState('')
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
      loadRemarkCatalog(userId, appliedQuery)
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
  }, [appliedQuery, listRefresh, t, userId])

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
      clearRemarkSearchCache()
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
      setAppliedQuery('')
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
      clearRemarkSearchCache()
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
      <form
        className="search-field remark-search"
        onSubmit={(event) => {
          event.preventDefault()
          setAppliedQuery(query.trim())
          setListRefresh((current) => current + 1)
        }}
      >
        <input
          aria-label={t`Search remarks`}
          placeholder={t`Filter remarks by name`}
          maxLength={160}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="submit"
          className="remark-search-submit"
          aria-label={t`Search remarks`}
          title={t`Search remarks`}
        >
          <Search size={15} />
        </button>
      </form>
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
          emptyStateMessage={
            appliedQuery ? t`No matching remarks.` : t`No remarks yet. Add one above.`
          }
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
  cacheScope,
}: {
  value: string
  onSelect: (name: string) => void
  label: string
  placeholder?: string
  inputClassName?: string
  cacheScope: string
}) {
  const { t } = useLingui()
  const listId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [menuPosition, setMenuPosition] = useState<{
    top: number | undefined
    bottom: number | undefined
    left: number
    width: number
    maxHeight: number
  } | null>(null)
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<RemarkOption[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const normalizedQuery = query.trim()
  const exactMatch = options.find(
    (option) => option.name.toLowerCase() === normalizedQuery.toLowerCase(),
  )
  const updateMenuPosition = useCallback(() => {
    const bounds = triggerRef.current?.getBoundingClientRect()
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
    setQuery('')
    setActiveIndex(-1)
    const cachedResults = getCachedRemarkSearch(cacheScope, '')
    setOptions(cachedResults ?? [])
    setLoading(cachedResults === undefined)
    setError('')
    setIsOpen(true)
  }, [cacheScope, updateMenuPosition])

  const closeMenu = useCallback(() => {
    setIsOpen(false)
    setQuery('')
    setActiveIndex(-1)
  }, [])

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
    if (!isOpen) return
    const focusFrame = window.requestAnimationFrame(() => searchInputRef.current?.focus())
    return () => window.cancelAnimationFrame(focusFrame)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleClickOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !triggerRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        closeMenu()
      }
    }

    document.addEventListener('pointerdown', handleClickOutside)
    return () => document.removeEventListener('pointerdown', handleClickOutside)
  }, [closeMenu, isOpen])

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return
    document.getElementById(`${listId}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, isOpen, listId])

  useEffect(() => {
    if (!isOpen) return
    if (getCachedRemarkSearch(cacheScope, normalizedQuery) !== undefined) return

    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      setOptions([])
      setError('')
      searchMaintenanceRemarks(normalizedQuery)
        .then((results) => {
          if (!cancelled) {
            setOptions(results)
            cacheRemarkSearch(cacheScope, normalizedQuery, results)
          }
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
  }, [cacheScope, isOpen, normalizedQuery, t])

  function updateQuery(nextValue: string) {
    setQuery(nextValue)
    const cachedResults = getCachedRemarkSearch(cacheScope, nextValue)
    setOptions(cachedResults ?? [])
    setLoading(cachedResults === undefined)
    setError('')
    setActiveIndex(-1)
  }

  function selectOption(option: RemarkOption) {
    onSelect(option.name)
    closeMenu()
    triggerRef.current?.focus()
  }

  function selectNewRemark() {
    if (!normalizedQuery || exactMatch || loading || error) return
    onSelect(normalizedQuery)
    closeMenu()
    triggerRef.current?.focus()
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current) => (options.length ? (current + 1) % options.length : -1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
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
      closeMenu()
      triggerRef.current?.focus()
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (['Enter', ' ', 'ArrowDown'].includes(event.key)) {
      event.preventDefault()
      if (!isOpen) openMenu()
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      closeMenu()
    }
  }

  return (
    <div className="remark-picker">
      <div className="remark-picker-input">
        <button
          ref={triggerRef}
          type="button"
          className={`remark-picker-trigger${inputClassName ? ` ${inputClassName}` : ''}${value ? ' has-value' : ' placeholder'}`}
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listId}
          onKeyDown={handleTriggerKeyDown}
          onClick={() => (isOpen ? closeMenu() : openMenu())}
        >
          <span className="remark-picker-trigger-value">{value || placeholder}</span>
        </button>
        <span className="remark-picker-chevron" aria-hidden="true">
          <ChevronsUpDown size={15} />
        </span>
        {value && (
          <button
            type="button"
            className="remark-picker-control remark-picker-clear-control"
            aria-label={t`Clear remark`}
            onClick={() => onSelect('')}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {isOpen &&
        menuPosition &&
        createPortal(
          <div className="remark-picker-menu" ref={menuRef} style={menuPosition}>
            <div className="remark-picker-search">
              <Search size={15} aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                autoComplete="off"
                maxLength={160}
                role="combobox"
                aria-autocomplete="list"
                aria-label={t`Search remarks`}
                placeholder={t`Search remarks`}
                value={query}
                onChange={(event) => updateQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls={listId}
                aria-activedescendant={
                  activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
                }
              />
              {query && (
                <button
                  type="button"
                  className="remark-picker-search-clear"
                  aria-label={t`Clear search`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    updateQuery('')
                    searchInputRef.current?.focus()
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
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
                options.map((option, index) => {
                  const isSelected = option.name.toLowerCase() === value.trim().toLowerCase()
                  return (
                    <button
                      type="button"
                      className="remark-picker-option"
                      id={`${listId}-option-${index}`}
                      role="option"
                      aria-selected={isSelected}
                      data-highlighted={index === activeIndex}
                      tabIndex={-1}
                      key={option.id}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectOption(option)}
                    >
                      <span>{option.name}</span>
                      {isSelected && <Check size={15} aria-hidden="true" />}
                    </button>
                  )
                })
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
