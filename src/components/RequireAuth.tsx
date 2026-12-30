import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useFamily } from '../hooks/useFamily'
import { Notice } from './ui'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const { error, refresh } = useFamily()
  const location = useLocation()

  if (loading) return null
  if (!user) return <Navigate to="/signin" replace state={{ from: location }} />
  // Senza sapere se c'è un nucleo, l'app salverebbe i record come personali.
  if (error) {
    return (
      <div className="mx-auto max-w-md p-6 pt-20">
        <Notice onRetry={refresh}>{error}</Notice>
      </div>
    )
  }
  return <>{children}</>
}
