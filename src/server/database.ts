import Database from "better-sqlite3";

export const databaseFile = process.env.BALLYKEEL_DATABASE ?? "ballykeel.sqlite";

export function openDatabase(filename: string) {
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  // SQLite's built-in lower() only handles ASCII. Catalogue descriptions can include e.g. Citroën.
  db.function("lowercase", { deterministic: true }, (text: string) => text.toLowerCase());

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id            INTEGER PRIMARY KEY,
      username      TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name  TEXT NOT NULL,
      role          TEXT NOT NULL,
      price_level   TEXT,
      CHECK (
        (role = 'staff' AND price_level IS NULL)
        OR
        (role = 'garage' AND price_level IS NOT NULL
          AND price_level IN ('Bronze', 'Silver', 'Gold'))
      )
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS parts (
      part_number      TEXT PRIMARY KEY,
      description      TEXT NOT NULL,
      list_price_cents INTEGER NOT NULL CHECK (list_price_cents >= 0),
      stock            INTEGER NOT NULL CHECK (stock >= 0)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS import_history (
      id          INTEGER PRIMARY KEY,
      file_name   TEXT NOT NULL,
      imported_by INTEGER NOT NULL REFERENCES accounts(id),
      imported_at INTEGER NOT NULL,
      changes     TEXT NOT NULL CHECK (json_valid(changes)),
      undone_by   INTEGER REFERENCES accounts(id),
      undone_at   INTEGER,
      CHECK ((undone_by IS NULL) = (undone_at IS NULL))
    ) STRICT;
  `);

  return db;
}
