import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage } from '../lib/errors'
import { useAuth } from './useAuth'
import type { Family, FamilyMember } from '../types'

export interface UseFamilyResult {
  family: Family | null
  membership: FamilyMember | null
  loading: boolean
  error: string | null
  refresh: () => void
}

interface Loaded {
  userId: string
  family: Family | null
  membership: FamilyMember | null
  error: string | null
}

const FamilyContext = createContext<UseFamilyResult | null>(null)

async function loadFamily(userId: string): Promise<Loaded> {
  const members = await supabase
    .from('family_members')
    .select('*')
    .eq('user_id', userId)
    .order('joined_at', { ascending: true })
    .limit(1)
  if (members.error) throw members.error
  const membership = members.data[0] ?? null
  if (!membership) return { userId, family: null, membership: null, error: null }

  const fam = await supabase
    .from('families')
    .select('*')
    .eq('id', membership.family_id)
    .single()
  if (fam.error) throw fam.error
  return { userId, family: fam.data, membership, error: null }
}

/**
 * Carica il nucleo una volta sola e lo condivide con tutta l'app: prima ogni
 * hook dati lo ricaricava per conto suo.
 */
export function FamilyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [state, setState] = useState<Loaded | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    loadFamily(userId)
      .catch((err): Loaded => ({
        userId,
        family: null,
        membership: null,
        error: errorMessage(err, 'Impossibile caricare il nucleo'),
      }))
      .then((next) => {
        if (!cancelled) setState(next)
      })
    return () => {
      cancelled = true
    }
  }, [userId, tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  const value = useMemo<UseFamilyResult>(() => {
    const current = state && state.userId === userId ? state : null
    return {
      family: current?.family ?? null,
      membership: current?.membership ?? null,
      loading: userId !== null && !current,
      error: current?.error ?? null,
      refresh,
    }
  }, [state, userId, refresh])

  return <FamilyContext.Provider value={value}>{children}</FamilyContext.Provider>
}

export function useFamily(): UseFamilyResult {
  const ctx = useContext(FamilyContext)
  if (!ctx) throw new Error('useFamily must be used inside <FamilyProvider>')
  return ctx
}
