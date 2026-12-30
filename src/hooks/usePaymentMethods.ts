import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['is_default', { ascending: false }], ['label', { ascending: true }]] as const

export function usePaymentMethods() {
  const { records, ...rest } = useOwnedRecords('payment_methods', ORDER)
  return { paymentMethods: records, ...rest }
}
