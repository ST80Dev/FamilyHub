import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['purchase_date', { ascending: false }]] as const

export function useReceipts() {
  const { records, ...rest } = useOwnedRecords('receipts', ORDER)
  return { receipts: records, ...rest }
}
