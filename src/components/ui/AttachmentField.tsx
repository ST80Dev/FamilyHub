import { useEffect, useState } from 'react'
import { attachmentUrl, pendingAttachment, prepareFile } from '../../lib/attachments'
import { errorMessage } from '../../lib/errors'
import type { PendingAttachment } from '../../lib/attachments'

interface Props {
  /** Allegato già salvato sul record. */
  path?: string | null
  /** Nuovo file, caricato solo al salvataggio. */
  pending: PendingAttachment | null
  onChange: (next: PendingAttachment | null) => void
}

/** Foto o PDF del documento: apertura e scelta di un nuovo file. */
export function AttachmentField({ path, pending, onChange }: Props) {
  const [savedUrl, setSavedUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!path) return
    let cancelled = false
    attachmentUrl(path).then(
      (url) => !cancelled && setSavedUrl(url),
      () => !cancelled && setError('Allegato non disponibile al momento.'),
    )
    return () => {
      cancelled = true
    }
  }, [path])

  async function handlePick(file: File | undefined) {
    if (!file) return
    setError(null)
    try {
      onChange(pendingAttachment(await prepareFile(file)))
    } catch (err) {
      setError(errorMessage(err, 'File non leggibile.'))
    }
  }

  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-soft">
        Allegato
      </span>
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
        {pending ? (
          <>
            <span className="rounded-full bg-[color:var(--surface-2)] px-3 py-1.5">
              📎 {pending.file.type === 'application/pdf' ? 'PDF' : 'Foto'} da salvare
            </span>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="rounded-full px-2 py-1.5 text-xs text-ink-soft hover:text-ink"
            >
              Togli
            </button>
          </>
        ) : (
          path && savedUrl && (
            <a
              href={savedUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-[color:var(--surface-2)] px-3 py-1.5 underline"
            >
              📎 Apri documento
            </a>
          )
        )}
        <label className="cursor-pointer rounded-full bg-[color:var(--surface-2)] px-3 py-1.5 text-ink-soft focus-within:outline-2 hover:text-ink">
          {pending || path ? 'Sostituisci' : '📎 Aggiungi foto o PDF'}
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={(e) => {
              void handlePick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {error && <p className="mt-1 text-xs text-[color:var(--candy-peach-2)]">{error}</p>}
    </div>
  )
}
