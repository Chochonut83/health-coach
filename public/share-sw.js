// Receives files shared from other Android apps (such as Hevy's export) and hands them to the app.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;
  event.respondWith((async () => {
    const home = new URL('./?shared=1', url).href;
    try {
      const file = (await event.request.formData()).get('file');
      if (file && file.size < 15e6) {
        const cache = await caches.open('health-coach-shared');
        await cache.put(new URL('./shared-file', url).href, new Response(file, { headers: { 'content-type': file.type || 'text/csv' } }));
      }
    } catch { /* open the app anyway */ }
    return Response.redirect(home, 303);
  })());
});
