import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['expiry_date', { ascending: true, nullsFirst: false }]] as const

export function useVouchers() {
  const { records, ...rest } = useOwnedRecords('vouchers', ORDER)
  return { vouchers: records, ...rest }
}
