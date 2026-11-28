import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pool?: Pool };

/**
 * Neon URLs come with sslmode=require, which pg 8 already treats as verify-full but warns about on every boot.
 * Spelling it out keeps today's (strict) behavior and silences the warning.
 */
function withStrictSsl(url: string | undefined) {
  return url?.replace(/sslmode=(?:prefer|require|verify-ca)\b/, "sslmode=verify-full");
}

const pool =
  globalForDb.pool ??
  new Pool({ connectionString: withStrictSsl(process.env.DATABASE_URL), max: 5, idleTimeoutMillis: 10_000 });

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

// On Vercel Fluid compute this lets idle clients close before the function suspends.
attachDatabasePool(pool);

export const db = drizzle(pool, { schema });
export { schema };
