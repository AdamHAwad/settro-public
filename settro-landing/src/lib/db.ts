import { Pool } from 'pg';
import { createClient } from '@supabase/supabase-js';
import { config } from '../config';
import { logger } from './logger';

class Database {
  private pool: Pool;

  constructor() {
    this.pool = new Pool({
      connectionString: config.database.url,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    this.pool.on('error', (err) => {
      logger.error({ err }, 'Unexpected database error');
    });

    this.pool.on('connect', () => {
      logger.debug('New database connection established');
    });
  }

  async query<T = unknown>(text: string, params?: unknown[]): Promise<T[]> {
    const start = Date.now();
    try {
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;

      logger.debug({
        query: text,
        duration,
        rows: result.rowCount,
      }, 'Database query executed');

      return result.rows as T[];
    } catch (error) {
      logger.error({
        error,
        query: text,
        params,
      }, 'Database query failed');
      throw error;
    }
  }

  async queryOne<T = unknown>(text: string, params?: unknown[]): Promise<T | null> {
    const results = await this.query<T>(text, params);
    return results.length > 0 ? results[0] : null;
  }

  async transaction<T>(callback: (query: typeof this.query) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const boundQuery = async <R = unknown>(text: string, params?: unknown[]): Promise<R[]> => {
        const result = await client.query(text, params);
        return result.rows as R[];
      };

      const result = await callback(boundQuery);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error({ error }, 'Transaction rolled back');
      throw error;
    } finally {
      client.release();
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.query('SELECT 1');
      return true;
    } catch (error) {
      logger.error({ error }, 'Database health check failed');
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
    logger.info('Database pool closed');
  }
}

export const db = new Database();

// Supabase client for authentication and RLS
export const supabase = createClient(
  config.supabase.url || '',
  config.supabase.serviceKey || config.supabase.anonKey || ''
);
