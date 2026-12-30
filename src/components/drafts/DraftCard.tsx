import { Badge, Button, Card, Select } from '../ui'
import { DRAFT_KINDS } from '../../lib/drafts'
import { formatCurrency, formatDate, formatNumber } from '../../lib/format'
import type { Draft, DraftKind } from '../../lib/drafts'

interface Props {
  draft: Draft
  /** Da dove arriva, es. "Netflix · 03/12/2026". */
  source?: string
  /** Nome di un record già presente che sembra lo stesso. */
  duplicateOf?: string | null
  onKindChange: (kind: DraftKind) => void
  onRegister: () => void
  onDismiss: () => void
}

const DATE_LABEL: Record<DraftKind, string> = {
  voucher: 'scade',
  receipt: '',
  warranty: '',
  subscription: 'prossimo addebito',
  deadline: 'entro',
}

export function DraftCard({ draft, source, duplicateOf, onKindChange, onRegister, onDismiss }: Props) {
  const meta = DRAFT_KINDS[draft.kind]
  const title = draft.title || draft.merchant
  const value =
    draft.amount === null
      ? null
      : draft.is_percentage
        ? `${formatNumber(draft.amount)}%`
        : formatCurrency(draft.amount, draft.currency)
  const date = draft.due_date
    ? `${DATE_LABEL[draft.kind]} ${formatDate(draft.due_date)}`.trim()
    : draft.document_date && `del ${formatDate(draft.document_date)}`

  return (
    <Card variant="surface" padding="md" radius="lg">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[color:var(--surface-2)] text-xl" aria-hidden>
          {meta.icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold leading-tight text-ink">{title}</div>
          <div className="mt-0.5 text-xs text-ink-soft">
            {[draft.merchant !== title && draft.merchant, date].filter(Boolean).join(' · ')}
          </div>
          {draft.notes && <p className="mt-1 text-xs text-ink-soft">{draft.notes}</p>}
          {source && <p className="mt-1 truncate text-xs text-ink-soft">✉️ {source}</p>}
          {(draft.confidence !== 'high' || duplicateOf) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {draft.confidence !== 'high' && (
                <Badge tone="yellow" size="sm">controlla i dati</Badge>
              )}
              {duplicateOf && (
                <Badge tone="lilac" size="sm">forse già presente: {duplicateOf}</Badge>
              )}
            </div>
          )}
        </div>
        {value && <div className="font-display shrink-0 text-lg font-bold text-ink">{value}</div>}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Select
            aria-label="Registra come"
            value={draft.kind}
            onChange={(e) => onKindChange(e.target.value as DraftKind)}
          >
            {Object.entries(DRAFT_KINDS).map(([k, m]) => (
              <option key={k} value={k}>
                {m.icon} {m.label}
              </option>
            ))}
          </Select>
        </div>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Ignora
        </Button>
        <Button size="sm" onClick={onRegister}>
          Registra
        </Button>
      </div>
    </Card>
  )
}
