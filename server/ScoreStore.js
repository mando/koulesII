import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";

// Scores below this rank are not kept, so a board never holds more than it shows.
export const BOARD_SIZE = 50;

const hash = (code) => createHash("sha256").update(code).digest("hex");

/** High scores in SQLite. An entry is names, score, sector, board, and day: nothing
 * else about a player is stored. Removing one takes the code its own browser got.
 */
export class ScoreStore {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mode TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        names TEXT NOT NULL,
        score INTEGER NOT NULL,
        sector INTEGER NOT NULL,
        day TEXT NOT NULL,
        code_hash TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS board ON scores (mode, difficulty, score DESC, id);
    `);
  }

  /** The board from first place down. The earlier of two equal scores ranks higher. */
  list({ mode, difficulty }) {
    return this.db.prepare(`SELECT id, names, score, sector, day FROM scores
      WHERE mode = ? AND difficulty = ? ORDER BY score DESC, id LIMIT ?`).all(mode, difficulty, BOARD_SIZE)
      .map((row) => ({ ...row, names: JSON.parse(row.names) }));
  }

  /** Adds an entry. Returns its rank, id, and removal code, or a null rank if it missed the board. */
  add({ mode, difficulty, names, score, sector }, day) {
    const { ahead } = this.db.prepare(`SELECT COUNT(*) AS ahead FROM scores
      WHERE mode = ? AND difficulty = ? AND score >= ?`).get(mode, difficulty, score);
    if (ahead >= BOARD_SIZE) return { rank: null };
    const code = randomBytes(16).toString("hex");
    const { lastInsertRowid } = this.db.prepare(`INSERT INTO scores (mode, difficulty, names, score, sector, day, code_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(mode, difficulty, JSON.stringify(names), score, sector, day, hash(code));
    this.db.prepare(`DELETE FROM scores WHERE mode = ? AND difficulty = ? AND id NOT IN (
      SELECT id FROM scores WHERE mode = ? AND difficulty = ? ORDER BY score DESC, id LIMIT ?)`)
      .run(mode, difficulty, mode, difficulty, BOARD_SIZE);
    return { rank: ahead + 1, id: Number(lastInsertRowid), code };
  }

  /** Removes an entry for whoever holds its code. */
  remove(id, code) {
    return this.db.prepare("DELETE FROM scores WHERE id = ? AND code_hash = ?").run(id, hash(code)).changes > 0;
  }

  /** Removes any entry, for the person running the server. */
  moderate(id) {
    return this.db.prepare("DELETE FROM scores WHERE id = ?").run(id).changes > 0;
  }

  close() {
    this.db.close();
  }
}
