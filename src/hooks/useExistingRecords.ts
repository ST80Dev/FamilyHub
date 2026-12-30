import { useMemo } from 'react'
import { useDeadlines } from './useDeadlines'
import { useReceipts } from './useReceipts'
import { useSubscriptions } from './useSubscriptions'
import { useVouchers } from './useVouchers'
import { useWarranties } from './useWarranties'
import type { ExistingRecords } from '../lib/drafts'

/** Tutto ciò che è già registrato, per segnalare i probabili doppioni. */
export function useExistingRecords(): ExistingRecords & { refresh: () => void } {
  const v = useVouchers()
  const r = useReceipts()
  const w = useWarranties()
  const s = useSubscriptions()
  const d = useDeadlines()
  return useMemo(
    () => ({
      vouchers: v.vouchers,
      receipts: r.receipts,
      warranties: w.warranties,
      subscriptions: s.subscriptions,
      deadlines: d.deadlines,
      refresh() {
        for (const x of [v, r, w, s, d]) x.refresh()
      },
    }),
    [v, r, w, s, d],
  )
}
