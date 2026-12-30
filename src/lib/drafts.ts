/**
 * Bozze prodotte dalla lettura automatica. Arrivano da un modello (o dal JSON
 * salvato in `email_suggestions`), quindi ogni campo viene ricontrollato prima
 * di finire in un form.
 */
import { Constants } from '../types/database'
import type {
  BillingCycle, Deadline, DeadlineType, Receipt, ReceiptCategory, Subscription,
  SubscriptionCategory, Voucher, VoucherType, Warranty,
} from '../types'

export type DraftKind = 'voucher' | 'receipt' | 'warranty' | 'subscription' | 'deadline'

export const DRAFT_KINDS: Record<DraftKind, { label: string; icon: string }> = {
  voucher:      { label: 'Buono',       icon: '🎁' },
  receipt:      { label: 'Scontrino',   icon: '🧾' },
  warranty:     { label: 'Garanzia',    icon: '🛡️' },
  subscription: { label: 'Abbonamento', icon: '💳' },
  deadline:     { label: 'Scadenza',    icon: '📅' },
}

export interface Draft {
  source_id: string
  kind: DraftKind
  title: string
  merchant: string
  amount: number | null
  is_percentage: boolean
  currency: string
  document_date: string
  due_date: string
  code: string
  voucher_type: VoucherType
  receipt_category: ReceiptCategory
  tax_deductible: boolean
  subscription_category: SubscriptionCategory
  billing_cycle: BillingCycle
  deadline_type: DeadlineType
  brand: string
  model: string
  notes: string
  confidence: 'high' | 'medium' | 'low'
}

const enums = Constants.public.Enums

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback
}

/** "" se non è una data reale: il 30/02 non deve arrivare al database. */
function isoDate(v: unknown): string {
  const s = str(v, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) ? s : ''
}

function amount(v: unknown): number | null {
  const s = typeof v === 'number' ? String(v) : str(v, 20)
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Math.round(Number(s) * 100) / 100
  return n < 1e10 ? n : null
}

export function emptyDraft(kind: DraftKind): Draft {
  return {
    source_id: '', kind, title: '', merchant: '', amount: null,
    is_percentage: false, currency: 'EUR', document_date: '', due_date: '',
    code: '', voucher_type: 'regalo', receipt_category: 'altro',
    tax_deductible: false, subscription_category: 'altro',
    billing_cycle: 'monthly', deadline_type: 'custom', brand: '', model: '',
    notes: '', confidence: 'high',
  }
}

/** `null` se la voce è irriconoscibile. */
export function normalizeDraft(raw: unknown): Draft | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.kind !== 'string' || !Object.hasOwn(DRAFT_KINDS, r.kind)) return null
  const currency = str(r.currency, 3).toUpperCase()
  const draft: Draft = {
    source_id: str(r.source_id, 100),
    kind: r.kind as DraftKind,
    title: str(r.title, 120),
    merchant: str(r.merchant, 80),
    amount: amount(r.amount),
    is_percentage: r.is_percentage === true,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'EUR',
    document_date: isoDate(r.document_date),
    due_date: isoDate(r.due_date),
    code: str(r.code, 120),
    voucher_type: pick(r.voucher_type, enums.voucher_type, 'altro'),
    receipt_category: pick(r.receipt_category, enums.receipt_category, 'altro'),
    tax_deductible: r.tax_deductible === true,
    subscription_category: pick(r.subscription_category, enums.subscription_category, 'altro'),
    billing_cycle: pick(r.billing_cycle, enums.billing_cycle, 'monthly'),
    deadline_type: pick(r.deadline_type, enums.deadline_type, 'custom'),
    brand: str(r.brand, 80),
    model: str(r.model, 80),
    notes: str(r.notes, 500),
    confidence: pick(r.confidence, ['high', 'medium', 'low'] as const, 'medium'),
  }
  return draft.title || draft.merchant ? draft : null
}

export const simplify = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

/** Nomi uguali o uno contenuto nell'altro ("Netflix" / "Netflix Standard"). */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = simplify(a)
  const y = simplify(b)
  if (x.length < 3 || y.length < 3) return x !== '' && x === y
  return x.includes(y) || y.includes(x)
}

export interface ExistingRecords {
  vouchers: Voucher[]
  receipts: Receipt[]
  warranties: Warranty[]
  subscriptions: Subscription[]
  deadlines: Deadline[]
}

/** Nome del record già presente che sembra la stessa cosa, oppure `null`. */
export function findDuplicate(d: Draft, existing: ExistingRecords): string | null {
  const sameAmount = (n: number | null) => d.amount !== null && n !== null && Number(n) === d.amount
  switch (d.kind) {
    case 'voucher':
      return existing.vouchers.find((v) =>
        d.code && v.code
          ? simplify(v.code) === simplify(d.code)
          : sameName(v.issuer, d.merchant) && sameAmount(v.amount) && v.expiry_date === (d.due_date || null),
      )?.issuer ?? null
    case 'receipt':
      return existing.receipts.find((r) =>
        r.purchase_date === d.document_date && sameAmount(r.total) && sameName(r.merchant, d.merchant),
      )?.merchant ?? null
    case 'warranty':
      return existing.warranties.find((w) =>
        w.purchase_date === d.document_date && sameName(w.product_name, d.title),
      )?.product_name ?? null
    case 'subscription':
      return existing.subscriptions.find((s) =>
        s.status !== 'cancelled' &&
        [s.name, s.provider].some((n) => sameName(n, d.merchant) || sameName(n, d.title)),
      )?.name ?? null
    case 'deadline': {
      const found = existing.deadlines.find((x) =>
        x.type === d.deadline_type && x.due_date === d.due_date &&
        (sameAmount(x.amount) || sameName(x.title, d.title)),
      )
      return found ? found.title || 'scadenza' : null
    }
  }
}
