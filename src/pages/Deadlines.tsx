import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { Button, Card, Notice } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useCompleteDeadline } from '../hooks/useCompleteDeadline'
import { useFamily } from '../hooks/useFamily'
import { useDeadlines } from '../hooks/useDeadlines'
import { usePersons } from '../hooks/usePersons'
import { DeadlineCard } from '../components/deadlines/DeadlineCard'
import { DeadlineForm } from '../components/deadlines/DeadlineForm'
import { PostponeDeadlineModal } from '../components/deadlines/PostponeDeadlineModal'
import { urgencyBucket } from '../lib/deadlineEngine'
import { deadlineMeta } from '../lib/deadlineMeta'
import { formatDate } from '../lib/format'
import { recordOwnership } from '../lib/ownership'
import type { Deadline } from '../types'

type Group = 'overdue' | 'within7' | 'within30' | 'within60' | 'later'

const GROUP_LABEL: Record<Group, string> = {
  overdue: 'In ritardo',
  within7: 'Entro 7 giorni',
  within30: 'Entro 30 giorni',
  within60: 'Entro 60 giorni',
  later: 'Più avanti',
}

const GROUP_ORDER: Group[] = ['overdue', 'within7', 'within30', 'within60', 'later']

export default function Deadlines() {
  const { user } = useAuth()
  const { family, loading: famLoading } = useFamily()
  const { deadlines, loading, error: loadError, refresh } = useDeadlines()
  const { complete, reopen, error } = useCompleteDeadline(refresh)
  const { persons } = usePersons()
  const personById = useMemo(
    () => new Map(persons.map((p) => [p.id, p])),
    [persons],
  )
  const [editing, setEditing] = useState<Deadline | null>(null)
  const [creating, setCreating] = useState(false)
  const [duplicating, setDuplicating] = useState<Deadline | null>(null)
  const [postponing, setPostponing] = useState<Deadline | null>(null)

  const grouped = useMemo(() => {
    const out: Record<Group, Deadline[]> = {
      overdue: [],
      within7: [],
      within30: [],
      within60: [],
      later: [],
    }
    for (const d of deadlines) {
      if (d.status === 'done') continue
      const u = urgencyBucket(d.due_date)
      out[u as Group].push(d)
    }
    return out
  }, [deadlines])

  // Le ultime completate per prime.
  const done = useMemo(
    () => deadlines.filter((d) => d.status === 'done').reverse(),
    [deadlines],
  )
  const pendingCount = deadlines.length - done.length

  if (famLoading || !user) return null

  const scope = recordOwnership(family, user.id)

  return (
    <AppShell>
      <div className="flex items-center justify-between md:mt-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Scadenze
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            {loading || loadError
              ? '\u00a0'
              : pendingCount === 0
              ? 'Nessuna scadenza in sospeso'
              : `${pendingCount} ${pendingCount === 1 ? 'scadenza' : 'scadenze'}`}
          </p>
        </div>
        <Button size="sm" onClick={() => setCreating(true)}>
          + Nuova
        </Button>
      </div>

      {!family && (
        <Card variant="surface" padding="md" className="mt-4">
          <p className="text-sm text-ink-soft">
            Stai usando FamilyHub da solo. Le scadenze che aggiungi sono tue.{' '}
            <Link to="/famiglia" className="font-semibold text-ink underline">
              Crea o unisciti a una famiglia
            </Link>{' '}
            per condividerle col nucleo.
          </p>
        </Card>
      )}

      {(error || loadError) && (
        <Notice className="mt-4" onRetry={error ? undefined : refresh}>
          {error || loadError}
        </Notice>
      )}

      {loading && (
        <div className="mt-8 text-center text-sm text-ink-soft">Caricamento…</div>
      )}

      {!loading && !loadError && deadlines.length === 0 && (
        <Card variant="surface" padding="lg" className="mt-6 text-center">
          <div className="mb-3 text-4xl" aria-hidden>
            📅
          </div>
          <h2 className="font-display text-xl font-bold text-ink">
            Inizia da una scadenza
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            Bollo, patente, IMU, assicurazione… aggiungile man mano.
          </p>
          <div className="mt-4">
            <Button size="sm" onClick={() => setCreating(true)}>
              + Aggiungi scadenza
            </Button>
          </div>
        </Card>
      )}

      {!loading && deadlines.length > 0 && (
        <div className="mt-6 space-y-6">
          {GROUP_ORDER.map((g) => {
            const items = grouped[g]
            if (items.length === 0) return null
            const isOverdueGroup = g === 'overdue'
            return (
              <section key={g}>
                {isOverdueGroup ? (
                  <div className="mb-3 flex items-center gap-2 rounded-full candy-red-grad px-3 py-1.5 text-white">
                    <span aria-hidden>⚠️</span>
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider">
                      {GROUP_LABEL[g]} · {items.length}
                    </h2>
                  </div>
                ) : (
                  <h2 className="font-display mb-2 px-1 text-lg font-bold text-ink">
                    {GROUP_LABEL[g]}{' '}
                    <span className="text-sm font-medium text-ink-soft">
                      · {items.length}
                    </span>
                  </h2>
                )}
                <div className="space-y-3">
                  {items.map((d) => (
                    <DeadlineCard
                      key={d.id}
                      deadline={d}
                      person={d.person_id ? personById.get(d.person_id) : null}
                      onClick={() => setEditing(d)}
                      onPostpone={setPostponing}
                      onComplete={complete}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {done.length > 0 && (
        <details className="mt-6">
          <summary className="font-display cursor-pointer px-1 text-lg font-bold text-ink">
            Completate{' '}
            <span className="text-sm font-medium text-ink-soft">· {done.length}</span>
          </summary>
          <ul className="mt-3 space-y-2">
            {done.map((d) => (
              <li
                key={d.id}
                className="flex items-center gap-3 rounded-2xl bg-[color:var(--surface)] px-4 py-2.5 clay-sm"
              >
                <button type="button" onClick={() => setEditing(d)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {deadlineMeta(d.type).icon} {d.title?.trim() || deadlineMeta(d.type).label}
                  </span>
                  <span className="text-xs text-ink-soft">{formatDate(d.due_date)}</span>
                </button>
                {/* Le ricorrenti hanno già generato la successiva: riaprirle farebbe un doppione. */}
                {!d.is_recurring && (
                  <Button size="sm" variant="ghost" onClick={() => void reopen(d)}>
                    Riapri
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <DeadlineForm
        open={creating || editing !== null || duplicating !== null}
        onClose={() => {
          setCreating(false)
          setEditing(null)
          setDuplicating(null)
        }}
        onSaved={refresh}
        scope={scope}
        initial={editing}
        duplicateFrom={duplicating}
        onDuplicate={(d) => {
          setEditing(null)
          setCreating(false)
          setDuplicating(d)
        }}
      />

      <PostponeDeadlineModal
        open={postponing !== null}
        deadline={postponing}
        onClose={() => setPostponing(null)}
        onSaved={refresh}
      />
    </AppShell>
  )
}
