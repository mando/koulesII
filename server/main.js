import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app.js";
import { ScoreStore } from "./ScoreStore.js";

const path = process.env.KOULESII_SCORES_DB ?? ".data/scores.db";
const port = Number(process.env.KOULESII_SCORES_PORT ?? 8787);
mkdirSync(dirname(path), { recursive: true });
const store = new ScoreStore(path);
// Only this computer can connect; a web server in front handles the outside.
const server = createApp(store).listen(port, "127.0.0.1", () => console.log(`High scores on 127.0.0.1:${port}, saved in ${path}`));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}
