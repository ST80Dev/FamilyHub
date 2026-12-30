import { Button } from './Button'

interface Props {
  editing: boolean
  submitting: boolean
  error: string | null
  onClose: () => void
  onDelete: () => void
}

/** Errore e pulsanti in fondo ai form. */
export function FormFooter({ editing, submitting, error, onClose, onDelete }: Props) {
  return (
    <>
      {error && (
        <div role="alert" className="rounded-2xl bg-[color:var(--candy-peach)]/30 px-3 py-2 text-sm text-ink">
          {error}
        </div>
      )}
      <div className="flex items-center justify-between gap-2 pt-2">
        {editing ? (
          <Button type="button" variant="ghost" size="sm" onClick={onDelete} disabled={submitting}>
            Elimina
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Annulla
          </Button>
          <Button type="submit" size="sm" loading={submitting}>
            {editing ? 'Salva' : 'Crea'}
          </Button>
        </div>
      </div>
    </>
  )
}
