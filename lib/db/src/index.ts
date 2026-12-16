import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

const parsedMax = Number(process.env.PG_POOL_MAX);
const maxConnections = Number.isFinite(parsedMax) && parsedMax >= 5 && parsedMax <= 100 ? Math.floor(parsedMax) : 20;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: maxConnections,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (err) => {
  console.error("Unexpected idle PostgreSQL client error:", err.message);
});

export const db = drizzle(pool, { schema });

export * from "./schema";
