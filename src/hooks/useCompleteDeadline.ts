import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage } from '../lib/errors'
import type { Deadline } from '../types'

/** Segna fatta una scadenza; se è ricorrente il database crea la successiva. */
export function useCompleteDeadline(refresh: () => void) {
  const [error, setError] = useState<string | null>(null)

  async function complete(d: Deadline) {
    setError(null)
    const { error: err } = await supabase.rpc('complete_deadline', { p_id: d.id })
    if (err) setError(errorMessage(err, 'Non sono riuscito a segnarla come fatta. Riprova.'))
    else refresh()
  }

  async function reopen(d: Deadline) {
    setError(null)
    const { error: err } = await supabase
      .from('deadlines')
      .update({ status: 'pending' })
      .eq('id', d.id)
    if (err) setError(errorMessage(err, 'Non sono riuscito a riaprirla. Riprova.'))
    else refresh()
  }

  return { complete, reopen, error }
}
