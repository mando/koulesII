import { ScoreStore } from "../../server/ScoreStore.js";
import { createApp } from "../../server/app.js";

/** The real service with an empty database, and a way to send a page's requests to it. */
export async function startService() {
  const store = new ScoreStore(":memory:");
  const server = createApp(store);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const service = {
    store, requests: [], bodies: [], down: false,
    serve: (page) => page.route("**/api/**", async (route) => {
      const { pathname, search } = new URL(route.request().url());
      service.requests.push(`${route.request().method()} ${pathname}${search}`);
      service.bodies.push(route.request().postData() ?? "");
      if (service.down) return route.abort();
      try {
        const response = await route.fetch({ url: `http://127.0.0.1:${server.address().port}${pathname}${search}`, timeout: 40_000 });
        return await route.fulfill({ response });
      } catch {
        // The page left, or the service stopped, while a request was waiting.
        return route.abort().catch(() => {});
      }
    }),
    stop() {
      server.close();
      server.closeAllConnections();
      store.close();
    },
  };
  return service;
}
