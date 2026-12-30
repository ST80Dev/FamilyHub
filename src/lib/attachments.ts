/** Foto e PDF allegati ai record, nel bucket privato `documents`. */
import { supabase } from './supabase'

const BUCKET = 'documents'
const MAX_SIDE = 2500
export const MAX_FILE_BYTES = 10 * 1024 * 1024

export interface PendingAttachment {
  file: File
  /** Carica una volta sola, anche se lo stesso scatto genera più record. */
  upload: () => Promise<string>
}

/**
 * Prepara un file scelto dall'utente: i PDF restano com'erano, le foto vengono
 * raddrizzate e ridotte (una foto da telefono pesa anche 8 MB).
 */
export async function prepareFile(file: File): Promise<File> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_FILE_BYTES) throw new Error('Il PDF supera i 10 MB.')
    return file
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Formato non leggibile: usa una foto JPG o PNG, oppure un PDF.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // le trasparenze PNG diventerebbero nere in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  if (!blob) throw new Error('Non riesco a elaborare questa immagine.')
  return new File([blob], 'documento.jpg', { type: 'image/jpeg' })
}

async function uploadFile(file: File): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) throw new Error('Sessione scaduta: accedi di nuovo.')
  const ext = file.type === 'application/pdf' ? 'pdf' : 'jpg'
  const path = `${userId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type })
  if (error) throw error
  return path
}

/** `file` deve essere già passato da `prepareFile`. */
export function pendingAttachment(file: File): PendingAttachment {
  let started: Promise<string> | null = null
  return {
    file,
    upload() {
      started ??= uploadFile(file).catch((err) => {
        started = null // così un nuovo tentativo riparte davvero
        throw err
      })
      return started
    },
  }
}

/** Colonna da aggiungere al salvataggio; vuota se non c'è un nuovo allegato. */
export async function attachmentColumn(
  pending: PendingAttachment | null,
): Promise<{ attachment_path?: string }> {
  return pending ? { attachment_path: await pending.upload() } : {}
}

export async function attachmentUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}

/**
 * Elimina il file quando nessun record lo usa più. Va chiamata DOPO aver
 * eliminato o aggiornato il record. Al massimo resta un file orfano: non è un
 * motivo per mostrare un errore a chi ha già salvato.
 */
export async function removeUnusedAttachment(path: string | null | undefined): Promise<void> {
  if (!path) return
  const { data: stillUsed, error } = await supabase.rpc('can_read_document', { p_path: path })
  if (error || stillUsed) return
  await supabase.storage.from(BUCKET).remove([path])
}
