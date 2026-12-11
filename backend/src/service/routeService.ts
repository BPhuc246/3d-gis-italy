import type { Pool } from "pg";
import { COVER_URL_SQL } from "../lib/destination-data";
import {
  buildRouteGeometry,
  type ComputedRouteGeometry,
  type RouteStopInput,
} from "../../../frontend/src/lib/routeGeometry";

// Kiểu dữ liệu trả về (khớp với frontend/src/lib/api.ts)
export type RouteSummaryDto = {
  routeId: string;
  name: string;
  description: string;
  totalDistanceMeters: number;
  totalDistanceKm: number;
  estimatedDurationMinutes: number;
  stopCount: number;
};

export type RouteStopDto = {
  stopOrder: number;
  stayMinutes: number | null;
  slug: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  coverUrl: string | null;
  categoryLabel: string;
};

export type RouteDetailDto = Omit<RouteSummaryDto, "stopCount"> & {
  path: { type: "LineString"; coordinates: [number, number][] } | null;
  stops: RouteStopDto[];
  geometry: ComputedRouteGeometry;
};

type ComputedRoute = {
  routeId: string;
  name: string;
  description: string;
  stops: RouteStopDto[];
  geometry: ComputedRouteGeometry;
};

// $1 = NULL: lấy tất cả tuyến; $1 = uuid[]: lấy các tuyến chỉ định
const ROUTES_SQL = `
  SELECT r.route_id::text AS "routeId", r.name, r.description
    FROM tour_route r
   WHERE $1::uuid[] IS NULL OR r.route_id = ANY($1::uuid[])
   ORDER BY r.name`;

// Lấy điểm dừng của nhiều tuyến trong một lần truy vấn
const STOPS_SQL = `
  SELECT s.route_id::text AS "routeId",
         s.stop_order AS "stopOrder",
         s.stay_duration_min AS "stayMinutes",
         d.slug, d.name, d.address,
         ST_Y(d.location::geometry) AS latitude,
         ST_X(d.location::geometry) AS longitude,
         ${COVER_URL_SQL} AS "coverUrl",
         COALESCE(d.category_label, d.category) AS "categoryLabel"
    FROM route_stop s
    JOIN tourist_destination d ON d.destination_id = s.destination_id
   WHERE s.route_id = ANY($1::uuid[])
   ORDER BY s.route_id, s.stop_order`;

async function loadComputedRoutes(
  pool: Pool,
  routeIds: string[] | null,
): Promise<ComputedRoute[]> {
  const { rows: routeRows } = await pool.query<{
    routeId: string;
    name: string;
    description: string;
  }>(ROUTES_SQL, [routeIds]);
  if (routeRows.length === 0) return [];

  const { rows: stopRows } = await pool.query<
    RouteStopDto & { routeId: string }
  >(STOPS_SQL, [routeRows.map((r) => r.routeId)]);

  const stopsByRoute = new Map<string, RouteStopDto[]>();
  for (const { routeId, ...stop } of stopRows) {
    const list = stopsByRoute.get(routeId) ?? [];
    list.push(stop);
    stopsByRoute.set(routeId, list);
  }

  return routeRows.map((route) => {
    const stops = stopsByRoute.get(route.routeId) ?? [];
    const input: RouteStopInput[] = stops.map((s) => ({
      slug: s.slug,
      name: s.name,
      latitude: s.latitude,
      longitude: s.longitude,
      stayMinutes: s.stayMinutes,
    }));
    return { ...route, stops, geometry: buildRouteGeometry(input) };
  });
}

/** Dùng cho script đồng bộ: trả về tuyến đã tính kèm đầy đủ hình học. */
export async function computeRoutes(
  pool: Pool,
  routeIds: string[] | null = null,
) {
  return loadComputedRoutes(pool, routeIds);
}

export async function listRoutes(pool: Pool): Promise<RouteSummaryDto[]> {
  const records = await loadComputedRoutes(pool, null);
  return records.map((r) => ({
    routeId: r.routeId,
    name: r.name,
    description: r.description,
    totalDistanceMeters: r.geometry.totalDistanceMeters,
    totalDistanceKm: r.geometry.totalDistanceKm,
    estimatedDurationMinutes: r.geometry.totalEstimatedMinutes,
    stopCount: r.stops.length,
  }));
}

export async function getRoute(
  pool: Pool,
  routeId: string,
): Promise<RouteDetailDto | null> {
  const [r] = await loadComputedRoutes(pool, [routeId]);
  if (!r) return null;
  const path =
    r.geometry.combinedPath.length >= 2
      ? { type: "LineString" as const, coordinates: r.geometry.combinedPath }
      : null;
  return {
    routeId: r.routeId,
    name: r.name,
    description: r.description,
    totalDistanceMeters: r.geometry.totalDistanceMeters,
    totalDistanceKm: r.geometry.totalDistanceKm,
    estimatedDurationMinutes: r.geometry.totalEstimatedMinutes,
    path,
    stops: r.stops,
    geometry: r.geometry,
  };
}
