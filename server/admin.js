// Moderation: `npm run scores:admin -- list` and `npm run scores:admin -- remove <id>`.
import { existsSync } from "node:fs";
import { DIFFICULTIES } from "../src/game/GameEngine.js";
import { CREW_SIZE } from "../src/game/scoreEntry.js";
import { ScoreStore } from "./ScoreStore.js";

const path = process.env.KOULESII_SCORES_DB ?? ".data/scores.db";
const [command, id] = process.argv.slice(2);
if (!existsSync(path)) {
  console.error(`No scores at ${path}. Set KOULESII_SCORES_DB to the database file.`);
  process.exit(1);
}
const store = new ScoreStore(path);
if (command === "list") {
  for (const mode of Object.keys(CREW_SIZE)) {
    for (const difficulty of Object.keys(DIFFICULTIES)) {
      console.log(`\n${mode}, ${difficulty}`);
      console.table(store.list({ mode, difficulty }).map((row) => ({ ...row, names: row.names.join(", ") })));
    }
  }
} else if (command === "remove" && /^\d+$/.test(id ?? "")) {
  const removed = store.moderate(Number(id));
  console.log(removed ? `Removed ${id}.` : `No score with id ${id}.`);
  if (!removed) process.exitCode = 1;
} else {
  console.error("Usage: list | remove <id>");
  process.exitCode = 1;
}
store.close();
