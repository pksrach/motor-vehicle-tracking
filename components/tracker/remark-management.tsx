'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import { CirclePlus, Pencil, Search } from 'lucide-react'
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
  const [query, setQuery] = useState(value)
  const [options, setOptions] = useState<RemarkOption[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const normalizedQuery = query.trim()
  const exactMatch = options.find(
    (option) => option.name.toLowerCase() === normalizedQuery.toLowerCase(),
  )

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
    const matchingOption = options.find(
      (option) => option.name.toLowerCase() === nextValue.trim().toLowerCase(),
    )
    onSelect(matchingOption?.name ?? '')
  }

  async function addRemark() {
    if (!normalizedQuery || exactMatch || creating || loading) return
    setCreating(true)
    setError('')
    try {
      const savedName = await createMaintenanceRemark(normalizedQuery)
      setOptions([{ id: savedName, name: savedName }])
      setQuery(savedName)
      onSelect(savedName)
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message === 'Remark already exists'
            ? t`A remark with this name already exists.`
            : createError.message
          : t`Could not save remark. Please try again.`,
      )
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="remark-picker">
      <input
        className={inputClassName}
        type="text"
        list={listId}
        autoComplete="off"
        maxLength={160}
        aria-label={label}
        placeholder={placeholder}
        value={query}
        onChange={(event) => updateQuery(event.target.value)}
      />
      <datalist id={listId}>
        {options.map((option) => (
          <option value={option.name} key={option.id} />
        ))}
      </datalist>
      {loading && <span className="remark-picker-message">{t`Searching remarks...`}</span>}
      {!loading && !error && options.length === 0 && (
        <span className="remark-picker-message">
          {normalizedQuery
            ? t`No matching remarks.`
            : t`No remarks yet. Type a name to create one.`}
        </span>
      )}
      {!loading && !error && normalizedQuery && !exactMatch && (
        <button
          type="button"
          className="remark-picker-create"
          disabled={creating}
          onClick={addRemark}
        >
          <CirclePlus size={13} />
          {creating ? t`Adding...` : t`Add remark`}
          <strong>{normalizedQuery}</strong>
        </button>
      )}
      {error && (
        <span className="remark-picker-message error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
