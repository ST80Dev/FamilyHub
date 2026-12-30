import { useState } from 'react'
import type { FormEvent } from 'react'
import { Field, Input, Modal, Select, Textarea } from '../ui'
import { AttachmentField } from '../ui/AttachmentField'
import { FormFooter } from '../ui/FormFooter'
import { PersonSelect } from '../persons/PersonSelect'
import { supabase } from '../../lib/supabase'
import { attachmentColumn, removeUnusedAttachment } from '../../lib/attachments'
import { todayISO } from '../../lib/deadlineEngine'
import { errorMessage } from '../../lib/errors'
import { amountToInput, parseAmount } from '../../lib/format'
import { DEDUCTIBLE_CATEGORIES, RECEIPT_CATEGORIES, RECEIPT_META } from '../../lib/receiptMeta'
import type { PendingAttachment } from '../../lib/attachments'
import type { RecordScope } from '../../lib/ownership'
import type { Receipt, ReceiptCategory } from '../../types'

export interface ReceiptFormState {
  merchant: string
  category: ReceiptCategory
  purchase_date: string
  total: string
  tax_deductible: boolean
  person_id: string
  notes: string
}

interface BodyProps {
  onClose: () => void
  onSaved: () => void
  scope: RecordScope
  initial?: Receipt | null
  prefill?: Partial<ReceiptFormState>
  attachment?: PendingAttachment | null
}

export function ReceiptForm({ open, ...body }: BodyProps & { open: boolean }) {
  return (
    <Modal open={open} onClose={body.onClose} title={body.initial ? 'Modifica scontrino' : 'Nuovo scontrino'}>
      <ReceiptFormBody key={body.initial?.id ?? 'new'} {...body} />
    </Modal>
  )
}

function ReceiptFormBody({ onClose, onSaved, scope, initial, prefill, attachment }: BodyProps) {
  const [state, setState] = useState<ReceiptFormState>(() => ({
    merchant: initial?.merchant ?? '',
    category: initial?.category ?? 'spesa',
    purchase_date: initial?.purchase_date ?? todayISO(),
    total: amountToInput(initial?.total),
    tax_deductible: initial?.tax_deductible ?? false,
    person_id: initial?.person_id ?? '',
    notes: initial?.notes ?? '',
    ...prefill,
  }))
  const [pending, setPending] = useState(attachment ?? null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<ReceiptFormState>) => setState((s) => ({ ...s, ...patch }))

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const total = parseAmount(state.total)
    if (total === null) {
      setError('Il totale non è un numero valido: scrivilo come 12,50.')
      return
    }
    setSubmitting(true)
    try {
      const record = {
        merchant: state.merchant.trim(),
        category: state.category,
        purchase_date: state.purchase_date,
        total,
        tax_deductible: state.tax_deductible,
        person_id: state.person_id || null,
        notes: state.notes.trim() || null,
        ...(await attachmentColumn(pending)),
      }
      const { error: e } = initial
        ? await supabase.from('receipts').update(record).eq('id', initial.id)
        : await supabase.from('receipts').insert({ ...record, ...scope })
      if (e) throw e
      if (pending) void removeUnusedAttachment(initial?.attachment_path)
      onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Errore salvataggio'))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete() {
    if (!initial || !window.confirm('Eliminare questo scontrino?')) return
    setSubmitting(true)
    try {
      const { error: e } = await supabase.from('receipts').delete().eq('id', initial.id)
      if (e) throw e
      void removeUnusedAttachment(initial.attachment_path)
      onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Errore eliminazione'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
      <Field label="Negozio" hint="Es. Farmacia Centrale, Esselunga">
        <Input required maxLength={120} value={state.merchant} onChange={(e) => set({ merchant: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Totale (€)">
          <Input required inputMode="decimal" placeholder="0,00" value={state.total} onChange={(e) => set({ total: e.target.value })} />
        </Field>
        <Field label="Data">
          <Input required type="date" value={state.purchase_date} onChange={(e) => set({ purchase_date: e.target.value })} />
        </Field>
      </div>
      <Field label="Categoria">
        <Select
          value={state.category}
          onChange={(e) => {
            const category = e.target.value as ReceiptCategory
            set({ category, tax_deductible: DEDUCTIBLE_CATEGORIES.includes(category) })
          }}
        >
          {RECEIPT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {RECEIPT_META[c].icon} {RECEIPT_META[c].label}
            </option>
          ))}
        </Select>
      </Field>
      <label className="flex items-center gap-2 px-1 text-sm font-medium text-ink">
        <input
          type="checkbox"
          checked={state.tax_deductible}
          onChange={(e) => set({ tax_deductible: e.target.checked })}
          className="h-4 w-4 accent-[color:var(--candy-peach-2)]"
        />
        Da portare in detrazione nel 730
      </label>
      <PersonSelect value={state.person_id} onChange={(person_id) => set({ person_id })} />
      <Field label="Note">
        <Textarea rows={2} maxLength={500} value={state.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      <AttachmentField path={initial?.attachment_path} pending={pending} onChange={setPending} />
      <FormFooter editing={!!initial} submitting={submitting} error={error} onClose={onClose} onDelete={handleDelete} />
    </form>
  )
}
