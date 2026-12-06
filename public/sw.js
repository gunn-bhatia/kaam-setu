/* Minimal service worker: makes the app installable. Network-first, with an offline notice for page loads. */
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<meta name="viewport" content="width=device-width"><body style="font:20px system-ui;padding:32px;text-align:center"><h1>🌉 KAAM-SETU</h1><p>No internet. Please connect and try again.<br>इंटरनेट नहीं है। कृपया फिर कोशिश करें।</p>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
