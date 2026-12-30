import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['expiry_date', { ascending: true }]] as const

export function useWarranties() {
  const { records, ...rest } = useOwnedRecords('warranties', ORDER)
  return { warranties: records, ...rest }
}
