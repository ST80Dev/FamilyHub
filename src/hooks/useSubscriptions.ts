import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['next_billing_date', { ascending: true, nullsFirst: false }]] as const

export function useSubscriptions() {
  const { records, ...rest } = useOwnedRecords('subscriptions', ORDER)
  return { subscriptions: records, ...rest }
}
