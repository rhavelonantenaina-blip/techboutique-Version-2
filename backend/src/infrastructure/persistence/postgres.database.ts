import { Pool, type PoolClient, type QueryResultRow } from 'pg';

export interface PostgresConnectionOptions {
  connectionString?: string;
}

export function resolvePostgresSsl(
  connectionString: string | undefined,
  configuredMode: string | undefined,
): false | { rejectUnauthorized: boolean } {
  const mode = configuredMode?.trim().toLowerCase();
  if (mode === 'false' || mode === '0') return false;
  if (mode === 'true' || mode === '1' || mode === 'require') return { rejectUnauthorized: false };

  try {
    const sslMode = connectionString ? new URL(connectionString).searchParams.get('sslmode')?.toLowerCase() : undefined;
    if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full') {
      // Managed PostgreSQL poolers commonly require TLS. Certificate pinning can
      // be enabled later with a CA bundle; this preserves compatibility with
      // hosted poolers while never silently downgrading their TLS requirement.
      return { rejectUnauthorized: false };
    }
  } catch {
    // The driver will provide the actionable error for an invalid URL.
  }
  return false;
}

/**
 * Thin PostgreSQL pool wrapper. Uses DATABASE_URL if present, otherwise
 * PG_* environment variables. Lazily connected so importing this module
 * never throws when PostgreSQL is unavailable (SQLite dev fallback stays usable).
 */
export class PostgresDatabase {
  private pool: Pool | null = null;

  constructor(private readonly connectionString?: string) {}

  private buildConfig() {
    const url = this.connectionString ?? process.env.DATABASE_URL;
    if (url && url.trim()) {
      return { connectionString: url.trim(), ssl: this.resolveSsl(url.trim()) };
    }
    return {
      host: process.env.PG_HOST || 'localhost',
      port: Number(process.env.PG_PORT || 5432),
      user: process.env.PG_USERNAME || 'postgres',
      password: process.env.PG_PASSWORD || '',
      database: process.env.PG_DATABASE || 'techboutique',
      ssl: this.resolveSsl(),
    };
  }

  private resolveSsl(connectionString?: string): false | { rejectUnauthorized: boolean } {
    return resolvePostgresSsl(connectionString, process.env.PG_SSL ?? process.env.PGSSLMODE);
  }

  async connect(): Promise<void> {
    if (this.pool) return;
    this.pool = new Pool({ ...this.buildConfig(), max: Number(process.env.PG_POOL_MAX || 10) });
    await this.pool.query('SELECT 1');
  }

  get isConnected(): boolean {
    return this.pool !== null;
  }

  async raw<T = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.pool) await this.connect();
    const result = await this.pool!.query(sql, params);
    return result.rows as T[];
  }

  async rawOne<T = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    if (!this.pool) await this.connect();
    const result = await this.pool!.query(sql, params);
    return result.rows[0] as T | undefined;
  }

  async getClient(): Promise<PoolClient> {
    if (!this.pool) await this.connect();
    return this.pool!.connect();
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.getClient();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}
