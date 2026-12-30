import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { ReceiptForm } from '../components/receipts/ReceiptForm'
import { WarrantyForm } from '../components/warranties/WarrantyForm'
import { Badge, Button, Card, Chip, IconTile, Notice } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useFamily } from '../hooks/useFamily'
import { usePersons } from '../hooks/usePersons'
import { useReceipts } from '../hooks/useReceipts'
import { useWarranties } from '../hooks/useWarranties'
import { daysUntil, todayISO } from '../lib/deadlineEngine'
import { formatCurrency, formatDate } from '../lib/format'
import { recordOwnership } from '../lib/ownership'
import { RECEIPT_META } from '../lib/receiptMeta'
import type { Receipt, Warranty } from '../types'

type Tab = 'receipts' | 'warranties'

function warrantyBadge(expiry: string | null) {
  if (!expiry) return null
  const d = daysUntil(expiry)
  if (d < 0) return <Badge size="sm">scaduta</Badge>
  if (d <= 60) return <Badge tone="yellow" size="sm">{d === 0 ? 'ultimo giorno' : `ancora ${d} gg`}</Badge>
  return <Badge tone="green" size="sm">coperto</Badge>
}

export default function Receipts() {
  const { user } = useAuth()
  const { family, loading: famLoading } = useFamily()
  const { persons } = usePersons()
  const r = useReceipts()
  const w = useWarranties()

  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'garanzie' ? 'warranties' : 'receipts'
  const [creating, setCreating] = useState(false)
  const [editingReceipt, setEditingReceipt] = useState<Receipt | null>(null)
  const [editingWarranty, setEditingWarranty] = useState<Warranty | null>(null)

  const currentYear = todayISO().slice(0, 4)
  const years = useMemo(
    () => [...new Set([currentYear, ...r.receipts.map((x) => x.purchase_date.slice(0, 4))])].sort().reverse(),
    [r.receipts, currentYear],
  )
  const [year, setYear] = useState(currentYear)
  const ofYear = useMemo(
    () => r.receipts.filter((x) => x.purchase_date.startsWith(year)),
    [r.receipts, year],
  )
  const deductible = ofYear.filter((x) => x.tax_deductible && x.currency === 'EUR')
  const deductibleTotal = deductible.reduce((sum, x) => sum + Number(x.total), 0)

  // Prima quelle ancora valide, poi le scadute.
  const warranties = useMemo(() => {
    const expired = (x: Warranty) => x.expiry_date !== null && daysUntil(x.expiry_date) < 0
    return [...w.warranties.filter((x) => !expired(x)), ...w.warranties.filter(expired)]
  }, [w.warranties])

  if (famLoading || !user) return null
  const scope = recordOwnership(family, user.id)
  const personName = (id: string | null) => persons.find((p) => p.id === id)?.display_name
  const active = tab === 'receipts' ? r : w
  const count = tab === 'receipts' ? r.receipts.length : w.warranties.length

  return (
    <AppShell>
      <div className="flex items-center justify-between md:mt-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Scontrini</h1>
          <p className="mt-1 text-sm text-ink-soft">Ricevute per il 730 e garanzie dei prodotti.</p>
        </div>
        <Button size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setCreating(true)}>
          {tab === 'receipts' ? '+ Nuovo' : '+ Nuova'}
        </Button>
      </div>

      <div role="tablist" className="mt-5 grid grid-cols-2 gap-1 rounded-2xl p-1 clay-inset">
        {(['receipts', 'warranties'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setParams(t === 'warranties' ? { tab: 'garanzie' } : {}, { replace: true })}
            className={`rounded-xl py-2 text-sm font-semibold transition-colors ${
              tab === t ? 'candy-peach-grad text-white clay-sm' : 'text-ink-soft hover:text-ink'
            }`}
          >
            {t === 'receipts' ? 'Scontrini' : 'Garanzie'}
          </button>
        ))}
      </div>

      {active.error && <Notice className="mt-4" onRetry={active.refresh}>{active.error}</Notice>}
      {active.loading && <div className="mt-8 text-center text-sm text-ink-soft">Caricamento…</div>}

      {!active.loading && !active.error && count === 0 && (
        <Card variant="surface" padding="lg" className="mt-5 text-center">
          <div className="mb-3 text-4xl" aria-hidden>{tab === 'receipts' ? '🧾' : '🛡️'}</div>
          <h2 className="font-display text-xl font-bold text-ink">
            {tab === 'receipts' ? 'Nessuno scontrino ancora' : 'Nessuna garanzia ancora'}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {tab === 'receipts'
              ? 'Farmacia, visite, sport dei figli: fotografali e a fine anno hai il totale per il 730.'
              : 'Fotografa lo scontrino di elettrodomestici e telefoni: lo ritrovi quando serve l’assistenza.'}
          </p>
          <div className="mt-4">
            <Link to="/scansiona"><Button size="sm">📷 Scansiona</Button></Link>
          </div>
        </Card>
      )}

      {tab === 'receipts' && r.receipts.length > 0 && (
        <>
          <Card variant="hero" padding="lg" radius="xl" className="mt-5">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] opacity-80">
              Da portare in detrazione
            </div>
            <div className="font-display mt-1 text-[42px] font-bold leading-none">
              {formatCurrency(deductibleTotal)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                aria-label="Anno"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="rounded-full bg-white/70 px-3 py-1 text-xs font-semibold"
              >
                {years.map((y) => <option key={y}>{y}</option>)}
              </select>
              <Chip glass>{deductible.length} su {ofYear.length} scontrini</Chip>
            </div>
          </Card>
          <div className="mt-5 space-y-3">
            {ofYear.length === 0 && (
              <p className="text-center text-sm text-ink-soft">Nessuno scontrino nel {year}.</p>
            )}
            {ofYear.map((x) => {
              const meta = RECEIPT_META[x.category]
              return (
                <button key={x.id} type="button" onClick={() => setEditingReceipt(x)} className="block w-full text-left">
                  <Card variant="surface" padding="sm" radius="lg" className="flex items-center gap-3">
                    <IconTile tone={meta.tone} size="lg" inset><span aria-hidden>{meta.icon}</span></IconTile>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                        {[meta.label, personName(x.person_id)].filter(Boolean).join(' · ')}
                      </div>
                      <div className="mt-0.5 truncate text-[15px] font-bold leading-tight text-ink">{x.merchant}</div>
                      <div className="mt-0.5 text-xs text-ink-soft">
                        {formatDate(x.purchase_date)}{x.attachment_path && ' · 📎'}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-display text-sm font-bold text-ink">{formatCurrency(x.total, x.currency)}</span>
                      {x.tax_deductible && <Badge tone="green" size="sm">730</Badge>}
                    </div>
                  </Card>
                </button>
              )
            })}
          </div>
        </>
      )}

      {tab === 'warranties' && (
        <div className="mt-5 space-y-3">
          {warranties.map((x) => (
            <button key={x.id} type="button" onClick={() => setEditingWarranty(x)} className="block w-full text-left">
              <Card variant="surface" padding="sm" radius="lg" className="flex items-center gap-3">
                <IconTile tone="sky" size="lg" inset><span aria-hidden>🛡️</span></IconTile>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                    {[x.brand, x.store].filter(Boolean).join(' · ') || 'Garanzia'}
                  </div>
                  <div className="mt-0.5 truncate text-[15px] font-bold leading-tight text-ink">{x.product_name}</div>
                  <div className="mt-0.5 text-xs text-ink-soft">
                    fino al {formatDate(x.expiry_date)}{x.attachment_path && ' · 📎'}
                  </div>
                </div>
                {warrantyBadge(x.expiry_date)}
              </Card>
            </button>
          ))}
        </div>
      )}

      <ReceiptForm
        open={(creating && tab === 'receipts') || editingReceipt !== null}
        initial={editingReceipt}
        scope={scope}
        onSaved={r.refresh}
        onClose={() => {
          setCreating(false)
          setEditingReceipt(null)
        }}
      />
      <WarrantyForm
        open={(creating && tab === 'warranties') || editingWarranty !== null}
        initial={editingWarranty}
        scope={scope}
        onSaved={w.refresh}
        onClose={() => {
          setCreating(false)
          setEditingWarranty(null)
        }}
      />
    </AppShell>
  )
}
