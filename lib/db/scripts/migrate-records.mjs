import pg from "pg";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to apply the player-records schema.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0001-player-records.sql", import.meta.url), "utf8"));
  console.log("Applied additive player-records schema.");
} finally { await pool.end(); }
