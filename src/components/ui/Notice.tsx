import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
  onRetry?: () => void
  className?: string
}

/** Avviso di errore, con eventuale "Riprova". */
export function Notice({ children, onRetry, className = '' }: Props) {
  return (
    <div
      role="alert"
      className={`flex items-center justify-between gap-3 rounded-2xl bg-[color:var(--candy-peach)] px-4 py-2.5 text-sm text-[color:var(--candy-ink)] ${className}`}
    >
      <span>{children}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="shrink-0 font-bold underline">
          Riprova
        </button>
      )}
    </div>
  )
}
