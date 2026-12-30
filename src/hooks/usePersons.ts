import { useOwnedRecords } from './useOwnedRecords'

const ORDER = [['kind', { ascending: true }], ['display_name', { ascending: true }]] as const

export function usePersons() {
  const { records, ...rest } = useOwnedRecords('persons', ORDER)
  return { persons: records, ...rest }
}
