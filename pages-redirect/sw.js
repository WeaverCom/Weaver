// Replaces the offline worker that installed copies of Weaver registered under /Weaver/. It removes itself
// and reloads open pages, which then reach the redirect to the new address. The worker at the new address
// clears the old offline caches when it starts.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.registration
      .unregister()
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((clients) => Promise.all(clients.map((client) => client.navigate(client.url)))),
  );
});
