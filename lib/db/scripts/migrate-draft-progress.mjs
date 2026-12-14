import pg from "pg";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required to apply Draughts progress tables.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0010-draughts-progress.sql", import.meta.url), "utf8"));
  console.log("Applied additive Draughts progress schema.");
} finally { await pool.end(); }
