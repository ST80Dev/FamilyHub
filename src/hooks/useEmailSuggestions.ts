import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage } from '../lib/errors'
import { normalizeDraft } from '../lib/drafts'
import { useAuth } from './useAuth'
import type { Draft } from '../lib/drafts'
import type { EmailSuggestion } from '../types'

export interface PendingSuggestion {
  row: EmailSuggestion
  draft: Draft
}

const EMPTY: PendingSuggestion[] = []

/** Proposte dalla posta ancora da confermare. Visibili solo a chi le ha generate. */
export function useEmailSuggestions() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [state, setState] = useState<{
    userId: string
    items: PendingSuggestion[]
    error: string | null
  } | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    supabase
      .from('email_suggestions')
      .select('*')
      .eq('status', 'pending')
      .order('email_date', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return
        setState({
          userId,
          items: (data ?? []).flatMap((row) => {
            const draft = normalizeDraft(row.payload)
            return draft ? [{ row, draft }] : []
          }),
          error: error ? errorMessage(error, 'Errore di caricamento') : null,
        })
      })
    return () => {
      cancelled = true
    }
  }, [userId, tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  const resolve = useCallback(
    async (id: string, status: 'accepted' | 'dismissed') => {
      const { error } = await supabase.from('email_suggestions').update({ status }).eq('id', id)
      if (error) throw error
      refresh()
    },
    [refresh],
  )

  const current = state?.userId === userId ? state : null
  return {
    items: current?.items ?? EMPTY,
    loading: userId !== null && !current,
    error: current?.error ?? null,
    refresh,
    resolve,
  }
}
