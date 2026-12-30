/**
 * Lettura della posta Gmail direttamente dal browser.
 *
 * Il token di Google dura un'ora, ha il solo permesso di lettura e resta nella
 * scheda (sessionStorage): non passa mai dal nostro backend. Contropartita: la
 * posta si controlla quando l'utente lo chiede, non in background.
 */
import type { EmailMessage } from './readDocuments'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
const STATE_KEY = 'fh.gmail.state'
/** Scritta da public/gmail-callback.html. */
const RESULT_KEY = 'fh.gmail.token'
const MAX_IDS = 300

export const gmailConfigured = Boolean(CLIENT_ID)

export class GmailAuthError extends Error {}

export function connectGmail(): void {
  const state = crypto.randomUUID()
  sessionStorage.setItem(STATE_KEY, state)
  const params = new URLSearchParams({
    client_id: CLIENT_ID!,
    redirect_uri: `${location.origin}/gmail-callback.html`,
    response_type: 'token',
    scope: SCOPE,
    state,
  })
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
}

/** Token valido per la sessione corrente, oppure `null`. */
export function gmailToken(): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESULT_KEY) ?? 'null')
    return saved && saved.expiresAt > Date.now() ? saved.token : null
  } catch {
    return null
  }
}

export function forgetGmail(): void {
  sessionStorage.removeItem(RESULT_KEY)
}

/** Dimentica il token e toglie l'autorizzazione anche lato Google. */
export async function disconnectGmail(): Promise<void> {
  const token = gmailToken()
  forgetGmail()
  if (!token) return
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  }).catch(() => undefined)
}

const SUBJECT_TERMS = [
  'abbonamento', 'subscription', 'rinnovo', 'renewal', 'attivazione',
  '"periodo di prova"', '"prova gratuita"', '"free trial"', 'membership',
  'offerta', 'contratto', 'fattura', 'invoice', 'bolletta', 'ricevuta', 'receipt',
  'pagamento', 'addebito', 'scadenza', 'polizza', 'garanzia', 'buono', 'voucher',
  '"gift card"', '"carta regalo"', '"codice sconto"', 'rimborso', 'cashback',
]

export function searchQuery(days: number): string {
  // Le graffe sono l'OR di Gmail; la scheda Promozioni è quasi solo pubblicità.
  return `newer_than:${days}d -in:chats -from:me -category:promotions -category:social subject:{${SUBJECT_TERMS.join(' ')}}`
}

async function api<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401) {
    forgetGmail()
    throw new GmailAuthError('Il collegamento con Gmail è scaduto: ricollega la posta.')
  }
  if (res.status === 403) {
    throw new GmailAuthError('Gmail ha negato la lettura: ricollega la posta e spunta il permesso richiesto.')
  }
  if (!res.ok) throw new Error('Gmail non risponde. Riprova tra poco.')
  return res.json()
}

/** Id dei messaggi che potrebbero interessare, dal più recente. */
export async function searchMessages(token: string, days: number): Promise<string[]> {
  const ids: string[] = []
  let page = ''
  do {
    const params = new URLSearchParams({ q: searchQuery(days), maxResults: '100' })
    if (page) params.set('pageToken', page)
    const res = await api<{ messages?: { id: string }[]; nextPageToken?: string }>(
      token, `/messages?${params}`,
    )
    ids.push(...(res.messages ?? []).map((m) => m.id))
    page = res.nextPageToken ?? ''
  } while (page && ids.length < MAX_IDS)
  return ids
}

export interface GmailPart {
  mimeType?: string
  headers?: { name: string; value: string }[]
  body?: { data?: string }
  parts?: GmailPart[]
}

function decode(data: string): string {
  const bin = atob(data.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

function findPart(part: GmailPart, mime: string): string {
  if (part.mimeType === mime && part.body?.data) return decode(part.body.data)
  for (const p of part.parts ?? []) {
    const found = findPart(p, mime)
    if (found) return found
  }
  return ''
}

function htmlToText(html: string): string {
  // DOMParser non esegue script e non carica immagini.
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('style, script, head').forEach((n) => n.remove())
  doc.querySelectorAll('br, p, div, tr, li, h1, h2, h3').forEach((n) => n.append('\n'))
  doc.querySelectorAll('td, th').forEach((n) => n.append(' '))
  return doc.body.textContent ?? ''
}

/** Testo leggibile del messaggio, senza link lunghi né righe vuote. */
export function messageText(payload: GmailPart): string {
  const plain = findPart(payload, 'text/plain')
  // Molti mittenti mettono nel testo semplice solo "apri la versione web".
  const text = plain.trim().length > 200 ? plain : htmlToText(findPart(payload, 'text/html')) || plain
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\u034f|[\u00ad\u200b-\u200f\ufeff]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
}

export async function fetchMessage(token: string, id: string): Promise<EmailMessage> {
  const m = await api<{ internalDate: string; payload: GmailPart }>(token, `/messages/${id}?format=full`)
  const header = (name: string) =>
    m.payload.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? ''
  return {
    id,
    from: header('from'),
    subject: header('subject'),
    date: new Date(Number(m.internalDate)).toISOString().slice(0, 10),
    text: messageText(m.payload).slice(0, 6000),
  }
}

/** "Netflix <info@netflix.com>" → "Netflix" */
export function senderName(from: string): string {
  return from.replace(/<[^>]*>/, '').replace(/"/g, '').trim() || from.replace(/[<>]/g, '')
}
