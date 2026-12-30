import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['due_date', { ascending: true }]] as const

export function useDeadlines() {
  const { records, ...rest } = useOwnedRecords('deadlines', ORDER)
  return { deadlines: records, ...rest }
}
