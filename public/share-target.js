/* Riceve i contenuti dal menu "Condividi" e li passa alla pagina di scansione. */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.pathname !== '/condividi') return
  event.respondWith(
    (async () => {
      const form = await event.request.formData()
      const cache = await caches.open('fh-share')
      const file = form.get('file')
      if (file instanceof File && file.size > 0) {
        await cache.put('/shared-file', new Response(file, { headers: { 'Content-Type': file.type } }))
      } else {
        const text = ['title', 'text', 'url'].map((k) => form.get(k)).filter(Boolean).join('\n')
        if (text) await cache.put('/shared-text', new Response(text))
      }
      return Response.redirect('/scansiona?condiviso=1', 303)
    })(),
  )
})
