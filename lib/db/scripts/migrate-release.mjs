import pg from "pg";
import { readFile } from "node:fs/promises";
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for account-deletion safeguards.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL("../migrations/0003-account-deletion.sql", import.meta.url), "utf8"));
  console.log("Applied additive account-deletion safeguards.");
} finally { await pool.end(); }
