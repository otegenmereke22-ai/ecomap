// Дерекқор: Node.js-тің кірістірілген SQLite модулі (node:sqlite).
// Қосымша нативті пакет орнатудың қажеті жоқ.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS waste_types (
  code    TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  color   TEXT NOT NULL,
  icon    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS points (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  address      TEXT NOT NULL,
  lat          REAL NOT NULL,
  lng          REAL NOT NULL,
  hours        TEXT NOT NULL DEFAULT '',
  phone        TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL DEFAULT '',
  source       TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  suggested_by TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at  TEXT
);

CREATE TABLE IF NOT EXISTS point_types (
  point_id  INTEGER NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  type_code TEXT NOT NULL REFERENCES waste_types(code),
  PRIMARY KEY (point_id, type_code)
);

CREATE TABLE IF NOT EXISTS complaints (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id   INTEGER NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  reason     TEXT NOT NULL CHECK (reason IN ('wrong_data', 'closed', 'other')),
  message    TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- ЖИ арқылы фотодан тану нәтижелері (суреттің өзі сақталмайды)
CREATE TABLE IF NOT EXISTS recognitions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type_code  TEXT REFERENCES waste_types(code),
  label      TEXT NOT NULL DEFAULT '',
  confidence REAL NOT NULL DEFAULT 0,
  corrected  INTEGER NOT NULL DEFAULT 0 CHECK (corrected IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Контейнер толуы: тұрғын QR арқылы «толы» деп хабарлайды, әкімші «босатылды» деп белгілейді.
-- Пункттің қазіргі күйі = соңғы 'emptied' оқиғасынан кейінгі 'full' хабарламалары.
CREATE TABLE IF NOT EXISTS fill_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  point_id   INTEGER NOT NULL REFERENCES points(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('full', 'emptied')),
  source     TEXT NOT NULL DEFAULT 'qr' CHECK (source IN ('qr', 'web', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_fill_point ON fill_events(point_id, id);

CREATE INDEX IF NOT EXISTS idx_points_status ON points(status);
CREATE INDEX IF NOT EXISTS idx_complaints_point ON complaints(point_id);
`;

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

// Бірнеше сұранысты бір транзакцияда орындау
function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { openDb, transaction };
