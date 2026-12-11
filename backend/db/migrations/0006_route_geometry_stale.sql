-- 0006: Hình học tuyến do backend tính (đồ thị đường phố, cùng thuật toán với frontend routeGeometry.ts).
-- Trước đây trigger tính độ dài bằng đường thẳng nối tâm các địa điểm, không khớp với đường đi bộ thực tế.
-- Từ nay trigger chỉ đánh dấu tuyến là "cần đồng bộ"; chạy `npm run sync:routes` để ghi lại số liệu đúng.
BEGIN;

ALTER TABLE tour_route
  ADD COLUMN IF NOT EXISTS geometry_stale boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION refresh_tour_route_geometry(p_route_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE tour_route
     SET geometry_stale = true
   WHERE route_id = p_route_id;
END;
$$;

COMMIT;
