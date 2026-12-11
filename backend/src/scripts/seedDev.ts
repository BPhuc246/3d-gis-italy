// Nạp dữ liệu thử (sql/dev/seed_test_data.sql). CHỈ dùng cho môi trường phát triển.
// Chạy: npm run db:seed-dev
import fs from "fs";
import path from "path";
import { pool } from "../db/pool";

async function main() {
  const file = path.resolve(process.cwd(), "sql/dev/seed_test_data.sql");
  await pool.query(fs.readFileSync(file, "utf8"));
  console.log("Đã nạp dữ liệu thử.");
}

main()
  .catch((err) => {
    console.error("Nạp dữ liệu thất bại:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
