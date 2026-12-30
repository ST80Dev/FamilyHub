import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { DraftCard } from '../components/drafts/DraftCard'
import { DraftForm } from '../components/drafts/DraftForm'
import { Button, Card, Field, Notice, Select } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useEmailSuggestions } from '../hooks/useEmailSuggestions'
import { useExistingRecords } from '../hooks/useExistingRecords'
import { useFamily } from '../hooks/useFamily'
import { findDuplicate } from '../lib/drafts'
import { syncEmails } from '../lib/emailSync'
import { errorMessage } from '../lib/errors'
import { formatDate } from '../lib/format'
import { connectGmail, disconnectGmail, gmailConfigured, gmailToken, senderName } from '../lib/gmail'
import { recordOwnership } from '../lib/ownership'
import type { DraftKind } from '../lib/drafts'
import type { SyncResult } from '../lib/emailSync'

const PERIODS = [
  { days: 30, label: 'Ultimo mese' },
  { days: 90, label: 'Ultimi 3 mesi' },
  { days: 365, label: 'Ultimo anno' },
]

export default function Mail() {
  const { user } = useAuth()
  const { family, loading: famLoading } = useFamily()
  const { refresh: refreshExisting, ...existing } = useExistingRecords()
  const { items, loading, error: loadError, refresh, resolve } = useEmailSuggestions()

  const [connected, setConnected] = useState(() => gmailToken() !== null)
  const [consent, setConsent] = useState(false)
  const [days, setDays] = useState(90)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<SyncResult | null>(null)
  // Impostato da public/gmail-callback.html se Google non ha dato il permesso.
  const [params] = useSearchParams()
  const [error, setError] = useState<string | null>(
    params.has('errore') ? 'Gmail non è stata collegata: permesso non concesso.' : null,
  )
  const [kinds, setKinds] = useState<Record<string, DraftKind>>({})
  const [registering, setRegistering] = useState<string | null>(null)

  if (famLoading || !user) return null
  const scope = recordOwnership(family, user.id)

  async function handleSync() {
    const token = gmailToken()
    if (!token) {
      setConnected(false)
      setError('Il collegamento con Gmail è scaduto: ricollega la posta.')
      return
    }
    setError(null)
    setResult(null)
    setProgress({ done: 0, total: 0 })
    try {
      setResult(await syncEmails(token, days, (done, total) => setProgress({ done, total })))
    } catch (err) {
      setError(errorMessage(err, 'Controllo della posta non riuscito. Riprova.'))
    } finally {
      setConnected(gmailToken() !== null)
      setProgress(null)
      refresh()
    }
  }

  async function settle(id: string, status: 'accepted' | 'dismissed') {
    try {
      await resolve(id, status)
    } catch (err) {
      setError(errorMessage(err, 'Aggiornamento non riuscito. Riprova.'))
    }
  }

  const drafts = items.map(({ row, draft }) => ({
    row,
    draft: { ...draft, kind: kinds[row.id] ?? draft.kind },
  }))
  const current = drafts.find((d) => d.row.id === registering)

  return (
    <AppShell>
      <div className="md:mt-4">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Posta</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Trova nelle tue email abbonamenti, rinnovi, bollette e buoni.
        </p>
      </div>

      {error && <Notice className="mt-4">{error}</Notice>}
      {loadError && <Notice className="mt-4" onRetry={refresh}>{loadError}</Notice>}

      <Card variant="surface" padding="lg" radius="xl" className="mt-5">
        {!gmailConfigured ? (
          <>
            <h2 className="font-display text-lg font-bold text-ink">Gmail non è ancora attivo</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Manca la configurazione di Google. Nel frattempo puoi incollare il
              testo di un'email, da qualunque casella, nella pagina di scansione.
            </p>
          </>
        ) : !connected ? (
          <>
            <h2 className="font-display text-lg font-bold text-ink">Collega Gmail</h2>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-soft">
              <li>🔒 Sola lettura: FamilyHub non può inviare né cancellare email.</li>
              <li>🎯 Vengono lette solo le email che parlano di pagamenti, rinnovi e offerte attivate.</li>
              <li>🤖 Il testo di quelle email passa dal servizio AI di Anthropic (Stati Uniti).</li>
              <li>👤 Le proposte le vedi solo tu. Il nucleo vede ciò che registri.</li>
            </ul>
            <label className="mt-4 flex items-start gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[color:var(--candy-peach-2)]"
              />
              Ho capito e voglio far analizzare queste email
            </label>
            <div className="mt-4">
              <Button disabled={!consent} onClick={connectGmail}>Collega Gmail</Button>
            </div>
          </>
        ) : (
          <>
            <Field label="Periodo da controllare">
              <Select value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={progress !== null}>
                {PERIODS.map((p) => (
                  <option key={p.days} value={p.days}>{p.label}</option>
                ))}
              </Select>
            </Field>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" loading={progress !== null} onClick={handleSync}>
                Controlla la posta
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={progress !== null}
                onClick={() => {
                  setConnected(false)
                  setConsent(false)
                  void disconnectGmail()
                }}
              >
                Scollega
              </Button>
            </div>
            <div role="status" className="text-sm text-ink-soft">
              {progress && (
                <p className="mt-3">
                  {progress.total === 0
                    ? 'Cerco le email utili…'
                    : `Lette ${progress.done} email su ${progress.total}…`}
                </p>
              )}
              {result && (
                <p className="mt-3">
                  {result.analyzed === 0
                    ? 'Nessuna email nuova da controllare.'
                    : `${result.analyzed} email controllate, ${result.found} ${result.found === 1 ? 'proposta' : 'proposte'}.`}
                  {result.remaining > 0 &&
                    ` Ne restano ${result.remaining}: premi di nuovo per continuare.`}
                </p>
              )}
            </div>
          </>
        )}
        <p className="mt-4 text-xs text-ink-soft">
          Usi un'altra casella?{' '}
          <Link to="/scansiona" className="font-semibold text-ink underline">
            Incolla il testo dell'email
          </Link>
          .
        </p>
      </Card>

      {drafts.length > 0 && (
        <section className="mt-6 space-y-3">
          <h2 className="font-display px-1 text-lg font-bold text-ink">
            Da confermare{' '}
            <span className="text-sm font-medium text-ink-soft">· {drafts.length}</span>
          </h2>
          {drafts.map(({ row, draft }) => (
            <DraftCard
              key={row.id}
              draft={draft}
              source={[senderName(row.email_from ?? ''), formatDate(row.email_date), row.email_subject]
                .filter(Boolean)
                .join(' · ')}
              duplicateOf={findDuplicate(draft, existing)}
              onKindChange={(kind) => setKinds((k) => ({ ...k, [row.id]: kind }))}
              onRegister={() => setRegistering(row.id)}
              onDismiss={() => void settle(row.id, 'dismissed')}
            />
          ))}
        </section>
      )}

      {connected && !loading && !loadError && drafts.length === 0 && !progress && (
        <p className="mt-6 text-center text-sm text-ink-soft">Nessuna proposta da confermare.</p>
      )}

      {current && (
        <DraftForm
          draft={current.draft}
          scope={scope}
          onClose={() => setRegistering(null)}
          onSaved={() => {
            void settle(current.row.id, 'accepted')
            refreshExisting()
          }}
        />
      )}
    </AppShell>
  )
}
