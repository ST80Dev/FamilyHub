/** Controllo della posta: cerca, analizza le email nuove, salva le proposte. */
import { supabase } from './supabase'
import { normalizeDraft, simplify } from './drafts'
import { fetchMessage, searchMessages } from './gmail'
import { EMAILS_PER_CALL, readEmails } from './readDocuments'
import type { EmailMessage } from './readDocuments'
import type { Tables } from '../types'

/** Tetto per ogni controllo: tiene bassi attesa e costo. Il resto si riprende dopo. */
const MAX_PER_RUN = 30
const PARALLEL_FETCH = 5

export interface SyncResult {
  analyzed: number
  found: number
  remaining: number
}

type NewSuggestion = Tables['email_suggestions']['Insert']

async function knownIds(ids: string[]): Promise<Set<string>> {
  const known = new Set<string>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from('email_suggestions')
      .select('message_id')
      .in('message_id', ids.slice(i, i + 100))
    if (error) throw error
    for (const row of data) known.add(row.message_id)
  }
  return known
}

/** Abbonamenti già proposti in passato, anche se ignorati: non si ripropongono. */
async function proposedSubscriptions(): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('email_suggestions')
    .select('payload')
    .eq('payload->>kind', 'subscription')
    .limit(1000)
  if (error) throw error
  return new Set(
    data.flatMap((row) => {
      const d = normalizeDraft(row.payload)
      return d ? [simplify(d.title || d.merchant)] : []
    }),
  )
}

export async function syncEmails(
  token: string,
  days: number,
  onProgress: (done: number, total: number) => void,
): Promise<SyncResult> {
  const ids = await searchMessages(token, days)
  const known = await knownIds(ids)
  const fresh = ids.filter((id) => !known.has(id))
  const todo = fresh.slice(0, MAX_PER_RUN)

  let analyzed = 0
  let found = 0
  // La stessa ricevuta mensile arriva dodici volte l'anno: basta una proposta.
  // Confronto esatto: qui un falso positivo farebbe sparire una voce in silenzio.
  const seenSubscriptions = await proposedSubscriptions()
  onProgress(0, todo.length)

  for (let i = 0; i < todo.length; i += EMAILS_PER_CALL) {
    const batch = todo.slice(i, i + EMAILS_PER_CALL)
    const emails: EmailMessage[] = []
    for (let j = 0; j < batch.length; j += PARALLEL_FETCH) {
      emails.push(
        ...(await Promise.all(batch.slice(j, j + PARALLEL_FETCH).map((id) => fetchMessage(token, id)))),
      )
    }

    const drafts = await readEmails(emails)
    const rows: NewSuggestion[] = []
    for (const email of emails) {
      const meta = {
        message_id: email.id,
        email_from: email.from.slice(0, 300),
        email_subject: email.subject.slice(0, 500),
        email_date: email.date,
      }
      const useful = drafts.filter((d) => {
        if (d.source_id !== email.id) return false
        if (d.kind !== 'subscription') return true
        const key = simplify(d.title || d.merchant)
        if (seenSubscriptions.has(key)) return false
        seenSubscriptions.add(key)
        return true
      })
      if (useful.length === 0) rows.push({ ...meta, position: 0, payload: null, status: 'none' })
      useful.forEach((payload, position) =>
        rows.push({ ...meta, position, payload: { ...payload }, status: 'pending' }),
      )
      found += useful.length
    }
    // Si salva a ogni gruppo: se qualcosa va storto dopo, il lavoro fatto resta.
    const { error } = await supabase
      .from('email_suggestions')
      .upsert(rows, { onConflict: 'user_id,message_id,position', ignoreDuplicates: true })
    if (error) throw error
    analyzed += emails.length
    onProgress(analyzed, todo.length)
  }

  return { analyzed, found, remaining: fresh.length - todo.length }
}
