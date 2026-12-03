import pg from "pg";
import { readFile } from "node:fs/promises";
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for Quick Match schema.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0009-quick-match.sql", import.meta.url), "utf8"));
  console.log("Applied additive Quick Match, preset-chat and private safety schema.");
} finally { await pool.end(); }
