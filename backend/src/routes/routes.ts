import { Router } from "express";
import { pool } from "../db/pool";
import { isUuid } from "../lib/validate";
import { getRoute, listRoutes } from "../service/routeService";

const router = Router();

// Danh sách tuyến (số liệu tính từ hình học đường đi bộ, khớp với frontend)
router.get("/", async (_req, res, next) => {
  try {
    res.json(await listRoutes(pool));
  } catch (err) {
    next(err);
  }
});

// Chi tiết tuyến: đường đi, các điểm dừng theo thứ tự và hình học từng chặng
router.get("/:id", async (req, res, next) => {
  try {
    const id = req.params.id;
    if (!isUuid(id)) return void res.status(404).json({ message: "Không tìm thấy tuyến" });

    const route = await getRoute(pool, id);
    if (!route) return void res.status(404).json({ message: "Không tìm thấy tuyến" });

    res.json(route);
  } catch (err) {
    next(err);
  }
});

export default router;
