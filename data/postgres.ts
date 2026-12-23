import { Pool } from "pg";
import type { DeRadianceDatabase } from "../types/deradiance";

let pool: Pool | null = null;
let pgConnected = false;
let lastPgError: string | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export function getPgPool(): Pool {
  if (!pool) {
    pool = new Pool({
      host: process.env.DB_HOST || "",
      port: process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined,
      database: process.env.DB_DATABASE || "",
      user: process.env.DB_USERNAME || "",
      password: process.env.DB_PASSWORD || "",
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on("error", (err) => {
      lastPgError = err.message;
      pgConnected = false;
      console.error("[PostgreSQL] Pool error:", err.message);
    });
  }
  return pool;
}

export async function initPostgresStore(): Promise<boolean> {
  if (!process.env.DB_HOST || !process.env.DB_DATABASE || !process.env.DB_USERNAME) {
    pgConnected = false;
    lastPgError = null;
    return false;
  }
  try {
    const p = getPgPool();
    await p.query(`
      CREATE TABLE IF NOT EXISTS deradiance_scans_store (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    pgConnected = true;
    lastPgError = null;
    return true;
  } catch (err) {
    pgConnected = false;
    lastPgError = err instanceof Error ? err.message : String(err);
    console.warn("[PostgreSQL] Tidak dapat terhubung, fallback ke db.json:", lastPgError);
    return false;
  }
}

export async function loadDbFromPostgres(): Promise<DeRadianceDatabase | null> {
  if (!pgConnected) return null;
  try {
    const p = getPgPool();
    const res = await p.query<{ data: DeRadianceDatabase }>(
      "SELECT data FROM deradiance_scans_store WHERE id = $1 LIMIT 1",
      ["main"]
    );
    if (res.rows.length > 0 && res.rows[0].data) {
      return res.rows[0].data;
    }
    return null;
  } catch (err) {
    lastPgError = err instanceof Error ? err.message : String(err);
    console.error("[PostgreSQL] Gagal memuat state:", lastPgError);
    return null;
  }
}

export function saveDbToPostgres(db: DeRadianceDatabase): Promise<void> {
  if (!pgConnected) return Promise.resolve();
  const snapshot = JSON.stringify(db);
  writeQueue = writeQueue
    .then(async () => {
      const p = getPgPool();
      await p.query(
        `INSERT INTO deradiance_scans_store (id, data, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE
         SET data = EXCLUDED.data, updated_at = NOW()`,
        ["main", snapshot]
      );
      lastPgError = null;
    })
    .catch((err) => {
      lastPgError = err instanceof Error ? err.message : String(err);
      console.error("[PostgreSQL] Gagal menyimpan state:", lastPgError);
    });
  return writeQueue;
}

export function getPostgresStatus() {
  return {
    connected: pgConnected,
    host: process.env.DB_HOST || "",
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : null,
    database: process.env.DB_DATABASE || "",
    error: lastPgError,
  };
}
