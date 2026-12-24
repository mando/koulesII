import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app.js";
import { Rooms } from "./rooms.js";
import { ScoreStore } from "./ScoreStore.js";
import { startStun } from "./stun.js";

const path = process.env.KOULESII_SCORES_DB ?? ".data/scores.db";
const port = Number(process.env.KOULESII_SCORES_PORT ?? 8787);
mkdirSync(dirname(path), { recursive: true });
const stunPort = Number(process.env.KOULESII_STUN_PORT ?? 3478);
const store = new ScoreStore(path);
// Only this computer can connect; a web server in front handles the outside.
const rooms = new Rooms();
const server = createApp(store, { rooms }).listen(port, "127.0.0.1", () => console.log(`High scores on 127.0.0.1:${port}, saved in ${path}`));
// Players everywhere need to reach this one, on UDP.
const stun = startStun(stunPort, () => console.log(`Address helper for online rooms on UDP ${stunPort}`));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
    rooms.closeAll();
    server.closeIdleConnections();
    stun.close();
  });
}
