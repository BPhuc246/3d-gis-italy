// Đồng bộ số liệu tuyến vào tour_route.
// Cách chạy (đứng ở thư mục backend):
//   npm run sync:routes -- "<chuỗi kết nối>"
// Script KHÔNG đọc .env hay DATABASE_URL: chỉ dùng đúng chuỗi kết nối truyền vào.
import { Pool } from "pg";
import { computeRoutes } from "../service/routeService";

async function main() {
  const connectionString = process.argv[2];
  if (!connectionString) {
    throw new Error(
      'Thiếu chuỗi kết nối. Ví dụ: npm run sync:routes -- "postgres://..."',
    );
  }

  const pool = new Pool({ connectionString });
  try {
    const {
      rows: [info],
    } = await pool.query<{ db: string; usr: string; host: string }>(
      "SELECT current_database() AS db, current_user AS usr, inet_server_addr()::text AS host",
    );
    console.log(
      `Đang kết nối: database=${info.db}, user=${info.usr}, server=${info.host}`,
    );

    const records = await computeRoutes(pool);
    console.log(`Tìm thấy ${records.length} tuyến.`);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const rec of records) {
        const { geometry } = rec;
        const lineJson =
          geometry.combinedPath.length >= 2
            ? JSON.stringify({
                type: "LineString",
                coordinates: geometry.combinedPath,
              })
            : null;

        const res = await client.query(
          `UPDATE tour_route
              SET total_distance_m       = $2,
                  estimated_duration_min = $3,
                  route_line = CASE
                    WHEN $4::text IS NULL THEN NULL
                    ELSE ST_SetSRID(ST_GeomFromGeoJSON($4::text), 4326)::geography
                  END,
                  geometry_stale = false
            WHERE route_id = $1`,
          [
            rec.routeId,
            geometry.totalDistanceMeters,
            geometry.totalEstimatedMinutes || null,
            lineJson,
          ],
        );
        if (res.rowCount !== 1) {
          throw new Error(
            `Không cập nhật được tuyến "${rec.name}" (số dòng=${res.rowCount})`,
          );
        }
        console.log(
          `✔ ${rec.name}: ${geometry.totalDistanceMeters} m, ~${geometry.totalEstimatedMinutes} phút`,
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    const {
      rows: [check],
    } = await pool.query<{ stale: string }>(
      "SELECT count(*)::text AS stale FROM tour_route WHERE geometry_stale = true",
    );
    if (check.stale !== "0")
      throw new Error(`Còn ${check.stale} tuyến chưa đồng bộ`);
    console.log(
      `Đồng bộ xong ${records.length} tuyến. Đã kiểm tra: không còn tuyến nào stale.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Đồng bộ thất bại:", err.message);
  process.exitCode = 1;
});
