import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage } from '../lib/errors'
import { useAuth } from './useAuth'
import { useFamily } from './useFamily'
import type { Tables } from '../types'

type OwnedTable =
  | 'persons'
  | 'payment_methods'
  | 'deadlines'
  | 'subscriptions'
  | 'warranties'
  | 'vouchers'
  | 'receipts'

type Order = readonly [column: string, options: { ascending: boolean; nullsFirst?: boolean }]

export interface OwnedRecords<Row> {
  records: Row[]
  /** true solo al primo caricamento: gli aggiornamenti successivi non fanno sfarfallare la lista. */
  loading: boolean
  error: string | null
  refresh: () => void
}

// Riferimento stabile: un `[]` nuovo a ogni render invaliderebbe i useMemo a valle.
const EMPTY: never[] = []

/**
 * Record visibili all'utente: quelli del nucleo più quelli personali.
 * `orderBy` deve essere una costante di modulo (è una dipendenza dell'effetto).
 * Ricarica quando l'app torna in primo piano, perché nel frattempo un altro
 * membro può aver modificato i dati.
 */
export function useOwnedRecords<T extends OwnedTable>(
  table: T,
  orderBy: readonly Order[],
): OwnedRecords<Tables[T]['Row']> {
  type Row = Tables[T]['Row']
  const { user } = useAuth()
  const { family, loading: familyLoading } = useFamily()
  const userId = user?.id ?? null
  const familyId = family?.id ?? null
  const key = userId && !familyLoading ? `${userId}|${familyId}` : null

  const [state, setState] = useState<{
    key: string
    rows: Row[]
    error: string | null
  } | null>(null)
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!key) return
    let cancelled = false
    const filter = familyId
      ? `family_id.eq.${familyId},owner_user_id.eq.${userId}`
      : `owner_user_id.eq.${userId}`
    // supabase-js non sa tipizzare una tabella generica: il cast resta confinato qui.
    let query = supabase.from(table as 'deadlines').select('*').or(filter)
    for (const [column, options] of orderBy) query = query.order(column, options)

    query.then(({ data, error }) => {
      if (cancelled) return
      setState((prev) => ({
        key,
        rows: error
          ? prev?.key === key ? prev.rows : []
          : (data as unknown as Row[]),
        error: error ? errorMessage(error, 'Errore di caricamento') : null,
      }))
    })
    return () => {
      cancelled = true
    }
  }, [key, userId, familyId, table, orderBy, tick])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const current = state && state.key === key ? state : null
  return {
    records: current?.rows ?? EMPTY,
    loading: userId !== null && !current,
    error: current?.error ?? null,
    refresh,
  }
}
