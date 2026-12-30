import { Field, Select } from '../ui'
import { usePersons } from '../../hooks/usePersons'
import { personAvatar } from '../../lib/personMeta'

interface Props {
  value: string
  onChange: (personId: string) => void
}

export function PersonSelect({ value, onChange }: Props) {
  const { persons } = usePersons()
  return (
    <Field
      label="Per chi?"
      hint={
        persons.length === 0
          ? 'Aggiungi i componenti del nucleo dalle Impostazioni'
          : 'Predefinito: tutta la famiglia'
      }
    >
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">👪 Generale / tutta la famiglia</option>
        {persons.map((p) => (
          <option key={p.id} value={p.id}>
            {personAvatar(p)} {p.display_name}
            {p.kind === 'pet' && p.species ? ` (${p.species})` : ''}
          </option>
        ))}
      </Select>
    </Field>
  )
}
