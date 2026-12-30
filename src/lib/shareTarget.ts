/** Contenuto ricevuto dal menu "Condividi" (vedi public/share-target.js). */
export async function takeShared(): Promise<{ file?: File; text?: string } | null> {
  if (!('caches' in globalThis)) return null
  const cache = await caches.open('fh-share')
  const [file, text] = await Promise.all([cache.match('/shared-file'), cache.match('/shared-text')])
  const out = file
    ? { file: new File([await file.blob()], 'condiviso', { type: file.headers.get('content-type') ?? '' }) }
    : text
      ? { text: await text.text() }
      : null
  await caches.delete('fh-share')
  return out
}
