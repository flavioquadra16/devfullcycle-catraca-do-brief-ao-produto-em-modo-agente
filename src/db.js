import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const PARTNER_API_KEY =
  process.env.PARTNER_API_KEY || "catraca-partner-dev-key";

export function dataFile() {
  if (process.env.DATA_FILE) return process.env.DATA_FILE;
  const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  return path.join(dir, "catraca.sqlite");
}

export function openDb(file = dataFile()) {
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('participant', 'organizer'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      organizer_id TEXT NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'cancelled'))
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id),
      code TEXT NOT NULL UNIQUE,
      buyer_email TEXT NOT NULL,
      user_id TEXT REFERENCES users(id),
      channel TEXT NOT NULL CHECK (channel IN ('web', 'partner')),
      status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
      price_cents INTEGER NOT NULL,
      checked_in INTEGER NOT NULL DEFAULT 0,
      gateway_approve INTEGER NOT NULL,
      gateway_due_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tickets_event ON tickets(event_id, status);
    CREATE INDEX IF NOT EXISTS idx_tickets_due ON tickets(status, gateway_due_at);
  `);
}

export function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const next = scryptSync(password, salt, 32);
  const prev = Buffer.from(hash, "hex");
  if (next.length !== prev.length) return false;
  return timingSafeEqual(next, prev);
}

export function seed(db) {
  const rows = [
    ["usr_org_a", "Organizador A", "ana.organizadora@catraca.local", "senha-organizador-a", "organizer"],
    ["usr_org_b", "Organizador B", "bruno.organizador@catraca.local", "senha-organizador-b", "organizer"],
    ["usr_part", "Participante Seed", "participante@catraca.local", "senha-participante", "participant"],
  ];
  const insert = db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(email) DO NOTHING`
  );
  for (const [id, name, email, password, role] of rows) {
    insert.run(id, name, email, hashPassword(password), role);
  }
}

export function withImmediate(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* already rolled back */
    }
    throw error;
  }
}
