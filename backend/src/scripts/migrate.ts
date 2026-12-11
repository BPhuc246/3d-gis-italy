// Chạy các file sql/NNNN_*.sql theo thứ tự, mỗi file đúng một lần.
// Chạy từ thư mục backend: npm run db:migrate
import "dotenv/config";
import fs from "fs";
import path from "path";
import { pool } from "../db/pool";

async function main() {
  const dir = path.resolve(process.cwd(), "sql");
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .sort();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
  const { rows } = await pool.query<{ name: string }>("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((r) => r.name));

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`- bỏ qua ${file} (đã chạy)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    const client = await pool.connect();
    try {
      console.log(`→ chạy ${file}`);
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw new Error(`${file}: ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }
  console.log("Migration hoàn tất.");
}

main()
  .catch((err) => {
    console.error("Lỗi migration:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
