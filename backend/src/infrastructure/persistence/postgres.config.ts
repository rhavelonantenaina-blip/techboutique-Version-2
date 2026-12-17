/**
 * Decides whether the durable PostgreSQL backend should be attached at boot.
 * PostgreSQL is opt-in: enabled when DATABASE_URL or PG_* env vars are set, or
 * when DB_DRIVER=postgres. Otherwise the SQLite working store is used as before
 * (dev/local default preserved during the transition).
 */
export function shouldUsePostgres(): boolean {
  if (process.env.DB_DRIVER?.trim().toLowerCase() === 'sqlite') return false;
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) return true;
  if (process.env.PG_HOST && process.env.PG_HOST.trim()) return true;
  return false;
}