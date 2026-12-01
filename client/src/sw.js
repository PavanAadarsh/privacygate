// Service worker: makes PrivacyGate fully usable offline.
// It never touches user data: it only caches the app's own files and public market rates.
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { NetworkFirst, CacheFirst } from 'workbox-strategies';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// The whole app shell, including the pdf.js engine, is cached at install time.
precacheAndRoute(self.__WB_MANIFEST);

// Any page navigation works offline (single-page app), except API calls.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// Public, non-personal data: serve the last known rates when the network is down.
registerRoute(
  ({ url }) => url.pathname === '/api/market-rates',
  new NetworkFirst({ cacheName: 'market-rates', networkTimeoutSeconds: 3 })
);
// The on-device AI model and ONNX runtime: downloaded once from our own origin, then served from
// cache, so PII detection also works offline after the first visit.
registerRoute(
  ({ url }) => url.origin === self.location.origin && (url.pathname.startsWith('/models/') || url.pathname.startsWith('/ort/')),
  new CacheFirst({ cacheName: 'ai-model' })
);

// Note: /api/eligibility is deliberately NOT cached; offline requests go to the app's minimized queue.
