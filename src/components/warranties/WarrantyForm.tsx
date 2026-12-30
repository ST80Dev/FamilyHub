import { useState } from 'react'
import type { FormEvent } from 'react'
import { Field, Input, Modal, Textarea } from '../ui'
import { AttachmentField } from '../ui/AttachmentField'
import { FormFooter } from '../ui/FormFooter'
import { PersonSelect } from '../persons/PersonSelect'
import { supabase } from '../../lib/supabase'
import { attachmentColumn, removeUnusedAttachment } from '../../lib/attachments'
import { todayISO, warrantyExpiry } from '../../lib/deadlineEngine'
import { errorMessage } from '../../lib/errors'
import { amountToInput, formatDate, parseAmount } from '../../lib/format'
import type { PendingAttachment } from '../../lib/attachments'
import type { RecordScope } from '../../lib/ownership'
import type { Warranty } from '../../types'

export interface WarrantyFormState {
  product_name: string
  brand: string
  model: string
  serial_number: string
  store: string
  purchase_date: string
  purchase_price: string
  warranty_months: string
  extended_months: string
  person_id: string
  notes: string
}

interface BodyProps {
  onClose: () => void
  onSaved: () => void
  scope: RecordScope
  initial?: Warranty | null
  prefill?: Partial<WarrantyFormState>
  attachment?: PendingAttachment | null
}

export function WarrantyForm({ open, ...body }: BodyProps & { open: boolean }) {
  return (
    <Modal open={open} onClose={body.onClose} title={body.initial ? 'Modifica garanzia' : 'Nuova garanzia'}>
      <WarrantyFormBody key={body.initial?.id ?? 'new'} {...body} />
    </Modal>
  )
}

function WarrantyFormBody({ onClose, onSaved, scope, initial, prefill, attachment }: BodyProps) {
  const [state, setState] = useState<WarrantyFormState>(() => ({
    product_name: initial?.product_name ?? '',
    brand: initial?.brand ?? '',
    model: initial?.model ?? '',
    serial_number: initial?.serial_number ?? '',
    store: initial?.store ?? '',
    purchase_date: initial?.purchase_date ?? todayISO(),
    purchase_price: amountToInput(initial?.purchase_price),
    warranty_months: String(initial?.warranty_months ?? 24),
    extended_months: String(initial?.extended_warranty_months ?? ''),
    person_id: initial?.person_id ?? '',
    notes: initial?.notes ?? '',
    ...prefill,
  }))
  const [pending, setPending] = useState(attachment ?? null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<WarrantyFormState>) => setState((s) => ({ ...s, ...patch }))

  const months = Number(state.warranty_months) || 0
  const extended = Number(state.extended_months) || 0

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const price = state.purchase_price.trim() ? parseAmount(state.purchase_price) : null
    if (price === null && state.purchase_price.trim()) {
      setError('Il prezzo non è un numero valido: scrivilo come 12,50.')
      return
    }
    setSubmitting(true)
    try {
      const record = {
        product_name: state.product_name.trim(),
        brand: state.brand.trim() || null,
        model: state.model.trim() || null,
        serial_number: state.serial_number.trim() || null,
        store: state.store.trim() || null,
        purchase_date: state.purchase_date,
        purchase_price: price,
        warranty_months: months,
        extended_warranty_months: extended || null,
        person_id: state.person_id || null,
        notes: state.notes.trim() || null,
        ...(await attachmentColumn(pending)),
      }
      const { error: e } = initial
        ? await supabase.from('warranties').update(record).eq('id', initial.id)
        : await supabase.from('warranties').insert({ ...record, ...scope })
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
    if (!initial || !window.confirm('Eliminare questa garanzia?')) return
    setSubmitting(true)
    try {
      const { error: e } = await supabase.from('warranties').delete().eq('id', initial.id)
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
      <Field label="Prodotto" hint="Es. Lavatrice, iPhone 17, trapano">
        <Input required maxLength={120} value={state.product_name} onChange={(e) => set({ product_name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Marca">
          <Input maxLength={80} value={state.brand} onChange={(e) => set({ brand: e.target.value })} />
        </Field>
        <Field label="Modello">
          <Input maxLength={80} value={state.model} onChange={(e) => set({ model: e.target.value })} />
        </Field>
        <Field label="Negozio">
          <Input maxLength={120} value={state.store} onChange={(e) => set({ store: e.target.value })} />
        </Field>
        <Field label="Prezzo (€)">
          <Input inputMode="decimal" placeholder="0,00" value={state.purchase_price} onChange={(e) => set({ purchase_price: e.target.value })} />
        </Field>
      </div>
      <Field label="Data d'acquisto">
        <Input required type="date" value={state.purchase_date} onChange={(e) => set({ purchase_date: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Garanzia (mesi)">
          <Input required type="number" min={1} max={600} value={state.warranty_months} onChange={(e) => set({ warranty_months: e.target.value })} />
        </Field>
        <Field label="Estensione (mesi)">
          <Input type="number" min={0} max={600} placeholder="0" value={state.extended_months} onChange={(e) => set({ extended_months: e.target.value })} />
        </Field>
      </div>
      {state.purchase_date && months > 0 && (
        <p className="px-1 text-sm text-ink-soft">
          Coperto fino al{' '}
          <strong className="text-ink">{formatDate(warrantyExpiry(state.purchase_date, months, extended))}</strong>
        </p>
      )}
      <Field label="Numero di serie" hint="Utile se devi chiamare l'assistenza">
        <Input maxLength={120} value={state.serial_number} onChange={(e) => set({ serial_number: e.target.value })} />
      </Field>
      <PersonSelect value={state.person_id} onChange={(person_id) => set({ person_id })} />
      <Field label="Note">
        <Textarea rows={2} maxLength={500} value={state.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      <AttachmentField path={initial?.attachment_path} pending={pending} onChange={setPending} />
      <FormFooter editing={!!initial} submitting={submitting} error={error} onClose={onClose} onDelete={handleDelete} />
    </form>
  )
}
