import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { MagmaError } from "../magma";
import { getDemTile } from "./dem";
import {
  createVolcano3dService,
  type Volcano3dService,
} from "./service";
import {
  HttpError,
  pathParam,
  validateBbox,
  validateCode,
  validateDateRange,
  validateLatLng,
  validateLayer,
  validateScnl,
} from "./validate";

export function createVolcano3dRoutes(
  service: Volcano3dService = createVolcano3dService(),
): Hono {
  const router = new Hono();

  router.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json(
        { error: err.message },
        err.status as ContentfulStatusCode,
      );
    }
    if (err instanceof MagmaError) {
      if (err.code === "NOT_FOUND") {
        return c.json({ error: err.message }, 404);
      }
      if (err.code === "BAD_REQUEST") {
        return c.json({ error: err.message }, 400);
      }
      return c.json({ error: err.message }, 502);
    }
    return c.json({ error: "Terjadi kesalahan internal server" }, 500);
  });

  router.get("/status", async (c) => {
    const status = await service.getStatus();
    return c.json(status);
  });

  router.get("/volcanoes", async (c) => {
    const result = await service.getVolcanoes();
    return c.json(result);
  });

  router.get("/volcano/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const result = await service.getVolcanoDetail(code);
    return c.json(result);
  });

  router.get("/history/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const { startDate, endDate } = validateDateRange(
      c.req.query("start_date"),
      c.req.query("end_date"),
    );
    const result = await service.getHistory(code, startDate, endDate);
    return c.json(result);
  });

  router.get("/visual/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const result = await service.getVisual(code);
    return c.json(result);
  });

  router.get("/helicorder/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const result = await service.getHelicorder(code);
    return c.json(result);
  });

  router.get("/helicorder-detail/:scnl", async (c) => {
    const scnl = validateScnl(pathParam(c.req.param("scnl")));
    const result = await service.getHelicorderDetail(scnl);
    return c.json(result);
  });

  router.get("/location", async (c) => {
    const [lat, lng] = validateLatLng(c.req.query("lat"), c.req.query("lng"));
    const result = await service.getLocation(lat, lng);
    return c.json(result);
  });

  router.get("/weather/:code", async (c) => {
    const code = validateCode(pathParam(c.req.param("code")));
    const result = await service.getWeather(code);
    return c.json(result);
  });

  router.get("/dem/:z/:x/:yFile", async (c) => {
    const buf = await getDemTile(
      c.req.param("z"),
      c.req.param("x"),
      c.req.param("yFile"),
    );
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  router.get("/wms", async (c) => {
    const layers = validateLayer(c.req.query("layers"));
    const bbox = validateBbox(c.req.query("bbox"));
    const tile = await service.getWmsTile(layers, bbox);
    return new Response(Buffer.from(tile.buffer), {
      status: 200,
      headers: {
        "Content-Type": tile.contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  });

  return router;
}
