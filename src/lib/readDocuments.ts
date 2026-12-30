/** Chiamate alla Edge Function `read-documents`. */
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { errorMessage } from './errors'
import { normalizeDraft } from './drafts'
import type { Draft } from './drafts'

export class ReadError extends Error {
  /** La funzione non è pubblicata o manca la chiave API: l'app resta usabile a mano. */
  readonly notConfigured: boolean
  constructor(message: string, notConfigured = false) {
    super(message)
    this.notConfigured = notConfigured
  }
}

export interface EmailMessage {
  id: string
  from: string
  subject: string
  date: string
  text: string
}

async function call(body: Record<string, unknown>): Promise<Draft[]> {
  const { data, error } = await supabase.functions.invoke('read-documents', { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response
      const payload = await response.json().catch(() => null)
      const missing = response.status === 404 || payload?.code === 'not_configured'
      throw new ReadError(
        missing
          ? 'La lettura automatica non è ancora attiva.'
          : payload?.error ?? 'Lettura non riuscita. Riprova.',
        missing,
      )
    }
    throw new ReadError(
      errorMessage(error.context ?? error, 'Lettura non riuscita. Controlla la connessione.'),
    )
  }
  const items: unknown[] = Array.isArray(data?.items) ? data.items : []
  return items.map(normalizeDraft).filter((d): d is Draft => d !== null)
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(new Error('Non riesco ad aprire il file.'))
    reader.readAsDataURL(file)
  })
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]>
}

/**
 * Codici letti dal dispositivo. Su un codice lungo il lettore è esatto mentre
 * un modello può sbagliare una cifra. Dove il browser non lo supporta (iPhone)
 * si prosegue senza.
 */
async function detectBarcodes(file: File): Promise<string[]> {
  const Detector = (globalThis as { BarcodeDetector?: new () => BarcodeDetectorLike }).BarcodeDetector
  if (!Detector || !file.type.startsWith('image/')) return []
  try {
    return (await new Detector().detect(file)).map((b) => b.rawValue)
  } catch {
    return []
  }
}

export async function readFile(file: File): Promise<Draft[]> {
  const [data, barcodes] = await Promise.all([toBase64(file), detectBarcodes(file)])
  return call({ mode: 'file', mediaType: file.type, data, barcodes })
}

export const readText = (text: string) => call({ mode: 'text', text })

export const EMAILS_PER_CALL = 10
export const readEmails = (emails: EmailMessage[]) => call({ mode: 'emails', emails })
