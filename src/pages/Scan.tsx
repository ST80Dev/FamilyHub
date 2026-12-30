import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { DraftCard } from '../components/drafts/DraftCard'
import { DraftForm } from '../components/drafts/DraftForm'
import { Button, Card, Notice, Textarea } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useExistingRecords } from '../hooks/useExistingRecords'
import { useFamily } from '../hooks/useFamily'
import { pendingAttachment, prepareFile } from '../lib/attachments'
import { DRAFT_KINDS, emptyDraft, findDuplicate } from '../lib/drafts'
import { errorMessage } from '../lib/errors'
import { recordOwnership } from '../lib/ownership'
import { ReadError, readFile, readText } from '../lib/readDocuments'
import { takeShared } from '../lib/shareTarget'
import type { PendingAttachment } from '../lib/attachments'
import type { Draft, DraftKind } from '../lib/drafts'

type Phase = 'pick' | 'reading' | 'done'
interface Item {
  id: number
  draft: Draft
}

const pickClass =
  'clay flex cursor-pointer flex-col items-center gap-2 rounded-3xl p-5 text-center text-sm font-bold text-ink focus-within:outline-2'

export default function Scan() {
  const { user } = useAuth()
  const { family, loading: famLoading } = useFamily()
  const { refresh, ...existing } = useExistingRecords()
  const [params, setParams] = useSearchParams()

  const [phase, setPhase] = useState<Phase>('pick')
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [registering, setRegistering] = useState<Item | null>(null)
  const [saved, setSaved] = useState(0)
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  async function read(run: () => Promise<Draft[]>) {
    setError(null)
    setSaved(0)
    setItems([])
    setPhase('reading')
    try {
      const drafts = await run()
      setItems(drafts.map((draft, id) => ({ id, draft })))
      if (drafts.length === 0) {
        setError('Non ho trovato nulla da registrare. Puoi inserirlo a mano qui sotto.')
      }
    } catch (err) {
      setError(
        err instanceof ReadError && err.notConfigured
          ? `${err.message} Puoi comunque registrare il documento a mano, con l'allegato.`
          : errorMessage(err, 'Lettura non riuscita. Riprova.'),
      )
    }
    setPhase('done')
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    setPreview(null)
    setAttachment(null)
    try {
      const prepared = await prepareFile(file)
      setAttachment(pendingAttachment(prepared))
      if (prepared.type.startsWith('image/')) setPreview(URL.createObjectURL(prepared))
      await read(() => readFile(prepared))
    } catch (err) {
      setError(errorMessage(err, 'File non leggibile.'))
    }
  }

  function reset() {
    setPhase('pick')
    setAttachment(null)
    setPreview(null)
    setItems([])
    setSaved(0)
    setError(null)
    setText('')
    setPasting(false)
  }

  // Foto o testo arrivati dal menu "Condividi" di Android.
  const shared = params.has('condiviso')
  useEffect(() => {
    if (!shared) return
    setParams({}, { replace: true })
    takeShared().then((s) => {
      if (s?.file) void handleFile(s.file)
      else if (s?.text) {
        setText(s.text)
        setPasting(true)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una volta per condivisione
  }, [shared])

  if (famLoading || !user) return null
  const scope = recordOwnership(family, user.id)

  const manual = (
    <section className="mt-6">
      <h2 className="font-display px-1 text-lg font-bold text-ink">
        {attachment ? 'Registra a mano, con l’allegato' : 'Registra a mano'}
      </h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {(Object.keys(DRAFT_KINDS) as DraftKind[]).map((k) => (
          <Button
            key={k}
            size="sm"
            variant="secondary"
            onClick={() => setRegistering({ id: -1, draft: emptyDraft(k) })}
          >
            {DRAFT_KINDS[k].icon} {DRAFT_KINDS[k].label}
          </Button>
        ))}
      </div>
    </section>
  )

  return (
    <AppShell>
      <div className="md:mt-4">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Scansiona</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Fotografa uno scontrino, un buono o una bolletta: i dati si compilano da soli.
        </p>
      </div>

      {error && <Notice className="mt-4">{error}</Notice>}

      {phase === 'pick' && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <label className={`${pickClass} candy-peach-grad col-span-2`}>
              <span className="text-4xl" aria-hidden>📷</span>
              <span className="text-base text-[color:var(--candy-ink)]">Scatta una foto</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  void handleFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            <label className={pickClass}>
              <span className="text-3xl" aria-hidden>🖼️</span>
              Galleria o PDF
              <input
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                onChange={(e) => {
                  void handleFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            <button type="button" className={pickClass} onClick={() => setPasting((v) => !v)}>
              <span className="text-3xl" aria-hidden>📋</span>
              Incolla un testo
            </button>
          </div>

          {pasting && (
            <Card variant="surface" padding="md" className="mt-3">
              <Textarea
                aria-label="Testo da leggere"
                rows={6}
                maxLength={30000}
                placeholder="Incolla qui l'email o il messaggio con l'offerta, il buono o l'abbonamento"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <div className="mt-3 flex justify-end">
                <Button size="sm" disabled={!text.trim()} onClick={() => void read(() => readText(text))}>
                  Leggi
                </Button>
              </div>
            </Card>
          )}

          {manual}

          <p className="mt-6 px-1 text-xs leading-relaxed text-ink-soft">
            Per leggerlo, il documento viene inviato al servizio AI di Anthropic
            (Stati Uniti). Viene salvato in FamilyHub solo se lo registri. Evita
            referti e documenti che non vuoi far uscire da casa.
          </p>
        </>
      )}

      {phase === 'reading' && (
        <Card variant="surface" padding="lg" radius="xl" className="mt-6 text-center" role="status">
          {preview && (
            <img src={preview} alt="" className="mx-auto mb-4 max-h-60 rounded-2xl object-contain" />
          )}
          <span
            aria-hidden
            className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-[color:var(--candy-peach-2)] border-t-transparent"
          />
          <p className="mt-2 text-sm font-semibold text-ink">Sto leggendo…</p>
          <p className="mt-1 text-xs text-ink-soft">Di solito bastano pochi secondi.</p>
        </Card>
      )}

      {phase === 'done' && (
        <>
          {preview && (
            <img src={preview} alt="Documento letto" className="mx-auto mt-5 max-h-60 rounded-2xl object-contain clay-sm" />
          )}

          {items.length > 0 && (
            <section className="mt-5 space-y-3">
              <h2 className="font-display px-1 text-lg font-bold text-ink">
                {items.length === 1 ? 'Ho trovato questo' : `Ho trovato ${items.length} cose`}
              </h2>
              {items.map((item) => (
                <DraftCard
                  key={item.id}
                  draft={item.draft}
                  duplicateOf={findDuplicate(item.draft, existing)}
                  onKindChange={(kind) =>
                    setItems((all) =>
                      all.map((x) => (x.id === item.id ? { ...x, draft: { ...x.draft, kind } } : x)),
                    )
                  }
                  onRegister={() => setRegistering(item)}
                  onDismiss={() => setItems((all) => all.filter((x) => x.id !== item.id))}
                />
              ))}
            </section>
          )}

          {items.length === 0 && saved > 0 && (
            <Card variant="surface" padding="lg" className="mt-5 text-center">
              <div className="text-4xl" aria-hidden>✅</div>
              <p className="font-display mt-2 text-lg font-bold text-ink">
                {saved === 1 ? 'Registrato' : `${saved} voci registrate`}
              </p>
            </Card>
          )}

          <div className="mt-5 text-center">
            <Button variant={items.length ? 'secondary' : 'primary'} onClick={reset}>
              📷 Nuova scansione
            </Button>
          </div>

          {items.length === 0 && saved === 0 && manual}
        </>
      )}

      {registering && (
        <DraftForm
          draft={registering.draft}
          attachment={attachment}
          scope={scope}
          onClose={() => setRegistering(null)}
          onSaved={() => {
            setItems((all) => all.filter((x) => x.id !== registering.id))
            setSaved((n) => n + 1)
            setError(null)
            setPhase('done')
            refresh()
          }}
        />
      )}
    </AppShell>
  )
}
