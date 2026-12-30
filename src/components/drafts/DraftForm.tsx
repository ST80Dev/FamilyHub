import { DeadlineForm } from '../deadlines/DeadlineForm'
import { ReceiptForm } from '../receipts/ReceiptForm'
import { SubscriptionForm } from '../subscriptions/SubscriptionForm'
import { VoucherForm } from '../vouchers/VoucherForm'
import { WarrantyForm } from '../warranties/WarrantyForm'
import { amountToInput } from '../../lib/format'
import type { PendingAttachment } from '../../lib/attachments'
import type { Draft } from '../../lib/drafts'
import type { RecordScope } from '../../lib/ownership'

interface Props {
  draft: Draft
  attachment?: PendingAttachment | null
  scope: RecordScope
  onClose: () => void
  onSaved: () => void
}

/** Toglie i campi che il documento non riporta, così restano i default del form. */
function known<T extends object>(values: T): Partial<T> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')) as Partial<T>
}

/** Apre il form giusto per la bozza, già compilato. Salva solo l'utente. */
export function DraftForm({ draft: d, attachment, ...rest }: Props) {
  const common = { open: true, attachment, ...rest }
  const amount = amountToInput(d.amount)
  const name = d.merchant || d.title

  switch (d.kind) {
    case 'voucher':
      return (
        <VoucherForm
          {...common}
          prefill={known({
            type: d.voucher_type, issuer: name, code: d.code, amount,
            is_percentage: d.is_percentage, currency: d.currency,
            issue_date: d.document_date, expiry_date: d.due_date, notes: d.notes,
          })}
        />
      )
    case 'receipt':
      return (
        <ReceiptForm
          {...common}
          prefill={{
            ...known({ merchant: name, category: d.receipt_category, total: amount, notes: d.notes }),
            // Una data non letta va chiesta, non sostituita in silenzio con oggi.
            purchase_date: d.document_date,
            tax_deductible: d.tax_deductible,
          }}
        />
      )
    case 'warranty':
      return (
        <WarrantyForm
          {...common}
          prefill={{
            ...known({
              product_name: d.title || d.merchant, brand: d.brand, model: d.model,
              store: d.merchant, purchase_price: amount, notes: d.notes,
            }),
            purchase_date: d.document_date,
          }}
        />
      )
    case 'subscription':
      return (
        <SubscriptionForm
          {...rest}
          open
          prefill={{
            ...known({
              name: d.title || d.merchant, provider: d.merchant, category: d.subscription_category,
              amount, currency: d.currency, billing_cycle: d.billing_cycle, notes: d.notes,
            }),
            next_billing_date: d.due_date,
          }}
        />
      )
    case 'deadline':
      return (
        <DeadlineForm
          {...common}
          prefill={{
            ...known({ type: d.deadline_type, title: d.title || d.merchant, amount, notes: d.notes }),
            due_date: d.due_date,
          }}
        />
      )
  }
}
